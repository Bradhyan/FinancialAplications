/**
 * Utilidades de importación y exportación Excel (.xlsx) con SheetJS (xlsx).
 *
 * Soporta bidireccionalmente:
 * 1. La plantilla original del usuario:
 *    - Hoja "Presupuesto Mensual y Anual" (Ingresos, Ahorro, Gastos por grupo + E/NE + Periodicidad)
 *    - Hoja "Flujo de caja (6 meses)"
 * 2. El libro completo exportado por esta aplicación:
 *    - Presupuesto Mensual y Anual
 *    - Flujo de caja (6 meses)
 *    - Movimientos
 *    - Cuentas
 *    - Presupuestos
 *    - Listas
 */

import * as XLSX from 'xlsx';
import {
  DB_SCHEMA_VERSION,
  GRUPOS_GASTO,
  PERIODICIDADES,
  createDefaultDatabase,
  generateId,
  normalizeDatabase,
  normalizeISODate,
  normalizePeriodicidad,
  toAnnualAmount,
  toMonthlyAmount,
} from '../schema/financeSchema.js';
import {
  computeAccountBalances,
  computeBudgetSummary,
  computeSixMonthCashFlow,
} from './financeCalculations.js';

// -----------------------------------------------------------------------------
// Helpers internos de parsing
// -----------------------------------------------------------------------------
const cleanStr = (val) => (val === null || val === undefined ? '' : String(val).trim());

const toNumber = (val) => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined || val === '') return 0;
  const str = String(val).trim();
  // Maneja formatos como "$ 2,000.50" o "2000"
  const normalized = str.replace(/[^\d.,-]/g, '');
  if (!normalized) return 0;
  // Si tiene comas y puntos, asumimos el último separador como decimal
  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');
  let parsedStr = normalized;
  if (lastComma > lastDot && lastComma !== -1) {
    parsedStr = normalized.replace(/\./g, '').replace(',', '.');
  } else {
    parsedStr = normalized.replace(/,/g, '');
  }
  const num = parseFloat(parsedStr);
  return Number.isFinite(num) ? num : 0;
};

