import React, { useMemo, useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import {
  GRUPOS_GASTO,
  PERIODICIDADES,
  formatMonthLabel,
  getEffectiveBudgetEntry,
  toAnnualAmount,
} from '../schema/financeSchema';
import { getProjectedItemAmount } from '../utils/financeCalculations';
import { formatCurrency } from '../utils/currency';
import ExcelImportModal from '../components/ExcelImportModal';
import './Budget.css';

/**
 * Fila inline dentro de cada tabla de Presupuesto para agregar nuevos ítems directamente en ese grupo.
 */
const InlineAddSectionItem = ({ tipo, grupo, isDebtGroup = false, placeholder, onAdd }) => {
  const [open, setOpen] = useState(false);
  const [categoria, setCategoria] = useState('');
  const [clasificacion, setClasificacion] = useState(isDebtGroup ? 'DEUDA' : 'E');
  const [periodicidad, setPeriodicidad] = useState('Mensual');
  const [monto, setMonto] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!categoria.trim()) return;
    onAdd({
      tipo,
      grupo,
      categoria: categoria.trim(),
      clasificacion: tipo === 'gasto' ? (isDebtGroup ? 'DEUDA' : clasificacion) : null,
      periodicidad,
      monto_periodico: parseFloat(monto) || 0,
    });
    setCategoria('');
    setMonto('');
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="card-inline-add-trigger"
        onClick={() => setOpen(true)}
      >
        + Agregar nuevo
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="card-inline-add-form">
      <input
        type="text"
        placeholder={placeholder || 'Nombre del rubro'}
        value={categoria}
        onChange={(e) => setCategoria(e.target.value)}
        autoFocus
        required
      />

      {tipo === 'gasto' && !isDebtGroup && (
        <select
          className="inline-select compact"
          value={clasificacion}
          onChange={(e) => setClasificacion(e.target.value)}
        >
          <option value="E">E</option>
          <option value="NE">NE</option>
        </select>
      )}

      <select
        className="inline-select"
        value={periodicidad}
        onChange={(e) => setPeriodicidad(e.target.value)}
      >
        {PERIODICIDADES.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>

      <input
        type="number"
        min="0"
        step="any"
        className="inline-number"
        placeholder="Monto"
        value={monto}
        onChange={(e) => setMonto(e.target.value)}
      />

      <button type="submit" className="mini-add-confirm">
        Guardar
      </button>
      <button
        type="button"
        className="mini-add-cancel"
        onClick={() => {
          setOpen(false);
          setCategoria('');
          setMonto('');
        }}
      >
        ×
      </button>
    </form>
  );
};

