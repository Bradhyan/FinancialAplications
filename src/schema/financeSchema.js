/**
 * Esquema unificado para finanzas_db.json
 * Alineado con la plantilla de Excel:
 *  - Hoja 1: "Presupuesto Mensual y Anual" (Ingresos, Gastos por grupo + E/NE, Ahorro, Flujo de Caja)
 *  - Hoja 2: "Flujo de caja (6 meses)"
 *  - Hojas adicionales de respaldo: Movimientos, Cuentas, Presupuestos, Listas
 */

export const DB_SCHEMA_VERSION = '2.0.0';
export const DRIVE_DB_FILENAME = 'finanzas_db.json';

export const PERIODICIDADES = ['Mensual', 'Bimensual', 'Trimestral', 'Semestral', 'Anual'];

export const PERIODICIDAD_DIVISOR = {
  Mensual: 1,
  Bimensual: 2,
  Trimestral: 3,
  Semestral: 6,
  Anual: 12,
};

export const TIPOS_CUENTA = [
  { value: 'banco', label: 'Cuenta Bancaria' },
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'ahorros', label: 'Cuenta de Ahorros' },
  { value: 'tarjeta_credito', label: 'Tarjeta de Crédito' },
  { value: 'inversion', label: 'Inversión' },
];

export const MONEDAS_SOPORTADAS = [
  { code: 'COP', locale: 'es-CO', label: 'COP ($)' },
  { code: 'USD', locale: 'en-US', label: 'USD ($)' },
  { code: 'EUR', locale: 'es-ES', label: 'EUR (€)' },
  { code: 'MXN', locale: 'es-MX', label: 'MXN ($)' },
];

export const GRUPOS_GASTO = [
  'Hogar',
  'Comida',
  'Transporte',
  'Créditos/ Deudas',
  'Entretenimiento',
  'Familia',
];

export const DEFAULT_CATEGORIAS_INGRESOS = [
  'Salario',
  'Bonos',
  'Dividendos',
  'Comisiones',
  'Otros',
];

