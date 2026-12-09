/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from './AuthContext';
import StorageService, { DEMO_USER_ID } from '../services/StorageService';
import {
  createDefaultDatabase,
  generateId,
  getCurrentMonthKey,
  getEffectiveBudgetEntry,
  getSixMonthWindow,
  normalizeISODate,
  normalizePeriodicidad,
  toMonthlyAmount,
} from '../schema/financeSchema';
import {
  computeAccountBalances,
  computeBudgetSummary,
  computeBudgetVsActual,
  computeMonthlySummary,
  computeSixMonthCashFlow,
} from '../utils/financeCalculations';
import { exportDatabaseToExcel, importExcelToDatabase } from '../utils/excelService';
import { generateAmortizationSchedule } from '../utils/amortization';

const FinanceContext = createContext();

export const useFinance = () => useContext(FinanceContext);

const getMainAccountId = (cuentas = []) => {
  const principal = cuentas.find((c) => c.id === 'cta-principal' || /principal/i.test(c.nombre));
  return principal?.id || cuentas[0]?.id || 'cta-principal';
};

const buildMovementFromBudget = (budgetItem, targetMonth, cuentaId, existingId = null) => {
  const effective = getEffectiveBudgetEntry(budgetItem, targetMonth);
  return {
    id: existingId || generateId('mov'),
    fecha: `${targetMonth}-01`,
    tipo: budgetItem.tipo,
    categoria: budgetItem.tipo === 'ingreso' ? budgetItem.categoria : budgetItem.grupo,
    subcategoria: budgetItem.tipo === 'gasto' ? budgetItem.categoria : null,
    clasificacion: budgetItem.tipo === 'gasto' ? budgetItem.clasificacion : null,
    cuenta_id: cuentaId,
    cuenta_destino_id: null,
    monto: Number(effective.limite_mensual) || 0,
    descripcion:
      effective.periodicidad && effective.periodicidad !== 'Mensual'
        ? `${budgetItem.categoria} (${effective.periodicidad})`
        : budgetItem.categoria,
    credito_id: null,
    cuota_numero: null,
    presupuesto_id: budgetItem.id,
  };
};

/**
 * Sincroniza un rubro individual de Presupuesto con su movimiento del mes en Cuenta Principal,
 * respetando su valor vigente en `targetMonth` sin tocar meses anteriores.
 */
