import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import './TransactionForm.css';

const ExcelImportModal = ({ onClose }) => {
  const { importFromExcel, importFromJson, exportToExcel, exportToJson, selectedMonth } = useFinance();
  const [file, setFile] = useState(null);
  const [generateMovements, setGenerateMovements] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const isJsonFile = file?.name?.toLowerCase().endsWith('.json');

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    setError('');
    setResult(null);
    if (selected) {
      setFile(selected);
    }
  };

  const handleImport = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Selecciona un archivo .xlsx, .xls o .json primero.');
      return;
    }

    setImporting(true);
    setError('');
    try {
      const summary = isJsonFile
        ? await importFromJson(file)
        : await importFromExcel(file, {
            generateMonthlyMovements: generateMovements,
            targetMonth: selectedMonth,
          });
      setResult(summary);
    } catch (err) {
      setError(err.message || 'No se pudo leer el archivo seleccionado.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px' }}>
        <div className="modal-header">
          <h2>Importar / Respaldar Datos</h2>
          <button className="close-button" onClick={onClose}>&times;</button>
        </div>

        <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: '16px' }}>
          Compatible con tu plantilla de Excel (<strong>Presupuesto Mensual y Anual</strong> +{' '}
          <strong>Flujo de caja 6 meses</strong>), copias exportadas en <code>.xlsx</code> y respaldos
          portables <code>finanzas_db.json</code> para mover tus datos entre dispositivos.
        </p>

        {/* Botones rápidos de descarga de respaldo */}
        <div
          style={{
            display: 'flex',
            gap: '10px',
            marginBottom: '18px',
            padding: '12px',
            borderRadius: '10px',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid var(--border-glass)',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Descargar respaldo de tu cuenta:
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              className="navbar-excel-btn export"
              style={{ display: 'inline-flex' }}
              onClick={exportToExcel}
            >
              Exportar .xlsx
            </button>
            <button
              type="button"
              className="navbar-excel-btn"
              style={{ display: 'inline-flex' }}
              onClick={exportToJson}
            >
              Respaldo .json
            </button>
          </div>
        </div>

        {error && (
          <div
            style={{
              background: 'var(--danger-bg)',
              color: '#fca5a5',
              padding: '10px 12px',
              borderRadius: '8px',
              marginBottom: '14px',
              fontSize: '0.88rem',
            }}
          >
            {error}
          </div>
        )}

        {result ? (
          <div
            style={{
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              padding: '16px',
              borderRadius: '10px',
            }}
          >
            <h4 style={{ color: '#6ee7b7', marginBottom: '10px' }}>
              Importación completada y guardada en tu cuenta
            </h4>
            <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.88rem' }}>
              <li>Origen detectado: <strong>{result.sheetsDetected.join(', ')}</strong></li>
              <li>Rubros de presupuesto: <strong>{result.presupuestos}</strong></li>
              <li>Movimientos cargados: <strong>{result.movimientos}</strong></li>
              {result.cuentas > 0 && <li>Cuentas restauradas: <strong>{result.cuentas}</strong></li>}
              {result.generatedMovements > 0 && (
                <li>Movimientos generados para {selectedMonth}: <strong>{result.generatedMovements}</strong></li>
              )}
            </ul>
            <div className="form-actions" style={{ marginTop: '16px' }}>
              <button type="button" className="primary-button" onClick={onClose}>
                Listo
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleImport} className="transaction-form">
            <div className="form-group">
              <label htmlFor="excel-file-input">Subir archivo (.xlsx, .xls o .json)</label>
              <input
                id="excel-file-input"
                type="file"
                accept=".xlsx,.xls,.json"
                onChange={handleFileChange}
                required
              />
            </div>

            {!isJsonFile && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  fontSize: '0.85rem',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={generateMovements}
                  onChange={(e) => setGenerateMovements(e.target.checked)}
                  style={{ width: '16px', height: '16px', marginTop: '3px' }}
                />
                <span>
                  Si el Excel solo contiene presupuesto (sin hoja de Movimientos), registrar los
                  rubros con valor &gt; 0 como movimientos iniciales de <strong>{selectedMonth}</strong>.
                </span>
              </label>
            )}

            <div className="form-actions">
              <button type="button" className="cancel-button" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="primary-button" disabled={importing || !file}>
                {importing ? 'Importando...' : isJsonFile ? 'Restaurar JSON' : 'Importar Excel'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default ExcelImportModal;