const normalizeKey = (str) =>
  cleanStr(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

const findSheetByName = (workbook, candidates) => {
  for (const name of workbook.SheetNames) {
    const norm = normalizeKey(name);
    if (candidates.some((c) => norm.includes(normalizeKey(c)))) {
      return workbook.Sheets[name];
    }
  }
  return null;
};

const parseExcelDateValue = (val) => {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().split('T')[0];
  }
  if (typeof val === 'number' && val > 20000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed) {
      const yyyy = String(parsed.y).padStart(4, '0');
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return normalizeISODate(val);
};

// -----------------------------------------------------------------------------
// Parser de la Hoja 1: "Presupuesto Mensual y Anual"
// -----------------------------------------------------------------------------
const parsePresupuestoTemplateSheet = (sheet) => {
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const ingresos = [];
  const ahorros = [];
  const gastos = [];

  // 1. Localizar cabecera de Ingresos ("¿Cuáles son tus fuentes de ingreso?")
  let incomeHeaderPos = null;
  let savingsHeaderPos = null;
  const expenseHeaderPositions = [];

  rows.forEach((row, rIdx) => {
    row.forEach((cell, cIdx) => {
      const txt = normalizeKey(cell);
      if (txt.includes('fuentes de ingreso')) {
        incomeHeaderPos = { r: rIdx, c: cIdx };
      } else if (txt.includes('cuanto quisieras ahorrar')) {
        savingsHeaderPos = { r: rIdx, c: cIdx };
      } else if (txt.includes('cuales son tus gastos')) {
        expenseHeaderPositions.push({ r: rIdx, c: cIdx });
      }
    });
  });

  // Extraer Ingresos
  if (incomeHeaderPos) {
    const { r: headerRow, c: baseCol } = incomeHeaderPos;
    const headerSlice = rows[headerRow] || [];
    let colPeriod = baseCol + 2;
    let colMonto = baseCol + 3;
    let colMensual = baseCol + 4;

    for (let offset = 1; offset <= 6; offset++) {
      const h = normalizeKey(headerSlice[baseCol + offset]);
      if (h.includes('cada cuanto')) colPeriod = baseCol + offset;
      else if (h === 'monto') colMonto = baseCol + offset;
      else if (h === 'mensual') colMensual = baseCol + offset;
    }

    for (let r = headerRow + 1; r < rows.length; r++) {
      const label = cleanStr(rows[r]?.[baseCol]);
      const normLabel = normalizeKey(label);
      if (!label) break;
      if (normLabel === 'total' || normLabel.startsWith('total ')) break;

      const periodicidad = normalizePeriodicidad(rows[r]?.[colPeriod]);
      const montoPeriodico = toNumber(rows[r]?.[colMonto]);
      const rawMensual = toNumber(rows[r]?.[colMensual]);
      const limiteMensual =
        rawMensual > 0 || montoPeriodico === 0
          ? Number((rawMensual || toMonthlyAmount(montoPeriodico, periodicidad)).toFixed(2))
          : toMonthlyAmount(montoPeriodico, periodicidad);

      ingresos.push({
        id: `pres-ing-${normalizeKey(label).replace(/[^a-z0-9]+/g, '-')}`,
        tipo: 'ingreso',
        grupo: 'Ingresos',
        categoria: label,
        clasificacion: null,
        periodicidad,
        monto_periodico: montoPeriodico,
        limite_mensual: limiteMensual,
        periodo: 'mensual',
        flujo_6_meses: Array(6).fill(limiteMensual),
      });
    }
  }

  // Extraer Ahorro
  if (savingsHeaderPos) {
    const { r: headerRow, c: baseCol } = savingsHeaderPos;
    const headerSlice = rows[headerRow] || [];
    let colPeriod = baseCol + 2;
    let colMonto = baseCol + 3;
    let colMensual = baseCol + 4;

    for (let offset = 1; offset <= 6; offset++) {
      const h = normalizeKey(headerSlice[baseCol + offset]);
      if (h.includes('cada cuanto')) colPeriod = baseCol + offset;
      else if (h === 'monto') colMonto = baseCol + offset;
      else if (h === 'mensual') colMensual = baseCol + offset;
    }

    for (let r = headerRow + 1; r < rows.length; r++) {
      const label = cleanStr(rows[r]?.[baseCol]);
      const normLabel = normalizeKey(label);
      if (!label || normLabel === 'total' || normLabel.startsWith('total ')) break;

      const periodicidad = normalizePeriodicidad(rows[r]?.[colPeriod]);
      const montoPeriodico = toNumber(rows[r]?.[colMonto]);
      const rawMensual = toNumber(rows[r]?.[colMensual]);
      const limiteMensual =
        rawMensual > 0 || montoPeriodico === 0
          ? Number((rawMensual || toMonthlyAmount(montoPeriodico, periodicidad)).toFixed(2))
          : toMonthlyAmount(montoPeriodico, periodicidad);

      ahorros.push({
        id: `pres-ahorro-${normalizeKey(label).replace(/[^a-z0-9]+/g, '-')}`,
        tipo: 'ahorro',
        grupo: 'Ahorro',
        categoria: label,
        clasificacion: null,
        periodicidad,
        monto_periodico: montoPeriodico,
        limite_mensual: limiteMensual,
        periodo: 'mensual',
        flujo_6_meses: Array(6).fill(limiteMensual),
      });
    }
  }

  // Extraer bloques de Gastos (columna central y columna derecha)
  expenseHeaderPositions.forEach(({ r: headerRow, c: baseCol }) => {
    const headerSlice = rows[headerRow] || [];
    let colClasif = baseCol + 2;
    let colPeriod = baseCol + 3;
    let colMonto = baseCol + 4;
    let colMensual = baseCol + 5;

    for (let offset = 1; offset <= 7; offset++) {
      const h = normalizeKey(headerSlice[baseCol + offset]);
      if (h === 'e/ne' || h.includes('e/ne')) colClasif = baseCol + offset;
      else if (h.includes('cada cuanto')) colPeriod = baseCol + offset;
      else if (h === 'monto') colMonto = baseCol + offset;
      else if (h === 'mensual') colMensual = baseCol + offset;
    }

    let currentGroup = 'Hogar';
    for (let r = headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const label = cleanStr(row[baseCol]);
      const normLabel = normalizeKey(label);

      if (!label) continue;
      if (normLabel === 'total general' || normLabel.includes('tu presupuesto')) break;
      if (normLabel === 'total') continue;

      const rawPeriod = cleanStr(row[colPeriod]);
      const rawClasif = cleanStr(row[colClasif]).toUpperCase();
      const hasMontoCell = row[colMonto] !== '' && row[colMonto] !== null && row[colMonto] !== undefined;

      // Detectar si es encabezado de grupo (ej: Hogar, Comida, Transporte, Créditos/ Deudas, Entretenimiento, Familia)
      const isKnownGroup = GRUPOS_GASTO.some((g) => normalizeKey(g) === normLabel);
      const isGroupRow = (isKnownGroup && !rawPeriod) || (!rawPeriod && !hasMontoCell && !rawClasif);

      if (isGroupRow) {
        const matchedGroup = GRUPOS_GASTO.find((g) => normalizeKey(g) === normLabel);
        currentGroup = matchedGroup || label;
        continue;
      }

      const periodicidad = normalizePeriodicidad(rawPeriod);
      const montoPeriodico = toNumber(row[colMonto]);
      const rawMensual = toNumber(row[colMensual]);
      const limiteMensual =
        rawMensual > 0 || montoPeriodico === 0
          ? Number((rawMensual || toMonthlyAmount(montoPeriodico, periodicidad)).toFixed(2))
          : toMonthlyAmount(montoPeriodico, periodicidad);

      const isDeuda = normalizeKey(currentGroup).includes('credito') || normalizeKey(currentGroup).includes('deuda');
      const clasificacion = isDeuda
        ? 'DEUDA'
        : rawClasif === 'E'
          ? 'E'
          : rawClasif === 'NE'
            ? 'NE'
            : 'NE';

      gastos.push({
        id: `pres-gas-${normalizeKey(currentGroup).replace(/[^a-z0-9]+/g, '-')}-${normalizeKey(label).replace(/[^a-z0-9]+/g, '-')}`,
        tipo: 'gasto',
        grupo: currentGroup,
        categoria: label,
        clasificacion,
        periodicidad,
        monto_periodico: montoPeriodico,
        limite_mensual: limiteMensual,
        periodo: 'mensual',
        flujo_6_meses: Array(6).fill(limiteMensual),
      });
    }
  });

  return { ingresos, ahorros, gastos };
};

// -----------------------------------------------------------------------------
// Parser de la Hoja 2: "Flujo de caja (6 meses)"
// -----------------------------------------------------------------------------
const applySixMonthSheetToPresupuestos = (sheet, presupuestos) => {
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  // Buscar la fila con "Mes 1", "Mes 2", ..., "Mes 6"
  let headerRowIdx = -1;
  let labelCol = 1;
  let monthCols = [];

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const foundCols = [];
    let ingCol = -1;
    row.forEach((cell, cIdx) => {
      const norm = normalizeKey(cell);
      if (norm === 'ingresos' && ingCol === -1) ingCol = cIdx;
      const mMatch = norm.match(/^mes\s*([1-6])$/);
      if (mMatch) {
        foundCols[parseInt(mMatch[1], 10) - 1] = cIdx;
      }
    });
    if (foundCols.filter((c) => c !== undefined).length === 6) {
      headerRowIdx = r;
      if (ingCol !== -1) labelCol = ingCol;
      monthCols = foundCols;
      break;
    }
  }

  if (headerRowIdx === -1) return presupuestos;

  let section = 'ingreso';
  let currentGroup = 'Ingresos';

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const label = cleanStr(row[labelCol]);
    const norm = normalizeKey(label);
    if (!label) continue;
    if (norm === 'gastos') {
      section = 'gasto';
      continue;
    }
    if (
      norm === 'total' ||
      norm.startsWith('total ') ||
      norm.includes('flujo de caja') ||
      norm === 'ingresos'
    ) {
      continue;
    }

    const matchedGroup = GRUPOS_GASTO.find((g) => normalizeKey(g) === norm);
    const allMonthCellsEmpty = monthCols.every(
      (c) => row[c] === '' || row[c] === null || row[c] === undefined
    );

    if (section === 'gasto' && matchedGroup && allMonthCellsEmpty) {
      currentGroup = matchedGroup;
      continue;
    }

    const values = monthCols.map((c) => Number(toNumber(row[c]).toFixed(2)));
    const target = presupuestos.find((p) => {
      if (section === 'ingreso') {
        return p.tipo === 'ingreso' && normalizeKey(p.categoria) === norm;
      }
      return (
        p.tipo === 'gasto' &&
        normalizeKey(p.grupo) === normalizeKey(currentGroup) &&
        normalizeKey(p.categoria) === norm
      );
    });

    if (target) {
      target.flujo_6_meses = values;
    }
  }

  return presupuestos;
};

