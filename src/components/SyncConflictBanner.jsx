import React, { useState } from 'react';
import { useFinance } from '../context/FinanceContext';

export default function SyncConflictBanner() {
  const { saveState, resolveConflictPull, resolveConflictPush, syncNow } = useFinance();
  const [working, setWorking] = useState(false);

  if (saveState.status !== 'conflict' && saveState.status !== 'error') {
    return null;
  }

  const runAction = async (fn) => {
    setWorking(true);
    try {
      await fn();
    } catch (err) {
      console.error(err);
    } finally {
      setWorking(false);
    }
  };

  if (saveState.status === 'conflict') {
    return (
      <div
        className="glass-panel"
        style={{
          marginBottom: '20px',
          padding: '16px 20px',
          borderColor: 'rgba(245, 158, 11, 0.5)',
          background: 'rgba(245, 158, 11, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <strong style={{ color: '#fcd34d', display: 'block', marginBottom: '4px' }}>
            Conflicto detectado en tu bóveda de Google Drive
          </strong>
          <span style={{ fontSize: '0.88rem', color: 'var(--text-main)' }}>
            Tu cuenta fue actualizada desde otro navegador o dispositivo (
            {saveState.conflict?.remoteUpdatedAt
              ? new Date(saveState.conflict.remoteUpdatedAt).toLocaleString()
              : 'versión más reciente'}
            ). Elige cómo resolverlo:
          </span>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="primary-button"
            style={{ background: '#059669' }}
            disabled={working}
            onClick={() => runAction(resolveConflictPull)}
          >
            Descargar versión de Drive
          </button>
          <button
            type="button"
            className="primary-button"
            style={{ background: '#d97706' }}
            disabled={working}
            onClick={() => runAction(resolveConflictPush)}
          >
            Sobrescribir Drive con local
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="glass-panel"
      style={{
        marginBottom: '20px',
        padding: '14px 20px',
        borderColor: 'rgba(239, 68, 68, 0.45)',
        background: 'rgba(239, 68, 68, 0.1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '16px',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ fontSize: '0.88rem', color: '#fecaca' }}>
        <strong>Aviso de sincronización:</strong> {saveState.error}
      </div>
      {saveState.cloudEnabled && (
        <button
          type="button"
          className="primary-button"
          disabled={working}
          onClick={() => runAction(syncNow)}
        >
          Reintentar sincronización
        </button>
      )}
    </div>
  );
}