const upsertBudgetMovementForMonth = (prevDb, budgetItem, targetMonth) => {
  if (!budgetItem || (budgetItem.tipo !== 'ingreso' && budgetItem.tipo !== 'gasto')) {
    return prevDb;
  }

  const mainAccountId = getMainAccountId(prevDb.cuentas);
  const effective = getEffectiveBudgetEntry(budgetItem, targetMonth);
  const montoMensual = Number(effective.limite_mensual) || 0;

  // Quitar de omitidos si el usuario lo editó o agregó explícitamente
  const prevOmitidos = prevDb.metadata?.presupuestos_omitidos || {};
  const monthOmitidos = (prevOmitidos[targetMonth] || []).filter((id) => id !== budgetItem.id);
  const nextOmitidos = { ...prevOmitidos, [targetMonth]: monthOmitidos };

  const existingIdx = prevDb.movimientos.findIndex(
    (m) => m.presupuesto_id === budgetItem.id && m.fecha && m.fecha.startsWith(targetMonth)
  );

  let nextMovimientos = [...prevDb.movimientos];

  if (montoMensual <= 0) {
    if (existingIdx !== -1) {
      nextMovimientos.splice(existingIdx, 1);
    }
  } else if (existingIdx !== -1) {
    const existing = nextMovimientos[existingIdx];
    nextMovimientos[existingIdx] = {
      ...buildMovementFromBudget(budgetItem, targetMonth, existing.cuenta_id || mainAccountId, existing.id),
      fecha: existing.fecha,
    };
  } else {
    const created = buildMovementFromBudget(budgetItem, targetMonth, mainAccountId);
    nextMovimientos = [created, ...nextMovimientos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  return {
    ...prevDb,
    metadata: {
      ...prevDb.metadata,
      presupuestos_omitidos: nextOmitidos,
    },
    movimientos: nextMovimientos,
  };
};

/**
 * Al cargar la base de datos de un usuario real, asegura que los rubros con monto > 0
 * ya cargados en Presupuesto estén reflejados en Movimientos y Cuenta Principal para el mes actual.
 */
const withBudgetMovementsSynced = (rawDb, targetMonth, skipAutoSync = false) => {
  if (skipAutoSync || !rawDb?.presupuestos?.length) {
    return { data: rawDb, changed: false };
  }

  const mainAccountId = getMainAccountId(rawDb.cuentas);
  const omitted = new Set(rawDb.metadata?.presupuestos_omitidos?.[targetMonth] || []);
  const monthMovs = rawDb.movimientos.filter((m) => m.fecha && m.fecha.startsWith(targetMonth));

  const missingMovs = [];
  rawDb.presupuestos.forEach((item) => {
    const effective = getEffectiveBudgetEntry(item, targetMonth);
    if ((item.tipo !== 'ingreso' && item.tipo !== 'gasto') || !(Number(effective.limite_mensual) > 0)) {
      return;
    }
    if (omitted.has(item.id)) return;

    const alreadyLinked = monthMovs.some((m) => m.presupuesto_id === item.id);
    if (alreadyLinked) return;

    // Evitar duplicar si el usuario ya aplicó manualmente el mismo rubro antes de esta versión
    const sameLegacyExists = monthMovs.some(
      (m) =>
        m.tipo === item.tipo &&
        m.categoria === (item.tipo === 'ingreso' ? item.categoria : item.grupo) &&
        (item.tipo === 'ingreso' || m.subcategoria === item.categoria) &&
        Math.abs(Number(m.monto) - Number(effective.limite_mensual)) < 0.02
    );
    if (sameLegacyExists) return;

    missingMovs.push(buildMovementFromBudget(item, targetMonth, mainAccountId));
  });

  if (missingMovs.length === 0) return { data: rawDb, changed: false };

  return {
    changed: true,
    data: {
      ...rawDb,
      movimientos: [...missingMovs, ...rawDb.movimientos].sort((a, b) =>
        b.fecha.localeCompare(a.fecha)
      ),
    },
  };
};

const withDueCreditInstallments = (rawDb) => {
  if (!rawDb?.creditos?.length) return { data: rawDb, changed: false };
  const currentMonthStr = new Date().toISOString().substring(0, 7);
  const missingMovs = [];

  rawDb.creditos.forEach((credit) => {
    const schedule = generateAmortizationSchedule(credit);
    schedule.forEach((inst) => {
      const instMonth = inst.paymentDate.substring(0, 7);
      if (instMonth <= currentMonthStr) {
        const exists = rawDb.movimientos.some(
          (m) => m.credito_id === credit.id && m.cuota_numero === inst.installmentNumber
        );
        if (!exists) {
          missingMovs.push({
            id: generateId('mov'),
            fecha: inst.paymentDate,
            tipo: 'gasto',
            categoria: 'Créditos/ Deudas',
            subcategoria: credit.titulo,
            clasificacion: 'DEUDA',
            cuenta_id: credit.cuenta_id || getMainAccountId(rawDb.cuentas),
            cuenta_destino_id: null,
            monto: Number(inst.installmentAmount.toFixed(2)),
            descripcion: `Cuota ${inst.installmentNumber}/${credit.cuotas}: ${credit.titulo}`,
            credito_id: credit.id,
            cuota_numero: inst.installmentNumber,
            presupuesto_id: null,
          });
        }
      }
    });
  });

  if (missingMovs.length === 0) return { data: rawDb, changed: false };

  return {
    changed: true,
    data: {
      ...rawDb,
      movimientos: [...missingMovs, ...rawDb.movimientos].sort((a, b) =>
        b.fecha.localeCompare(a.fecha)
      ),
    },
  };
};

const getCurrentCalendarMonth = () => getCurrentMonthKey();

const loadUserDbReadOnly = (userId) => {
  if (!userId) return createDefaultDatabase();
  return StorageService.readUserDatabase(userId);
};

export const FinanceProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id || null;

  const [selectedMonth, setSelectedMonth] = useState(getCurrentCalendarMonth);
  const [dbState, setDbState] = useState(() => ({
    ownerId: userId,
    data: loadUserDbReadOnly(userId),
  }));
  const [saveState, setSaveState] = useState(() => StorageService.getSaveState());

  useEffect(() => {
    return StorageService.subscribeSaveState(setSaveState);
  }, []);

  // Lectura pura en memoria (NUNCA escribe ni genera movimientos al cambiar de mes)
  const db = useMemo(() => {
    if (dbState.ownerId === userId) {
      return dbState.data;
    }
    return loadUserDbReadOnly(userId);
  }, [dbState, userId]);

  // Sincronización única al iniciar sesión SOLO para el mes calendario actual (no meses anteriores)
  useEffect(() => {
    if (!userId) return;
    const raw = StorageService.readUserDatabase(userId);
    const currentMonth = getCurrentCalendarMonth();
    const step1 = withDueCreditInstallments(raw);
    const step2 = withBudgetMovementsSynced(step1.data, currentMonth, userId === DEMO_USER_ID);
    const changed = step1.changed || step2.changed;
    const finalDb = changed ? StorageService.writeUserDatabase(userId, step2.data) : step2.data;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        setDbState({ ownerId: userId, data: finalDb });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const commitDb = useCallback(
    (updater) => {
      if (!userId) return;
      setDbState((prev) => {
        const current = prev.ownerId === userId ? prev.data : loadUserDbReadOnly(userId);
        const next = typeof updater === 'function' ? updater(current) : updater;
        const saved = StorageService.writeUserDatabase(userId, next);
        return { ownerId: userId, data: saved };
      });
    },
    [userId]
  );

  // ---------------------------------------------------------------------------
  // Metadata
  // ---------------------------------------------------------------------------
  const updateCurrency = useCallback(
    (moneda) => {
      commitDb((prev) => ({
        ...prev,
        metadata: { ...prev.metadata, moneda },
      }));
    },
    [commitDb]
  );

  // ---------------------------------------------------------------------------
  // CRUD Cuentas
  // ---------------------------------------------------------------------------
  const addAccount = useCallback(
    (account) => {
      const newAcc = {
        id: generateId('cta'),
        nombre: String(account.nombre || 'Nueva Cuenta').trim(),
        tipo: account.tipo || 'banco',
        saldo_inicial: Number(account.saldo_inicial) || 0,
      };
      commitDb((prev) => ({ ...prev, cuentas: [...prev.cuentas, newAcc] }));
      return newAcc;
    },
    [commitDb]
  );

  const updateAccount = useCallback(
    (id, patch) => {
      commitDb((prev) => ({
        ...prev,
        cuentas: prev.cuentas.map((c) =>
          c.id === id
            ? {
                ...c,
                ...patch,
                saldo_inicial:
                  patch.saldo_inicial !== undefined ? Number(patch.saldo_inicial) || 0 : c.saldo_inicial,
              }
            : c
        ),
      }));
    },
    [commitDb]
  );

  const deleteAccount = useCallback(
    (id) => {
      commitDb((prev) => {
        if (prev.cuentas.length <= 1) return prev;
        const remaining = prev.cuentas.filter((c) => c.id !== id);
        const fallbackId = remaining[0].id;
        return {
          ...prev,
          cuentas: remaining,
          movimientos: prev.movimientos.map((m) => ({
            ...m,
            cuenta_id: m.cuenta_id === id ? fallbackId : m.cuenta_id,
            cuenta_destino_id: m.cuenta_destino_id === id ? null : m.cuenta_destino_id,
          })),
        };
      });
    },
    [commitDb]
  );

  // ---------------------------------------------------------------------------
  // CRUD Categorías
  // ---------------------------------------------------------------------------
  const addCategory = useCallback(
    ({ tipo, nombre, grupo = 'Hogar', clasificacion = 'NE' }) => {
      const cleanName = String(nombre || '').trim();
      if (!cleanName) return;

      commitDb((prev) => {
        if (tipo === 'ingreso') {
          if (prev.categorias.ingresos.includes(cleanName)) return prev;
          return {
            ...prev,
            categorias: {
              ...prev.categorias,
              ingresos: [...prev.categorias.ingresos, cleanName],
            },
          };
        }

        const exists = prev.categorias.gastos.some(
          (g) => g.grupo === grupo && g.nombre.toLowerCase() === cleanName.toLowerCase()
        );
        if (exists) return prev;

        return {
          ...prev,
          categorias: {
            ...prev.categorias,
            gastos: [
              ...prev.categorias.gastos,
              {
                id: generateId('cat'),
                grupo,
                nombre: cleanName,
                clasificacion: grupo === 'Créditos/ Deudas' ? 'DEUDA' : clasificacion,
              },
            ],
          },
        };
      });
    },
    [commitDb]
  );

  // ---------------------------------------------------------------------------
  // CRUD Movimientos
  // ---------------------------------------------------------------------------
  const addMovement = useCallback(
    (mov) => {
      const tipo = ['ingreso', 'gasto', 'transferencia'].includes(mov.tipo) ? mov.tipo : 'gasto';
      const newMov = {
        id: generateId('mov'),
        fecha: normalizeISODate(mov.fecha),
        tipo,
        categoria:
          tipo === 'transferencia'
            ? 'Transferencia'
            : String(mov.categoria || (tipo === 'ingreso' ? 'Otros' : 'Hogar')).trim(),
        subcategoria: mov.subcategoria ? String(mov.subcategoria).trim() : null,
        clasificacion:
          tipo === 'gasto'
            ? mov.clasificacion || (mov.categoria === 'Créditos/ Deudas' ? 'DEUDA' : 'NE')
            : null,
        cuenta_id: mov.cuenta_id || getMainAccountId(db.cuentas),
        cuenta_destino_id: tipo === 'transferencia' ? mov.cuenta_destino_id || null : null,
        monto: Math.abs(Number(mov.monto) || 0),
        descripcion: String(mov.descripcion || '').trim(),
        credito_id: mov.credito_id || null,
        cuota_numero: mov.cuota_numero ?? null,
        presupuesto_id: mov.presupuesto_id || null,
      };

      commitDb((prev) => ({
        ...prev,
        movimientos: [newMov, ...prev.movimientos].sort((a, b) => b.fecha.localeCompare(a.fecha)),
      }));
      return newMov;
    },
    [commitDb, db.cuentas]
  );

  const deleteMovement = useCallback(
    (id) => {
      commitDb((prev) => {
        const target = prev.movimientos.find((m) => m.id === id);
        let nextMetadata = prev.metadata;

        if (target?.presupuesto_id && target.fecha) {
          const month = target.fecha.substring(0, 7);
          const prevOmitidos = prev.metadata?.presupuestos_omitidos || {};
          const existingList = prevOmitidos[month] || [];
          if (!existingList.includes(target.presupuesto_id)) {
            nextMetadata = {
              ...prev.metadata,
              presupuestos_omitidos: {
                ...prevOmitidos,
                [month]: [...existingList, target.presupuesto_id],
              },
            };
          }
        }

        return {
          ...prev,
          metadata: nextMetadata,
          movimientos: prev.movimientos.filter((m) => m.id !== id),
        };
      });
    },
    [commitDb]
  );

  const deleteMovementsForMonth = useCallback(
    (targetMonth = selectedMonth) => {
      commitDb((prev) => {
        const toDelete = prev.movimientos.filter(
          (m) => m.fecha && m.fecha.startsWith(targetMonth)
        );
        const prevOmitidos = prev.metadata?.presupuestos_omitidos || {};
        const addedOmitidos = toDelete.map((m) => m.presupuesto_id).filter(Boolean);
        const nextOmitidosList = Array.from(
          new Set([...(prevOmitidos[targetMonth] || []), ...addedOmitidos])
        );

        return {
          ...prev,
          metadata: {
            ...prev.metadata,
            presupuestos_omitidos: {
              ...prevOmitidos,
              [targetMonth]: nextOmitidosList,
            },
          },
          movimientos: prev.movimientos.filter(
            (m) => !(m.fecha && m.fecha.startsWith(targetMonth))
          ),
        };
      });
    },
    [commitDb, selectedMonth]
  );

  // ---------------------------------------------------------------------------
  // CRUD Presupuestos (con sincronización automática a Movimientos y Cuenta Principal)
  // ---------------------------------------------------------------------------
  const addBudgetItem = useCallback(
    (item) => {
      const periodicidad = normalizePeriodicidad(item.periodicidad);
      const montoPeriodico = Math.abs(Number(item.monto_periodico) || 0);
      const limiteMensual = toMonthlyAmount(montoPeriodico, periodicidad);
      const tipo = ['ingreso', 'gasto', 'ahorro'].includes(item.tipo) ? item.tipo : 'gasto';
      const grupo =
        tipo === 'ingreso' ? 'Ingresos' : tipo === 'ahorro' ? 'Ahorro' : item.grupo || 'Hogar';
      const cleanCategory = String(item.categoria || 'Otro').trim();

      const newBudget = {
        id: generateId('pres'),
        tipo,
        grupo,
        categoria: cleanCategory,
        clasificacion:
          tipo === 'gasto'
            ? grupo === 'Créditos/ Deudas'
              ? 'DEUDA'
              : item.clasificacion || 'NE'
            : null,
        periodicidad,
        monto_periodico: montoPeriodico,
        limite_mensual: limiteMensual,
        periodo: item.periodo || 'mensual',
        fecha_inicio: montoPeriodico > 0 ? selectedMonth : null,
        historial:
          montoPeriodico > 0
            ? [
                {
                  desde: selectedMonth,
                  periodicidad,
                  monto_periodico: montoPeriodico,
                  limite_mensual: limiteMensual,
                },
              ]
            : [],
        overrides_mensuales: {},
        flujo_6_meses: Array(6).fill(limiteMensual),
      };

      commitDb((prev) => {
        // También registra la nueva categoría/subcategoría para formularios de movimientos
        let nextCategorias = prev.categorias;
        if (tipo === 'ingreso' && !prev.categorias.ingresos.includes(cleanCategory)) {
          nextCategorias = {
            ...prev.categorias,
            ingresos: [...prev.categorias.ingresos, cleanCategory],
          };
        } else if (tipo === 'gasto') {
          const exists = prev.categorias.gastos.some(
            (g) => g.grupo === grupo && g.nombre.toLowerCase() === cleanCategory.toLowerCase()
          );
          if (!exists) {
            nextCategorias = {
              ...prev.categorias,
              gastos: [
                ...prev.categorias.gastos,
                {
                  id: generateId('cat'),
                  grupo,
                  nombre: cleanCategory,
                  clasificacion: newBudget.clasificacion || 'NE',
                },
              ],
            };
          }
        }

        const withBudget = {
          ...prev,
          categorias: nextCategorias,
          presupuestos: [...prev.presupuestos, newBudget],
        };

        return upsertBudgetMovementForMonth(withBudget, newBudget, selectedMonth);
      });
      return newBudget;
    },
    [commitDb, selectedMonth]
  );

  const updateBudgetItem = useCallback(
    (id, patch) => {
      commitDb((prev) => {
        let updatedItem = null;
        const nextPresupuestos = prev.presupuestos.map((p) => {
          if (p.id !== id) return p;

          const currentEffective = getEffectiveBudgetEntry(p, selectedMonth);
          const periodicidad = patch.periodicidad
            ? normalizePeriodicidad(patch.periodicidad)
            : currentEffective.periodicidad || p.periodicidad;
          const montoPeriodico =
            patch.monto_periodico !== undefined
              ? Math.max(0, Number(patch.monto_periodico) || 0)
              : currentEffective.monto_periodico;
          const nextLimiteMensual = toMonthlyAmount(montoPeriodico, periodicidad);

          // Determinar fecha_inicio (primera vez que se ingresa un monto > 0; nunca afecta meses anteriores)
          let nextFechaInicio = p.fecha_inicio || null;
          if (montoPeriodico > 0) {
            if (!nextFechaInicio || selectedMonth < nextFechaInicio) {
              nextFechaInicio = selectedMonth;
            }
          }

          // Actualizar historial a partir de `selectedMonth` sin modificar meses anteriores
          const prevHistorial = Array.isArray(p.historial) ? [...p.historial] : [];
          let nextHistorial = prevHistorial.filter((h) => h.desde !== selectedMonth);
          if (nextFechaInicio) {
            nextHistorial.push({
              desde: selectedMonth,
              periodicidad,
              monto_periodico: montoPeriodico,
              limite_mensual: nextLimiteMensual,
            });
            nextHistorial.sort((a, b) => a.desde.localeCompare(b.desde));
          }

          // Quitar override puntual del mes editado para que refleje el nuevo valor base
          const nextOverrides = { ...(p.overrides_mensuales || {}) };
          delete nextOverrides[selectedMonth];

          // Mantener compatibilidad con flujo_6_meses para exportación Excel
          const latestEntry = nextHistorial[nextHistorial.length - 1];
          const latestLimite = latestEntry ? latestEntry.limite_mensual : nextLimiteMensual;
          const latestMonto = latestEntry ? latestEntry.monto_periodico : montoPeriodico;
          const latestPeriod = latestEntry ? latestEntry.periodicidad : periodicidad;

          updatedItem = {
            ...p,
            ...patch,
            periodicidad: latestPeriod,
            monto_periodico: latestMonto,
            limite_mensual: latestLimite,
            fecha_inicio: nextFechaInicio,
            historial: nextHistorial,
            overrides_mensuales: nextOverrides,
            flujo_6_meses: Array(6).fill(latestLimite),
          };
          return updatedItem;
        });

        const withBudget = { ...prev, presupuestos: nextPresupuestos };
        return updatedItem
          ? upsertBudgetMovementForMonth(withBudget, updatedItem, selectedMonth)
          : withBudget;
      });
    },
    [commitDb, selectedMonth]
  );

  const updateBudgetSixMonthCell = useCallback(
    (id, monthKeyOrIndex, value) => {
      const numeric = Math.max(0, Number(value) || 0);
      const isMonthKey = /^\d{4}-\d{2}$/.test(String(monthKeyOrIndex));
      const window = getSixMonthWindow(selectedMonth);
      const targetMonthKey = isMonthKey
        ? String(monthKeyOrIndex)
        : window[monthKeyOrIndex]?.monthKey || selectedMonth;
      const windowIdx = window.findIndex((w) => w.monthKey === targetMonthKey);

      commitDb((prev) => ({
        ...prev,
        presupuestos: prev.presupuestos.map((p) => {
          if (p.id !== id) return p;
          const nextOverrides = {
            ...(p.overrides_mensuales || {}),
            [targetMonthKey]: numeric,
          };
          const nextFlujo =
            Array.isArray(p.flujo_6_meses) && p.flujo_6_meses.length === 6
              ? [...p.flujo_6_meses]
              : Array(6).fill(Number(p.limite_mensual) || 0);
          if (windowIdx !== -1) {
            nextFlujo[windowIdx] = numeric;
          }
          return {
            ...p,
            overrides_mensuales: nextOverrides,
            flujo_6_meses: nextFlujo,
          };
        }),
      }));
    },
    [commitDb, selectedMonth]
  );

  const deleteBudgetItem = useCallback(
    (id) => {
      commitDb((prev) => ({
        ...prev,
        presupuestos: prev.presupuestos.filter((p) => p.id !== id),
        movimientos: prev.movimientos.filter(
          (m) => !(m.presupuesto_id === id && m.fecha && m.fecha.startsWith(selectedMonth))
        ),
      }));
    },
    [commitDb, selectedMonth]
  );

  const seedMovementsFromBudget = useCallback(
    (targetMonth = selectedMonth) => {
      let count = 0;
      commitDb((prev) => {
        let next = prev;
        prev.presupuestos.forEach((p) => {
          const eff = getEffectiveBudgetEntry(p, targetMonth);
          if ((p.tipo === 'ingreso' || p.tipo === 'gasto') && Number(eff.limite_mensual) > 0) {
            next = upsertBudgetMovementForMonth(next, p, targetMonth);
            count += 1;
          }
        });
        return next;
      });
      return count;
    },
    [commitDb, selectedMonth]
  );

  // ---------------------------------------------------------------------------
  // CRUD Créditos
  // ---------------------------------------------------------------------------
  const addCredit = useCallback(
    (credit) => {
      const newCredit = {
        id: generateId('cred'),
        titulo: String(credit.titulo || credit.title || 'Crédito').trim(),
        monto: Number(credit.monto ?? credit.amount) || 0,
        cuotas: parseInt(credit.cuotas ?? credit.installments, 10) || 1,
        tasa_interes: Number(credit.tasa_interes ?? credit.interestRate) || 0,
        tipo_interes: credit.tipo_interes || credit.interestType || 'monthly',
        fecha_inicio: normalizeISODate(credit.fecha_inicio || credit.startDate),
        cuenta_id: credit.cuenta_id || getMainAccountId(db.cuentas),
      };
      commitDb((prev) => {
        const next = { ...prev, creditos: [...prev.creditos, newCredit] };
        return withDueCreditInstallments(next).data;
      });
      return newCredit;
    },
    [commitDb, db.cuentas]
  );

  const deleteCredit = useCallback(
    (id) => {
      commitDb((prev) => ({
        ...prev,
        creditos: prev.creditos.filter((c) => c.id !== id),
      }));
    },
    [commitDb]
  );

  // ---------------------------------------------------------------------------
  // Importación / Exportación Excel (.xlsx) y Respaldo JSON (.json)
  // ---------------------------------------------------------------------------
  const importFromExcel = useCallback(
    async (file, options = {}) => {
      const buffer = await file.arrayBuffer();
      const { database, summary } = importExcelToDatabase(buffer, db, {
        targetMonth: selectedMonth,
        ...options,
      });
      const synced = withBudgetMovementsSynced(database, selectedMonth, false).data;
      commitDb(() => synced);
      if (userId && !currentUser?.isDemo) {
        StorageService.pushToCloud(userId, { force: false }).catch(() => {});
      }
      return summary;
    },
    [db, selectedMonth, commitDb, userId, currentUser]
  );

  const exportToExcel = useCallback(() => {
    exportDatabaseToExcel(db);
  }, [db]);

  const exportToJson = useCallback(() => {
    StorageService.exportDatabaseJson(db);
  }, [db]);

  const importFromJson = useCallback(
    async (file) => {
      const text = await file.text();
      const parsed = StorageService.parseDatabaseJson(text);
      commitDb(() => parsed);
      if (userId && !currentUser?.isDemo) {
        StorageService.pushToCloud(userId, { force: false }).catch(() => {});
      }
      return {
        sheetsDetected: ['finanzas_db.json'],
        cuentas: parsed.cuentas.length,
        presupuestos: parsed.presupuestos.length,
        movimientos: parsed.movimientos.length,
        generatedMovements: 0,
      };
    },
    [commitDb, userId, currentUser]
  );

  const syncNow = useCallback(async () => {
    if (!userId || currentUser?.isDemo) return;
    await StorageService.pushToCloud(userId, { force: false });
  }, [userId, currentUser]);

  const resolveConflictPull = useCallback(async () => {
    if (!userId || currentUser?.isDemo) return;
    const remote = await StorageService.pullFromCloud(userId);
    if (remote) {
      setDbState({ ownerId: userId, data: remote });
    }
  }, [userId, currentUser]);

  const resolveConflictPush = useCallback(async () => {
    if (!userId || currentUser?.isDemo) return;
    await StorageService.pushToCloud(userId, { force: true });
  }, [userId, currentUser]);

  const resetDemoData = useCallback(() => {
    if (!currentUser?.isDemo) return;
    const fresh = StorageService.resetDemoDatabase();
    setDbState({ ownerId: currentUser.id, data: fresh });
  }, [currentUser]);

  // ---------------------------------------------------------------------------
  // Cálculos dinámicos en memoria
  // ---------------------------------------------------------------------------
  const accountsWithBalances = useMemo(
    () => computeAccountBalances(db.cuentas, db.movimientos),
    [db.cuentas, db.movimientos]
  );

  const totalPatrimonio = useMemo(
    () => accountsWithBalances.reduce((sum, acc) => sum + acc.saldo_actual, 0),
    [accountsWithBalances]
  );

  const filteredMovimientos = useMemo(
    () => db.movimientos.filter((m) => m.fecha && m.fecha.startsWith(selectedMonth)),
    [db.movimientos, selectedMonth]
  );

  const monthlySummary = useMemo(
    () => computeMonthlySummary(db.movimientos, selectedMonth),
    [db.movimientos, selectedMonth]
  );

  const budgetSummary = useMemo(
    () => computeBudgetSummary(db.presupuestos, selectedMonth),
    [db.presupuestos, selectedMonth]
  );

  const budgetVsActual = useMemo(
    () => computeBudgetVsActual(db.presupuestos, filteredMovimientos, selectedMonth),
    [db.presupuestos, filteredMovimientos, selectedMonth]
  );

  const sixMonthWindow = useMemo(
    () => getSixMonthWindow(selectedMonth),
    [selectedMonth]
  );

  const sixMonthCashFlow = useMemo(
    () => computeSixMonthCashFlow(db.presupuestos, selectedMonth),
    [db.presupuestos, selectedMonth]
  );

  return (
    <FinanceContext.Provider
      value={{
        db,
        metadata: db.metadata,
        moneda: db.metadata.moneda || 'COP',
        cuentas: accountsWithBalances,
        totalPatrimonio,
        categorias: db.categorias,
        movimientos: db.movimientos,
        filteredMovimientos,
        presupuestos: db.presupuestos,
        creditos: db.creditos,
        monthlySummary,
        budgetSummary,
        budgetVsActual,
        sixMonthWindow,
        sixMonthCashFlow,
        selectedMonth,
        setSelectedMonth,
        loading: false,
        saveState,
        updateCurrency,
        addAccount,
        updateAccount,
        deleteAccount,
        addCategory,
        addMovement,
        deleteMovement,
        deleteMovementsForMonth,
        addBudgetItem,
        updateBudgetItem,
        updateBudgetSixMonthCell,
        deleteBudgetItem,
        seedMovementsFromBudget,
        addCredit,
        deleteCredit,
        importFromExcel,
        exportToExcel,
        importFromJson,
        exportToJson,
        resetDemoData,
        syncNow,
        resolveConflictPull,
        resolveConflictPush,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};
