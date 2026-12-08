// ----------------------------------------------------
// SISTEMA DE AMORTIZACIÓN FRANCÉS (Módulo Matemático)
// Adaptado al esquema finanzas_db.json (campos en español con fallback)
// ----------------------------------------------------

export const calculateInstallment = (principal, monthlyRate, totalInstallments) => {
  if (monthlyRate === 0) return principal / totalInstallments;
  const factor = Math.pow(1 + monthlyRate, totalInstallments);
  return (principal * monthlyRate * factor) / (factor - 1);
};

export const generateAmortizationSchedule = (credit) => {
  const amount = parseFloat(credit.monto ?? credit.amount) || 0;
  const interestRate = (parseFloat(credit.tasa_interes ?? credit.interestRate) || 0) / 100;
  const interestType = credit.tipo_interes ?? credit.interestType ?? 'monthly';

  const monthlyRate =
    interestType === 'annual' ? Math.pow(1 + interestRate, 1 / 12) - 1 : interestRate;
  const totalInstallments = parseInt(credit.cuotas ?? credit.installments, 10) || 1;
  const startDate = new Date((credit.fecha_inicio ?? credit.startDate) + 'T12:00:00');

  const installmentAmount = calculateInstallment(amount, monthlyRate, totalInstallments);

  let balance = amount;
  const schedule = [];

  for (let i = 1; i <= totalInstallments; i++) {
    const interestPayment = balance * monthlyRate;
    const principalPayment = installmentAmount - interestPayment;
    balance -= principalPayment;

    const paymentDate = new Date(startDate);
    paymentDate.setMonth(paymentDate.getMonth() + i);

    schedule.push({
      installmentNumber: i,
      paymentDate: paymentDate.toISOString().split('T')[0],
      installmentAmount: Number(installmentAmount.toFixed(2)),
      interestPayment: Number(interestPayment.toFixed(2)),
      principalPayment: Number(principalPayment.toFixed(2)),
      remainingBalance: balance > 0 ? Number(balance.toFixed(2)) : 0,
    });
  }

  return schedule;
};

export const getCreditProgress = (credit, movimientos) => {
  const creditTxs = movimientos.filter(
    (m) => (m.credito_id ?? m.creditId) === credit.id
  );
  const schedule = generateAmortizationSchedule(credit);

  let paidPrincipal = 0;
  let paidInterest = 0;

  creditTxs.forEach((tx) => {
    const num = tx.cuota_numero ?? tx.installmentNumber;
    const schedItem = schedule.find((s) => s.installmentNumber === num);
    if (schedItem) {
      paidPrincipal += schedItem.principalPayment;
      paidInterest += schedItem.interestPayment;
    }
  });

  const totalAmount = parseFloat(credit.monto ?? credit.amount) || 0;
  const totalInterestExpected = schedule.reduce((acc, curr) => acc + curr.interestPayment, 0);

  return {
    totalExpected: totalAmount + totalInterestExpected,
    totalPrincipal: totalAmount,
    totalInterestExpected,
    paidPrincipal,
    paidInterest,
    totalPaid: paidPrincipal + paidInterest,
    remainingTotal: Math.max(0, totalAmount + totalInterestExpected - (paidPrincipal + paidInterest)),
    remainingPrincipal: Math.max(0, totalAmount - paidPrincipal),
  };
};
