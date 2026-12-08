import React, { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { GRUPOS_GASTO } from '../schema/financeSchema';
import { formatNumberInput, parseFormattedNumber } from '../utils/currency';
import './TransactionForm.css';

const TransactionForm = ({ onClose, defaultTipo = 'gasto' }) => {
  const { addMovement, cuentas, categorias } = useFinance();

  const initialGroup = GRUPOS_GASTO[0];
  const initialExpenseSubcats = categorias.gastos.filter((g) => g.grupo === initialGroup);

  const [formData, setFormData] = useState({
    tipo: defaultTipo,
    fecha: new Date().toISOString().split('T')[0],
    cuenta_id: cuentas[0]?.id || '',
    cuenta_destino_id: cuentas[1]?.id || '',
    categoria:
      defaultTipo === 'ingreso'
        ? categorias.ingresos[0] || 'Salario'
        : defaultTipo === 'transferencia'
          ? 'Transferencia'
          : initialGroup,
    subcategoria: defaultTipo === 'gasto' ? initialExpenseSubcats[0]?.nombre || '' : '',
    clasificacion: defaultTipo === 'gasto' ? initialExpenseSubcats[0]?.clasificacion || 'E' : null,
    monto: '',
    descripcion: '',
  });

  const subcategoriasDelGrupo = useMemo(
    () => categorias.gastos.filter((g) => g.grupo === formData.categoria),
    [categorias.gastos, formData.categoria]
  );

  const handleTypeChange = (nextTipo) => {
    if (nextTipo === 'ingreso') {
      setFormData((prev) => ({
        ...prev,
        tipo: 'ingreso',
        categoria: categorias.ingresos[0] || 'Salario',
        subcategoria: '',
        clasificacion: null,
      }));
    } else if (nextTipo === 'transferencia') {
      const dest = cuentas.find((c) => c.id !== formData.cuenta_id)?.id || '';
      setFormData((prev) => ({
        ...prev,
        tipo: 'transferencia',
        categoria: 'Transferencia',
        subcategoria: '',
        clasificacion: null,
        cuenta_destino_id: dest,
      }));
    } else {
      const subs = categorias.gastos.filter((g) => g.grupo === GRUPOS_GASTO[0]);
      setFormData((prev) => ({
        ...prev,
        tipo: 'gasto',
        categoria: GRUPOS_GASTO[0],
        subcategoria: subs[0]?.nombre || '',
        clasificacion: subs[0]?.clasificacion || 'E',
      }));
    }
  };

  const handleGroupChange = (e) => {
    const grupo = e.target.value;
    const subs = categorias.gastos.filter((g) => g.grupo === grupo);
    setFormData((prev) => ({
      ...prev,
      categoria: grupo,
      subcategoria: subs[0]?.nombre || '',
      clasificacion: grupo === 'Créditos/ Deudas' ? 'DEUDA' : subs[0]?.clasificacion || 'NE',
    }));
  };

  const handleSubcategoryChange = (e) => {
    const subName = e.target.value;
    const found = subcategoriasDelGrupo.find((s) => s.nombre === subName);
    setFormData((prev) => ({
      ...prev,
      subcategoria: subName,
      clasificacion:
        prev.categoria === 'Créditos/ Deudas'
          ? 'DEUDA'
          : found?.clasificacion || prev.clasificacion || 'NE',
    }));
  };

  const handleAmountChange = (e) => {
    setFormData((prev) => ({
      ...prev,
      monto: formatNumberInput(e.target.value),
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const numericAmount = parseFormattedNumber(formData.monto);
    if (!numericAmount || numericAmount <= 0) return;
    if (formData.tipo === 'transferencia' && formData.cuenta_id === formData.cuenta_destino_id) {
      return;
    }

    addMovement({
      fecha: formData.fecha,
      tipo: formData.tipo,
      categoria: formData.categoria,
      subcategoria: formData.tipo === 'gasto' ? formData.subcategoria || null : null,
      clasificacion: formData.tipo === 'gasto' ? formData.clasificacion : null,
      cuenta_id: formData.cuenta_id,
      cuenta_destino_id: formData.tipo === 'transferencia' ? formData.cuenta_destino_id : null,
      monto: numericAmount,
      descripcion:
        formData.descripcion.trim() ||
        (formData.tipo === 'gasto'
          ? formData.subcategoria || formData.categoria
          : formData.tipo === 'transferencia'
            ? 'Transferencia entre cuentas'
            : formData.categoria),
    });

    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
        <div className="modal-header">
          <h2>Registrar Movimiento</h2>
          <button className="close-button" onClick={onClose}>&times;</button>
        </div>

        <form onSubmit={handleSubmit} className="transaction-form">
          <div className="type-toggle">
            <button
              type="button"
              className={`toggle-btn ${formData.tipo === 'gasto' ? 'active expense' : ''}`}
              onClick={() => handleTypeChange('gasto')}
            >
              Gasto
            </button>
            <button
              type="button"
              className={`toggle-btn ${formData.tipo === 'ingreso' ? 'active income' : ''}`}
              onClick={() => handleTypeChange('ingreso')}
            >
              Ingreso
            </button>
            <button
              type="button"
              className={`toggle-btn ${formData.tipo === 'transferencia' ? 'active' : ''}`}
              onClick={() => handleTypeChange('transferencia')}
              disabled={cuentas.length < 2}
              title={cuentas.length < 2 ? 'Crea al menos 2 cuentas para transferir' : ''}
            >
              Transferencia
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="form-group">
              <label>Fecha</label>
              <input
                type="date"
                value={formData.fecha}
                onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label>Monto</label>
              <div className="amount-input-wrapper">
                <span className="currency-symbol">$</span>
                <input
                  type="text"
                  value={formData.monto}
                  onChange={handleAmountChange}
                  placeholder="0"
                  required
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: formData.tipo === 'transferencia' ? '1fr 1fr' : '1fr', gap: '12px' }}>
            <div className="form-group">
              <label>{formData.tipo === 'transferencia' ? 'Cuenta Origen' : 'Cuenta'}</label>
              <select
                value={formData.cuenta_id}
                onChange={(e) => setFormData({ ...formData, cuenta_id: e.target.value })}
                required
              >
                {cuentas.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.nombre}
                  </option>
                ))}
              </select>
            </div>

            {formData.tipo === 'transferencia' && (
              <div className="form-group">
                <label>Cuenta Destino</label>
                <select
                  value={formData.cuenta_destino_id}
                  onChange={(e) => setFormData({ ...formData, cuenta_destino_id: e.target.value })}
                  required
                >
                  {cuentas
                    .filter((acc) => acc.id !== formData.cuenta_id)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.nombre}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {formData.tipo === 'ingreso' && (
            <div className="form-group">
              <label>Fuente de Ingreso</label>
              <select
                value={formData.categoria}
                onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
              >
                {categorias.ingresos.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formData.tipo === 'gasto' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label>Grupo de Gasto</label>
                  <select value={formData.categoria} onChange={handleGroupChange}>
                    {GRUPOS_GASTO.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Subcategoría</label>
                  <select value={formData.subcategoria} onChange={handleSubcategoryChange}>
                    {subcategoriasDelGrupo.map((sub) => (
                      <option key={sub.id} value={sub.nombre}>
                        {sub.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Clasificación (E / NE / Deuda)</label>
                <select
                  value={formData.clasificacion || 'NE'}
                  onChange={(e) => setFormData({ ...formData, clasificacion: e.target.value })}
                >
                  <option value="E">Esencial (E)</option>
                  <option value="NE">No Esencial (NE)</option>
                  <option value="DEUDA">Crédito / Deuda</option>
                </select>
              </div>
            </>
          )}

          <div className="form-group">
            <label>Descripción</label>
            <input
              type="text"
              value={formData.descripcion}
              onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
              placeholder="Ej., Pago mensual de arriendo, Mercado semanal"
            />
          </div>

          <div className="form-actions">
            <button type="button" className="cancel-button" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primary-button">
              Guardar Movimiento
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TransactionForm;
