/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import StorageService, { isCloudDriveConfigured } from '../services/StorageService';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restaura la sesión activa de la pestaña y descifra la base de datos en RAM
  useEffect(() => {
    let active = true;
    StorageService.restoreActiveSession()
      .then((user) => {
        if (active) {
          setCurrentUser(user);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setCurrentUser(null);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const res = await StorageService.loginUser({ email, password });
    if (res.success) {
      setCurrentUser(res.user);
    }
    return res;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const res = await StorageService.registerUser({ name, email, password });
    if (res.success) {
      setCurrentUser(res.user);
    }
    return res;
  }, []);

  const enterDemoMode = useCallback(() => {
    const res = StorageService.loginDemoUser();
    if (res.success) {
      setCurrentUser(res.user);
    }
    return res;
  }, []);

  const requestPasswordReset = useCallback(async (email) => {
    return StorageService.requestPasswordReset(email);
  }, []);

  const resetPasswordWithCode = useCallback(async ({ email, code, newPassword }) => {
    return StorageService.resetPasswordWithCode({ email, code, newPassword });
  }, []);

  /**
   * Cierra sesión borrando la clave AES de RAM/sessionStorage,
   * conservando intactos los datos cifrados del usuario en localStorage.
   */
  const logout = useCallback(() => {
    StorageService.clearActiveSession();
    setCurrentUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        login,
        register,
        enterDemoMode,
        requestPasswordReset,
        resetPasswordWithCode,
        logout,
        isCloudConfigured: isCloudDriveConfigured(),
        registeredUsersCount: StorageService.getRegisteredUsersCount(),
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
};
