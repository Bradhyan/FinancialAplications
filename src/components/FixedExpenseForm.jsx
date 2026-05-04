import React, { useState, useEffect } from 'react';
import { useFinance } from '../context/FinanceContext';
import './TransactionForm.css'; // Reusing the same modal styling

const FixedExpenseForm = ({ onClose, initialData = null }) => {
  const { addFixedExpense, updateFixedExpense } = useFinance();
  const [formData, setFormData] = useState({
    name: '',
    amount: ''
  });

  useEffect(() => {
    if (initialData) {
      // Format the initial amount for the input
      const formatted = new Intl.NumberFormat('es-CO').format(initialData.amount);
      setFormData({
        name: initialData.name,
        amount: formatted
      });
    }
  }, [initialData]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.amount) return;
    
    const numericAmount = parseFloat(formData.amount.replace(/\./g, ''));
    
    if (initialData) {
      updateFixedExpense(initialData.id, {
        name: formData.name,
        amount: numericAmount,
      });
    } else {
      addFixedExpense({
        name: formData.name,
        amount: numericAmount,
      });
    }
    
    onClose();
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleAmountChange = (e) => {
    const rawValue = e.target.value.replace(/\D/g, '');
    if (!rawValue) {
      setFormData({ ...formData, amount: '' });
      return;
    }
    const formatted = new Intl.NumberFormat('es-CO').format(parseInt(rawValue, 10));
    setFormData({ ...formData, amount: formatted });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{initialData ? 'Editar Gasto Fijo' : 'Registrar Gasto Fijo'}</h2>
          <button className="close-button" onClick={onClose}>&times;</button>
        </div>
        
        <form onSubmit={handleSubmit} className="transaction-form">
          <div className="form-group">
            <label>Nombre del Gasto Fijo</label>
            <input 
              type="text" 
              name="name" 
              value={formData.name} 
              onChange={handleChange} 
              placeholder="Ej., Arriendo, Plan Celular" 
              required 
            />
          </div>

          <div className="form-group">
            <label>Monto</label>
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

          <div className="form-actions">
            <button type="button" className="cancel-button" onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary-button">{initialData ? 'Actualizar' : 'Guardar'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default FixedExpenseForm;
