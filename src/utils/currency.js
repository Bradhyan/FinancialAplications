// ----------------------------------------------------
// FORMATEDOR FINANCIERO (Utilidad Autónoma Central)
// ----------------------------------------------------

export const formatCurrency = (amount) => {
  // Garantiza que si llega como string puro ("2500"), lo convierta en número real matemáticamente en la RAM (2500.00)
  const numericAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  
  // Clase nativa de Javascript para "Hablar" lenguajes y estandarizar localizaciones nativas
  // es-CO = Español Colombia, COP = Peso Colombiano.
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0 // <--- Importante: Omite los céntimos (.00) al final de los valores para ahorrar espacio y ruido!
  }).format(numericAmount || 0);
};
