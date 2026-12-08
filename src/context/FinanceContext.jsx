/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from './AuthContext';
import StorageService from '../services/StorageService';
import {
  createDefaultDatabase,
  generateId,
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
            cuenta_id: credit.cuenta_id || rawDb.cuentas[0]?.id,
            cuenta_destino_id: null,
            monto: Number(inst.installmentAmount.toFixed(2)),
            descripcion: `Cuota ${inst.installmentNumber}/${credit.cuotas}: ${credit.titulo}`,
            credito_id: credit.id,
            cuota_numero: inst.installmentNumber,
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

const loadUserDb = (userId) => {
  if (!userId) return createDefaultDatabase();
  const raw = StorageService.readUserDatabase(userId);
  const { data, changed } = withDueCreditInstallments(raw);
  return changed ? StorageService.writeUserDatabase(userId, data) : data;
};

export const FinanceProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id || null;

  const [dbState, setDbState] = useState(() => ({
    ownerId: userId,
    data: loadUserDb(userId),
  }));
  const [saveState, setSaveState] = useState(() => StorageService.getSaveState());
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().substring(0, 7));

  useEffect(() => {
    return StorageService.subscribeSaveState(setSaveState);
  }, []);

  // Derivar la base de datos activa del usuario autenticado (sin cascading effects)
  const db = useMemo(() => {
    if (dbState.ownerId === userId) {
      return dbState.data;
    }
    return loadUserDb(userId);
  }, [dbState, userId]);

  // Mutación inmediata (0 ms) persistida bajo el userId activo en localStorage
  const commitDb = useCallback(
    (updater) => {
      if (!userId) return;
      setDbState((prev) => {
        const current = prev.ownerId === userId ? prev.data : loadUserDb(userId);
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
        cuenta_id: mov.cuenta_id || db.cuentas[0]?.id,
        cuenta_destino_id: tipo === 'transferencia' ? mov.cuenta_destino_id || null : null,
        monto: Math.abs(Number(mov.monto) || 0),
        descripcion: String(mov.descripcion || '').trim(),
        credito_id: mov.credito_id || null,
        cuota_numero: mov.cuota_numero ?? null,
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
      commitDb((prev) => ({
        ...prev,
        movimientos: prev.movimientos.filter((m) => m.id !== id),
      }));
    },
    [commitDb]
  );

  // ---------------------------------------------------------------------------
  // CRUD Presupuestos (Hoja 1 + Hoja 2 del Excel)
  // ---------------------------------------------------------------------------
  const addBudgetItem = useCallback(
    (item) => {
      const periodicidad = normalizePeriodicidad(item.periodicidad);
      const montoPeriodico = Math.abs(Number(item.monto_periodico) || 0);
      const limiteMensual = toMonthlyAmount(montoPeriodico, periodicidad);
      const tipo = ['ingreso', 'gasto', 'ahorro'].includes(item.tipo) ? item.tipo : 'gasto';
      const grupo =
        tipo === 'ingreso' ? 'Ingresos' : tipo === 'ahorro' ? 'Ahorro' : item.grupo || 'Hogar';

      const newBudget = {
        id: generateId('pres'),
        tipo,
        grupo,
        categoria: String(item.categoria || 'Otro').trim(),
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
        flujo_6_meses: Array(6).fill(limiteMensual),
      };

      commitDb((prev) => ({
        ...prev,
        presupuestos: [...prev.presupuestos, newBudget],
      }));
      return newBudget;
    },
    [commitDb]
  );

  const updateBudgetItem = useCallback(
    (id, patch) => {
      commitDb((prev) => ({
        ...prev,
        presupuestos: prev.presupuestos.map((p) => {
          if (p.id !== id) return p;
          const periodicidad = patch.periodicidad
            ? normalizePeriodicidad(patch.periodicidad)
            : p.periodicidad;
          const montoPeriodico =
            patch.monto_periodico !== undefined
              ? Math.max(0, Number(patch.monto_periodico) || 0)
              : p.monto_periodico;
          const nextLimiteMensual = toMonthlyAmount(montoPeriodico, periodicidad);

          const wasUniform =
            Array.isArray(p.flujo_6_meses) &&
            p.flujo_6_meses.every((v) => Math.abs(Number(v) - Number(p.limite_mensual)) < 0.02);

          const nextFlujo =
            patch.flujo_6_meses ||
            (wasUniform ? Array(6).fill(nextLimiteMensual) : p.flujo_6_meses);

          return {
            ...p,
            ...patch,
            periodicidad,
            monto_periodico: montoPeriodico,
            limite_mensual: nextLimiteMensual,
            flujo_6_meses: nextFlujo,
          };
        }),
      }));
    },
    [commitDb]
  );

  const updateBudgetSixMonthCell = useCallback(
    (id, monthIndex, value) => {
      const numeric = Math.max(0, Number(value) || 0);
      commitDb((prev) => ({
        ...prev,
        presupuestos: prev.presupuestos.map((p) => {
          if (p.id !== id) return p;
          const nextFlujo =
            Array.isArray(p.flujo_6_meses) && p.flujo_6_meses.length === 6
              ? [...p.flujo_6_meses]
              : Array(6).fill(Number(p.limite_mensual) || 0);
          nextFlujo[monthIndex] = numeric;
          return { ...p, flujo_6_meses: nextFlujo };
        }),
      }));
    },
    [commitDb]
  );

  const deleteBudgetItem = useCallback(
    (id) => {
      commitDb((prev) => ({
        ...prev,
        presupuestos: prev.presupuestos.filter((p) => p.id !== id),
      }));
    },
    [commitDb]
  );

  const seedMovementsFromBudget = useCallback(
    (targetMonth = selectedMonth) => {
      const fecha = `${targetMonth}-01`;
      const defaultAccountId = db.cuentas[0]?.id;
      const generated = [];

      db.presupuestos.forEach((p) => {
        if ((p.tipo === 'ingreso' || p.tipo === 'gasto') && p.limite_mensual > 0) {
          generated.push({
            id: generateId('mov'),
            fecha,
            tipo: p.tipo,
            categoria: p.tipo === 'ingreso' ? p.categoria : p.grupo,
            subcategoria: p.tipo === 'gasto' ? p.categoria : null,
            clasificacion: p.clasificacion,
            cuenta_id: defaultAccountId,
            cuenta_destino_id: null,
            monto: Number(p.limite_mensual),
            descripcion: `${p.categoria} (desde presupuesto ${p.periodicidad})`,
            credito_id: null,
            cuota_numero: null,
          });
        }
      });

      if (generated.length > 0) {
        commitDb((prev) => ({
          ...prev,
          movimientos: [...generated, ...prev.movimientos].sort((a, b) =>
            b.fecha.localeCompare(a.fecha)
          ),
        }));
      }
      return generated.length;
    },
    [commitDb, db.cuentas, db.presupuestos, selectedMonth]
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
        cuenta_id: credit.cuenta_id || db.cuentas[0]?.id,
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
      commitDb(() => database);
      return summary;
    },
    [db, selectedMonth, commitDb]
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
      return {
        sheetsDetected: ['finanzas_db.json'],
        cuentas: parsed.cuentas.length,
        presupuestos: parsed.presupuestos.length,
        movimientos: parsed.movimientos.length,
        generatedMovements: 0,
      };
    },
    [commitDb]
  );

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
    () => computeBudgetSummary(db.presupuestos),
    [db.presupuestos]
  );

  const budgetVsActual = useMemo(
    () => computeBudgetVsActual(db.presupuestos, filteredMovimientos),
    [db.presupuestos, filteredMovimientos]
  );

  const sixMonthCashFlow = useMemo(
    () => computeSixMonthCashFlow(db.presupuestos),
    [db.presupuestos]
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
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};
