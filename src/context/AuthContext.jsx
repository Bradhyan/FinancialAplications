import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth } from '../firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  updateProfile
} from 'firebase/auth';

// 1. Contexto Global de Autenticación
// Aquí controlamos la puerta de seguridad de todo el sistema
const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null); // Almacena al usuario y su información
  const [loading, setLoading] = useState(true); // Pantalla de carga mientras se verifica el token

  // Escuchador persistente de Firebase (Se ejecuta en 2do plano siempre)
  // Avisa al instante si la sesión expiró o si alguien inició sesión
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      if (user) {
        // Armamos un perfil amigable de sesión
        setCurrentUser({
          id: user.uid,
          email: user.email,
          name: user.displayName || user.email.split('@')[0] // Fallback si no tiene nombre
        });
      } else {
        setCurrentUser(null);
      }
      setLoading(false); // Quitar pantalla de carga
    });
    return unsubscribe;
  }, []);

  // Función asíncrona de Login
  const login = async (email, password) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      return { success: true };
    } catch (error) {
      if (error.code === 'auth/invalid-credential') {
        return { success: false, error: 'Credenciales inválidas, intenta de nuevo.' };
      }
      return { success: false, error: 'Ocurrió un error al iniciar sesión: ' + error.message };
    }
  };

  // Función asíncrona de Registro (incluye el nombre del usuario final)
  const register = async (email, password, name) => {
    try {
      const res = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(res.user, { displayName: name });
      return { success: true };
    } catch (error) {
      // Validaciones humanizadas para el usuario final
      if (error.code === 'auth/email-already-in-use') {
        return { success: false, error: 'Este correo electrónico ya está en uso.' };
      }
      if (error.code === 'auth/weak-password') {
        return { success: false, error: 'La contraseña es muy débil (mínimo 6 caracteres).' };
      }
      return { success: false, error: error.message };
    }
  };

  // Destruye el token de la sesión activa
  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ currentUser, login, register, logout }}>
      {/* Garantiza que la app no pinte nada hasta que termine de verificar si ya hay alguien logeado */}
      {!loading && children}
    </AuthContext.Provider>
  );
};
