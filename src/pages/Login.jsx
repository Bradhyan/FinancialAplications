import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Login.css';

const Login = () => {
  const {
    login,
    register,
    enterDemoMode,
    requestPasswordReset,
    resetPasswordWithCode,
    isCloudConfigured,
  } = useAuth();

  // 'login' | 'register' | 'forgot_request' | 'forgot_verify'
  const [view, setView] = useState('login');
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    resetCode: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError('');
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusy(true);

    try {
      const res =
        view === 'login'
          ? await login(formData.email, formData.password)
          : await register(formData.name, formData.email, formData.password);

      if (res.success) {
        navigate('/');
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setBusy(true);

    try {
      const res = await requestPasswordReset(formData.email);
      if (res.success) {
        setSuccessMsg(
          `Enviamos un código de 6 dígitos a ${formData.email.trim().toLowerCase()} (expira en ${res.expiresInMinutes} min). Revisa también tu carpeta de spam.`
        );
        setView('forgot_verify');
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteReset = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (formData.newPassword !== formData.confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setBusy(true);
    try {
      const res = await resetPasswordWithCode({
        email: formData.email,
        code: formData.resetCode,
        newPassword: formData.newPassword,
      });

      if (res.success) {
        setFormData((prev) => ({
          ...prev,
          password: '',
          resetCode: '',
          newPassword: '',
          confirmPassword: '',
        }));
        setSuccessMsg(
          res.dataPreserved
            ? 'Contraseña actualizada conservando el 100% de tus datos financieros. Ya puedes iniciar sesión.'
            : 'Contraseña actualizada. Como la cuenta era anterior a la actualización de recuperación, se inició una bóveda limpia (puedes re-importar tu Excel).'
        );
        setView('login');
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = () => {
    enterDemoMode();
    navigate('/');
  };

  const isForgotFlow = view === 'forgot_request' || view === 'forgot_verify';

  return (
    <div className="login-container">
      <div className="login-box glass-panel animate-fade-in">
        <div className="login-header">
          <img
            src="/images/logoSinFondo.png"
            alt="Financial Manager"
            className="login-logo"
          />
          <h2>
            {view === 'login' && 'Iniciar Sesión'}
            {view === 'register' && 'Crear Cuenta'}
            {view === 'forgot_request' && 'Recuperar Contraseña'}
            {view === 'forgot_verify' && 'Verificar Código'}
          </h2>
          <p>
            {view === 'forgot_request' &&
              'Ingresa tu correo registrado y te enviaremos un código de 6 dígitos para restablecer tu acceso sin perder tus datos.'}
            {view === 'forgot_verify' &&
              'Ingresa el código de 6 dígitos que llegó a tu correo y define tu nueva contraseña.'}
            {view === 'login' &&
              (isCloudConfigured
                ? 'Accede a tu dashboard cifrado desde cualquier navegador vía Google Drive.'
                : 'Accede a tu dashboard personal guardado en este navegador.')}
            {view === 'register' &&
              (isCloudConfigured
                ? 'Crea tu cuenta protegida con AES-256-GCM sincronizada en Google Drive.'
                : 'Crea tu cuenta personal cifrada con AES-256-GCM.')}
          </p>
        </div>

        {error && <div className="error-message">{error}</div>}
        {successMsg && <div className="success-message">{successMsg}</div>}

        {/* FLUJO 1: LOGIN / REGISTRO */}
        {!isForgotFlow && (
          <form onSubmit={handleAuthSubmit} className="login-form">
            {view === 'register' && (
              <div className="form-group">
                <label htmlFor="auth-name">Nombre completo</label>
                <input
                  id="auth-name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Ej. Bradhyan Giraldo"
                  autoComplete="name"
                  required
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="auth-email">Correo electrónico</label>
              <input
                id="auth-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="tu@correo.com"
                autoComplete="email"
                required
              />
            </div>

            <div className="form-group">
              <div className="label-row">
                <label htmlFor="auth-password">Contraseña</label>
                {view === 'login' && isCloudConfigured && (
                  <button
                    type="button"
                    className="forgot-link-btn"
                    onClick={() => {
                      setError('');
                      setSuccessMsg('');
                      setView('forgot_request');
                    }}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Mínimo 6 caracteres"
                autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                required
              />
            </div>

            <button type="submit" className="primary-button login-button" disabled={busy}>
              {busy
                ? 'Procesando...'
                : view === 'login'
                  ? 'Ingresar a mi Dashboard'
                  : 'Crear Cuenta y Entrar'}
            </button>
          </form>
        )}

        {/* FLUJO 2A: SOLICITAR CÓDIGO POR CORREO */}
        {view === 'forgot_request' && (
          <form onSubmit={handleRequestCode} className="login-form">
            <div className="form-group">
              <label htmlFor="reset-email">Correo electrónico registrado</label>
              <input
                id="reset-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="tu@correo.com"
                autoComplete="email"
                required
              />
            </div>

            <button type="submit" className="primary-button login-button" disabled={busy}>
              {busy ? 'Enviando código...' : 'Enviar código al correo'}
            </button>

            <button
              type="button"
              className="text-button back-login-btn"
              onClick={() => {
                setError('');
                setSuccessMsg('');
                setView('login');
              }}
            >
              ← Volver a iniciar sesión
            </button>
          </form>
        )}

        {/* FLUJO 2B: VERIFICAR CÓDIGO + NUEVA CONTRASEÑA */}
        {view === 'forgot_verify' && (
          <form onSubmit={handleCompleteReset} className="login-form">
            <div className="form-group">
              <label htmlFor="reset-code">Código de 6 dígitos</label>
              <input
                id="reset-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                name="resetCode"
                value={formData.resetCode}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setFormData((prev) => ({ ...prev, resetCode: digits }));
                  setError('');
                }}
                placeholder="000000"
                className="code-input"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="new-password">Nueva contraseña</label>
              <input
                id="new-password"
                type="password"
                name="newPassword"
                value={formData.newPassword}
                onChange={handleChange}
                placeholder="Mínimo 6 caracteres"
                autoComplete="new-password"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="confirm-password">Confirmar nueva contraseña</label>
              <input
                id="confirm-password"
                type="password"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Repite tu nueva contraseña"
                autoComplete="new-password"
                required
              />
            </div>

            <button type="submit" className="primary-button login-button" disabled={busy}>
              {busy ? 'Restableciendo...' : 'Cambiar contraseña'}
            </button>

            <div className="reset-secondary-actions">
              <button
                type="button"
                className="text-button back-login-btn"
                onClick={() => {
                  setError('');
                  setSuccessMsg('');
                  setView('forgot_request');
                }}
              >
                Reenviar código
              </button>
              <button
                type="button"
                className="text-button back-login-btn"
                onClick={() => {
                  setError('');
                  setSuccessMsg('');
                  setView('login');
                }}
              >
                Volver al login
              </button>
            </div>
          </form>
        )}

        {!isForgotFlow && (
          <>
            <div className="login-footer">
              <p>
                {view === 'login' ? '¿Aún no tienes cuenta?' : '¿Ya tienes una cuenta registrada?'}
                <button
                  type="button"
                  className="text-button toggle-auth-btn"
                  onClick={() => {
                    setView(view === 'login' ? 'register' : 'login');
                    setError('');
                    setSuccessMsg('');
                  }}
                >
                  {view === 'login' ? 'Regístrate aquí' : 'Inicia sesión'}
                </button>
              </p>
            </div>

            <div className="login-divider">
              <span>o explora el portafolio al instante</span>
            </div>

            <button type="button" className="secondary-full-button" onClick={handleDemo}>
              Probar Demo con datos de ejemplo
            </button>
          </>
        )}

        <div className="local-persistence-note">
          {isCloudConfigured ? (
            <>
              <strong>Bóveda cifrada en Google Drive (AES-256-GCM):</strong> Tu cuenta y tus
              finanzas se cifran en tu navegador antes de guardarse en{' '}
              <code>finanzas_vault.json</code>, permitiéndote ingresar desde cualquier dispositivo.
            </>
          ) : (
            <>
              <strong>Modo local cifrado (AES-256-GCM):</strong> Configura{' '}
              <code>VITE_DRIVE_SCRIPT_URL</code> en <code>.env</code> para habilitar el acceso
              multi-navegador respaldado en Google Drive.
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Login;
