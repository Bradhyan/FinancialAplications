import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { TIPOS_CUENTA } from '../schema/financeSchema';
import { formatCurrency, formatNumberInput, parseFormattedNumber } from '../utils/currency';
import TransactionForm from '../components/TransactionForm';
import './Accounts.css';

const Accounts = () => {
  const {
    cuentas,
    totalPatrimonio,
    addAccount,
    updateAccount,
    deleteAccount,
    moneda,
  } = useFinance();

  const [formState, setFormState] = useState({
    nombre: '',
    tipo: 'banco',
    saldo_inicial: '',
  });
  const [editingId, setEditingId] = useState(null);
  const [showTransferModal, setShowTransferModal] = useState(false);

  const fmt = (val) => formatCurrency(val, moneda);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formState.nombre.trim()) return;
    const payload = {
      nombre: formState.nombre.trim(),
      tipo: formState.tipo,
      saldo_inicial: parseFormattedNumber(formState.saldo_inicial),
    };

    if (editingId) {
      updateAccount(editingId, payload);
      setEditingId(null);
    } else {
      addAccount(payload);
    }

    setFormState({ nombre: '', tipo: 'banco', saldo_inicial: '' });
  };

  const startEdit = (acc) => {
    setEditingId(acc.id);
    setFormState({
      nombre: acc.nombre,
      tipo: acc.tipo,
      saldo_inicial: formatNumberInput(Math.round(acc.saldo_inicial)),
    });
  };

  return (
    <div className="accounts-page animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <h1>Cuentas y Saldos</h1>
          <p>
            Los saldos actuales se calculan dinámicamente en memoria a partir del{' '}
            <code>saldo_inicial</code> y todos tus movimientos.
          </p>
        </div>

        <button
          className="primary-button"
          disabled={cuentas.length < 2}
          onClick={() => setShowTransferModal(true)}
          title={cuentas.length < 2 ? 'Crea al menos 2 cuentas para transferir' : ''}
        >
          ⇄ Transferir entre cuentas
        </button>
      </div>

      <div className="glass-panel accounts-total-banner">
        <span>Patrimonio Neto Consolidado</span>
        <strong style={{ color: totalPatrimonio >= 0 ? 'var(--success)' : 'var(--danger)' }}>
          {fmt(totalPatrimonio)}
        </strong>
      </div>

      {/* Formulario Crear / Editar Cuenta */}
      <form onSubmit={handleSubmit} className="glass-panel accounts-form">
        <input
          type="text"
          placeholder="Nombre de la cuenta (ej. Bancolombia, Efectivo, Nu)"
          value={formState.nombre}
          onChange={(e) => setFormState({ ...formState, nombre: e.target.value })}
          required
        />

        <select
          value={formState.tipo}
          onChange={(e) => setFormState({ ...formState, tipo: e.target.value })}
        >
          {TIPOS_CUENTA.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <input
          type="text"
          placeholder="Saldo inicial"
          value={formState.saldo_inicial}
          onChange={(e) =>
            setFormState({ ...formState, saldo_inicial: formatNumberInput(e.target.value) })
          }
        />

        <button type="submit" className="primary-button">
          {editingId ? 'Guardar Cambios' : '+ Crear Cuenta'}
        </button>

        {editingId && (
          <button
            type="button"
            className="cancel-button"
            onClick={() => {
              setEditingId(null);
              setFormState({ nombre: '', tipo: 'banco', saldo_inicial: '' });
            }}
          >
            Cancelar
          </button>
        )}
      </form>

      {/* Tarjetas de Cuentas */}
      <div className="accounts-grid">
        {cuentas.map((acc) => {
          const typeLabel = TIPOS_CUENTA.find((t) => t.value === acc.tipo)?.label || acc.tipo;
          return (
            <div key={acc.id} className="glass-panel account-card">
              <div className="account-card-header">
                <div>
                  <h3>{acc.nombre}</h3>
                  <span className="account-type-pill">{typeLabel}</span>
                </div>
                <div className="account-actions">
                  <button type="button" onClick={() => startEdit(acc)} title="Editar cuenta">
                    Editar
                  </button>
                  {cuentas.length > 1 && (
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar "${acc.nombre}"? Sus movimientos se reasignarán a otra cuenta.`)) {
                          deleteAccount(acc.id);
                        }
                      }}
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </div>

              <div className="account-balance-main">
                <small>Saldo Actual</small>
                <strong style={{ color: acc.saldo_actual >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {fmt(acc.saldo_actual)}
                </strong>
              </div>

              <div className="account-balance-breakdown">
                <div>
                  <span>Saldo Inicial</span>
                  <strong>{fmt(acc.saldo_inicial)}</strong>
                </div>
                <div>
                  <span>Movimientos Netos</span>
                  <strong style={{ color: acc.movimiento_neto >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                    {acc.movimiento_neto >= 0 ? '+' : ''}
                    {fmt(acc.movimiento_neto)}
                  </strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showTransferModal && (
        <TransactionForm
          defaultTipo="transferencia"
          onClose={() => setShowTransferModal(false)}
        />
      )}
    </div>
  );
};

export default Accounts;
