import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import TransactionForm from '../components/TransactionForm';
import CreditForm from '../components/CreditForm';
import ExcelImportModal from '../components/ExcelImportModal';
import { getCreditProgress } from '../utils/amortization';
import { formatCurrency } from '../utils/currency';
import { formatMonthLabel, getEffectiveBudgetEntry } from '../schema/financeSchema';
import './Dashboard.css';

const CHART_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#ef4444', '#10b981'];
const CREDIT_COLORS = ['#10b981', '#f59e0b', '#3b82f6'];

const Dashboard = () => {
  const {
    filteredMovimientos,
    movimientos,
    cuentas,
    totalPatrimonio,
    presupuestos,
    creditos,
    monthlySummary,
    budgetSummary,
    budgetVsActual,
    sixMonthCashFlow,
    selectedMonth,
    setSelectedMonth,
    deleteCredit,
    exportToExcel,
    moneda,
  } = useFinance();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCreditFormOpen, setIsCreditFormOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const fmt = (val) => formatCurrency(val, moneda);

  const donutData = useMemo(() => {
    const expenseByGroup = filteredMovimientos
      .filter((m) => m.tipo === 'gasto')
      .reduce((acc, m) => {
        const key = m.categoria || 'Hogar';
        acc[key] = (acc[key] || 0) + Number(m.monto || 0);
        return acc;
      }, {});

    const data = [];
    if (monthlySummary.ingresos > 0) {
      data.push({ name: 'Ingresos', amount: monthlySummary.ingresos, fill: '#10b981' });
    }
    Object.entries(expenseByGroup).forEach(([cat, amount], idx) => {
      data.push({ name: cat, amount, fill: CHART_COLORS[idx % CHART_COLORS.length] });
    });

    return data.sort((a, b) => b.amount - a.amount);
  }, [filteredMovimientos, monthlySummary.ingresos]);

  const classificationData = useMemo(() => {
    const useActual = monthlySummary.gastos > 0;
    return [
      {
        name: 'Esenciales (E)',
        value: useActual ? monthlySummary.esenciales : budgetSummary.esencialesMensual,
        fill: '#10b981',
      },
      {
        name: 'No Esenciales (NE)',
        value: useActual ? monthlySummary.noEsenciales : budgetSummary.noEsencialesMensual,
        fill: '#f59e0b',
      },
      {
        name: 'Créditos / Deuda',
        value: useActual ? monthlySummary.deudas : budgetSummary.deudasMensual,
        fill: '#ef4444',
      },
    ].filter((item) => item.value > 0);
  }, [monthlySummary, budgetSummary]);

  const recentMovimientos = filteredMovimientos.slice(0, 6);
  const accountMap = useMemo(
    () => new Map(cuentas.map((c) => [c.id, c.nombre])),
    [cuentas]
  );

  const budgetCredits = useMemo(
    () =>
      presupuestos
        .filter((p) => p.tipo === 'gasto' && (p.grupo === 'Créditos/ Deudas' || p.clasificacion === 'DEUDA'))
        .map((p) => {
          const eff = getEffectiveBudgetEntry(p, selectedMonth);
          return {
            ...p,
            effectiveMensual: eff.limite_mensual,
            effectivePeriodicidad: eff.periodicidad,
          };
        })
        .filter((p) => Number(p.effectiveMensual) > 0),
    [presupuestos, selectedMonth]
  );

  return (
    <div className="dashboard animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0 }}>Dashboard Financiero</h1>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-glass)',
                background: 'var(--bg-glass-hover)',
                color: 'var(--text-main)',
                outline: 'none',
              }}
            />
          </div>
          <p>Resumen dinámico calculado en memoria desde tu archivo <code>finanzas_db.json</code>.</p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            className="primary-button"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: 'none' }}
            onClick={() => setIsImportOpen(true)}
          >
            Importar Excel
          </button>
          <button
            className="primary-button"
            style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.35)', color: '#6ee7b7', boxShadow: 'none' }}
            onClick={exportToExcel}
          >
            Exportar Excel
          </button>
          <button
            className="primary-button"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: 'none' }}
            onClick={() => setIsCreditFormOpen(true)}
          >
            + Crédito
          </button>
          <button className="primary-button" onClick={() => setIsFormOpen(true)}>
            + Movimiento
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="summary-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))' }}>
        <div className="card glass-panel total-balance">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="5" width="20" height="14" rx="2"></rect>
              <line x1="2" y1="10" x2="22" y2="10"></line>
            </svg>
          </div>
          <div className="card-content">
            <h3>Patrimonio en Cuentas</h3>
            <p className="amount">{fmt(totalPatrimonio)}</p>
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              {cuentas.length} cuenta{cuentas.length === 1 ? '' : 's'} activa{cuentas.length === 1 ? '' : 's'}
            </small>
          </div>
        </div>

        <div className="card glass-panel total-balance">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="1" x2="12" y2="23"></line>
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
            </svg>
          </div>
          <div className="card-content">
            <h3>Balance del Mes</h3>
            <p
              className="amount"
              style={{ color: monthlySummary.balance >= 0 ? 'var(--success)' : 'var(--danger)' }}
            >
              {fmt(monthlySummary.balance)}
            </p>
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              Flujo libre planificado: {fmt(budgetSummary.flujoCajaLibreMensual)}
            </small>
          </div>
        </div>

        <div className="card glass-panel income">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
              <polyline points="17 6 23 6 23 12"></polyline>
            </svg>
          </div>
          <div className="card-content">
            <h3>Ingresos ({selectedMonth})</h3>
            <p className="amount">{fmt(monthlySummary.ingresos)}</p>
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              Presupuesto mensual: {fmt(budgetSummary.ingresosMensual)}
            </small>
          </div>
        </div>

        <div className="card glass-panel expense">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline>
              <polyline points="17 18 23 18 23 12"></polyline>
            </svg>
          </div>
          <div className="card-content">
            <h3>Gastos ({selectedMonth})</h3>
            <p className="amount">{fmt(monthlySummary.gastos)}</p>
            <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
              Presupuesto mensual: {fmt(budgetSummary.gastosMensual)}
            </small>
          </div>
        </div>
      </div>

      {/* Gráficas Principales */}
      <div className="dashboard-content-layout">
        {/* Donut Consolidado Mensual */}
        <div className="main-chart-container glass-panel">
          <h3 style={{ fontSize: '1.25rem', fontWeight: '600', marginBottom: '16px', alignSelf: 'flex-start' }}>
            Consolidado Mensual ({selectedMonth})
          </h3>
          {donutData.length > 0 ? (
            <div className="main-chart-wrapper" style={{ height: '360px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={4}
                    dataKey="amount"
                    stroke="none"
                  >
                    {donutData.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                    }}
                    itemStyle={{ color: 'var(--text-main)' }}
                    formatter={(value) => fmt(value)}
                  />
                  <Legend verticalAlign="bottom" height={36} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-text">
                <h4>Balance</h4>
                <p
                  className="balance-text"
                  style={{
                    fontSize: '1.55rem',
                    color: monthlySummary.balance >= 0 ? 'var(--success)' : 'var(--danger)',
                  }}
                >
                  {fmt(monthlySummary.balance)}
                </p>
              </div>
            </div>
          ) : (
            <div className="empty-state" style={{ margin: 'auto' }}>
              <p>Sin movimientos registrados en {selectedMonth}.</p>
              <button className="text-button" onClick={() => setIsFormOpen(true)}>
                Registrar primer movimiento
              </button>
            </div>
          )}
        </div>

        {/* Presupuesto vs Real por Grupo */}
        <div className="chart-container glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>Presupuesto vs Ejecutado por Grupo</h3>
            <Link to="/presupuesto" className="text-button" style={{ margin: 0, fontSize: '0.85rem' }}>
              Editar presupuesto →
            </Link>
          </div>
          <div className="chart-wrapper" style={{ height: '340px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={budgetVsActual} margin={{ top: 10, right: 10, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis
                  dataKey="grupo"
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '8px',
                  }}
                  formatter={(value) => fmt(value)}
                />
                <Legend />
                <Bar dataKey="presupuestado" name="Presupuesto" fill="#6366f1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="ejecutado" name="Ejecutado" fill="#14b8a6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Flujo de Caja 6 Meses + Esenciales / No Esenciales */}
      <div className="dashboard-content-layout">
        <div className="chart-container glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>Proyección Flujo de Caja (6 meses)</h3>
            <Link to="/presupuesto" className="text-button" style={{ margin: 0, fontSize: '0.85rem' }}>
              Ajustar meses →
            </Link>
          </div>
          <div className="chart-wrapper" style={{ height: '270px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sixMonthCashFlow}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="label" tick={{ fill: '#9ca3af', fontSize: 12 }} />
                <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '8px',
                  }}
                  formatter={(value) => fmt(value)}
                />
                <Legend />
                <Bar dataKey="ingresos" name="Ingresos" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="gastos" name="Gastos" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="flujoCaja" name="Flujo Libre" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="chart-container glass-panel">
          <h3 style={{ marginBottom: '12px' }}>
            Esenciales vs No Esenciales{' '}
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 400 }}>
              ({monthlySummary.gastos > 0 ? 'Real del mes' : 'Plan mensual'})
            </span>
          </h3>
          {classificationData.length > 0 ? (
            <div className="pie-wrapper" style={{ height: '270px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={classificationData}
                    cx="50%"
                    cy="50%"
                    innerRadius="55%"
                    outerRadius="80%"
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {classificationData.map((entry, idx) => (
                      <Cell key={`cls-${idx}`} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                    }}
                    formatter={(value) => fmt(value)}
                  />
                  <Legend verticalAlign="bottom" iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="empty-state">
              <p>Importa tu Excel o configura tu presupuesto para ver la clasificación E / NE / Deuda.</p>
            </div>
          )}
        </div>
      </div>

      {/* Sección inferior: Cuentas, Créditos y Movimientos recientes */}
      <div className="bottom-lists-grid">
        {/* Cuentas */}
        <div className="expense-chart-container glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>Cuentas</h3>
            <Link to="/cuentas" className="text-button" style={{ margin: 0, fontSize: '0.85rem' }}>
              Gestionar →
            </Link>
          </div>
          <ul className="transaction-list" style={{ marginTop: 0 }}>
            {cuentas.map((acc) => (
              <li key={acc.id} className="transaction-item" style={{ padding: '10px 0' }}>
                <div className="transaction-details">
                  <h4 style={{ margin: 0, fontSize: '0.95rem' }}>{acc.nombre}</h4>
                  <span className="date" style={{ fontSize: '0.78rem', textTransform: 'capitalize' }}>
                    {acc.tipo.replace('_', ' ')} · Inicial: {fmt(acc.saldo_inicial)}
                  </span>
                </div>
                <div
                  className="transaction-amount"
                  style={{ color: acc.saldo_actual >= 0 ? 'var(--success)' : 'var(--danger)' }}
                >
                  {fmt(acc.saldo_actual)}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Créditos activos (Presupuesto Deudas + Amortización) */}
        <div className="expense-chart-container glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>Créditos Activos</h3>
            <button
              type="button"
              className="text-button"
              style={{ margin: 0, fontSize: '0.82rem' }}
              onClick={() => setIsCreditFormOpen(true)}
            >
              + Amortización
            </button>
          </div>
          {budgetCredits.length > 0 || creditos.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {budgetCredits.map((bc) => (
                <div
                  key={bc.id}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: 'rgba(239, 68, 68, 0.06)',
                    border: '1px solid rgba(239, 68, 68, 0.22)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.94rem' }}>{bc.categoria}</strong>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {bc.effectivePeriodicidad} · Anual: {fmt(Number(bc.effectiveMensual) * 12)}
                      {bc.fecha_inicio ? ` · Desde ${formatMonthLabel(bc.fecha_inicio)}` : ''}
                    </span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong style={{ color: '#fca5a5', fontSize: '0.98rem', display: 'block' }}>
                      {fmt(bc.effectiveMensual)} / mes
                    </strong>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        color: '#fca5a5',
                        background: 'rgba(239, 68, 68, 0.14)',
                        padding: '1px 6px',
                        borderRadius: '999px',
                      }}
                    >
                      Presupuesto
                    </span>
                  </div>
                </div>
              ))}

              {creditos.map((credit) => {
                const progress = getCreditProgress(credit, movimientos);
                const pieData = [
                  { name: 'Capital Pagado', value: progress.paidPrincipal },
                  { name: 'Interés Pagado', value: progress.paidInterest },
                  { name: 'Restante', value: progress.remainingTotal },
                ].filter((d) => d.value > 0);

                return (
                  <div
                    key={credit.id}
                    style={{
                      position: 'relative',
                      padding: '12px',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid var(--border-glass)',
                    }}
                  >
                    <button
                      onClick={() => {
                        if (window.confirm('¿Eliminar este crédito?')) deleteCredit(credit.id);
                      }}
                      style={{
                        position: 'absolute',
                        top: '10px',
                        right: '10px',
                        color: 'var(--danger)',
                        background: 'var(--danger-bg)',
                        borderRadius: '50%',
                        width: '24px',
                        height: '24px',
                      }}
                      title="Eliminar crédito"
                    >
                      ×
                    </button>
                    <strong style={{ display: 'block', marginBottom: '4px' }}>{credit.titulo}</strong>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Pagado: {fmt(progress.totalPaid)} / {fmt(progress.totalExpected)}
                    </span>
                    <div style={{ height: '140px', marginTop: '8px' }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            cx="50%"
                            cy="50%"
                            innerRadius="55%"
                            outerRadius="80%"
                            dataKey="value"
                            stroke="none"
                          >
                            {pieData.map((_, i) => (
                              <Cell key={i} fill={CREDIT_COLORS[i % CREDIT_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v) => fmt(v)} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <p>No hay créditos activos registrados.</p>
              <button className="text-button" onClick={() => setIsCreditFormOpen(true)}>
                + Registrar crédito
              </button>
            </div>
          )}
        </div>

        {/* Movimientos recientes */}
        <div className="recent-transactions glass-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0 }}>Movimientos Recientes</h3>
            <Link to="/transactions" className="text-button" style={{ margin: 0, fontSize: '0.85rem' }}>
              Ver todos →
            </Link>
          </div>
          {recentMovimientos.length > 0 ? (
            <ul className="transaction-list">
              {recentMovimientos.map((m) => (
                <li key={m.id} className="transaction-item">
                  <div
                    className={`transaction-icon ${m.tipo === 'ingreso' ? 'income' : 'expense'}`}
                    style={{ width: '32px', height: '32px', fontSize: '0.95rem' }}
                  >
                    {m.tipo === 'ingreso' ? '+' : m.tipo === 'transferencia' ? '⇄' : '-'}
                  </div>
                  <div className="transaction-details">
                    <h4 style={{ fontSize: '0.9rem' }}>
                      {m.descripcion || m.subcategoria || m.categoria}
                    </h4>
                    <span className="date" style={{ fontSize: '0.75rem' }}>
                      {m.fecha} · {accountMap.get(m.cuenta_id) || 'Cuenta'}
                    </span>
                  </div>
                  <div
                    className={`transaction-amount ${m.tipo === 'ingreso' ? 'income' : 'expense'}`}
                    style={{ fontSize: '0.9rem' }}
                  >
                    {m.tipo === 'ingreso' ? '+' : m.tipo === 'transferencia' ? '' : '-'}
                    {fmt(m.monto)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <p>Sin movimientos en {selectedMonth}.</p>
              <button className="text-button" onClick={() => setIsFormOpen(true)}>
                + Agregar movimiento
              </button>
            </div>
          )}
        </div>
      </div>

      {isFormOpen && <TransactionForm onClose={() => setIsFormOpen(false)} />}
      {isCreditFormOpen && <CreditForm onClose={() => setIsCreditFormOpen(false)} />}
      {isImportOpen && <ExcelImportModal onClose={() => setIsImportOpen(false)} />}
    </div>
  );
};

export default Dashboard;
