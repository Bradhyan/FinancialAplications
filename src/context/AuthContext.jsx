import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';

// 1. Contexto Global de Autenticación
// Aquí controlamos la puerta de seguridad de todo el sistema
const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null); // Almacena al usuario y su información
  const [loading, setLoading] = useState(true); // Pantalla de carga mientras se verifica el token

  // Escuchador persistente de Supabase (Se ejecuta en 2do plano siempre)
  // Avisa al instante si la sesión expiró o si alguien inició sesión
  useEffect(() => {
    // Al cargar la app, obtener la sesión actual si existe
    const getSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setCurrentUser({
          id: session.user.id,
          email: session.user.email,
          name: session.user.user_metadata?.full_name || session.user.email.split('@')[0]
        });
      }
      setLoading(false);
    };

    getSession();

    // Escuchar cambios de estado de autenticación
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session?.user) {
          setCurrentUser({
            id: session.user.id,
            email: session.user.email,
            name: session.user.user_metadata?.full_name || session.user.email.split('@')[0]
          });
        } else {
          setCurrentUser(null);
        }
        setLoading(false);
      }
    );

    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  // Función asíncrona de Login
  const login = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    
    if (error) {
      if (error.message.includes('Invalid login credentials')) {
        return { success: false, error: 'Credenciales inválidas, intenta de nuevo.' };
      }
      return { success: false, error: 'Ocurrió un error al iniciar sesión: ' + error.message };
    }
    
    return { success: true };
  };

  // Función asíncrona de Registro (incluye el nombre del usuario final)
  const register = async (email, password, name) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: name
        }
      }
    });

    if (error) {
      // Validaciones humanizadas para el usuario final
      if (error.message.includes('User already registered')) {
        return { success: false, error: 'Este correo electrónico ya está en uso.' };
      }
      if (error.message.includes('Password should be at least')) {
        return { success: false, error: 'La contraseña es muy débil (mínimo 6 caracteres).' };
      }
      return { success: false, error: error.message };
    }

    return { success: true };
  };

  // Destruye el token de la sesión activa
  const logout = async () => {
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ currentUser, login, register, logout }}>
      {/* Garantiza que la app no pinte nada hasta que termine de verificar si ya hay alguien logeado */}
      {!loading && children}
    </AuthContext.Provider>
  );
};
