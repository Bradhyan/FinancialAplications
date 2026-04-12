import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import './TransactionForm.css'; // We can reuse the same modal styling or create a new one

const CreditForm = ({ onClose }) => {
  const { addCredit } = useFinance();
  const [formData, setFormData] = useState({
    title: '',
    amount: '',
    startDate: new Date().toISOString().split('T')[0],
    interestRate: '',
    interestType: 'monthly',
    installments: ''
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title || !formData.amount || !formData.interestRate || !formData.installments) return;
    
    // Convertimos la máscara visual (Ej. "2.500.000") destructurando los puntos de vuelta a formato de Computadora (2500000)
    const numericAmount = parseFloat(formData.amount.replace(/\./g, ''));
    
    addCredit({
      ...formData,
      amount: numericAmount,
      interestRate: parseFloat(formData.interestRate),
      installments: parseInt(formData.installments, 10),
    });
    onClose();
  };

  // Escucha activa de las entradas de texto del Formulario
  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // ------------------------------------------------------------------
  // MÁSCARA INTELIGENTE DE MONEDA EN TIEMPO REAL
  // ------------------------------------------------------------------
  // Intercepta las teclas presionadas en el input de Monto
  const handleAmountChange = (e) => {
    const rawValue = e.target.value.replace(/\D/g, ''); // RegEx: Extrae la Pura Matemática sin letras ni puntos
    if (!rawValue) {
      setFormData({ ...formData, amount: '' });
      return;
    }
    // Aplica la internacionalización Colombiana para inyectar puntaje miles "2.500"
    const formatted = new Intl.NumberFormat('es-CO').format(parseInt(rawValue, 10));
    setFormData({ ...formData, amount: formatted });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Registrar Crédito</h2>
          <button className="close-button" onClick={onClose}>&times;</button>
        </div>
        
        <form onSubmit={handleSubmit} className="transaction-form">
          <div className="form-group">
            <label>Nombre del Crédito</label>
            <input 
              type="text" 
              name="title" 
              value={formData.title} 
              onChange={handleChange} 
              placeholder="Ej., Préstamo Vehículo, Tarjeta" 
              required 
            />
          </div>

          <div className="form-group">
            <label>Fecha de Toma</label>
            <input 
              type="date" 
              name="startDate" 
              value={formData.startDate} 
              onChange={handleChange} 
              required 
            />
          </div>

          <div className="form-group">
            <label>Monto Prestado</label>
            <div className="amount-input-wrapper">
              <span className="currency-symbol">$</span>
              <input 
                type="text" 
                name="amount" 
                value={formData.amount} 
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
                name="interestRate" 
                value={formData.interestRate} 
                onChange={handleChange} 
                placeholder="0.0" 
                step="0.01" 
                min="0"
                required 
              />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label>Tipo</label>
              <select name="interestType" value={formData.interestType} onChange={handleChange}>
                <option value="monthly">Mensual</option>
                <option value="annual">Anual</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Número de Cuotas (Meses)</label>
            <input 
              type="number" 
              name="installments" 
              value={formData.installments} 
              onChange={handleChange} 
              placeholder="Ej. 12, 24, 36" 
              min="1"
              required 
            />
          </div>

          <div className="form-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary-button">Guardar Crédito</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreditForm;
