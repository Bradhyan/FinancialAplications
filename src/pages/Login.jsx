import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Login.css';

const Login = () => {
  const { login, register, enterDemoMode } = useAuth();
  const [isLogin, setIsLogin] = useState(true);
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);

    try {
      const res = isLogin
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

  const handleDemo = () => {
    enterDemoMode();
    navigate('/');
  };

  return (
    <div className="login-container">
      <div className="login-box glass-panel animate-fade-in">
        <div className="login-header">
          <img
            src="/images/logoSinFondo.png"
            alt="Financial Manager"
            className="login-logo"
          />
          <h2>{isLogin ? 'Iniciar Sesión' : 'Crear Cuenta Local'}</h2>
          <p>
            {isLogin
              ? 'Accede a tu dashboard personal con tus datos guardados en este navegador.'
              : 'Crea tu cuenta personal aislada. Tus datos se conservan aunque cierres sesión.'}
          </p>
        </div>

        {error && <div className="error-message">{error}</div>}

        <form onSubmit={handleSubmit} className="login-form">
          {!isLogin && (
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
            <label htmlFor="auth-password">Contraseña</label>
            <input
              id="auth-password"
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              placeholder="Mínimo 6 caracteres"
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              required
            />
          </div>

          <button type="submit" className="primary-button login-button" disabled={busy}>
            {busy ? 'Procesando...' : isLogin ? 'Ingresar a mi Dashboard' : 'Crear Cuenta y Entrar'}
          </button>
        </form>

        <div className="login-footer">
          <p>
            {isLogin ? '¿Aún no tienes cuenta?' : '¿Ya tienes una cuenta registrada?'}
            <button
              type="button"
              className="text-button toggle-auth-btn"
              onClick={() => {
                setIsLogin(!isLogin);
                setError('');
              }}
            >
              {isLogin ? 'Regístrate aquí' : 'Inicia sesión'}
            </button>
          </p>
        </div>

        <div className="login-divider">
          <span>o explora el portafolio al instante</span>
        </div>

        <button type="button" className="secondary-full-button" onClick={handleDemo}>
          Probar Demo con datos de ejemplo
        </button>

        <div className="local-persistence-note">
          <strong>Cifrado local AES-256-GCM:</strong> Cada cuenta cifra su propio{' '}
          <code>finanzas_db.json</code> con una clave derivada de tu contraseña (PBKDF2) y lo conserva al cerrar sesión.
          Recuerda tu contraseña o descarga respaldos en <code>.xlsx</code> / <code>.json</code> periódicamente.
        </div>
      </div>
    </div>
  );
};

export default Login;
