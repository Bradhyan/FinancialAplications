import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { formatNumberInput, parseFormattedNumber } from '../utils/currency';
import './TransactionForm.css';

const CreditForm = ({ onClose }) => {
  const { addCredit, cuentas } = useFinance();
  const [formData, setFormData] = useState({
    titulo: '',
    monto: '',
    fecha_inicio: new Date().toISOString().split('T')[0],
    tasa_interes: '',
    tipo_interes: 'monthly',
    cuotas: '',
    cuenta_id: cuentas[0]?.id || '',
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.titulo || !formData.monto || !formData.tasa_interes || !formData.cuotas) return;

    const numericAmount = parseFormattedNumber(formData.monto);

    addCredit({
      titulo: formData.titulo,
      monto: numericAmount,
      fecha_inicio: formData.fecha_inicio,
      tasa_interes: parseFloat(formData.tasa_interes),
      tipo_interes: formData.tipo_interes,
      cuotas: parseInt(formData.cuotas, 10),
      cuenta_id: formData.cuenta_id,
    });
    onClose();
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAmountChange = (e) => {
    setFormData({ ...formData, monto: formatNumberInput(e.target.value) });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Registrar Crédito</h2>
          <button className="close-button" onClick={onClose}>&times;</button>
        </div>

        <form onSubmit={handleSubmit} className="transaction-form">
          <div className="form-group">
            <label>Nombre del Crédito</label>
            <input
              type="text"
              name="titulo"
              value={formData.titulo}
              onChange={handleChange}
              placeholder="Ej., Crédito Hipotecario, Crédito Auto"
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group">
              <label>Fecha de Toma</label>
              <input
                type="date"
                name="fecha_inicio"
                value={formData.fecha_inicio}
                onChange={handleChange}
                required
              />
            </div>

            <div className="form-group">
              <label>Cuenta de Pago</label>
              <select name="cuenta_id" value={formData.cuenta_id} onChange={handleChange}>
                {cuentas.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Monto Prestado</label>
            <div className="amount-input-wrapper">
              <span className="currency-symbol">$</span>
              <input
                type="text"
                name="monto"
                value={formData.monto}
                onChange={handleAmountChange}
                placeholder="0"
                required
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '16px' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label>Tasa de Interés (%)</label>
              <input
                type="number"
                name="tasa_interes"
                value={formData.tasa_interes}
                onChange={handleChange}
                placeholder="0.0"
                step="0.01"
                min="0"
                required
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label>Tipo</label>
              <select name="tipo_interes" value={formData.tipo_interes} onChange={handleChange}>
                <option value="monthly">Mensual</option>
                <option value="annual">Anual</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Número de Cuotas (Meses)</label>
            <input
              type="number"
              name="cuotas"
              value={formData.cuotas}
              onChange={handleChange}
              placeholder="Ej. 12, 24, 36"
              min="1"
              required
            />
          </div>

          <div className="form-actions">
            <button type="button" className="cancel-button" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primary-button">
              Guardar Crédito
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreditForm;
