import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';
import TransactionForm from '../components/TransactionForm';
import CreditForm from '../components/CreditForm';
import FixedExpenseForm from '../components/FixedExpenseForm';
import FixedIncomeForm from '../components/FixedIncomeForm';
import { getCreditProgress } from '../utils/amortization';
import { formatCurrency } from '../utils/currency';
import './Dashboard.css';

const Dashboard = () => {
  const { filteredTransactions, transactions, credits, fixedExpenses, fixedIncomes, getSummary, selectedMonth, setSelectedMonth, deleteCredit, deleteFixedExpense, deleteFixedIncome } = useFinance();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCreditFormOpen, setIsCreditFormOpen] = useState(false);
  const [isFixedExpenseFormOpen, setIsFixedExpenseFormOpen] = useState(false);
  const [editingFixedExpense, setEditingFixedExpense] = useState(null);
  const [isFixedIncomeFormOpen, setIsFixedIncomeFormOpen] = useState(false);
  const [editingFixedIncome, setEditingFixedIncome] = useState(null);
  const summary = getSummary();

  // ------------------------------------------------------------------
  // 1. AGRUPACIÓN POR CATEGORÍAS (Para Gráficas)
  // ------------------------------------------------------------------
  // Mapeamos únicamente los gastos (expenses) sumando sus saldos agrupados por 'categoría'
  const expenseByCategory = filteredTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, curr) => {
      acc[curr.category] = (acc[curr.category] || 0) + parseFloat(curr.amount);
      return acc;
    }, {});

  const COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#ef4444', '#10b981'];

  const donutData = React.useMemo(() => {
    const data = [];
    
    const totalIncome = filteredTransactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + parseFloat(t.amount), 0);
      
    if (totalIncome > 0) {
      data.push({ name: 'Ingresos', amount: totalIncome, fill: 'var(--success)' });
    }

    Object.entries(expenseByCategory).forEach(([cat, amount], index) => {
      data.push({ name: cat, amount: amount, fill: COLORS[index % COLORS.length] });
    });

    return data.sort((a, b) => b.amount - a.amount);
  }, [filteredTransactions, expenseByCategory, COLORS]);
  
  const recentTransactions = filteredTransactions.slice(0, 5);

  // ------------------------------------------------------------------
  // 2. RECUPERACIÓN DE LÓGICA DE CRÉDITO
  // ------------------------------------------------------------------
  const CREDIT_COLORS = ['#10b981', '#f59e0b', '#3b82f6'];

  return (
    <div className="dashboard animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
            <h1 style={{ margin: 0 }}>Dashboard</h1>
            <input 
              type="month" 
              value={selectedMonth} 
              onChange={(e) => setSelectedMonth(e.target.value)} 
              style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'var(--bg-glass-hover)', color: 'var(--text-main)', outline: 'none' }}
            />
          </div>
          <p>Welcome back! Here's your financial overview for the selected month.</p>
        </div>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <button className="primary-button" style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }} onClick={() => { setEditingFixedIncome(null); setIsFixedIncomeFormOpen(true); }}>
            + Ingreso Fijo
          </button>
          <button className="primary-button" style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }} onClick={() => { setEditingFixedExpense(null); setIsFixedExpenseFormOpen(true); }}>
            + Gasto Fijo
          </button>
          <button className="primary-button" style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)' }} onClick={() => setIsCreditFormOpen(true)}>
            + Add Credit
          </button>
          <button className="primary-button" onClick={() => setIsFormOpen(true)}>
            + Add Transaction
          </button>
        </div>
      </div>

      <div className="summary-cards">
        <div className="card glass-panel total-balance">
          <div className="card-icon">
             <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
          </div>
          <div className="card-content">
            <h3>Balance Mensual</h3>
            <p className="amount">{formatCurrency(summary.balance)}</p>
          </div>
        </div>

        <div className="card glass-panel income">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
          </div>
          <div className="card-content">
            <h3>Ingresos del mes</h3>
            <p className="amount">{formatCurrency(summary.income)}</p>
          </div>
        </div>

        <div className="card glass-panel expense">
          <div className="card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>
          </div>
          <div className="card-content">
            <h3>Gastos del mes</h3>
            <p className="amount">{formatCurrency(summary.expense)}</p>
          </div>
        </div>
      </div>

      <div className="dashboard-layout-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        
        {/* TOP SECTION: Donut (Left) + Credits (Right) */}
        <div className="dashboard-content-layout">
          {/* GRÁFICO REDONDO PRINCIPAL */}
          <div className="main-chart-container glass-panel">
            <h3 style={{ fontSize: '1.4rem', fontWeight: '600', marginBottom: '24px' }}>Consolidado Global ({selectedMonth})</h3>
            <div className="main-chart-wrapper">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={5}
                    dataKey="amount"
                    stroke="none"
                  >
                    {donutData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}
                    itemStyle={{ color: 'var(--text-main)' }}
                    formatter={(value) => formatCurrency(value)}
                  />
                  <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                </PieChart>
              </ResponsiveContainer>
              
              <div className="donut-center-text">
                <h4>Balance</h4>
                <p className="balance-text" style={{ color: summary.balance >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {formatCurrency(summary.balance)}
                </p>
              </div>
            </div>
          </div>

          {/* CREDITS GRID (Right side) */}
          <div className="credits-grid">
            {credits && credits.map(credit => {
              const progress = getCreditProgress(credit, transactions);
              const pieData = progress ? [
                { name: 'Capital Pagado', value: progress.paidPrincipal },
                { name: 'Interés Pagado', value: progress.paidInterest },
                { name: 'Deuda Restante', value: progress.remainingTotal }
              ].filter(d => d.value > 0) : [];

              return (
                <div key={credit.id} className="expense-chart-container glass-panel" style={{ position: 'relative', height: '100%' }}>
                  <button 
                    onClick={() => {
                      if (window.confirm("¿Seguro que deseas eliminar este crédito? Se recomienda borrar las transacciones inyectadas manualmente luego.")) {
                        deleteCredit(credit.id);
                      }
                    }}
                    style={{ position: 'absolute', top: '16px', right: '16px', background: 'var(--danger-bg)', border: 'none', color: 'var(--danger)', cursor: 'pointer', borderRadius: '50%', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    title="Eliminar Crédito"
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                  </button>
                  <h3 style={{ paddingRight: '32px', marginBottom: '8px', fontSize: '1.1rem' }}>Progreso: {credit.title}</h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                    Pagado: {formatCurrency(progress?.totalPaid || 0)} / {formatCurrency(progress?.totalExpected || 0)}
                  </p>
                  <div className="pie-wrapper" style={{ height: '180px', minHeight: '180px' }}>
                    {pieData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            cx="50%"
                            cy="50%"
                            innerRadius="60%"
                            outerRadius="80%"
                            paddingAngle={5}
                            dataKey="value"
                            stroke="none"
                          >
                            {pieData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={CREDIT_COLORS[index % CREDIT_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip 
                            contentStyle={{ backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}
                            itemStyle={{ color: 'var(--text-main)' }}
                            formatter={(value) => formatCurrency(value)}
                          />
                          <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '11px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* BOTTOM SECTION: Lists Grid */}
        <div className="bottom-lists-grid">
          
          {/* Ingresos Fijos Card */}
          <div className="expense-chart-container glass-panel" style={{ height: '100%' }}>
            <h3 style={{ marginBottom: '16px' }}>Ingresos Fijos</h3>
            {fixedIncomes && fixedIncomes.length > 0 ? (
              <ul className="transaction-list" style={{ marginTop: 0 }}>
                {fixedIncomes.map(fi => (
                  <li key={fi.id} className="transaction-item" style={{ padding: '12px 0' }}>
                    <div className="transaction-details">
                      <h4 style={{ margin: 0, fontSize: '15px' }}>{fi.name}</h4>
                      <span className="date" style={{ color: 'var(--success)', fontSize: '13px' }}>+{formatCurrency(fi.amount)}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button 
                        onClick={() => {
                          setEditingFixedIncome(fi);
                          setIsFixedIncomeFormOpen(true);
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', padding: '4px' }}
                        title="Editar Ingreso Fijo"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                      </button>
                      <button 
                        onClick={() => {
                          if (window.confirm("¿Seguro que deseas eliminar este ingreso fijo? Dejará de registrarse el próximo mes.")) {
                            deleteFixedIncome(fi.id);
                          }
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px' }}
                        title="Eliminar Ingreso Fijo"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-state">
                <p>No tienes ingresos fijos.</p>
              </div>
            )}
          </div>

          {/* Gastos Fijos Card */}
          <div className="expense-chart-container glass-panel" style={{ height: '100%' }}>
            <h3 style={{ marginBottom: '16px' }}>Gastos Fijos</h3>
            {fixedExpenses && fixedExpenses.length > 0 ? (
              <ul className="transaction-list" style={{ marginTop: 0 }}>
                {fixedExpenses.map(fe => (
                  <li key={fe.id} className="transaction-item" style={{ padding: '12px 0' }}>
                    <div className="transaction-details">
                      <h4 style={{ margin: 0, fontSize: '15px' }}>{fe.name}</h4>
                      <span className="date" style={{ color: 'var(--danger)', fontSize: '13px' }}>-{formatCurrency(fe.amount)}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button 
                        onClick={() => {
                          setEditingFixedExpense(fe);
                          setIsFixedExpenseFormOpen(true);
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', padding: '4px' }}
                        title="Editar Gasto Fijo"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                      </button>
                      <button 
                        onClick={() => {
                          if (window.confirm("¿Seguro que deseas eliminar este gasto fijo? Dejará de cobrarse el próximo mes.")) {
                            deleteFixedExpense(fe.id);
                          }
                        }}
                        style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px' }}
                        title="Eliminar Gasto Fijo"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-state">
                <p>No tienes gastos fijos.</p>
              </div>
            )}
          </div>

          {/* Recent Transactions Card */}
          <div className="recent-transactions glass-panel" style={{ height: '100%' }}>
            <h3 style={{ marginBottom: '16px' }}>Recent Transactions</h3>
            {recentTransactions.length > 0 ? (
              <ul className="transaction-list">
                {recentTransactions.map(t => (
                <li key={t.id} className="transaction-item">
                  <div className={`transaction-icon ${t.type}`} style={{ width: '32px', height: '32px', fontSize: '1rem' }}>
                    {t.type === 'income' ? '+' : '-'}
                  </div>
                  <div className="transaction-details">
                    <h4 style={{ fontSize: '0.9rem' }}>{t.title}</h4>
                    <span className="date" style={{ fontSize: '0.75rem' }}>{new Date(t.date).toLocaleDateString()}</span>
                  </div>
                  <div className={`transaction-amount ${t.type}`} style={{ fontSize: '0.9rem' }}>
                    {t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount)}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <p>No recent transactions.</p>
              <button className="text-button" onClick={() => setIsFormOpen(true)}>Add your first transaction</button>
            </div>
          )}
          </div>
        </div>
      </div>
      {isFormOpen && <TransactionForm onClose={() => setIsFormOpen(false)} />}
      {isCreditFormOpen && <CreditForm onClose={() => setIsCreditFormOpen(false)} />}
      {isFixedExpenseFormOpen && <FixedExpenseForm onClose={() => { setIsFixedExpenseFormOpen(false); setEditingFixedExpense(null); }} initialData={editingFixedExpense} />}
      {isFixedIncomeFormOpen && <FixedIncomeForm onClose={() => { setIsFixedIncomeFormOpen(false); setEditingFixedIncome(null); }} initialData={editingFixedIncome} />}
    </div>
  );
};

export default Dashboard;