export const DEFAULT_CATEGORIAS_GASTOS = [
  // Hogar
  { id: 'cat-hogar-arriendo', grupo: 'Hogar', nombre: 'Arriendo', clasificacion: 'E' },
  { id: 'cat-hogar-administracion', grupo: 'Hogar', nombre: 'Administración', clasificacion: 'E' },
  { id: 'cat-hogar-luz', grupo: 'Hogar', nombre: 'Luz', clasificacion: 'E' },
  { id: 'cat-hogar-agua', grupo: 'Hogar', nombre: 'Agua', clasificacion: 'E' },
  { id: 'cat-hogar-gas', grupo: 'Hogar', nombre: 'Gas', clasificacion: 'E' },
  { id: 'cat-hogar-telefono', grupo: 'Hogar', nombre: 'Teléfono', clasificacion: 'NE' },
  { id: 'cat-hogar-internet', grupo: 'Hogar', nombre: 'Internet', clasificacion: 'E' },
  { id: 'cat-hogar-tv', grupo: 'Hogar', nombre: 'TV', clasificacion: 'E' },
  { id: 'cat-hogar-otro', grupo: 'Hogar', nombre: 'Otro', clasificacion: 'NE' },

  // Comida
  { id: 'cat-comida-mercado', grupo: 'Comida', nombre: 'Mercado', clasificacion: 'E' },
  { id: 'cat-comida-fuera', grupo: 'Comida', nombre: 'Comidas por fuera', clasificacion: 'NE' },
  { id: 'cat-comida-otro', grupo: 'Comida', nombre: 'Otro', clasificacion: 'NE' },

  // Transporte
  { id: 'cat-transporte-gasolina', grupo: 'Transporte', nombre: 'Gasolina', clasificacion: 'E' },
  { id: 'cat-transporte-taxi', grupo: 'Transporte', nombre: 'Taxi/Uber', clasificacion: 'NE' },
  { id: 'cat-transporte-mantenimiento', grupo: 'Transporte', nombre: 'Mantenimiento auto', clasificacion: 'E' },
  { id: 'cat-transporte-seguro', grupo: 'Transporte', nombre: 'Seguro auto', clasificacion: 'NE' },
  { id: 'cat-transporte-otro', grupo: 'Transporte', nombre: 'Otro', clasificacion: 'NE' },

  // Créditos/ Deudas
  { id: 'cat-creditos-hipotecario', grupo: 'Créditos/ Deudas', nombre: 'Crédito Hipotecario', clasificacion: 'DEUDA' },
  { id: 'cat-creditos-auto', grupo: 'Créditos/ Deudas', nombre: 'Crédito Auto', clasificacion: 'DEUDA' },
  { id: 'cat-creditos-tarjeta', grupo: 'Créditos/ Deudas', nombre: 'Tarjeta de Crédito', clasificacion: 'DEUDA' },
  { id: 'cat-creditos-otro', grupo: 'Créditos/ Deudas', nombre: 'Otro', clasificacion: 'DEUDA' },

  // Entretenimiento
  { id: 'cat-entretenimiento-viajes', grupo: 'Entretenimiento', nombre: 'Viajes', clasificacion: 'NE' },
  { id: 'cat-entretenimiento-restaurantes', grupo: 'Entretenimiento', nombre: 'Restaurantes', clasificacion: 'NE' },
  { id: 'cat-entretenimiento-diversion', grupo: 'Entretenimiento', nombre: 'Diversión', clasificacion: 'NE' },
  { id: 'cat-entretenimiento-fiesta', grupo: 'Entretenimiento', nombre: 'Fiesta', clasificacion: 'E' },
  { id: 'cat-entretenimiento-otros', grupo: 'Entretenimiento', nombre: 'Otros', clasificacion: 'NE' },

  // Familia
  { id: 'cat-familia-colegios', grupo: 'Familia', nombre: 'Colegios', clasificacion: 'E' },
  { id: 'cat-familia-seguro-medico', grupo: 'Familia', nombre: 'Seguro Médico', clasificacion: 'E' },
  { id: 'cat-familia-otros-seguros', grupo: 'Familia', nombre: 'Otros Seguros', clasificacion: 'NE' },
  { id: 'cat-familia-suscripciones', grupo: 'Familia', nombre: 'Suscripciones (Netflix, Spotify)', clasificacion: 'NE' },
  { id: 'cat-familia-gimnasio', grupo: 'Familia', nombre: 'Gimnasio', clasificacion: 'E' },
  { id: 'cat-familia-impuestos', grupo: 'Familia', nombre: 'Impuestos', clasificacion: 'E' },
  { id: 'cat-familia-entretenimiento', grupo: 'Familia', nombre: 'Entretenimiento', clasificacion: 'NE' },
  { id: 'cat-familia-otros', grupo: 'Familia', nombre: 'Otros (Ropa, Juguetes, etc…)', clasificacion: 'NE' },
];

export const generateId = (prefix = 'id') => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export const normalizePeriodicidad = (value) => {
  if (!value) return 'Mensual';
  const clean = String(value).trim().toLowerCase();
  const match = PERIODICIDADES.find((p) => p.toLowerCase() === clean);
  return match || 'Mensual';
};

export const toMonthlyAmount = (monto, periodicidad = 'Mensual') => {
  const num = Number(monto) || 0;
  const divisor = PERIODICIDAD_DIVISOR[normalizePeriodicidad(periodicidad)] || 1;
  return Number((num / divisor).toFixed(2));
};

export const toAnnualAmount = (monto, periodicidad = 'Mensual') => {
  return Number((toMonthlyAmount(monto, periodicidad) * 12).toFixed(2));
};

