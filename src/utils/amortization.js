// ----------------------------------------------------
// SISTEMA DE AMORTIZACIÓN FRANCÉS (Módulo Matemático)
// ----------------------------------------------------

// 1. Calculador de Cuota Fija (Fórmula estándar mundial)
// Toma el Monto (P), la Tasa Interés Mensual (R) y Número de Meses totales (N)
export const calculateInstallment = (principal, monthlyRate, totalInstallments) => {
  if (monthlyRate === 0) return principal / totalInstallments;
  // Fórmula de equivalencia: PMT = P * r * (1 + r)^n / ((1 + r)^n - 1)
  const factor = Math.pow(1 + monthlyRate, totalInstallments);
  return (principal * monthlyRate * factor) / (factor - 1);
};

// 2. Generador de la "Proyección" (Tabla Visual a Futuro)
export const generateAmortizationSchedule = (credit) => {
  const amount = parseFloat(credit.amount);
  const interestRate = parseFloat(credit.interestRate) / 100;

  // Si el usuario puso Anual, toca convertirlo matemáticamente a un interés de Efectivo Mensual
  const monthlyRate = credit.interestType === 'annual' ? (Math.pow(1 + interestRate, 1/12) - 1) : interestRate;
  const totalInstallments = parseInt(credit.installments, 10);
  const startDate = new Date(credit.startDate);

  // Solicitamos cuál será el monto Fijo Mensual exacto
  const installmentAmount = calculateInstallment(amount, monthlyRate, totalInstallments);
  
  let balance = amount;
  const schedule = [];

  // Mapeamos mes a mes cómo irá reduciendo la deuda
  for (let i = 1; i <= totalInstallments; i++) {
    const interestPayment = balance * monthlyRate; // El banco primero se cobra el interés
    const principalPayment = installmentAmount - interestPayment; // Lo que sobra de tu cuota, recorta la deuda original
    balance -= principalPayment;
    
    // Configura la fecha futura sumándole +Mes a la fecha inicial base
    const paymentDate = new Date(startDate);
    paymentDate.setMonth(paymentDate.getMonth() + i);

    schedule.push({
      installmentNumber: i,
      paymentDate: paymentDate.toISOString(),
      installmentAmount,
      interestPayment,
      principalPayment,
      remainingBalance: balance > 0 ? balance : 0 // Prevención de números negativos sub-centavos
    });
  }

  return schedule;
};

// 3. Extractor de Progreso Actual 
// Toma TODAS las transacciones que ha pagado el usuario, y comprara cuánto del préstamo ha matado
export const getCreditProgress = (credit, transactions) => {
  // Aislamos únicamente las cuotas pertenecientes a este ID específico
  const creditTxs = transactions.filter(t => t.creditId === credit.id);
  const schedule = generateAmortizationSchedule(credit); // Construir el mapa matemático
  
  let paidPrincipal = 0;
  let paidInterest = 0;

  // Sumatoria real de abonos ejecutados
  creditTxs.forEach(tx => {
    // Escaneamos a qué # Cuota pertenece este pago para deducir cuánto abono fue a la Deuda real y cuánto fue Ganancia del Banco
    const schedItem = schedule.find(s => s.installmentNumber === tx.installmentNumber);
    if (schedItem) {
      paidPrincipal += schedItem.principalPayment;
      paidInterest += schedItem.interestPayment;
    }
  });

  const totalAmount = parseFloat(credit.amount);
  const totalInterestExpected = schedule.reduce((acc, curr) => acc + curr.interestPayment, 0);

  // Retorna un "Payload" enriquecido al Dashboard para su gráfica Circular
  return {
    totalExpected: totalAmount + totalInterestExpected,
    totalPrincipal: totalAmount,
    totalInterestExpected,
    paidPrincipal,
    paidInterest,
    totalPaid: paidPrincipal + paidInterest,
    remainingTotal: (totalAmount + totalInterestExpected) - (paidPrincipal + paidInterest),
    remainingPrincipal: totalAmount - paidPrincipal,
  };
};
