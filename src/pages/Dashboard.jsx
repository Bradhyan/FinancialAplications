import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';
import TransactionForm from '../components/TransactionForm';
import CreditForm from '../components/CreditForm';
import { getCreditProgress } from '../utils/amortization';
import { formatCurrency } from '../utils/currency';
import './Dashboard.css';

const Dashboard = () => {
  const { filteredTransactions, transactions, credits, getSummary, selectedMonth, setSelectedMonth, deleteCredit } = useFinance();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCreditFormOpen, setIsCreditFormOpen] = useState(false);
  const summary = getSummary();

  // ------------------------------------------------------------------
  // 1. TRANSFORMACIÓN DE DATOS PARA GRÁFICAS (REDUCER PATTERN)
  // ------------------------------------------------------------------
  // Recorremos la lista de transacciones del mes usando .reduce() para agruparlas por T Día
  // Esto construye el objeto `dailyData` que luego lee la gráfica de barras `BarChart`.
  const dailyData = filteredTransactions.reduce((acc, curr) => {
    const dateStr = curr.date.split('T')[0];
    if (!acc[dateStr]) acc[dateStr] = { name: dateStr.split('-')[2], income: 0, expense: 0, fullDate: dateStr };
    if (curr.type === 'income') acc[dateStr].income += parseFloat(curr.amount);
    else acc[dateStr].expense += parseFloat(curr.amount);
    return acc;
  }, {});

  const chartData = Object.values(dailyData).sort((a, b) => new Date(a.fullDate) - new Date(b.fullDate));

  const recentTransactions = filteredTransactions.slice(0, 5);

  // ------------------------------------------------------------------
  // 2. AGRUPACIÓN POR CATEGORÍAS (Para Gráficas de Pastel)
  // ------------------------------------------------------------------
  // Mapeamos únicamente los gastos (expenses) sumando sus saldos agrupados por 'categoría'
  const expenseByCategory = filteredTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, curr) => {
      acc[curr.category] = (acc[curr.category] || 0) + parseFloat(curr.amount);
      return acc;
    }, {});

  const pieData = Object.keys(expenseByCategory).map(key => ({
    name: key,
    value: expenseByCategory[key]
  }));

  const COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#ef4444', '#10b981'];
  
  // ------------------------------------------------------------------
  // 3. RECUPERACIÓN DE LÓGICA DE CRÉDITO
  // ------------------------------------------------------------------
  // Obtiene de la base de datos local el último crédito tomado, y consulta el analizador matemático
  const latestCredit = credits && credits.length > 0 ? credits[0] : null;
  const creditProgress = latestCredit ? getCreditProgress(latestCredit, transactions) : null;

  const creditPieData = creditProgress ? [
    { name: 'Capital Pagado', value: creditProgress.paidPrincipal },
    { name: 'Interés Pagado', value: creditProgress.paidInterest },
    { name: 'Deuda Restante', value: creditProgress.remainingTotal }
  ].filter(d => d.value > 0) : [];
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
        <div style={{ display: 'flex', gap: '12px' }}>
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

      <div className="dashboard-grid">
        <div className="chart-container glass-panel">
          <h3>Activity Overview ({selectedMonth})</h3>
          <div className="chart-wrapper">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-glass)" vertical={false} />
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis 
                  stroke="var(--text-muted)" 
                  fontSize={12} 
                  tickLine={false} 
                  axisLine={false} 
                  width={65}
                  tickFormatter={(val) => val >= 1000000 ? `$ ${(val / 1000000).toFixed(1)}M` : formatCurrency(val)} 
                />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}
                  itemStyle={{ color: 'var(--text-main)' }}
                  formatter={(val) => formatCurrency(val)}
                />
                <Bar dataKey="income" fill="var(--success)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                <Bar dataKey="expense" fill="var(--danger)" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="dashboard-sidebar">
          
          {latestCredit && (
            <div className="expense-chart-container glass-panel" style={{ marginBottom: '24px', position: 'relative' }}>
              <button 
                onClick={() => {
                  if (window.confirm("¿Seguro que deseas eliminar este crédito? Se recomienda borrar las transacciones inyectadas manualmente luego.")) {
                    deleteCredit(latestCredit.id);
                  }
                }}
                style={{ position: 'absolute', top: '24px', right: '24px', background: 'var(--danger-bg)', border: 'none', color: 'var(--danger)', cursor: 'pointer', borderRadius: '50%', width: '32px', height: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="Eliminar Crédito"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
              <h3 style={{ paddingRight: '40px' }}>Progreso: {latestCredit.title}</h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                Pagado: {formatCurrency(creditProgress?.totalPaid || 0)} / {formatCurrency(creditProgress?.totalExpected || 0)}
              </p>
              <div className="pie-wrapper" style={{ height: '220px' }}>
                {creditPieData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={creditPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={70}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                      >
                        {creditPieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={CREDIT_COLORS[index % CREDIT_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        contentStyle={{ backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}
                        itemStyle={{ color: 'var(--text-main)' }}
                        formatter={(value) => formatCurrency(value)}
                      />
                      <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </div>
          )}

          <div className="expense-chart-container glass-panel">
            <h3>Expenses by Category</h3>
            <div className="pie-wrapper">
              {pieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'var(--bg-base)', border: '1px solid var(--border-glass)', borderRadius: '8px' }}
                      itemStyle={{ color: 'var(--text-main)' }}
                      formatter={(value) => formatCurrency(value)}
                    />
                    <Legend verticalAlign="bottom" height={36} iconType="circle" />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty-state">
                  <p>No expenses yet.</p>
                </div>
              )}
            </div>
          </div>

          <div className="recent-transactions glass-panel">
            <h3>Recent Transactions</h3>
            {recentTransactions.length > 0 ? (
              <ul className="transaction-list">
                {recentTransactions.map(t => (
                <li key={t.id} className="transaction-item">
                  <div className={`transaction-icon ${t.type}`}>
                    {t.type === 'income' ? '+' : '-'}
                  </div>
                  <div className="transaction-details">
                    <h4>{t.title}</h4>
                    <span className="date">{new Date(t.date).toLocaleDateString()}</span>
                  </div>
                  <div className={`transaction-amount ${t.type}`}>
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
    </div>
  );
};

export default Dashboard;
