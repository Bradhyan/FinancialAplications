/**
 * Motor de cálculos dinámicos en memoria a partir de finanzas_db.json.
 * Ningún saldo o total se guarda duplicado: todo se calcula desde los datos crudos.
 */

import { GRUPOS_GASTO } from '../schema/financeSchema.js';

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
 * Calcula los totales del presupuesto mensual y anual (espejo exacto de la Hoja 1 de Excel).
 */
export const computeBudgetSummary = (presupuestos = []) => {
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
    const mensual = Number(item.limite_mensual) || 0;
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
 * Compara lo presupuestado por grupo de gasto contra lo realmente ejecutado en el mes.
 */
export const computeBudgetVsActual = (presupuestos = [], movimientosMes = []) => {
  const budgetedByGroup = {};
  const actualByGroup = {};

  GRUPOS_GASTO.forEach((g) => {
    budgetedByGroup[g] = 0;
    actualByGroup[g] = 0;
  });

  presupuestos
    .filter((p) => p.tipo === 'gasto')
    .forEach((p) => {
      const g = p.grupo || 'Hogar';
      budgetedByGroup[g] = (budgetedByGroup[g] || 0) + (Number(p.limite_mensual) || 0);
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
    const porcentaje = presupuestado > 0 ? Math.round((ejecutado / presupuestado) * 100) : ejecutado > 0 ? 100 : 0;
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
 * Proyección de Flujo de Caja a 6 meses (espejo de la Hoja 2 de Excel).
 */
export const computeSixMonthCashFlow = (presupuestos = []) => {
  const months = Array.from({ length: 6 }, (_, idx) => ({
    mesIndex: idx,
    label: `Mes ${idx + 1}`,
    ingresos: 0,
    gastos: 0,
    ahorro: 0,
    flujoCaja: 0,
  }));

  presupuestos.forEach((item) => {
    const series =
      Array.isArray(item.flujo_6_meses) && item.flujo_6_meses.length === 6
        ? item.flujo_6_meses
        : Array(6).fill(Number(item.limite_mensual) || 0);

    series.forEach((val, idx) => {
      const amount = Number(val) || 0;
      if (item.tipo === 'ingreso') months[idx].ingresos += amount;
      else if (item.tipo === 'gasto') months[idx].gastos += amount;
      else if (item.tipo === 'ahorro') months[idx].ahorro += amount;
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
