import React, { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import TransactionForm from '../components/TransactionForm';
import ExcelImportModal from '../components/ExcelImportModal';
import { formatCurrency } from '../utils/currency';
import './Transactions.css';

const Transactions = () => {
  const {
    filteredMovimientos,
    cuentas,
    deleteMovement,
    deleteMovementsForMonth,
    selectedMonth,
    setSelectedMonth,
    exportToExcel,
    moneda,
  } = useFinance();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState('all'); // all | ingreso | gasto | transferencia
  const [accountFilter, setAccountFilter] = useState('all');

  const accountMap = useMemo(
    () => new Map(cuentas.map((c) => [c.id, c.nombre])),
    [cuentas]
  );

  const displayMovimientos = useMemo(() => {
    return filteredMovimientos.filter((m) => {
      if (typeFilter !== 'all' && m.tipo !== typeFilter) return false;
      if (accountFilter !== 'all' && m.cuenta_id !== accountFilter && m.cuenta_destino_id !== accountFilter) {
        return false;
      }
      return true;
    });
  }, [filteredMovimientos, typeFilter, accountFilter]);

  const fmt = (val) => formatCurrency(val, moneda);

  return (
    <div className="transactions-page animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0 }}>Movimientos</h1>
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
          <p>Registro completo de ingresos, gastos y transferencias en <code>finanzas_db.json</code>.</p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            className="primary-button"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.2)', boxShadow: 'none' }}
            onClick={() => setIsImportOpen(true)}
          >
            Importar Excel (.xlsx)
          </button>
          <button
            className="primary-button"
            style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.35)', color: '#6ee7b7', boxShadow: 'none' }}
            onClick={exportToExcel}
          >
            Exportar Excel (.xlsx)
          </button>
          {filteredMovimientos.length > 0 && (
            <button
              className="primary-button"
              style={{
                background: 'var(--danger-bg)',
                border: '1px solid rgba(239,68,68,0.35)',
                color: '#fca5a5',
                boxShadow: 'none',
              }}
              onClick={() => {
                if (
                  window.confirm(
                    `¿Eliminar los ${filteredMovimientos.length} movimientos de ${selectedMonth}?`
                  )
                ) {
                  deleteMovementsForMonth(selectedMonth);
                }
              }}
            >
              Limpiar {selectedMonth}
            </button>
          )}
          <button className="primary-button" onClick={() => setIsFormOpen(true)}>
            + Nuevo Movimiento
          </button>
        </div>
      </div>

      <div className="transactions-container glass-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div className="transactions-filters">
            <button
              className={`filter-btn ${typeFilter === 'all' ? 'active' : ''}`}
              onClick={() => setTypeFilter('all')}
            >
              Todos
            </button>
            <button
              className={`filter-btn ${typeFilter === 'ingreso' ? 'active' : ''}`}
              onClick={() => setTypeFilter('ingreso')}
            >
              Ingresos
            </button>
            <button
              className={`filter-btn ${typeFilter === 'gasto' ? 'active' : ''}`}
              onClick={() => setTypeFilter('gasto')}
            >
              Gastos
            </button>
            <button
              className={`filter-btn ${typeFilter === 'transferencia' ? 'active' : ''}`}
              onClick={() => setTypeFilter('transferencia')}
            >
              Transferencias
            </button>
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-glass)',
              background: 'rgba(0,0,0,0.25)',
              color: 'var(--text-main)',
            }}
          >
            <option value="all">Todas las cuentas</option>
            {cuentas.map((c) => (
              <option key={c.id} value={c.id} style={{ background: 'var(--bg-base)' }}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="table-responsive">
          <table className="transactions-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Descripción</th>
                <th>Categoría</th>
                <th>Clasif.</th>
                <th>Cuenta</th>
                <th>Tipo</th>
                <th className="amount-col">Monto</th>
                <th className="actions-col"></th>
              </tr>
            </thead>
            <tbody>
              {displayMovimientos.length > 0 ? (
                displayMovimientos.map((m) => (
                  <tr key={m.id} className="table-row">
                    <td className="date-cell">{m.fecha}</td>
                    <td>
                      <strong>{m.descripcion || m.subcategoria || m.categoria}</strong>
                    </td>
                    <td>
                      <span className="category-badge">
                        {m.categoria}
                        {m.subcategoria ? ` · ${m.subcategoria}` : ''}
                      </span>
                    </td>
                    <td>
                      {m.clasificacion ? (
                        <span
                          className="category-badge"
                          style={{
                            borderColor:
                              m.clasificacion === 'E'
                                ? 'rgba(16,185,129,0.4)'
                                : m.clasificacion === 'DEUDA'
                                  ? 'rgba(239,68,68,0.4)'
                                  : 'rgba(245,158,11,0.4)',
                            color:
                              m.clasificacion === 'E'
                                ? '#6ee7b7'
                                : m.clasificacion === 'DEUDA'
                                  ? '#fca5a5'
                                  : '#fcd34d',
                          }}
                        >
                          {m.clasificacion}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted-darker)' }}>—</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
                      {accountMap.get(m.cuenta_id) || m.cuenta_id}
                      {m.tipo === 'transferencia' && m.cuenta_destino_id
                        ? ` → ${accountMap.get(m.cuenta_destino_id) || m.cuenta_destino_id}`
                        : ''}
                    </td>
                    <td>
                      <span
                        className={`type-badge ${
                          m.tipo === 'ingreso' ? 'income' : m.tipo === 'gasto' ? 'expense' : ''
                        }`}
                        style={
                          m.tipo === 'transferencia'
                            ? { background: 'rgba(99,102,241,0.18)', color: '#a5b4fc' }
                            : undefined
                        }
                      >
                        {m.tipo.charAt(0).toUpperCase() + m.tipo.slice(1)}
                      </span>
                    </td>
                    <td
                      className={`amount-col ${m.tipo === 'ingreso' ? 'income' : 'expense'}`}
                    >
                      {m.tipo === 'ingreso' ? '+' : m.tipo === 'transferencia' ? '' : '-'}
                      {fmt(m.monto)}
                    </td>
                    <td className="actions-col">
                      <button
                        className="delete-btn"
                        onClick={() => deleteMovement(m.id)}
                        title="Eliminar movimiento"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8" className="empty-state">
                    No se encontraron movimientos para {selectedMonth}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isFormOpen && <TransactionForm onClose={() => setIsFormOpen(false)} />}
      {isImportOpen && <ExcelImportModal onClose={() => setIsImportOpen(false)} />}
    </div>
  );
};

export default Transactions;
