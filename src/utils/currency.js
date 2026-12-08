import { MONEDAS_SOPORTADAS } from '../schema/financeSchema';

const CURRENCY_LOCALE_MAP = Object.fromEntries(
  MONEDAS_SOPORTADAS.map((m) => [m.code, m.locale])
);

export const formatCurrency = (amount, moneda = 'COP') => {
  const numericAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  const code = CURRENCY_LOCALE_MAP[moneda] ? moneda : 'COP';
  const locale = CURRENCY_LOCALE_MAP[code] || 'es-CO';
  const hasDecimals = code === 'USD' || code === 'EUR';

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: code,
    maximumFractionDigits: hasDecimals ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(numericAmount) ? numericAmount : 0);
};

export const formatNumberInput = (rawValue) => {
  const digits = String(rawValue || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('es-CO').format(parseInt(digits, 10));
};

export const parseFormattedNumber = (formattedValue) => {
  if (typeof formattedValue === 'number') return formattedValue;
  const cleaned = String(formattedValue || '')
    .replace(/\./g, '')
    .replace(/,/g, '.')
    .replace(/[^\d.-]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
};
