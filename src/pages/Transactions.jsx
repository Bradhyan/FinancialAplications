import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import TransactionForm from '../components/TransactionForm';
import { formatCurrency } from '../utils/currency';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import './Transactions.css';

const Transactions = () => {
  const { filteredTransactions, deleteTransaction, selectedMonth, setSelectedMonth, getSummary } = useFinance();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [filter, setFilter] = useState('all'); // all, income, expense

  const displayTransactions = filteredTransactions.filter(t => {
    if (filter === 'all') return true;
    return t.type === filter;
  });

  // ------------------------------------------------------------------
  // GENERADOR DE REPORTES EXCEL NATIVO EN EL NAVEGADOR
  // ------------------------------------------------------------------
  // Utilizamos ExcelJS para dibujar un Workbook (Documento Múltiple) dinámicamente
  // sin gastar API's ni requerir backend.
  const exportToExcel = async () => {
    const workbook = new ExcelJS.Workbook();
    const summary = getSummary();

    // 1. Hoja de Resumen (Dashboard)
    const summarySheet = workbook.addWorksheet('Resumen Dashboard');
    summarySheet.columns = [
      { header: 'Concepto', key: 'concepto', width: 30 },
      { header: 'Monto ($)', key: 'amount', width: 25 },
    ];
    summarySheet.getRow(1).font = { bold: true };
    
    summarySheet.addRow({ concepto: 'Balance Mensual', amount: summary.balance });
    summarySheet.addRow({ concepto: 'Total Ingresos', amount: summary.income });
    summarySheet.addRow({ concepto: 'Total Gastos', amount: summary.expense });
    
    summarySheet.addRow({}); // Espacio blanco
    summarySheet.addRow({ concepto: '--- GASTOS POR CATEGORÍA ---' }).font = { bold: true, italic: true };
    
    const expenseByCategory = displayTransactions
      .filter(t => t.type === 'expense')
      .reduce((acc, curr) => {
        acc[curr.category] = (acc[curr.category] || 0) + parseFloat(curr.amount);
        return acc;
      }, {});

    Object.entries(expenseByCategory).forEach(([cat, amount]) => {
      summarySheet.addRow({ concepto: cat, amount });
    });

    // 2. Hoja de Transacciones
    const txSheet = workbook.addWorksheet('Transacciones');

    txSheet.columns = [
      { header: 'Fecha', key: 'date', width: 15 },
      { header: 'Título', key: 'title', width: 40 },
      { header: 'Categoría', key: 'category', width: 25 },
      { header: 'Tipo', key: 'type', width: 15 },
      { header: 'Monto ($)', key: 'amount', width: 20 },
    ];

    txSheet.getRow(1).font = { bold: true };

    displayTransactions.forEach(t => {
      txSheet.addRow({
        date: new Date(t.date).toLocaleDateString(),
        title: t.title,
        category: t.category,
        type: t.type === 'income' ? 'Ingreso' : 'Egreso',
        amount: parseFloat(t.amount)
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    saveAs(blob, `Transacciones_${selectedMonth}.xlsx`);
  };

  return (
    <div className="transactions-page animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
            <h1 style={{ margin: 0 }}>Transactions</h1>
            <input 
              type="month" 
              value={selectedMonth} 
              onChange={(e) => setSelectedMonth(e.target.value)} 
              style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-glass)', background: 'var(--bg-glass-hover)', color: 'var(--text-main)', outline: 'none' }}
            />
          </div>
          <p>Review and manage your activity for the selected month.</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button className="secondary-button" style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', padding: '10px 16px', color: 'white', borderRadius: '8px', cursor: 'pointer' }} onClick={exportToExcel}>
            📥 Export to Excel
          </button>
          <button className="primary-button" onClick={() => setIsFormOpen(true)}>
            + Add Transaction
          </button>
        </div>
      </div>

      <div className="transactions-container glass-panel">
        <div className="transactions-filters">
          <button 
            className={`filter-btn ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >All</button>
          <button 
            className={`filter-btn ${filter === 'income' ? 'active' : ''}`}
            onClick={() => setFilter('income')}
          >Income</button>
          <button 
            className={`filter-btn ${filter === 'expense' ? 'active' : ''}`}
            onClick={() => setFilter('expense')}
          >Expenses</button>
        </div>

        <div className="table-responsive">
          <table className="transactions-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Title</th>
                <th>Category</th>
                <th>Type</th>
                <th className="amount-col">Amount</th>
                <th className="actions-col"></th>
              </tr>
            </thead>
            <tbody>
              {displayTransactions.length > 0 ? (
                displayTransactions.map(t => (
                  <tr key={t.id} className="table-row">
                    <td className="date-cell">{new Date(t.date).toLocaleDateString()}</td>
                    <td><strong>{t.title}</strong></td>
                    <td>
                      <span className="category-badge">{t.category}</span>
                    </td>
                    <td>
                       <span className={`type-badge ${t.type}`}>
                         {t.type.charAt(0).toUpperCase() + t.type.slice(1)}
                       </span>
                    </td>
                    <td className={`amount-col ${t.type}`}>
                      {t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount)}
                    </td>
                    <td className="actions-col">
                      <button className="delete-btn" onClick={() => deleteTransaction(t.id)} title="Delete">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="empty-state">
                    No transactions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isFormOpen && <TransactionForm onClose={() => setIsFormOpen(false)} />}
    </div>
  );
};

export default Transactions;
