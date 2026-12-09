import React from 'react';
import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import Footer from './Footer';
import SyncConflictBanner from './SyncConflictBanner';
import './Layout.css';

const Layout = () => {
  return (
    <>
      <Navbar />
      <div className="layout-container">
        <main className="main-content">
          <div className="content-wrapper">
            <SyncConflictBanner />
            <Outlet />
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
};

export default Layout;