// -----------------------------------------------------------------------------
// API PÚBLICA: Importar .xlsx -> finanzas_db.json
// -----------------------------------------------------------------------------
export const importExcelToDatabase = (
  arrayBuffer,
  currentDb = null,
  { generateMonthlyMovements = false, targetMonth = new Date().toISOString().substring(0, 7) } = {}
) => {
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const baseDb = normalizeDatabase(currentDb || createDefaultDatabase());

  let importedAccounts = [];
  let importedMovements = [];
  let importedPresupuestos = [];
  let importedMoneda = baseDb.metadata.moneda;

  // 1. Metadata en hoja "Listas" (si proviene de una exportación previa de la app)
  const listasSheet = findSheetByName(workbook, ['Listas', 'Metadata']);
  if (listasSheet) {
    const rows = XLSX.utils.sheet_to_json(listasSheet, { header: 1, defval: '' });
    rows.forEach((row) => {
      for (let i = 0; i < row.length - 1; i++) {
        if (normalizeKey(row[i]) === 'moneda' && cleanStr(row[i + 1])) {
          importedMoneda = cleanStr(row[i + 1]).toUpperCase();
        }
      }
    });
  }

  // 2. Cuentas (si el archivo tiene hoja "Cuentas")
  const cuentasSheet = findSheetByName(workbook, ['Cuentas']);
  if (cuentasSheet) {
    const rows = XLSX.utils.sheet_to_json(cuentasSheet, { defval: '' });
    importedAccounts = rows
      .filter((r) => cleanStr(r.Nombre || r.nombre))
      .map((r) => ({
        id: cleanStr(r.ID || r.id) || generateId('cta'),
        nombre: cleanStr(r.Nombre || r.nombre),
        tipo: cleanStr(r.Tipo || r.tipo).toLowerCase() || 'banco',
        saldo_inicial: toNumber(r['Saldo Inicial'] ?? r.saldo_inicial ?? 0),
      }));
  }

  const finalAccounts = importedAccounts.length > 0 ? importedAccounts : baseDb.cuentas;
  const accountByName = new Map(
    finalAccounts.map((a) => [normalizeKey(a.nombre), a.id])
  );
  const defaultAccountId = finalAccounts[0].id;

  // 3. Presupuestos: priorizar hoja tabular "Presupuestos" si existe, o parsear la plantilla "Presupuesto Mensual y Anual"
  const tabularBudgetSheet = workbook.Sheets['Presupuestos'];
  const templateBudgetSheet = findSheetByName(workbook, ['Presupuesto Mensual y Anual', 'Presupuesto']);
  const cashFlowSheet = findSheetByName(workbook, ['Flujo de caja']);

  if (tabularBudgetSheet) {
    const rows = XLSX.utils.sheet_to_json(tabularBudgetSheet, { defval: '' });
    importedPresupuestos = rows
      .filter((r) => cleanStr(r['Categoría'] || r.Categoria || r.categoria))
      .map((r) => {
        const tipoRaw = normalizeKey(r.Tipo || r.tipo);
        const tipo = tipoRaw === 'ingreso' ? 'ingreso' : tipoRaw === 'ahorro' ? 'ahorro' : 'gasto';
        const periodicidad = normalizePeriodicidad(r.Periodicidad || r.periodicidad);
        const montoPeriodico = toNumber(r['Monto Periódico'] ?? r.monto_periodico ?? r['Límite Mensual'] ?? 0);
        const limiteMensual = toNumber(
          r['Límite Mensual'] ?? r.limite_mensual ?? toMonthlyAmount(montoPeriodico, periodicidad)
        );
        const flujo = [1, 2, 3, 4, 5, 6].map((n) => {
          const val = r[`Mes ${n}`];
          return val !== undefined && val !== '' ? toNumber(val) : limiteMensual;
        });

        return {
          id: cleanStr(r.ID || r.id) || generateId('pres'),
          tipo,
          grupo: cleanStr(r.Grupo || r.grupo) || (tipo === 'ingreso' ? 'Ingresos' : tipo === 'ahorro' ? 'Ahorro' : 'Hogar'),
          categoria: cleanStr(r['Categoría'] || r.Categoria || r.categoria),
          clasificacion: cleanStr(r['Clasificación'] || r.Clasificacion || r.clasificacion).toUpperCase() || null,
          periodicidad,
          monto_periodico: montoPeriodico,
          limite_mensual: limiteMensual,
          periodo: cleanStr(r.Periodo || r.periodo) || 'mensual',
          flujo_6_meses: flujo,
        };
      });
  } else if (templateBudgetSheet) {
    const parsed = parsePresupuestoTemplateSheet(templateBudgetSheet);
    importedPresupuestos = [...parsed.ingresos, ...parsed.ahorros, ...parsed.gastos];
    if (cashFlowSheet && importedPresupuestos.length > 0) {
      applySixMonthSheetToPresupuestos(cashFlowSheet, importedPresupuestos);
    }
  }

  // 4. Movimientos (si el archivo tiene hoja "Movimientos" o "Transacciones")
  const movSheet = findSheetByName(workbook, ['Movimientos', 'Transacciones']);
  if (movSheet) {
    const rows = XLSX.utils.sheet_to_json(movSheet, { defval: '' });
    importedMovements = rows
      .filter((r) => toNumber(r.Monto ?? r['Monto ($)'] ?? r.monto) > 0)
      .map((r) => {
        const tipoNorm = normalizeKey(r.Tipo || r.tipo);
        const tipo =
          tipoNorm.includes('ingres') || tipoNorm === 'income'
            ? 'ingreso'
            : tipoNorm.includes('transfer')
              ? 'transferencia'
              : 'gasto';
        const cuentaRef = cleanStr(r.Cuenta || r.cuenta_id || r.cuenta);
        const cuentaId =
          finalAccounts.find((a) => a.id === cuentaRef)?.id ||
          accountByName.get(normalizeKey(cuentaRef)) ||
          defaultAccountId;
        const destinoRef = cleanStr(r['Cuenta Destino'] || r.cuenta_destino_id);
        const cuentaDestinoId =
          tipo === 'transferencia'
            ? finalAccounts.find((a) => a.id === destinoRef)?.id ||
              accountByName.get(normalizeKey(destinoRef)) ||
              null
            : null;

        return {
          id: cleanStr(r.ID || r.id) || generateId('mov'),
          fecha: parseExcelDateValue(r.Fecha || r.fecha || r.Date),
          tipo,
          categoria: cleanStr(r['Categoría'] || r.Categoria || r.categoria || (tipo === 'ingreso' ? 'Otros' : 'Hogar')),
          subcategoria: cleanStr(r['Subcategoría'] || r.Subcategoria || r.subcategoria) || null,
          clasificacion: cleanStr(r['Clasificación'] || r.Clasificacion || r.clasificacion).toUpperCase() || null,
          cuenta_id: cuentaId,
          cuenta_destino_id: cuentaDestinoId,
          monto: Math.abs(toNumber(r.Monto ?? r['Monto ($)'] ?? r.monto)),
          descripcion: cleanStr(r['Descripción'] || r.Descripcion || r.descripcion || r['Título'] || r.Titulo || ''),
        };
      });
  }

  // 5. Opción: generar movimientos del mes a partir de los presupuestos importados
  let generatedMovementsCount = 0;
  if (generateMonthlyMovements && importedPresupuestos.length > 0 && importedMovements.length === 0) {
    const fechaBase = `${targetMonth}-01`;
    importedPresupuestos.forEach((p) => {
      if ((p.tipo === 'ingreso' || p.tipo === 'gasto') && p.limite_mensual > 0) {
        importedMovements.push({
          id: generateId('mov'),
          fecha: fechaBase,
          tipo: p.tipo,
          categoria: p.tipo === 'ingreso' ? p.categoria : p.grupo,
          subcategoria: p.tipo === 'gasto' ? p.categoria : null,
          clasificacion: p.clasificacion,
          cuenta_id: defaultAccountId,
          cuenta_destino_id: null,
          monto: Number(p.limite_mensual),
          descripcion: `${p.categoria} (${p.periodicidad} — importado de Excel)`,
        });
        generatedMovementsCount += 1;
      }
    });
  }

  // 6. Construir categorías actualizadas a partir del presupuesto importado
  const categoriasIngresos = new Set(baseDb.categorias.ingresos);
  const categoriasGastosMap = new Map(
    baseDb.categorias.gastos.map((c) => [`${normalizeKey(c.grupo)}::${normalizeKey(c.nombre)}`, c])
  );

  importedPresupuestos.forEach((p) => {
    if (p.tipo === 'ingreso') {
      categoriasIngresos.add(p.categoria);
    } else if (p.tipo === 'gasto') {
      const key = `${normalizeKey(p.grupo)}::${normalizeKey(p.categoria)}`;
      if (!categoriasGastosMap.has(key)) {
        categoriasGastosMap.set(key, {
          id: generateId('cat'),
          grupo: p.grupo,
          nombre: p.categoria,
          clasificacion: p.clasificacion || 'NE',
        });
      } else {
        const existing = categoriasGastosMap.get(key);
        categoriasGastosMap.set(key, {
          ...existing,
          clasificacion: p.clasificacion || existing.clasificacion,
        });
      }
    }
  });

  const mergedDatabase = normalizeDatabase({
    metadata: {
      version: DB_SCHEMA_VERSION,
      ultima_sincronizacion: baseDb.metadata.ultima_sincronizacion,
      moneda: importedMoneda,
    },
    cuentas: finalAccounts,
    categorias: {
      ingresos: Array.from(categoriasIngresos),
      gastos: Array.from(categoriasGastosMap.values()),
    },
    movimientos: importedMovements.length > 0 ? importedMovements : baseDb.movimientos,
    presupuestos: importedPresupuestos.length > 0 ? importedPresupuestos : baseDb.presupuestos,
    creditos: baseDb.creditos,
  });

  return {
    database: mergedDatabase,
    summary: {
      sheetsDetected: workbook.SheetNames,
      cuentas: importedAccounts.length,
      presupuestos: importedPresupuestos.length,
      movimientos: importedMovements.length,
      generatedMovements: generatedMovementsCount,
    },
  };
};

