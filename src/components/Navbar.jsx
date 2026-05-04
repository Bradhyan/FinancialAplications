import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './Navbar.css';

export default function Navbar() {
  const { currentUser, logout } = useAuth();
  const initial = currentUser?.name ? currentUser.name.charAt(0).toUpperCase() : 'U';

  return (
    <nav className="global-navbar">
      <div className="navbar-left">
        <div className="navbar-logo-container">
          <img 
            src="/images/logoSinFondo.png" 
            alt="Logo" 
            className="navbar-logo"
          />
        </div>
        <h1 className="navbar-title">
          Financial Manager
        </h1>
      </div>

      <div className="navbar-center">
        <NavLink to="/" className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
          Dashboard
        </NavLink>
        <NavLink to="/transactions" className={({ isActive }) => (isActive ? 'navbar-link active' : 'navbar-link')}>
          Transactions
        </NavLink>
      </div>
      
      <div className="navbar-right">
        {currentUser && (
          <div className="navbar-user-profile">
            <span className="navbar-user-name">{currentUser.name || 'User'}</span>
            <div className="navbar-avatar">{initial}</div>
            <button className="navbar-logout-button" onClick={logout} title="Cerrar sesión">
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
  );
}