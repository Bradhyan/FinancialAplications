/**
 * Motor de cálculos dinámicos en memoria a partir de finanzas_db.json.
 * Ningún saldo o total se guarda duplicado: todo se calcula desde los datos crudos,
 * respetando la fecha de inicio (`fecha_inicio`) y el historial de cambios de cada rubro.
 */

import {
  GRUPOS_GASTO,
  getCurrentMonthKey,
  getEffectiveBudgetEntry,
  getSixMonthWindow,
} from '../schema/financeSchema.js';

/**
 * Calcula el saldo actual de cada cuenta a partir de su saldo_inicial
 * y todos los movimientos (ingresos, gastos y transferencias).
 */
export const computeAccountBalances = (cuentas = [], movimientos = []) => {
  const deltaByAccount = {};
  cuentas.forEach((c) => {
    deltaByAccount[c.id] = 0;
  });

  movimientos.forEach((m) => {
    const monto = Number(m.monto) || 0;
    if (m.tipo === 'ingreso') {
      if (deltaByAccount[m.cuenta_id] !== undefined) {
        deltaByAccount[m.cuenta_id] += monto;
      }
    } else if (m.tipo === 'gasto') {
      if (deltaByAccount[m.cuenta_id] !== undefined) {
        deltaByAccount[m.cuenta_id] -= monto;
      }
    } else if (m.tipo === 'transferencia') {
      if (deltaByAccount[m.cuenta_id] !== undefined) {
        deltaByAccount[m.cuenta_id] -= monto;
      }
      if (m.cuenta_destino_id && deltaByAccount[m.cuenta_destino_id] !== undefined) {
        deltaByAccount[m.cuenta_destino_id] += monto;
      }
    }
  });

  return cuentas.map((c) => {
    const inicial = Number(c.saldo_inicial) || 0;
    const movimientoNeto = deltaByAccount[c.id] || 0;
    return {
      ...c,
      movimiento_neto: Number(movimientoNeto.toFixed(2)),
      saldo_actual: Number((inicial + movimientoNeto).toFixed(2)),
    };
  });
};

/**
 * Resumen mensual de movimientos reales (excluye transferencias internas del flujo neto).
 */
export const computeMonthlySummary = (movimientos = [], selectedMonth) => {
  const filtered = selectedMonth
    ? movimientos.filter((m) => m.fecha && m.fecha.startsWith(selectedMonth))
    : movimientos;

  return filtered.reduce(
    (acc, m) => {
      const monto = Number(m.monto) || 0;
      if (m.tipo === 'ingreso') {
        acc.ingresos += monto;
        acc.balance += monto;
      } else if (m.tipo === 'gasto') {
        acc.gastos += monto;
        acc.balance -= monto;
        const clasif = m.clasificacion || (m.categoria === 'Créditos/ Deudas' ? 'DEUDA' : 'NE');
        if (clasif === 'E') acc.esenciales += monto;
        else if (clasif === 'DEUDA') acc.deudas += monto;
        else acc.noEsenciales += monto;
      } else if (m.tipo === 'transferencia') {
        acc.transferencias += monto;
      }
      return acc;
    },
    {
      balance: 0,
      ingresos: 0,
      gastos: 0,
      transferencias: 0,
      esenciales: 0,
      noEsenciales: 0,
      deudas: 0,
    }
  );
};

/**
 * Calcula los totales del presupuesto vigentes para un mes específico (`targetMonth`).
 * Los rubros cuya `fecha_inicio` sea posterior a `targetMonth` aportan $0 (no afectan meses previos).
 */
export const computeBudgetSummary = (presupuestos = [], targetMonth = getCurrentMonthKey()) => {
  let ingresosMensual = 0;
  let gastosMensual = 0;
  let ahorroMensual = 0;
  let esencialesMensual = 0;
  let noEsencialesMensual = 0;
  let deudasMensual = 0;

  const porGrupo = {};
  GRUPOS_GASTO.forEach((g) => {
    porGrupo[g] = 0;
  });

  presupuestos.forEach((item) => {
    const effective = getEffectiveBudgetEntry(item, targetMonth);
    const mensual = Number(effective.limite_mensual) || 0;
    if (mensual <= 0) return;

    if (item.tipo === 'ingreso') {
      ingresosMensual += mensual;
    } else if (item.tipo === 'ahorro') {
      ahorroMensual += mensual;
    } else if (item.tipo === 'gasto') {
      gastosMensual += mensual;
      const grupo = item.grupo || 'Hogar';
      porGrupo[grupo] = (porGrupo[grupo] || 0) + mensual;

      if (grupo === 'Créditos/ Deudas' || item.clasificacion === 'DEUDA') {
        deudasMensual += mensual;
      } else if (item.clasificacion === 'E') {
        esencialesMensual += mensual;
      } else {
        noEsencialesMensual += mensual;
      }
    }
  });

  const flujoCajaLibreMensual = ingresosMensual - gastosMensual;
  const disponibleTrasAhorroMensual = ingresosMensual - ahorroMensual;

  return {
    ingresosMensual: Number(ingresosMensual.toFixed(2)),
    ingresosAnual: Number((ingresosMensual * 12).toFixed(2)),
    gastosMensual: Number(gastosMensual.toFixed(2)),
    gastosAnual: Number((gastosMensual * 12).toFixed(2)),
    ahorroMensual: Number(ahorroMensual.toFixed(2)),
    ahorroAnual: Number((ahorroMensual * 12).toFixed(2)),
    flujoCajaLibreMensual: Number(flujoCajaLibreMensual.toFixed(2)),
    flujoCajaLibreAnual: Number((flujoCajaLibreMensual * 12).toFixed(2)),
    disponibleTrasAhorroMensual: Number(disponibleTrasAhorroMensual.toFixed(2)),
    disponibleTrasAhorroAnual: Number((disponibleTrasAhorroMensual * 12).toFixed(2)),
    esencialesMensual: Number(esencialesMensual.toFixed(2)),
    esencialesAnual: Number((esencialesMensual * 12).toFixed(2)),
    noEsencialesMensual: Number(noEsencialesMensual.toFixed(2)),
    noEsencialesAnual: Number((noEsencialesMensual * 12).toFixed(2)),
    deudasMensual: Number(deudasMensual.toFixed(2)),
    deudasAnual: Number((deudasMensual * 12).toFixed(2)),
    porGrupoMensual: porGrupo,
    porGrupoAnual: Object.fromEntries(
      Object.entries(porGrupo).map(([k, v]) => [k, Number((v * 12).toFixed(2))])
    ),
  };
};