// -----------------------------------------------------------------------------
// API PÚBLICA: Exportar finanzas_db.json -> Archivo Excel (.xlsx) estructurado
// -----------------------------------------------------------------------------
export const buildExcelWorkbook = (db) => {
  const normalized = normalizeDatabase(db);
  const workbook = XLSX.utils.book_new();
  const budgetSummary = computeBudgetSummary(normalized.presupuestos);
  const accountsWithBalances = computeAccountBalances(normalized.cuentas, normalized.movimientos);
  const sixMonthFlow = computeSixMonthCashFlow(normalized.presupuestos);
  const accountNameById = new Map(normalized.cuentas.map((a) => [a.id, a.nombre]));

  // =========================================================================
  // HOJA 1: Presupuesto Mensual y Anual (Compatible con la plantilla original)
  // =========================================================================
  const ingresosBudget = normalized.presupuestos.filter((p) => p.tipo === 'ingreso');
  const ahorrosBudget = normalized.presupuestos.filter((p) => p.tipo === 'ahorro');
  const gastosBudget = normalized.presupuestos.filter((p) => p.tipo === 'gasto');

  const leftGroups = ['Hogar', 'Comida', 'Transporte'];
  const rightGroups = ['Créditos/ Deudas', 'Entretenimiento', 'Familia'];

  // Construir filas de gastos izquierda y derecha
  const buildGroupRows = (groupNames) => {
    const out = [];
    groupNames.forEach((group) => {
      const items = gastosBudget.filter((g) => g.grupo === group);
      out.push([group, '', '', '', '', '', '']);
      let sumMonto = 0;
      let sumMensual = 0;
      let sumAnual = 0;
      items.forEach((item) => {
        const anual = toAnnualAmount(item.monto_periodico, item.periodicidad);
        sumMonto += Number(item.monto_periodico) || 0;
        sumMensual += Number(item.limite_mensual) || 0;
        sumAnual += anual;
        out.push([
          item.categoria,
          '',
          item.clasificacion === 'DEUDA' ? '' : item.clasificacion || 'NE',
          item.periodicidad,
          Number(item.monto_periodico) || 0,
          Number(item.limite_mensual) || 0,
          anual,
        ]);
      });
      out.push(['Total', '', '', '', Number(sumMonto.toFixed(2)), Number(sumMensual.toFixed(2)), Number(sumAnual.toFixed(2))]);
    });
    return out;
  };

  const leftExpenseRows = buildGroupRows(leftGroups);
  const rightExpenseRows = buildGroupRows(rightGroups);
  rightExpenseRows.push([
    'Total General',
    '',
    '',
    '',
    Number(gastosBudget.reduce((s, i) => s + (Number(i.monto_periodico) || 0), 0).toFixed(2)),
    budgetSummary.gastosMensual,
    budgetSummary.gastosAnual,
  ]);

  const leftIncomeRows = [];
  let sumIngMonto = 0;
  ingresosBudget.forEach((item) => {
    const anual = toAnnualAmount(item.monto_periodico, item.periodicidad);
    sumIngMonto += Number(item.monto_periodico) || 0;
    leftIncomeRows.push([
      item.categoria,
      '',
      item.periodicidad,
      Number(item.monto_periodico) || 0,
      Number(item.limite_mensual) || 0,
      anual,
    ]);
  });
  leftIncomeRows.push([
    'Total',
    '',
    '',
    Number(sumIngMonto.toFixed(2)),
    budgetSummary.ingresosMensual,
    budgetSummary.ingresosAnual,
  ]);

  // Agregar sección de Ahorro debajo de Ingresos
  leftIncomeRows.push(['', '', '', '', '', '']);
  leftIncomeRows.push(['Ahorro', '', '', '', '', '']);
  leftIncomeRows.push(['¿Cuánto quisieras ahorrar?', '', '¿Cada cuánto?*', 'Monto', 'Mensual', 'Anual']);
  ahorrosBudget.forEach((item) => {
    leftIncomeRows.push([
      item.categoria,
      '',
      item.periodicidad,
      Number(item.monto_periodico) || 0,
      Number(item.limite_mensual) || 0,
      toAnnualAmount(item.monto_periodico, item.periodicidad),
    ]);
  });
  leftIncomeRows.push([
    'Total',
    '',
    '',
    Number(ahorrosBudget.reduce((s, i) => s + (Number(i.monto_periodico) || 0), 0).toFixed(2)),
    budgetSummary.ahorroMensual,
    budgetSummary.ahorroAnual,
  ]);

  const maxBodyRows = Math.max(leftIncomeRows.length, leftExpenseRows.length, rightExpenseRows.length);
  const sheet1AOA = [
    ['', 'Presupuesto Mensual y Anual'],
    ['', 'Moneda:', normalized.metadata.moneda, 'Última sincronización:', normalized.metadata.ultima_sincronizacion || 'Local'],
    [],
    ['', 'Ingresos', '', '', '', '', '', '', 'Gastos'],
    [
      '',
      '¿Cuáles son tus fuentes de ingreso?',
      '',
      '¿Cada cuánto?*',
      'Monto',
      'Mensual',
      'Anual',
      '',
      '¿Cuáles son tus gastos?',
      '',
      'E/NE',
      '¿Cada cuánto?*',
      'Monto',
      'Mensual',
      'Anual',
      '',
      '¿Cuáles son tus gastos?',
      '',
      'E/NE',
      '¿Cada cuánto?*',
      'Monto',
      'Mensual',
      'Anual',
    ],
  ];

  for (let i = 0; i < maxBodyRows; i++) {
    const inc = leftIncomeRows[i] || ['', '', '', '', '', ''];
    const expL = leftExpenseRows[i] || ['', '', '', '', '', '', ''];
    const expR = rightExpenseRows[i] || ['', '', '', '', '', '', ''];
    sheet1AOA.push(['', ...inc, '', ...expL, '', ...expR]);
  }

  sheet1AOA.push([]);
  sheet1AOA.push(['', 'Flujo de Caja Actual', '', 'Mensuales', '', 'Anuales', '', '', 'Resumen por Clasificación (Anual)', '', 'Valor']);
  sheet1AOA.push(['', 'Ingresos', '', budgetSummary.ingresosMensual, '', budgetSummary.ingresosAnual, '', '', 'Esenciales (E)', '', budgetSummary.esencialesAnual]);
  sheet1AOA.push(['', 'Gastos', '', budgetSummary.gastosMensual, '', budgetSummary.gastosAnual, '', '', 'No Esenciales (NE)', '', budgetSummary.noEsencialesAnual]);
  sheet1AOA.push(['', 'Flujo De Caja Libre', '', budgetSummary.flujoCajaLibreMensual, '', budgetSummary.flujoCajaLibreAnual, '', '', 'Crédito / Deuda', '', budgetSummary.deudasAnual]);
  sheet1AOA.push([]);
  sheet1AOA.push(['', 'Flujo de Caja Con Ahorro', '', 'Mensuales', '', 'Anuales']);
  sheet1AOA.push(['', 'Ingresos', '', budgetSummary.ingresosMensual, '', budgetSummary.ingresosAnual]);
  sheet1AOA.push(['', 'Ahorro', '', budgetSummary.ahorroMensual, '', budgetSummary.ahorroAnual]);
  sheet1AOA.push(['', 'Disponible para Gastos', '', budgetSummary.disponibleTrasAhorroMensual, '', budgetSummary.disponibleTrasAhorroAnual]);

  const wsPresupuesto = XLSX.utils.aoa_to_sheet(sheet1AOA);
  wsPresupuesto['!cols'] = [
    { wch: 3 }, { wch: 24 }, { wch: 3 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
    { wch: 3 }, { wch: 26 }, { wch: 3 }, { wch: 7 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
    { wch: 3 }, { wch: 30 }, { wch: 3 }, { wch: 7 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsPresupuesto, 'Presupuesto Mensual y Anual');

  // =========================================================================
  // HOJA 2: Flujo de caja (6 meses)
  // =========================================================================
  const sheet2AOA = [
    ['', 'Flujo de caja (6 meses)'],
    [],
    ['', 'Ingresos', '', 'Base Mensual', 'Mes 1', 'Mes 2', 'Mes 3', 'Mes 4', 'Mes 5', 'Mes 6'],
  ];

  ingresosBudget.forEach((item) => {
    const f = item.flujo_6_meses || Array(6).fill(item.limite_mensual);
    sheet2AOA.push(['', item.categoria, '', item.limite_mensual, ...f]);
  });
  sheet2AOA.push([
    '',
    'Total Ingresos',
    '',
    budgetSummary.ingresosMensual,
    ...sixMonthFlow.map((m) => m.ingresos),
  ]);
  sheet2AOA.push(['', 'Gastos']);

  GRUPOS_GASTO.forEach((group) => {
    sheet2AOA.push(['', group]);
    const items = gastosBudget.filter((g) => g.grupo === group);
    const groupTotals = [0, 0, 0, 0, 0, 0];
    let groupBase = 0;

    items.forEach((item) => {
      const f = item.flujo_6_meses || Array(6).fill(item.limite_mensual);
      groupBase += Number(item.limite_mensual) || 0;
      f.forEach((v, i) => {
        groupTotals[i] += Number(v) || 0;
      });
      sheet2AOA.push(['', item.categoria, '', item.limite_mensual, ...f]);
    });

    sheet2AOA.push([
      '',
      'Total',
      '',
      Number(groupBase.toFixed(2)),
      ...groupTotals.map((v) => Number(v.toFixed(2))),
    ]);
  });

  sheet2AOA.push([
    '',
    'Total Gastos',
    '',
    budgetSummary.gastosMensual,
    ...sixMonthFlow.map((m) => m.gastos),
  ]);
  sheet2AOA.push([
    '',
    'Flujo de Caja',
    '',
    budgetSummary.flujoCajaLibreMensual,
    ...sixMonthFlow.map((m) => m.flujoCaja),
  ]);

  const wsFlujo = XLSX.utils.aoa_to_sheet(sheet2AOA);
  wsFlujo['!cols'] = [
    { wch: 3 }, { wch: 32 }, { wch: 3 }, { wch: 14 },
    { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsFlujo, 'Flujo de caja (6 meses)');

  // =========================================================================
  // HOJA 3: Movimientos
  // =========================================================================
  const movRows = normalized.movimientos.map((m) => ({
    ID: m.id,
    Fecha: m.fecha,
    Tipo: m.tipo,
    Categoría: m.categoria,
    Subcategoría: m.subcategoria || '',
    Clasificación: m.clasificacion || '',
    Cuenta: accountNameById.get(m.cuenta_id) || m.cuenta_id,
    'Cuenta Destino': m.cuenta_destino_id ? accountNameById.get(m.cuenta_destino_id) || m.cuenta_destino_id : '',
    Monto: m.monto,
    Descripción: m.descripcion,
  }));
  const wsMov = XLSX.utils.json_to_sheet(
    movRows.length > 0
      ? movRows
      : [{ ID: '', Fecha: '', Tipo: '', Categoría: '', Subcategoría: '', Clasificación: '', Cuenta: '', 'Cuenta Destino': '', Monto: '', Descripción: '' }]
  );
  wsMov['!cols'] = [
    { wch: 24 }, { wch: 12 }, { wch: 14 }, { wch: 20 }, { wch: 24 },
    { wch: 14 }, { wch: 20 }, { wch: 20 }, { wch: 14 }, { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsMov, 'Movimientos');

  // =========================================================================
  // HOJA 4: Cuentas
  // =========================================================================
  const accRows = accountsWithBalances.map((c) => ({
    ID: c.id,
    Nombre: c.nombre,
    Tipo: c.tipo,
    'Saldo Inicial': c.saldo_inicial,
    'Movimientos Netos': c.movimiento_neto,
    'Saldo Actual': c.saldo_actual,
  }));
  const wsCuentas = XLSX.utils.json_to_sheet(accRows);
  wsCuentas['!cols'] = [
    { wch: 22 }, { wch: 24 }, { wch: 18 }, { wch: 16 }, { wch: 18 }, { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsCuentas, 'Cuentas');

  // =========================================================================
  // HOJA 5: Presupuestos (Formato tabular limpio para re-importación exacta)
  // =========================================================================
  const presRows = normalized.presupuestos.map((p) => {
    const f = p.flujo_6_meses || Array(6).fill(p.limite_mensual);
    return {
      ID: p.id,
      Tipo: p.tipo,
      Grupo: p.grupo,
      Categoría: p.categoria,
      Clasificación: p.clasificacion || '',
      Periodicidad: p.periodicidad,
      'Monto Periódico': p.monto_periodico,
      'Límite Mensual': p.limite_mensual,
      Anual: toAnnualAmount(p.monto_periodico, p.periodicidad),
      Periodo: p.periodo,
      'Mes 1': f[0],
      'Mes 2': f[1],
      'Mes 3': f[2],
      'Mes 4': f[3],
      'Mes 5': f[4],
      'Mes 6': f[5],
    };
  });
  const wsPresTabla = XLSX.utils.json_to_sheet(presRows);
  wsPresTabla['!cols'] = [
    { wch: 24 }, { wch: 10 }, { wch: 18 }, { wch: 28 }, { wch: 12 },
    { wch: 14 }, { wch: 15 }, { wch: 15 }, { wch: 14 }, { wch: 10 },
    { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsPresTabla, 'Presupuestos');

  // =========================================================================
  // HOJA 6: Listas & Metadata
  // =========================================================================
  const listasAOA = [
    ['Periodicidad', '', 'Metadata', 'Valor'],
    ...PERIODICIDADES.map((p, idx) => {
      const metaEntries = [
        ['version', normalized.metadata.version],
        ['moneda', normalized.metadata.moneda],
        ['ultima_sincronizacion', normalized.metadata.ultima_sincronizacion || ''],
      ];
      const metaPair = metaEntries[idx] || ['', ''];
      return [p, '', metaPair[0], metaPair[1]];
    }),
    [],
    ['Esencial/No Esencial'],
    ['E'],
    ['NE'],
    ['DEUDA'],
  ];
  const wsListas = XLSX.utils.aoa_to_sheet(listasAOA);
  wsListas['!cols'] = [{ wch: 22 }, { wch: 4 }, { wch: 24 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(workbook, wsListas, 'Listas');

  return workbook;
};

export const exportDatabaseToExcel = (db, filename = null) => {
  const workbook = buildExcelWorkbook(db);
  const dateStamp = new Date().toISOString().split('T')[0];
  const finalName = filename || `Finanzas_Personales_${dateStamp}.xlsx`;
  XLSX.writeFile(workbook, finalName);
};