const Budget = () => {
  const {
    presupuestos,
    budgetSummary,
    sixMonthWindow,
    sixMonthCashFlow,
    addBudgetItem,
    updateBudgetItem,
    updateBudgetSixMonthCell,
    deleteBudgetItem,
    seedMovementsFromBudget,
    exportToExcel,
    selectedMonth,
    setSelectedMonth,
    moneda,
  } = useFinance();

  const [activeTab, setActiveTab] = useState('anual'); // 'anual' | 'flujo6'
  const [showImportModal, setShowImportModal] = useState(false);
  const [feedback, setFeedback] = useState('');

  const fmt = (val) => formatCurrency(val, moneda);

  const ingresos = useMemo(
    () => presupuestos.filter((p) => p.tipo === 'ingreso'),
    [presupuestos]
  );
  const ahorros = useMemo(
    () => presupuestos.filter((p) => p.tipo === 'ahorro'),
    [presupuestos]
  );
  const gastosByGroup = useMemo(() => {
    const map = {};
    GRUPOS_GASTO.forEach((g) => {
      map[g] = [];
    });
    presupuestos
      .filter((p) => p.tipo === 'gasto')
      .forEach((item) => {
        const g = item.grupo || 'Hogar';
        if (!map[g]) map[g] = [];
        map[g].push(item);
      });
    return map;
  }, [presupuestos]);

  const handleApplyToMonth = () => {
    const count = seedMovementsFromBudget(selectedMonth);
    setFeedback(
      count > 0
        ? `Se sincronizaron ${count} rubros vigentes en ${formatMonthLabel(selectedMonth)} con Cuenta Principal y el Dashboard.`
        : `No hay rubros vigentes con monto mayor a 0 para ${formatMonthLabel(selectedMonth)}.`
    );
    setTimeout(() => setFeedback(''), 4500);
  };

  return (
    <div className="budget-page animate-fade-in">
      <div className="page-header" style={{ alignItems: 'flex-start' }}>
        <div className="page-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0 }}>Presupuesto y Flujo de Caja</h1>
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
          <p>
            Los cambios que registres rigen desde <strong>{formatMonthLabel(selectedMonth)}</strong> en
            adelante, sin alterar meses anteriores, y se sincronizan con tu{' '}
            <strong>Dashboard</strong> y <strong>Cuenta Principal</strong>.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="primary-button"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.18)', boxShadow: 'none' }}
            onClick={() => setShowImportModal(true)}
          >
            Importar Excel
          </button>
          <button
            type="button"
            className="primary-button"
            style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.35)', color: '#6ee7b7', boxShadow: 'none' }}
            onClick={exportToExcel}
          >
            Exportar Excel
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={handleApplyToMonth}
            title="Sincroniza los rubros vigentes del presupuesto en el mes seleccionado"
          >
            Sincronizar {formatMonthLabel(selectedMonth)}
          </button>
        </div>
      </div>

      {feedback && <div className="budget-feedback glass-panel">{feedback}</div>}

      {/* Tarjetas Resumen vigentes para selectedMonth */}
      <div className="budget-summary-grid">
        <div className="glass-panel budget-kpi-card">
          <h4>Flujo de Caja ({formatMonthLabel(selectedMonth)})</h4>
          <div className="budget-kpi-row">
            <span>Ingresos</span>
            <strong className="text-success">
              {fmt(budgetSummary.ingresosMensual)} / mes · {fmt(budgetSummary.ingresosAnual)} / año
            </strong>
          </div>
          <div className="budget-kpi-row">
            <span>Gastos</span>
            <strong className="text-danger">
              {fmt(budgetSummary.gastosMensual)} / mes · {fmt(budgetSummary.gastosAnual)} / año
            </strong>
          </div>
          <div className="budget-kpi-row highlight">
            <span>Flujo de Caja Libre</span>
            <strong className={budgetSummary.flujoCajaLibreMensual >= 0 ? 'text-success' : 'text-danger'}>
              {fmt(budgetSummary.flujoCajaLibreMensual)} / mes · {fmt(budgetSummary.flujoCajaLibreAnual)} / año
            </strong>
          </div>
        </div>

        <div className="glass-panel budget-kpi-card">
          <h4>Flujo de Caja con Ahorro</h4>
          <div className="budget-kpi-row">
            <span>Ingresos</span>
            <strong>{fmt(budgetSummary.ingresosMensual)} / mes</strong>
          </div>
          <div className="budget-kpi-row">
            <span>Meta de Ahorro</span>
            <strong style={{ color: '#818cf8' }}>
              {fmt(budgetSummary.ahorroMensual)} / mes · {fmt(budgetSummary.ahorroAnual)} / año
            </strong>
          </div>
          <div className="budget-kpi-row highlight">
            <span>Disponible para Gastos</span>
            <strong>
              {fmt(budgetSummary.disponibleTrasAhorroMensual)} / mes · {fmt(budgetSummary.disponibleTrasAhorroAnual)} / año
            </strong>
          </div>
        </div>

        <div className="glass-panel budget-kpi-card">
          <h4>Clasificación de Gastos (Anual)</h4>
          <div className="budget-kpi-row">
            <span>Esenciales (E)</span>
            <strong className="text-success">{fmt(budgetSummary.esencialesAnual)}</strong>
          </div>
          <div className="budget-kpi-row">
            <span>No Esenciales (NE)</span>
            <strong style={{ color: '#fbbf24' }}>{fmt(budgetSummary.noEsencialesAnual)}</strong>
          </div>
          <div className="budget-kpi-row highlight">
            <span>Créditos / Deudas</span>
            <strong className="text-danger">{fmt(budgetSummary.deudasAnual)}</strong>
          </div>
        </div>
      </div>

      {/* Selector de Pestañas (Hoja 1 / Hoja 2) */}
      <div className="transactions-filters">
        <button
          className={`filter-btn ${activeTab === 'anual' ? 'active' : ''}`}
          onClick={() => setActiveTab('anual')}
        >
          Presupuesto Mensual y Anual
        </button>
        <button
          className={`filter-btn ${activeTab === 'flujo6' ? 'active' : ''}`}
          onClick={() => setActiveTab('flujo6')}
        >
          Flujo de Caja ({sixMonthWindow[0]?.label} – {sixMonthWindow[5]?.label})
        </button>
      </div>

      {activeTab === 'anual' ? (
        <>
          {/* Ingresos y Ahorro */}
          <div className="budget-two-col">
            <div className="glass-panel budget-section-card">
              <div className="budget-section-header">
                <h3>Fuentes de Ingreso</h3>
                <span className="text-success">{fmt(budgetSummary.ingresosMensual)} / mes</span>
              </div>
              <div className="table-responsive">
                <table className="budget-table">
                  <thead>
                    <tr>
                      <th>Concepto</th>
                      <th>Periodicidad</th>
                      <th>Monto</th>
                      <th>Mensual</th>
                      <th>Anual</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ingresos.map((item) => {
                      const eff = getEffectiveBudgetEntry(item, selectedMonth);
                      return (
                        <tr key={item.id}>
                          <td>
                            <span>{item.categoria}</span>
                            {item.fecha_inicio && (
                              <span className="vigencia-badge">Desde {formatMonthLabel(item.fecha_inicio)}</span>
                            )}
                          </td>
                          <td>
                            <select
                              className="inline-select"
                              value={eff.periodicidad}
                              onChange={(e) => updateBudgetItem(item.id, { periodicidad: e.target.value })}
                            >
                              {PERIODICIDADES.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="inline-number"
                              value={eff.monto_periodico}
                              onChange={(e) =>
                                updateBudgetItem(item.id, { monto_periodico: parseFloat(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="num-col">{fmt(eff.limite_mensual)}</td>
                          <td className="num-col">{fmt(toAnnualAmount(eff.monto_periodico, eff.periodicidad))}</td>
                          <td>
                            <button className="mini-del-btn" onClick={() => deleteBudgetItem(item.id)} title="Eliminar">
                              ×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <InlineAddSectionItem
                tipo="ingreso"
                grupo="Ingresos"
                placeholder="Nuevo ingreso (ej. Freelance, Arriendo recibido)"
                onAdd={addBudgetItem}
              />
            </div>

            <div className="glass-panel budget-section-card">
              <div className="budget-section-header">
                <h3>Meta de Ahorro</h3>
                <span style={{ color: '#818cf8' }}>{fmt(budgetSummary.ahorroMensual)} / mes</span>
              </div>
              <div className="table-responsive">
                <table className="budget-table">
                  <thead>
                    <tr>
                      <th>Concepto</th>
                      <th>Periodicidad</th>
                      <th>Monto</th>
                      <th>Mensual</th>
                      <th>Anual</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ahorros.map((item) => {
                      const eff = getEffectiveBudgetEntry(item, selectedMonth);
                      return (
                        <tr key={item.id}>
                          <td>
                            <span>{item.categoria}</span>
                            {item.fecha_inicio && (
                              <span className="vigencia-badge">Desde {formatMonthLabel(item.fecha_inicio)}</span>
                            )}
                          </td>
                          <td>
                            <select
                              className="inline-select"
                              value={eff.periodicidad}
                              onChange={(e) => updateBudgetItem(item.id, { periodicidad: e.target.value })}
                            >
                              {PERIODICIDADES.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="inline-number"
                              value={eff.monto_periodico}
                              onChange={(e) =>
                                updateBudgetItem(item.id, { monto_periodico: parseFloat(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="num-col">{fmt(eff.limite_mensual)}</td>
                          <td className="num-col">{fmt(toAnnualAmount(eff.monto_periodico, eff.periodicidad))}</td>
                          <td>
                            <button className="mini-del-btn" onClick={() => deleteBudgetItem(item.id)} title="Eliminar">
                              ×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <InlineAddSectionItem
                tipo="ahorro"
                grupo="Ahorro"
                placeholder="Nueva meta (ej. Fondo de emergencia, Viaje)"
                onAdd={addBudgetItem}
              />
            </div>
          </div>

          {/* Grupos de Gastos */}
          <div className="budget-groups-grid">
            {Object.entries(gastosByGroup).map(([groupName, items]) => {
              const totalMensual = items.reduce(
                (sum, i) => sum + (Number(getEffectiveBudgetEntry(i, selectedMonth).limite_mensual) || 0),
                0
              );
              const isDebtGroup = groupName === 'Créditos/ Deudas';
              return (
                <div key={groupName} className="glass-panel budget-section-card">
                  <div className="budget-section-header">
                    <h3>{groupName}</h3>
                    <span className="text-danger">{fmt(totalMensual)} / mes</span>
                  </div>
                  <div className="table-responsive">
                    <table className="budget-table">
                      <thead>
                        <tr>
                          <th>Gasto</th>
                          <th>E/NE</th>
                          <th>Periodicidad</th>
                          <th>Monto</th>
                          <th>Mensual</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => {
                          const eff = getEffectiveBudgetEntry(item, selectedMonth);
                          return (
                            <tr key={item.id}>
                              <td>
                                <span>{item.categoria}</span>
                                {item.fecha_inicio && (
                                  <span className="vigencia-badge">Desde {formatMonthLabel(item.fecha_inicio)}</span>
                                )}
                              </td>
                              <td>
                                {isDebtGroup ? (
                                  <span className="pill-deuda">DEUDA</span>
                                ) : (
                                  <select
                                    className="inline-select compact"
                                    value={item.clasificacion || 'NE'}
                                    onChange={(e) =>
                                      updateBudgetItem(item.id, { clasificacion: e.target.value })
                                    }
                                  >
                                    <option value="E">E</option>
                                    <option value="NE">NE</option>
                                  </select>
                                )}
                              </td>
                              <td>
                                <select
                                  className="inline-select"
                                  value={eff.periodicidad}
                                  onChange={(e) =>
                                    updateBudgetItem(item.id, { periodicidad: e.target.value })
                                  }
                                >
                                  {PERIODICIDADES.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  className="inline-number"
                                  value={eff.monto_periodico}
                                  onChange={(e) =>
                                    updateBudgetItem(item.id, {
                                      monto_periodico: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                />
                              </td>
                              <td className="num-col">{fmt(eff.limite_mensual)}</td>
                              <td>
                                <button
                                  className="mini-del-btn"
                                  onClick={() => deleteBudgetItem(item.id)}
                                  title="Eliminar rubro"
                                >
                                  ×
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <InlineAddSectionItem
                    tipo="gasto"
                    grupo={groupName}
                    isDebtGroup={isDebtGroup}
                    placeholder={
                      isDebtGroup
                        ? 'Nuevo crédito o deuda (ej. Préstamo libre inversión)'
                        : `Nuevo gasto en ${groupName}`
                    }
                    onAdd={addBudgetItem}
                  />
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* TAB 2: Flujo de Caja (6 meses con nombres reales de mes) */
        <div className="glass-panel budget-section-card">
          <div className="budget-section-header">
            <h3>
              Proyección Editable de Flujo de Caja ({sixMonthWindow[0]?.label} – {sixMonthWindow[5]?.label})
            </h3>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Cada rubro aplica solo desde su mes de inicio; ajusta meses puntuales directamente en cada celda.
            </span>
          </div>

          <div className="table-responsive">
            <table className="budget-table six-month-table">
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th>Grupo</th>
                  <th>Base ({formatMonthLabel(selectedMonth)})</th>
                  {sixMonthWindow.map((w) => (
                    <th key={w.monthKey}>{w.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="section-divider-row">
                  <td colSpan="9">INGRESOS</td>
                </tr>
                {ingresos.map((item) => {
                  const baseVal = getEffectiveBudgetEntry(item, selectedMonth).limite_mensual;
                  return (
                    <tr key={item.id}>
                      <td>{item.categoria}</td>
                      <td style={{ color: 'var(--text-muted)' }}>Ingresos</td>
                      <td className="num-col">{fmt(baseVal)}</td>
                      {sixMonthWindow.map((w) => (
                        <td key={w.monthKey}>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            className="inline-number compact"
                            value={getProjectedItemAmount(item, w.monthKey, w.index, selectedMonth)}
                            onChange={(e) =>
                              updateBudgetSixMonthCell(item.id, w.monthKey, e.target.value)
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr className="subtotal-row income">
                  <td colSpan="2">Total Ingresos</td>
                  <td className="num-col">{fmt(budgetSummary.ingresosMensual)}</td>
                  {sixMonthCashFlow.map((m) => (
                    <td key={m.monthKey} className="num-col">{fmt(m.ingresos)}</td>
                  ))}
                </tr>

                <tr className="section-divider-row">
                  <td colSpan="9">GASTOS</td>
                </tr>
                {Object.entries(gastosByGroup).map(([groupName, items]) =>
                  items.map((item) => {
                    const baseVal = getEffectiveBudgetEntry(item, selectedMonth).limite_mensual;
                    return (
                      <tr key={item.id}>
                        <td>{item.categoria}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{groupName}</td>
                        <td className="num-col">{fmt(baseVal)}</td>
                        {sixMonthWindow.map((w) => (
                          <td key={w.monthKey}>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              className="inline-number compact"
                              value={getProjectedItemAmount(item, w.monthKey, w.index, selectedMonth)}
                              onChange={(e) =>
                                updateBudgetSixMonthCell(item.id, w.monthKey, e.target.value)
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })
                )}

                <tr className="subtotal-row expense">
                  <td colSpan="2">Total Gastos</td>
                  <td className="num-col">{fmt(budgetSummary.gastosMensual)}</td>
                  {sixMonthCashFlow.map((m) => (
                    <td key={m.monthKey} className="num-col">{fmt(m.gastos)}</td>
                  ))}
                </tr>

                <tr className="subtotal-row net">
                  <td colSpan="2">Flujo de Caja Libre</td>
                  <td className="num-col">{fmt(budgetSummary.flujoCajaLibreMensual)}</td>
                  {sixMonthCashFlow.map((m) => (
                    <td
                      key={m.monthKey}
                      className="num-col"
                      style={{ color: m.flujoCaja >= 0 ? 'var(--success)' : 'var(--danger)' }}
                    >
                      {fmt(m.flujoCaja)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showImportModal && <ExcelImportModal onClose={() => setShowImportModal(false)} />}
    </div>
  );
};

export default Budget;