/**
 * Compara lo presupuestado vigente en `targetMonth` contra lo realmente ejecutado en ese mes.
 */
export const computeBudgetVsActual = (
  presupuestos = [],
  movimientosMes = [],
  targetMonth = getCurrentMonthKey()
) => {
  const budgetedByGroup = {};
  const actualByGroup = {};

  GRUPOS_GASTO.forEach((g) => {
    budgetedByGroup[g] = 0;
    actualByGroup[g] = 0;
  });

  presupuestos
    .filter((p) => p.tipo === 'gasto')
    .forEach((p) => {
      const effective = getEffectiveBudgetEntry(p, targetMonth);
      const g = p.grupo || 'Hogar';
      budgetedByGroup[g] = (budgetedByGroup[g] || 0) + (Number(effective.limite_mensual) || 0);
    });

  movimientosMes
    .filter((m) => m.tipo === 'gasto')
    .forEach((m) => {
      const g = m.categoria || 'Hogar';
      actualByGroup[g] = (actualByGroup[g] || 0) + (Number(m.monto) || 0);
    });

  const allGroups = Array.from(
    new Set([...Object.keys(budgetedByGroup), ...Object.keys(actualByGroup)])
  );

  return allGroups.map((grupo) => {
    const presupuestado = Number((budgetedByGroup[grupo] || 0).toFixed(2));
    const ejecutado = Number((actualByGroup[grupo] || 0).toFixed(2));
    const porcentaje =
      presupuestado > 0 ? Math.round((ejecutado / presupuestado) * 100) : ejecutado > 0 ? 100 : 0;
    return {
      grupo,
      presupuestado,
      ejecutado,
      diferencia: Number((presupuestado - ejecutado).toFixed(2)),
      porcentaje,
      excedido: presupuestado > 0 && ejecutado > presupuestado,
    };
  });
};

/**
 * Valor proyectado de un ítem para un mes específico dentro de la ventana de 6 meses.
 */
export const getProjectedItemAmount = (item, monthKey, windowIndex = 0, windowStartMonth = getCurrentMonthKey()) => {
  // 1. Override explícito guardado por clave de mes ('YYYY-MM')
  if (
    item?.overrides_mensuales &&
    Object.prototype.hasOwnProperty.call(item.overrides_mensuales, monthKey)
  ) {
    return Math.max(0, Number(item.overrides_mensuales[monthKey]) || 0);
  }

  // 2. Respetar fecha_inicio: meses anteriores al ingreso inicial siempre son 0
  if (!item?.fecha_inicio || monthKey < item.fecha_inicio) {
    return 0;
  }

  // 3. Compatibilidad con valores custom importados de Hoja 2 de Excel (`flujo_6_meses`)
  if (
    windowStartMonth === item.fecha_inicio &&
    Array.isArray(item.flujo_6_meses) &&
    item.flujo_6_meses.length === 6 &&
    Math.abs(Number(item.flujo_6_meses[windowIndex]) - Number(item.limite_mensual)) > 0.02
  ) {
    return Math.max(0, Number(item.flujo_6_meses[windowIndex]) || 0);
  }

  // 4. Valor vigente según historial de modificaciones (`desde <= monthKey`)
  return getEffectiveBudgetEntry(item, monthKey).limite_mensual;
};

/**
 * Proyección de Flujo de Caja a 6 meses con nombres reales de mes (ej. "Dic 2026", "Ene 2027"...).
 */
export const computeSixMonthCashFlow = (presupuestos = [], startMonth = getCurrentMonthKey()) => {
  const window = getSixMonthWindow(startMonth);

  const months = window.map((w) => ({
    mesIndex: w.index,
    monthKey: w.monthKey,
    label: w.label,
    ingresos: 0,
    gastos: 0,
    ahorro: 0,
    flujoCaja: 0,
  }));

  presupuestos.forEach((item) => {
    window.forEach((w) => {
      const amount = getProjectedItemAmount(item, w.monthKey, w.index, startMonth);
      if (item.tipo === 'ingreso') months[w.index].ingresos += amount;
      else if (item.tipo === 'gasto') months[w.index].gastos += amount;
      else if (item.tipo === 'ahorro') months[w.index].ahorro += amount;
    });
  });

  return months.map((m) => ({
    ...m,
    ingresos: Number(m.ingresos.toFixed(2)),
    gastos: Number(m.gastos.toFixed(2)),
    ahorro: Number(m.ahorro.toFixed(2)),
    flujoCaja: Number((m.ingresos - m.gastos).toFixed(2)),
  }));
};
