import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { MONEDAS_SOPORTADAS } from '../schema/financeSchema';
import ExcelImportModal from './ExcelImportModal';
import './Navbar.css';

export default function Navbar() {
  const { currentUser, logout } = useAuth();
  const { saveState, moneda, updateCurrency, exportToExcel, resetDemoData, syncNow } = useFinance();
  const [showImportModal, setShowImportModal] = useState(false);

  const initial = currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : 'U';

  return (
    <>
      <nav className="global-navbar">
        <div className="navbar-left">
          <div className="navbar-logo-container">
            <img
              src="/images/logoSinFondo.png"
              alt="Logo"
              className="navbar-logo"
            />
          </div>
          <h1 className="navbar-title">Financial Manager</h1>
        </div>

        <div className="navbar-center">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
            Dashboard
          </NavLink>
          <NavLink to="/presupuesto" className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
            Presupuesto
          </NavLink>
          <NavLink to="/transactions" className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
            Movimientos
          </NavLink>
          <NavLink to="/cuentas" className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
            Cuentas
          </NavLink>
        </div>

        <div className="navbar-right">
          {currentUser && (
            <div className="navbar-user-profile">
              <button
                type="button"
                className="navbar-excel-btn"
                onClick={() => setShowImportModal(true)}
                title="Importar Excel (.xlsx) o Respaldo JSON"
              >
                Importar / Respaldo
              </button>
              <button
                type="button"
                className="navbar-excel-btn export"
                onClick={exportToExcel}
                title="Descargar copia completa en Excel (.xlsx)"
              >
                Exportar .xlsx
              </button>

              <select
                className="navbar-currency-select"
                value={moneda}
                onChange={(e) => updateCurrency(e.target.value)}
                title="Moneda principal"
                aria-label="Moneda principal"
              >
                {MONEDAS_SOPORTADAS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.code}
                  </option>
                ))}
              </select>

              {currentUser.isDemo ? (
                <button
                  type="button"
                  className="sync-pill local"
                  onClick={resetDemoData}
                  title="Restaurar datos iniciales de la demo"
                >
                  <span className="sync-dot" />
                  <span className="sync-text">Demo · Reiniciar</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (saveState.cloudEnabled) syncNow().catch(() => {});
                  }}
                  className={`sync-pill ${
                    saveState.status === 'error' || saveState.status === 'conflict'
                      ? 'error'
                      : saveState.status === 'saving' ||
                          saveState.status === 'syncing' ||
                          saveState.status === 'pending'
                        ? 'syncing'
                        : 'synced'
                  }`}
                  title={
                    saveState.cloudEnabled
                      ? saveState.lastSavedAt
                        ? `Google Drive + AES-256-GCM · Última sincronización: ${new Date(saveState.lastSavedAt).toLocaleString()} (clic para sincronizar ahora)`
                        : 'Sincronización automática con Google Drive (AES-256-GCM)'
                      : 'Modo local cifrado AES-256-GCM (configura VITE_DRIVE_SCRIPT_URL en .env para multi-navegador)'
                  }
                >
                  <span className="sync-dot" />
                  <span className="sync-text">
                    {saveState.status === 'conflict'
                      ? 'Conflicto Drive'
                      : saveState.status === 'error'
                        ? 'Error Drive'
                        : saveState.status === 'syncing'
                          ? 'Sincronizando...'
                          : saveState.status === 'pending' || saveState.status === 'saving'
                            ? 'Cifrando...'
                            : saveState.cloudEnabled
                              ? 'Drive · AES-256'
                              : 'Local · AES-256'}
                  </span>
                </button>
              )}

              <span className="navbar-user-name">{currentUser.name || 'Usuario'}</span>
              <div className="navbar-avatar">{initial}</div>

              <button
                className="navbar-logout-button"
                onClick={logout}
                title="Cerrar sesión (tus datos se mantienen guardados)"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
              </button>
            </div>
          )}
        </div>
      </nav>

      {showImportModal && <ExcelImportModal onClose={() => setShowImportModal(false)} />}
    </>
  );
}