export const normalizeISODate = (dateInput) => {
  if (!dateInput) {
    return new Date().toISOString().split('T')[0];
  }
  if (typeof dateInput === 'string') {
    const isoMatch = dateInput.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const parsed = new Date(dateInput);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  if (dateInput instanceof Date && !Number.isNaN(dateInput.getTime())) {
    return dateInput.toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
};

export const createDefaultPresupuestos = () => {
  const ingresos = DEFAULT_CATEGORIAS_INGRESOS.map((nombre) => ({
    id: `pres-ing-${nombre.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    tipo: 'ingreso',
    grupo: 'Ingresos',
    categoria: nombre,
    clasificacion: null,
    periodicidad: 'Mensual',
    monto_periodico: 0,
    limite_mensual: 0,
    periodo: 'mensual',
    flujo_6_meses: [0, 0, 0, 0, 0, 0],
  }));

  const gastos = DEFAULT_CATEGORIAS_GASTOS.map((cat) => ({
    id: `pres-gas-${cat.id}`,
    tipo: 'gasto',
    grupo: cat.grupo,
    categoria: cat.nombre,
    clasificacion: cat.clasificacion,
    periodicidad: 'Mensual',
    monto_periodico: 0,
    limite_mensual: 0,
    periodo: 'mensual',
    flujo_6_meses: [0, 0, 0, 0, 0, 0],
  }));

  const ahorro = [
    {
      id: 'pres-ahorro-meta',
      tipo: 'ahorro',
      grupo: 'Ahorro',
      categoria: 'Ahorro',
      clasificacion: null,
      periodicidad: 'Mensual',
      monto_periodico: 0,
      limite_mensual: 0,
      periodo: 'mensual',
      flujo_6_meses: [0, 0, 0, 0, 0, 0],
    },
  ];

  return [...ingresos, ...ahorro, ...gastos];
};

export const createDefaultDatabase = (moneda = 'COP') => ({
  metadata: {
    version: DB_SCHEMA_VERSION,
    ultima_sincronizacion: null,
    moneda,
  },
  cuentas: [
    {
      id: 'cta-principal',
      nombre: 'Cuenta Principal',
      tipo: 'banco',
      saldo_inicial: 0,
    },
    {
      id: 'cta-efectivo',
      nombre: 'Efectivo',
      tipo: 'efectivo',
      saldo_inicial: 0,
    },
  ],
  categorias: {
    ingresos: [...DEFAULT_CATEGORIAS_INGRESOS],
    gastos: DEFAULT_CATEGORIAS_GASTOS.map((c) => ({ ...c })),
  },
  movimientos: [],
  presupuestos: createDefaultPresupuestos(),
  creditos: [],
});

/**
 * Normaliza cualquier payload JSON (local, Drive o importado) para asegurar
 * integridad estructural sin perder datos existentes.
 */
export const normalizeDatabase = (raw) => {
  const base = createDefaultDatabase(raw?.metadata?.moneda || 'COP');
  if (!raw || typeof raw !== 'object') return base;

  const metadata = {
    version: raw.metadata?.version || DB_SCHEMA_VERSION,
    ultima_sincronizacion: raw.metadata?.ultima_sincronizacion || null,
    moneda: raw.metadata?.moneda || 'COP',
    presupuestos_omitidos:
      raw.metadata?.presupuestos_omitidos && typeof raw.metadata.presupuestos_omitidos === 'object'
        ? raw.metadata.presupuestos_omitidos
        : {},
  };

  const cuentas =
    Array.isArray(raw.cuentas) && raw.cuentas.length > 0
      ? raw.cuentas.map((c) => ({
          id: c.id || generateId('cta'),
          nombre: String(c.nombre || 'Cuenta').trim(),
          tipo: c.tipo || 'banco',
          saldo_inicial: Number(c.saldo_inicial) || 0,
        }))
      : base.cuentas;

  const defaultAccountId = cuentas[0].id;

  const rawIngresos = Array.isArray(raw.categorias?.ingresos)
    ? raw.categorias.ingresos.filter(Boolean).map((item) => String(item).trim())
    : base.categorias.ingresos;

  const rawGastos = Array.isArray(raw.categorias?.gastos)
    ? raw.categorias.gastos.map((item) => {
        if (typeof item === 'string') {
          return {
            id: generateId('cat'),
            grupo: 'Hogar',
            nombre: item.trim(),
            clasificacion: 'NE',
          };
        }
        return {
          id: item.id || generateId('cat'),
          grupo: item.grupo || 'Hogar',
          nombre: String(item.nombre || 'Otro').trim(),
          clasificacion: item.clasificacion || (item.grupo === 'Créditos/ Deudas' ? 'DEUDA' : 'NE'),
        };
      })
    : base.categorias.gastos;

  const movimientos = Array.isArray(raw.movimientos)
    ? raw.movimientos.map((m) => {
        const tipo = ['ingreso', 'gasto', 'transferencia'].includes(m.tipo)
          ? m.tipo
          : m.type === 'income'
            ? 'ingreso'
            : 'gasto';
        return {
          id: m.id || generateId('mov'),
          fecha: normalizeISODate(m.fecha || m.date),
          tipo,
          categoria: String(m.categoria || m.category || (tipo === 'ingreso' ? 'Otros' : 'Hogar')).trim(),
          subcategoria: m.subcategoria ? String(m.subcategoria).trim() : null,
          clasificacion: m.clasificacion || null,
          cuenta_id: cuentas.some((c) => c.id === m.cuenta_id) ? m.cuenta_id : defaultAccountId,
          cuenta_destino_id:
            tipo === 'transferencia' && cuentas.some((c) => c.id === m.cuenta_destino_id)
              ? m.cuenta_destino_id
              : null,
          monto: Math.abs(Number(m.monto ?? m.amount) || 0),
          descripcion: String(m.descripcion ?? m.title ?? '').trim(),
          credito_id: m.credito_id || null,
          cuota_numero: m.cuota_numero ?? null,
          presupuesto_id: m.presupuesto_id || null,
        };
      })
    : [];

  const presupuestos = Array.isArray(raw.presupuestos)
    ? raw.presupuestos.map((p) => {
        const periodicidad = normalizePeriodicidad(p.periodicidad);
        const montoPeriodico =
          p.monto_periodico !== undefined
            ? Number(p.monto_periodico) || 0
            : Number(p.limite_mensual) || 0;
        const limiteMensual =
          p.limite_mensual !== undefined
            ? Number(p.limite_mensual) || 0
            : toMonthlyAmount(montoPeriodico, periodicidad);
        const flujo =
          Array.isArray(p.flujo_6_meses) && p.flujo_6_meses.length === 6
            ? p.flujo_6_meses.map((v) => Number(v) || 0)
            : Array(6).fill(limiteMensual);

        return {
          id: p.id || generateId('pres'),
          tipo: ['ingreso', 'gasto', 'ahorro'].includes(p.tipo) ? p.tipo : 'gasto',
          grupo: p.grupo || (p.tipo === 'ingreso' ? 'Ingresos' : p.tipo === 'ahorro' ? 'Ahorro' : 'Hogar'),
          categoria: String(p.categoria || 'Otro').trim(),
          clasificacion:
            p.clasificacion ??
            (p.grupo === 'Créditos/ Deudas' ? 'DEUDA' : p.tipo === 'gasto' ? 'NE' : null),
          periodicidad,
          monto_periodico: montoPeriodico,
          limite_mensual: limiteMensual,
          periodo: p.periodo || 'mensual',
          flujo_6_meses: flujo,
        };
      })
    : base.presupuestos;

  const creditos = Array.isArray(raw.creditos)
    ? raw.creditos.map((c) => ({
        id: c.id || generateId('cred'),
        titulo: String(c.titulo || c.title || 'Crédito').trim(),
        monto: Number(c.monto ?? c.amount) || 0,
        cuotas: parseInt(c.cuotas ?? c.installments, 10) || 1,
        tasa_interes: Number(c.tasa_interes ?? c.interestRate) || 0,
        tipo_interes: c.tipo_interes || c.interestType || 'monthly',
        fecha_inicio: normalizeISODate(c.fecha_inicio || c.startDate),
        cuenta_id: cuentas.some((acc) => acc.id === c.cuenta_id) ? c.cuenta_id : defaultAccountId,
      }))
    : [];

  return {
    metadata,
    cuentas,
    categorias: {
      ingresos: Array.from(new Set(rawIngresos)),
      gastos: rawGastos,
    },
    movimientos,
    presupuestos,
    creditos,
  };
};
