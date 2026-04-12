import React from 'react';
import './Navbar.css';

export default function Navbar() {
  return (
    <nav className="global-navbar">
      {/* Contenedor del Logo */}
      <div className="navbar-logo-container">
        <img 
          src="/images/logoSinFondo.png" 
          alt="Logo" 
          className="navbar-logo"
        />
      </div>
      
      {/* Texto Blanco */}
      <h1 className="navbar-title">
        Financial Manager
      </h1>
    </nav>
  );
}