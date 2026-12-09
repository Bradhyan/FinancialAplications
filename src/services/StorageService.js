/**
 * StorageService unificado (100% Frontend / Google Drive Apps Script Vault + Cifrado AES-256-GCM)
 *
 * Arquitectura:
 * - Si `VITE_DRIVE_SCRIPT_URL` está configurado en `.env`, los usuarios registrados y sus bóvedas
 *   cifradas (`encryptedDb`) se sincronizan automáticamente en `FinancialManagerApp/finanzas_vault.json`
 *   dentro de Google Drive, permitiendo iniciar sesión desde cualquier navegador o dispositivo.
 * - Si `VITE_DRIVE_SCRIPT_URL` no está configurado, funciona de forma transparente en modo local cifrado.
 * - Las contraseñas se derivan localmente con PBKDF2-SHA256 (150,000 iteraciones) y el JSON financiero
 *   se cifra localmente con AES-256-GCM antes de tocar `localStorage` o enviarse a Google Drive.
 * - Lecturas y escrituras en la UI ocurren en 0 ms desde RAM + caché local cifrada, sincronizando
 *   hacia Google Drive en segundo plano con validación optimista de conflictos (`updatedAt`).
 */

import {
  createDefaultDatabase,
  generateId,
  normalizeDatabase,
  toMonthlyAmount,
} from '../schema/financeSchema.js';
import {
  decryptJsonPayload,
  deriveAesKeyFromPassword,
  encryptJsonPayload,
  exportKeyToBase64,
  generateRandomAesKey,
  generateRandomSalt,
  hashPasswordPBKDF2,
  importKeyFromBase64,
  isEncryptedEnvelope,
  isWebCryptoAvailable,
  legacyHashPasswordSHA256,
  unwrapAesKeyWithKek,
  wrapAesKeyWithKek,
} from '../utils/cryptoService.js';

const KEYS = {
  USERS: 'fm_users_v3',
  ACTIVE_SESSION: 'fm_active_session_v3',
  TAB_KEY: 'fm_tab_aes_key_v3',
  TAB_AUTH_HASH: 'fm_tab_auth_hash_v3',
  DB_PREFIX: 'fm_finanzas_db_',
  REMOTE_META_PREFIX: 'fm_remote_meta_',
};

export const DEMO_USER_ID = 'demo-portfolio';
const CLOUD_SYNC_DEBOUNCE_MS = 1200;

let cloudEndpointOverride = null;

export const setCloudEndpointOverride = (url) => {
  cloudEndpointOverride = url;
};

export const getDriveScriptUrl = () => {
  if (cloudEndpointOverride !== null) {
    return String(cloudEndpointOverride || '').trim();
  }
  try {
    return String(import.meta.env?.VITE_DRIVE_SCRIPT_URL || '').trim();
  } catch {
    return '';
  }
};

export const isCloudDriveConfigured = () => {
  const url = getDriveScriptUrl();
  return Boolean(url && url.startsWith('http') && !url.includes('TU_DEPLOYMENT_ID'));
};

const shouldUseSameOriginProxy = () => {
  if (cloudEndpointOverride !== null) return false;
  if (typeof window === 'undefined' || !window.location) return false;
  const host = window.location.hostname;
  return host !== 'localhost' && host !== '127.0.0.1' && !host.startsWith('192.168.');
};

// -----------------------------------------------------------------------------
// Datos precargados para el Modo Demo del portafolio (basados en tu Excel)
// -----------------------------------------------------------------------------
export const createDemoDatabase = () => {
  const base = createDefaultDatabase('USD');
  const currentMonth = new Date().toISOString().substring(0, 7);

  base.cuentas = [
    { id: 'cta-banco', nombre: 'Cuenta Bancaria Principal', tipo: 'banco', saldo_inicial: 4200 },
    { id: 'cta-ahorros', nombre: 'Fondo de Ahorros', tipo: 'ahorros', saldo_inicial: 1850 },
    { id: 'cta-efectivo', nombre: 'Efectivo', tipo: 'efectivo', saldo_inicial: 250 },
  ];

  const demoBudgetMap = {
    'Ingresos::Salario': { periodicidad: 'Mensual', monto: 2000 },
    'Ingresos::Bonos': { periodicidad: 'Trimestral', monto: 100 },
    'Ingresos::Dividendos': { periodicidad: 'Anual', monto: 1000 },
    'Ingresos::Comisiones': { periodicidad: 'Bimensual', monto: 200 },
    'Ingresos::Otros': { periodicidad: 'Mensual', monto: 500 },
    'Ahorro::Ahorro': { periodicidad: 'Mensual', monto: 100 },
    'Hogar::Arriendo': { periodicidad: 'Mensual', monto: 400 },
    'Hogar::Administración': { periodicidad: 'Mensual', monto: 50 },
    'Hogar::Luz': { periodicidad: 'Mensual', monto: 30 },
    'Hogar::Agua': { periodicidad: 'Mensual', monto: 30 },
    'Hogar::Gas': { periodicidad: 'Mensual', monto: 5 },
    'Hogar::Teléfono': { periodicidad: 'Mensual', monto: 20 },
    'Hogar::Internet': { periodicidad: 'Mensual', monto: 30 },
    'Hogar::TV': { periodicidad: 'Mensual', monto: 30 },
    'Comida::Mercado': { periodicidad: 'Mensual', monto: 600 },
    'Comida::Comidas por fuera': { periodicidad: 'Mensual', monto: 100 },
    'Comida::Otro': { periodicidad: 'Mensual', monto: 50 },
    'Créditos/ Deudas::Crédito Hipotecario': { periodicidad: 'Mensual', monto: 100 },
    'Créditos/ Deudas::Tarjeta de Crédito': { periodicidad: 'Mensual', monto: 50 },
    'Créditos/ Deudas::Otro': { periodicidad: 'Mensual', monto: 50 },
    'Entretenimiento::Viajes': { periodicidad: 'Semestral', monto: 1000 },
  };

  base.presupuestos = base.presupuestos.map((item) => {
    const key = `${item.grupo}::${item.categoria}`;
    const match = demoBudgetMap[key];
    if (!match) return item;
    const mensual = toMonthlyAmount(match.monto, match.periodicidad);
    const flujo = Array(6).fill(mensual);
    if (item.categoria === 'Viajes') {
      flujo[5] = 1000;
    }
    return {
      ...item,
      periodicidad: match.periodicidad,
      monto_periodico: match.monto,
      limite_mensual: mensual,
      flujo_6_meses: flujo,
    };
  });

  base.movimientos = [
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-01`,
      tipo: 'ingreso',
      categoria: 'Salario',
      subcategoria: null,
      clasificacion: null,
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 2000,
      descripcion: 'Pago de salario mensual',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-02`,
      tipo: 'gasto',
      categoria: 'Hogar',
      subcategoria: 'Arriendo',
      clasificacion: 'E',
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 400,
      descripcion: 'Arriendo apartamento',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-03`,
      tipo: 'gasto',
      categoria: 'Hogar',
      subcategoria: 'Administración',
      clasificacion: 'E',
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 50,
      descripcion: 'Administración y servicios',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-05`,
      tipo: 'gasto',
      categoria: 'Comida',
      subcategoria: 'Mercado',
      clasificacion: 'E',
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 380,
      descripcion: 'Mercado quincenal',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-06`,
      tipo: 'gasto',
      categoria: 'Comida',
      subcategoria: 'Comidas por fuera',
      clasificacion: 'NE',
      cuenta_id: 'cta-efectivo',
      cuenta_destino_id: null,
      monto: 65,
      descripcion: 'Cena fin de semana',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-07`,
      tipo: 'ingreso',
      categoria: 'Otros',
      subcategoria: null,
      clasificacion: null,
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 500,
      descripcion: 'Proyecto freelance',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-08`,
      tipo: 'transferencia',
      categoria: 'Transferencia',
      subcategoria: null,
      clasificacion: null,
      cuenta_id: 'cta-banco',
      cuenta_destino_id: 'cta-ahorros',
      monto: 100,
      descripcion: 'Aporte mensual a fondo de ahorros',
    },
    {
      id: generateId('mov'),
      fecha: `${currentMonth}-08`,
      tipo: 'gasto',
      categoria: 'Créditos/ Deudas',
      subcategoria: 'Crédito Hipotecario',
      clasificacion: 'DEUDA',
      cuenta_id: 'cta-banco',
      cuenta_destino_id: null,
      monto: 100,
      descripcion: 'Cuota mensual crédito hipotecario',
    },
  ];

  base.metadata.ultima_sincronizacion = new Date().toISOString();
  return normalizeDatabase(base);
};

// -----------------------------------------------------------------------------
// Servicio Unificado: Caché Local Cifrada + Sincronización Google Drive Vault
// -----------------------------------------------------------------------------
class StorageServiceClass {
  constructor() {
    this.memoryByUser = new Map();
    this.keyByUser = new Map();
    this.authContextByUser = new Map(); // { email, passwordHash }
    this.writeQueues = new Map();
    this.cloudPushInFlight = new Map();
    this.cloudPushPending = new Map();
    this.cloudSyncTimers = new Map();
    this.saveState = {
      status: 'saved', // 'saved' | 'saving' | 'pending' | 'syncing' | 'conflict' | 'error'
      encrypted: false,
      cloudEnabled: isCloudDriveConfigured(),
      lastSavedAt: null,
      conflict: null,
      error: null,
    };
    this.listeners = new Set();
  }

  subscribeSaveState(listener) {
    this.listeners.add(listener);
    listener({ ...this.saveState });
    return () => this.listeners.delete(listener);
  }

  _setSaveState(patch) {
    this.saveState = {
      ...this.saveState,
      cloudEnabled: isCloudDriveConfigured(),
      ...patch,
    };
    const snapshot = { ...this.saveState };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  getSaveState() {
    return { ...this.saveState, cloudEnabled: isCloudDriveConfigured() };
  }

  // ---------------------------------------------------------------------------
  // Cliente HTTP hacia Google Apps Script (sin preflight CORS)
  // ---------------------------------------------------------------------------
  async _callCloud(payload, { timeoutMs = 25000, retries = 1 } = {}) {
    const directUrl = getDriveScriptUrl();
    if (!directUrl) {
      throw new Error('VITE_DRIVE_SCRIPT_URL no está configurada.');
    }

    const useProxy = shouldUseSameOriginProxy();
    const endpoint = useProxy ? '/api/vault' : directUrl;

    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          redirect: 'follow',
          signal: controller ? controller.signal : undefined,
          headers: {
            // text/plain evita el preflight OPTIONS que Google Apps Script no responde
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => '');
          try {
            const parsedErr = JSON.parse(errText);
            if (parsedErr?.error) throw new Error(parsedErr.error);
          } catch (inner) {
            if (inner instanceof Error && inner.message && !inner.message.includes('JSON')) {
              throw inner;
            }
          }
          throw new Error(`Error al conectar con Google Drive (${response.status}).`);
        }

        const text = await response.text();
        try {
          return JSON.parse(text);
        } catch {
          throw new Error(
            'La URL de Google Apps Script no devolvió JSON válido. Verifica que la implementación tenga acceso "Cualquier persona".'
          );
        }
      } catch (err) {
        const isAbort = err?.name === 'AbortError' || err?.name === 'TimeoutError';
        lastError = isAbort
          ? new Error('Google Drive tardó demasiado en responder. Intenta nuevamente en unos segundos.')
          : err;
        if (!isAbort || attempt >= retries) {
          throw lastError;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    throw lastError || new Error('Error de conexión con Google Drive.');
  }

  // ---------------------------------------------------------------------------
  // Gestión de metadatos remotos (updatedAt por usuario para detectar conflictos)
  // ---------------------------------------------------------------------------
  _remoteMetaKey(userId) {
    return `${KEYS.REMOTE_META_PREFIX}${userId}`;
  }

  _getRemoteUpdatedAt(userId) {
    try {
      return localStorage.getItem(this._remoteMetaKey(userId)) || null;
    } catch {
      return null;
    }
  }

  _setRemoteUpdatedAt(userId, updatedAt) {
    try {
      if (updatedAt) {
        localStorage.setItem(this._remoteMetaKey(userId), updatedAt);
      } else {
        localStorage.removeItem(this._remoteMetaKey(userId));
      }
    } catch {
      // ignorar errores de cuota
    }
  }

  // ---------------------------------------------------------------------------
  // Registro local (usado como caché y fallback cuando no hay .env configurado)
  // ---------------------------------------------------------------------------
  _readLocalUsers() {
    try {
      const raw = localStorage.getItem(KEYS.USERS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeLocalUsers(users) {
    try {
      localStorage.setItem(KEYS.USERS, JSON.stringify(users));
    } catch {
      // ignorar
    }
  }

  _upsertLocalUser(record) {
    const users = this._readLocalUsers();
    const idx = users.findIndex((u) => u.email === record.email);
    if (idx === -1) {
      users.push(record);
    } else {
      users[idx] = { ...users[idx], ...record };
    }
    this._writeLocalUsers(users);
  }

  getRegisteredUsersCount() {
    return this._readLocalUsers().length;
  }

  // ---------------------------------------------------------------------------
  // Registro de Cuenta (Cloud Drive Vault + Caché Local Cifrada)
  // ---------------------------------------------------------------------------
  async registerUser({ name, email, password }) {
    if (!isWebCryptoAvailable()) {
      return {
        success: false,
        error: 'El cifrado Web Crypto requiere ejecutar la app bajo HTTPS o localhost.',
      };
    }

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (!cleanName) {
      return { success: false, error: 'Ingresa tu nombre completo.' };
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (cleanPass.length < 6) {
      return { success: false, error: 'La contraseña debe tener al menos 6 caracteres.' };
    }

    const userId = generateId('usr');
    const authSalt = generateRandomSalt(16);
    const encryptionSalt = generateRandomSalt(16);
    const passwordHash = await hashPasswordPBKDF2(cleanPass, authSalt);
    const kek = await deriveAesKeyFromPassword(cleanPass, encryptionSalt);
    const dek = await generateRandomAesKey();
    const wrappedDekByPassword = await wrapAesKeyWithKek(dek, kek);
    const recoveryDekB64 = await exportKeyToBase64(dek);

    const initialDb = createDefaultDatabase('COP');
    initialDb.metadata.ultima_sincronizacion = new Date().toISOString();
    const encryptedEnvelope = await encryptJsonPayload(initialDb, dek);

    const cloudEnabled = isCloudDriveConfigured();
    let finalUserId = userId;
    let remoteUpdatedAt = null;

    if (cloudEnabled) {
      try {
        const res = await this._callCloud({
          action: 'register',
          id: userId,
          name: cleanName,
          email: cleanEmail,
          hashAlg: 'PBKDF2-SHA256',
          authSalt,
          encryptionSalt,
          passwordHash,
          wrappedDekByPassword,
          recoveryDekB64,
          encryptedDb: encryptedEnvelope,
        });

        if (!res.ok) {
          return {
            success: false,
            error: res.error || 'No se pudo registrar la cuenta en Google Drive.',
          };
        }

        finalUserId = res.user?.id || userId;
        remoteUpdatedAt = res.user?.updatedAt || new Date().toISOString();
      } catch (err) {
        return {
          success: false,
          error: `No se pudo conectar con Google Drive para crear la cuenta: ${err.message}`,
        };
      }
    } else {
      const existingLocal = this._readLocalUsers();
      if (existingLocal.some((u) => u.email === cleanEmail)) {
        return {
          success: false,
          error: 'Ya existe una cuenta registrada con este correo en este navegador.',
        };
      }
    }

    this._upsertLocalUser({
      id: finalUserId,
      name: cleanName,
      email: cleanEmail,
      hashAlg: 'PBKDF2-SHA256',
      authSalt,
      encryptionSalt,
      passwordHash,
      wrappedDekByPassword,
      createdAt: new Date().toISOString(),
    });

    this.keyByUser.set(finalUserId, dek);
    this.authContextByUser.set(finalUserId, { email: cleanEmail, passwordHash });
    this.memoryByUser.set(finalUserId, initialDb);
    localStorage.setItem(this._dbKey(finalUserId), JSON.stringify(encryptedEnvelope));
    if (remoteUpdatedAt) {
      this._setRemoteUpdatedAt(finalUserId, remoteUpdatedAt);
    }

    const sessionUser = {
      id: finalUserId,
      name: cleanName,
      email: cleanEmail,
      isDemo: false,
      encrypted: true,
      cloudEnabled,
    };
    await this._saveTabSession(sessionUser, dek, passwordHash);

    this._setSaveState({
      status: 'saved',
      encrypted: true,
      lastSavedAt: remoteUpdatedAt || initialDb.metadata.ultima_sincronizacion,
      conflict: null,
      error: null,
    });

    return { success: true, user: sessionUser };
  }

  // ---------------------------------------------------------------------------
  // Inicio de Sesión (desde cualquier navegador vía Google Drive Vault)
  // ---------------------------------------------------------------------------
  async loginUser({ email, password }) {
    if (!isWebCryptoAvailable()) {
      return {
        success: false,
        error: 'El cifrado Web Crypto requiere ejecutar la app bajo HTTPS o localhost.',
      };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (!cleanEmail || !cleanPass) {
      return { success: false, error: 'Completa correo y contraseña.' };
    }

    if (isCloudDriveConfigured()) {
      return this._loginViaCloud(cleanEmail, cleanPass);
    }

    return this._loginLocalOnly(cleanEmail, cleanPass);
  }

  async _loginViaCloud(cleanEmail, cleanPass) {
    try {
      // Paso 1: solicitar salts públicos del usuario en Drive
      const metaRes = await this._callCloud({
        action: 'getUserMeta',
        email: cleanEmail,
      });

      if (!metaRes.ok) {
        // Si no existe en Drive aún, verificar si existía una cuenta local previa para migrarla
        if (metaRes.code === 'USER_NOT_FOUND') {
          const localAttempt = await this._loginLocalOnly(cleanEmail, cleanPass);
          if (localAttempt.success) {
            await this._migrateLocalAccountToCloud(localAttempt.user.id, cleanPass);
            return localAttempt;
          }
        }
        return {
          success: false,
          error: metaRes.error || 'No existe una cuenta registrada con ese correo.',
        };
      }

      const meta = metaRes.user;
      const passwordHash = await hashPasswordPBKDF2(cleanPass, meta.authSalt);

      // Paso 2: autenticar contra Drive (solo devuelve encryptedDb si el hash coincide)
      const loginRes = await this._callCloud({
        action: 'login',
        email: cleanEmail,
        passwordHash,
      });

      if (!loginRes.ok) {
        return {
          success: false,
          error: loginRes.error || 'Contraseña incorrecta. Intenta de nuevo.',
        };
      }

      const userId = loginRes.user.id;
      const kek = await deriveAesKeyFromPassword(cleanPass, meta.encryptionSalt);

      let activeDek = kek;
      let wrappedDekByPassword = loginRes.user.wrappedDekByPassword || null;
      let decryptedDb;
      let latestUpdatedAt = loginRes.user.updatedAt || meta.updatedAt;

      if (wrappedDekByPassword && isEncryptedEnvelope(wrappedDekByPassword)) {
        // Cuenta Envelope v2: desenvolver DEK con KEK y descifrar bóveda con DEK
        try {
          activeDek = await unwrapAesKeyWithKek(wrappedDekByPassword, kek);
        } catch {
          return {
            success: false,
            error: 'No se pudo desbloquear tu llave de cifrado en Google Drive.',
          };
        }

        if (loginRes.encryptedDb && isEncryptedEnvelope(loginRes.encryptedDb)) {
          try {
            const plain = await decryptJsonPayload(loginRes.encryptedDb, activeDek);
            decryptedDb = normalizeDatabase(plain);
          } catch {
            return {
              success: false,
              error: 'No se pudo descifrar tu bóveda de Google Drive.',
            };
          }
          localStorage.setItem(this._dbKey(userId), JSON.stringify(loginRes.encryptedDb));
        } else {
          decryptedDb = createDefaultDatabase('COP');
          const freshEnv = await encryptJsonPayload(decryptedDb, activeDek);
          localStorage.setItem(this._dbKey(userId), JSON.stringify(freshEnv));
        }
      } else {
        // Cuenta heredada v1 (cifrada directamente con KEK) -> descifrar y migrar automáticamente a v2
        if (loginRes.encryptedDb && isEncryptedEnvelope(loginRes.encryptedDb)) {
          try {
            const plain = await decryptJsonPayload(loginRes.encryptedDb, kek);
            decryptedDb = normalizeDatabase(plain);
          } catch {
            return {
              success: false,
              error: 'No se pudo descifrar tu bóveda de Google Drive.',
            };
          }
        } else {
          decryptedDb = createDefaultDatabase('COP');
        }

        // Actualización transparente a Envelope Encryption v2 para habilitar "Olvidé mi contraseña"
        try {
          const newDek = await generateRandomAesKey();
          const newWrapped = await wrapAesKeyWithKek(newDek, kek);
          const recoveryDekB64 = await exportKeyToBase64(newDek);
          const reEncryptedDb = await encryptJsonPayload(decryptedDb, newDek);

          const upRes = await this._callCloud({
            action: 'upgradeEnvelope',
            email: cleanEmail,
            passwordHash,
            wrappedDekByPassword: newWrapped,
            recoveryDekB64,
            encryptedDb: reEncryptedDb,
          });

          if (upRes?.ok) {
            activeDek = newDek;
            wrappedDekByPassword = newWrapped;
            latestUpdatedAt = upRes.updatedAt || latestUpdatedAt;
            localStorage.setItem(this._dbKey(userId), JSON.stringify(reEncryptedDb));
          } else {
            const envFallback = await encryptJsonPayload(decryptedDb, kek);
            localStorage.setItem(this._dbKey(userId), JSON.stringify(envFallback));
          }
        } catch (upgradeErr) {
          console.warn('Migración automática v2 diferida (actualiza Code.gs para activar recuperación):', upgradeErr);
          const envFallback = await encryptJsonPayload(decryptedDb, kek);
          localStorage.setItem(this._dbKey(userId), JSON.stringify(envFallback));
        }
      }

      this.keyByUser.set(userId, activeDek);
      this.authContextByUser.set(userId, { email: cleanEmail, passwordHash });
      this.memoryByUser.set(userId, decryptedDb);
      this._setRemoteUpdatedAt(userId, latestUpdatedAt);

      this._upsertLocalUser({
        id: userId,
        name: loginRes.user.name,
        email: cleanEmail,
        hashAlg: 'PBKDF2-SHA256',
        authSalt: meta.authSalt,
        encryptionSalt: meta.encryptionSalt,
        passwordHash,
        wrappedDekByPassword,
      });

      const sessionUser = {
        id: userId,
        name: loginRes.user.name,
        email: cleanEmail,
        isDemo: false,
        encrypted: true,
        cloudEnabled: true,
      };
      await this._saveTabSession(sessionUser, activeDek, passwordHash);

      this._setSaveState({
        status: 'saved',
        encrypted: true,
        lastSavedAt: latestUpdatedAt || decryptedDb.metadata.ultima_sincronizacion,
        conflict: null,
        error: null,
      });

      return { success: true, user: sessionUser };
    } catch (err) {
      // Fallback offline: si no hay internet, permitir entrar usando la caché local cifrada si existe
      const offlineAttempt = await this._loginLocalOnly(cleanEmail, cleanPass);
      if (offlineAttempt.success) {
        this._setSaveState({
          status: 'error',
          encrypted: true,
          error: `Sin conexión con Google Drive (${err.message}). Trabajando con tu caché local cifrada.`,
        });
        return offlineAttempt;
      }
      return {
        success: false,
        error: `No se pudo conectar con Google Drive: ${err.message}`,
      };
    }
  }

  async _migrateLocalAccountToCloud(userId, plainPassword) {
    try {
      const users = this._readLocalUsers();
      const record = users.find((u) => u.id === userId);
      const aesKey = this.keyByUser.get(userId);
      if (!record || !aesKey) return;

      const passwordHash = await hashPasswordPBKDF2(plainPassword, record.authSalt);
      const db = this.readUserDatabase(userId);
      const encryptedEnvelope = await encryptJsonPayload(db, aesKey);

      const res = await this._callCloud({
        action: 'register',
        id: record.id,
        name: record.name,
        email: record.email,
        hashAlg: 'PBKDF2-SHA256',
        authSalt: record.authSalt,
        encryptionSalt: record.encryptionSalt,
        passwordHash,
        encryptedDb: encryptedEnvelope,
      });

      if (res.ok) {
        this.authContextByUser.set(userId, { email: record.email, passwordHash });
        this._setRemoteUpdatedAt(userId, res.user?.updatedAt || new Date().toISOString());
        await this._saveTabSession(
          {
            id: record.id,
            name: record.name,
            email: record.email,
            isDemo: false,
            encrypted: true,
            cloudEnabled: true,
          },
          aesKey,
          passwordHash
        );
      }
    } catch (err) {
      console.warn('No se pudo migrar la cuenta local a Google Drive automáticamente:', err);
    }
  }

  async _loginLocalOnly(cleanEmail, cleanPass) {
    const users = this._readLocalUsers();
    const recordIdx = users.findIndex((u) => u.email === cleanEmail);
    if (recordIdx === -1) {
      return { success: false, error: 'No encontramos una cuenta con ese correo en este navegador.' };
    }

    let record = users[recordIdx];
    let verified = false;
    let activePasswordHash = record.passwordHash;

    if (record.hashAlg === 'PBKDF2-SHA256' && record.authSalt) {
      const candidate = await hashPasswordPBKDF2(cleanPass, record.authSalt);
      verified = candidate === record.passwordHash;
      activePasswordHash = candidate;
    } else if (record.salt) {
      const legacyCandidate = await legacyHashPasswordSHA256(cleanPass, record.salt);
      verified = legacyCandidate === record.passwordHash;
      if (verified) {
        const authSalt = generateRandomSalt(16);
        const encryptionSalt = generateRandomSalt(16);
        const upgradedHash = await hashPasswordPBKDF2(cleanPass, authSalt);
        record = {
          ...record,
          hashAlg: 'PBKDF2-SHA256',
          authSalt,
          encryptionSalt,
          passwordHash: upgradedHash,
        };
        delete record.salt;
        users[recordIdx] = record;
        this._writeLocalUsers(users);
        activePasswordHash = upgradedHash;
      }
    }

    if (!verified) {
      return { success: false, error: 'Contraseña incorrecta. Intenta de nuevo.' };
    }

    const kek = await deriveAesKeyFromPassword(cleanPass, record.encryptionSalt);
    let activeKey = kek;
    if (record.wrappedDekByPassword && isEncryptedEnvelope(record.wrappedDekByPassword)) {
      try {
        activeKey = await unwrapAesKeyWithKek(record.wrappedDekByPassword, kek);
      } catch {
        return {
          success: false,
          error: 'No se pudieron descifrar tus datos locales.',
        };
      }
    }

    this.keyByUser.set(record.id, activeKey);
    this.authContextByUser.set(record.id, { email: record.email, passwordHash: activePasswordHash });

    try {
      await this._unlockLocalDatabase(record.id, activeKey);
    } catch {
      this.keyByUser.delete(record.id);
      this.authContextByUser.delete(record.id);
      return {
        success: false,
        error: 'No se pudieron descifrar tus datos locales.',
      };
    }

    const sessionUser = {
      id: record.id,
      name: record.name,
      email: record.email,
      isDemo: false,
      encrypted: true,
      cloudEnabled: isCloudDriveConfigured(),
    };
    await this._saveTabSession(sessionUser, activeKey, activePasswordHash);

    return { success: true, user: sessionUser };
  }

  // ---------------------------------------------------------------------------
  // Recuperación de contraseña por correo (código de 6 dígitos vía Google Apps Script)
  // ---------------------------------------------------------------------------
  async requestPasswordReset(email) {
    if (!isCloudDriveConfigured()) {
      return {
        success: false,
        error: 'La recuperación por correo requiere tener configurado VITE_DRIVE_SCRIPT_URL en .env.',
      };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Ingresa un correo electrónico válido.' };
    }

    try {
      const res = await this._callCloud({
        action: 'requestPasswordReset',
        email: cleanEmail,
      });

      if (!res.ok) {
        return {
          success: false,
          error: res.error || 'No se pudo enviar el código de recuperación.',
        };
      }

      return {
        success: true,
        expiresInMinutes: res.expiresInMinutes || 15,
        hasRecoveryDek: Boolean(res.hasRecoveryDek),
      };
    } catch (err) {
      return {
        success: false,
        error: `Error al enviar el código: ${err.message}`,
      };
    }
  }

  async resetPasswordWithCode({ email, code, newPassword }) {
    if (!isCloudDriveConfigured()) {
      return {
        success: false,
        error: 'La recuperación por correo requiere Google Drive Vault configurado.',
      };
    }
    if (!isWebCryptoAvailable()) {
      return {
        success: false,
        error: 'Web Crypto API no está disponible. Usa HTTPS o localhost.',
      };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').replace(/\s+/g, '');
    const cleanPass = String(newPassword || '');

    if (!cleanCode || cleanCode.length !== 6) {
      return { success: false, error: 'Ingresa el código de 6 dígitos enviado a tu correo.' };
    }
    if (cleanPass.length < 6) {
      return { success: false, error: 'La nueva contraseña debe tener al menos 6 caracteres.' };
    }

    try {
      // 1. Verificar el código de 6 dígitos en Google Apps Script
      const verRes = await this._callCloud({
        action: 'verifyResetCode',
        email: cleanEmail,
        code: cleanCode,
      });

      if (!verRes.ok) {
        return {
          success: false,
          error: verRes.error || 'Código de verificación inválido o expirado.',
        };
      }

      // 2. Generar nuevas credenciales PBKDF2 y envolver la DEK con la nueva contraseña
      const authSalt = generateRandomSalt(16);
      const encryptionSalt = generateRandomSalt(16);
      const passwordHash = await hashPasswordPBKDF2(cleanPass, authSalt);
      const newKek = await deriveAesKeyFromPassword(cleanPass, encryptionSalt);

      let dek;
      let dataPreserved = false;
      let newRecoveryDekB64 = null;
      let freshEncryptedDb = null;

      if (verRes.recoveryDekB64) {
        dek = await importKeyFromBase64(verRes.recoveryDekB64);
        dataPreserved = true;
      } else {
        // Cuenta heredada v1 que nunca inició sesión tras la actualización v2
        dek = await generateRandomAesKey();
        newRecoveryDekB64 = await exportKeyToBase64(dek);
        const freshDb = createDefaultDatabase('COP');
        freshDb.metadata.ultima_sincronizacion = new Date().toISOString();
        freshEncryptedDb = await encryptJsonPayload(freshDb, dek);
        dataPreserved = false;
      }

      const wrappedDekByPassword = await wrapAesKeyWithKek(dek, newKek);

      // 3. Guardar nueva contraseña + envoltura DEK en Drive Vault
      const compRes = await this._callCloud({
        action: 'completePasswordReset',
        email: cleanEmail,
        resetToken: verRes.resetToken,
        authSalt,
        encryptionSalt,
        passwordHash,
        wrappedDekByPassword,
        recoveryDekB64: newRecoveryDekB64,
        encryptedDb: freshEncryptedDb,
      });

      if (!compRes.ok) {
        return {
          success: false,
          error: compRes.error || 'No se pudo completar el cambio de contraseña.',
        };
      }

      // Limpiar caché local desactualizada para ese correo
      const localUsers = this._readLocalUsers().filter((u) => u.email !== cleanEmail);
      this._writeLocalUsers(localUsers);

      return {
        success: true,
        dataPreserved,
      };
    } catch (err) {
      return {
        success: false,
        error: `No se pudo restablecer la contraseña: ${err.message}`,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Modo Demo (aislado del Drive y de cuentas reales)
  // ---------------------------------------------------------------------------
  loginDemoUser() {
    const dbKey = this._dbKey(DEMO_USER_ID);
    if (!localStorage.getItem(dbKey)) {
      const demoDb = createDemoDatabase();
      this.memoryByUser.set(DEMO_USER_ID, demoDb);
      localStorage.setItem(dbKey, JSON.stringify(demoDb));
    } else {
      const parsed = normalizeDatabase(JSON.parse(localStorage.getItem(dbKey)));
      this.memoryByUser.set(DEMO_USER_ID, parsed);
    }

    const demoUser = {
      id: DEMO_USER_ID,
      name: 'Invitado Demo',
      email: 'demo@portafolio.local',
      isDemo: true,
      encrypted: false,
      cloudEnabled: false,
    };

    try {
      sessionStorage.setItem(KEYS.ACTIVE_SESSION, JSON.stringify(demoUser));
      sessionStorage.removeItem(KEYS.TAB_KEY);
      sessionStorage.removeItem(KEYS.TAB_AUTH_HASH);
    } catch {
      // ignorar
    }

    this._setSaveState({ status: 'saved', encrypted: false, conflict: null, error: null });
    return { success: true, user: demoUser };
  }

  resetDemoDatabase() {
    const fresh = createDemoDatabase();
    this.memoryByUser.set(DEMO_USER_ID, fresh);
    localStorage.setItem(this._dbKey(DEMO_USER_ID), JSON.stringify(fresh));
    return fresh;
  }

  // ---------------------------------------------------------------------------
  // Sesión efímera de pestaña (sessionStorage)
  // ---------------------------------------------------------------------------
  async _saveTabSession(user, aesKey, passwordHash) {
    try {
      sessionStorage.setItem(KEYS.ACTIVE_SESSION, JSON.stringify(user));
      if (aesKey) {
        const exported = await exportKeyToBase64(aesKey);
        sessionStorage.setItem(KEYS.TAB_KEY, exported);
      }
      if (passwordHash) {
        sessionStorage.setItem(KEYS.TAB_AUTH_HASH, passwordHash);
      }
      localStorage.removeItem(KEYS.ACTIVE_SESSION);
    } catch (err) {
      console.warn('No se pudo persistir la sesión de pestaña:', err);
    }
  }

  async restoreActiveSession() {
    try {
      const rawSession = sessionStorage.getItem(KEYS.ACTIVE_SESSION);
      if (!rawSession) return null;

      const user = JSON.parse(rawSession);
      if (!user?.id) return null;

      if (user.isDemo || user.id === DEMO_USER_ID) {
        this.loginDemoUser();
        return user;
      }

      const rawKey = sessionStorage.getItem(KEYS.TAB_KEY);
      const authHash = sessionStorage.getItem(KEYS.TAB_AUTH_HASH);
      if (!rawKey || !isWebCryptoAvailable()) {
        this.clearActiveSession();
        return null;
      }

      const aesKey = await importKeyFromBase64(rawKey);
      this.keyByUser.set(user.id, aesKey);
      if (authHash && user.email) {
        this.authContextByUser.set(user.id, { email: user.email, passwordHash: authHash });
      }

      await this._unlockLocalDatabase(user.id, aesKey);
      return user;
    } catch {
      this.clearActiveSession();
      return null;
    }
  }

  clearActiveSession() {
    this.cloudSyncTimers.forEach((timer) => clearTimeout(timer));
    this.cloudSyncTimers.clear();
    this.cloudPushPending.clear();
    this.cloudPushInFlight.clear();
    this.keyByUser.clear();
    this.authContextByUser.clear();
    this.memoryByUser.clear();
    try {
      sessionStorage.removeItem(KEYS.ACTIVE_SESSION);
      sessionStorage.removeItem(KEYS.TAB_KEY);
      sessionStorage.removeItem(KEYS.TAB_AUTH_HASH);
      localStorage.removeItem(KEYS.ACTIVE_SESSION);
    } catch (err) {
      console.warn('Error al limpiar la sesión activa:', err);
    }
    this._setSaveState({
      status: 'saved',
      encrypted: false,
      lastSavedAt: null,
      conflict: null,
      error: null,
    });
  }

  // ---------------------------------------------------------------------------
  // Caché Local Cifrada (0 ms) + Sincronización en Segundo Plano con Drive
  // ---------------------------------------------------------------------------
  _dbKey(userId) {
    return `${KEYS.DB_PREFIX}${userId}`;
  }

  async _unlockLocalDatabase(userId, aesKey) {
    const raw = localStorage.getItem(this._dbKey(userId));
    if (!raw) {
      const fresh = createDefaultDatabase('COP');
      const env = await encryptJsonPayload(fresh, aesKey);
      localStorage.setItem(this._dbKey(userId), JSON.stringify(env));
      this.memoryByUser.set(userId, fresh);
      return fresh;
    }

    const parsed = JSON.parse(raw);
    if (isEncryptedEnvelope(parsed)) {
      const decrypted = await decryptJsonPayload(parsed, aesKey);
      const normalized = normalizeDatabase(decrypted);
      this.memoryByUser.set(userId, normalized);
      this._setSaveState({
        status: 'saved',
        encrypted: true,
        lastSavedAt: normalized.metadata.ultima_sincronizacion,
        error: null,
      });
      return normalized;
    }

    const normalized = normalizeDatabase(parsed);
    const env = await encryptJsonPayload(normalized, aesKey);
    localStorage.setItem(this._dbKey(userId), JSON.stringify(env));
    this.memoryByUser.set(userId, normalized);
    return normalized;
  }

  readUserDatabase(userId) {
    if (!userId) return createDefaultDatabase();
    if (this.memoryByUser.has(userId)) {
      return this.memoryByUser.get(userId);
    }
    if (userId === DEMO_USER_ID) {
      const raw = localStorage.getItem(this._dbKey(DEMO_USER_ID));
      const parsed = raw ? normalizeDatabase(JSON.parse(raw)) : createDemoDatabase();
      this.memoryByUser.set(DEMO_USER_ID, parsed);
      return parsed;
    }
    return createDefaultDatabase();
  }

  writeUserDatabase(userId, data) {
    if (!userId) return normalizeDatabase(data);

    const nowIso = new Date().toISOString();
    const normalized = normalizeDatabase({
      ...data,
      metadata: {
        ...(data?.metadata || {}),
        ultima_sincronizacion: nowIso,
      },
    });

    // 1. Actualización instantánea en RAM (0 ms)
    this.memoryByUser.set(userId, normalized);

    if (userId === DEMO_USER_ID) {
      try {
        localStorage.setItem(this._dbKey(DEMO_USER_ID), JSON.stringify(normalized));
        this._setSaveState({ status: 'saved', encrypted: false, lastSavedAt: nowIso, error: null });
      } catch (err) {
        console.error('Error guardando datos demo:', err);
      }
      return normalized;
    }

    const aesKey = this.keyByUser.get(userId);
    if (!aesKey) {
      this._setSaveState({
        status: 'error',
        encrypted: true,
        error: 'Clave de cifrado no disponible en memoria. Vuelve a iniciar sesión.',
      });
      return normalized;
    }

    const cloudEnabled = isCloudDriveConfigured() && this.authContextByUser.has(userId);
    this._setSaveState({
      status: cloudEnabled ? 'pending' : 'saving',
      encrypted: true,
      error: null,
    });

    // 2. Cifrado AES-256-GCM en localStorage (en cola secuencial)
    const prevPromise = this.writeQueues.get(userId) || Promise.resolve();
    const nextPromise = prevPromise
      .catch(() => {})
      .then(async () => {
        const envelope = await encryptJsonPayload(normalized, aesKey);
        localStorage.setItem(this._dbKey(userId), JSON.stringify(envelope));
        if (!cloudEnabled) {
          this._setSaveState({
            status: 'saved',
            encrypted: true,
            lastSavedAt: nowIso,
            error: null,
          });
        }
        return envelope;
      })
      .catch((err) => {
        console.error('Error cifrando y guardando localmente:', err);
        this._setSaveState({
          status: 'error',
          encrypted: true,
          error: 'No se pudo cifrar/guardar en el almacenamiento local.',
        });
      });

    this.writeQueues.set(userId, nextPromise);

    // 3. Programar sincronización en segundo plano hacia Google Drive
    if (cloudEnabled) {
      this._scheduleCloudSync(userId);
    }

    return normalized;
  }

  _scheduleCloudSync(userId) {
    const existing = this.cloudSyncTimers.get(userId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.cloudSyncTimers.delete(userId);
      this.pushToCloud(userId, { force: false }).catch((err) => {
        console.warn('Sincronización en segundo plano con Drive pendiente:', err.message);
      });
    }, CLOUD_SYNC_DEBOUNCE_MS);

    this.cloudSyncTimers.set(userId, timer);
  }

  /**
   * Sube la bóveda cifrada AES-256-GCM a `finanzas_vault.json` en Google Drive.
   * Serializado por usuario para evitar auto-conflictos al editar varias celdas seguidas en Presupuesto.
   */
  async pushToCloud(userId, { force = false } = {}) {
    if (!userId || userId === DEMO_USER_ID || !isCloudDriveConfigured()) return null;

    const authCtx = this.authContextByUser.get(userId);
    const aesKey = this.keyByUser.get(userId);
    if (!authCtx || !aesKey) {
      throw new Error('Vuelve a iniciar sesión para sincronizar con Google Drive.');
    }

    // Si ya hay una subida en curso en esta misma pestaña, encolar un re-envío al terminar
    if (this.cloudPushInFlight.get(userId)) {
      this.cloudPushPending.set(userId, { force: force || Boolean(this.cloudPushPending.get(userId)?.force) });
      return this.cloudPushInFlight.get(userId);
    }

    const runPush = async (useForce) => {
      // Esperar a que termine cualquier cifrado local en curso
      const pendingWrite = this.writeQueues.get(userId);
      if (pendingWrite) {
        await pendingWrite;
      }

      this._setSaveState({ status: 'syncing', encrypted: true, error: null });

      try {
        const currentDb = this.readUserDatabase(userId);
        const encryptedDb = await encryptJsonPayload(currentDb, aesKey);
        localStorage.setItem(this._dbKey(userId), JSON.stringify(encryptedDb));

        const expectedUpdatedAt = this._getRemoteUpdatedAt(userId);
        const res = await this._callCloud({
          action: 'saveVault',
          email: authCtx.email,
          passwordHash: authCtx.passwordHash,
          encryptedDb,
          expectedUpdatedAt,
          force: useForce,
        });

        if (!res.ok) {
          if (res.code === 'CONFLICT') {
            this.cloudPushPending.delete(userId);
            this._setSaveState({
              status: 'conflict',
              encrypted: true,
              conflict: {
                remoteUpdatedAt: res.remoteUpdatedAt,
                localUpdatedAt: expectedUpdatedAt,
              },
              error: res.error,
            });
            return null;
          }
          throw new Error(res.error || 'Error guardando en Google Drive.');
        }

        this._setRemoteUpdatedAt(userId, res.updatedAt);
        this._setSaveState({
          status: 'saved',
          encrypted: true,
          lastSavedAt: res.updatedAt,
          conflict: null,
          error: null,
        });
        return currentDb;
      } catch (err) {
        this._setSaveState({
          status: 'error',
          encrypted: true,
          error: err.message || 'No se pudo sincronizar con Google Drive.',
        });
        throw err;
      }
    };

    const promise = (async () => {
      try {
        let result = await runPush(force);
        // Si hubo más ediciones mientras subíamos, sincronizar la última versión con el nuevo updatedAt
        while (this.cloudPushPending.has(userId) && this.saveState.status !== 'conflict') {
          const nextOpts = this.cloudPushPending.get(userId);
          this.cloudPushPending.delete(userId);
          result = await runPush(Boolean(nextOpts?.force));
        }
        return result;
      } finally {
        this.cloudPushInFlight.delete(userId);
      }
    })();

    this.cloudPushInFlight.set(userId, promise);
    return promise;
  }

  /**
   * Descarga y descifra la última versión de `finanzas_vault.json` desde Google Drive.
   */
  async pullFromCloud(userId) {
    if (!userId || userId === DEMO_USER_ID || !isCloudDriveConfigured()) {
      return this.readUserDatabase(userId);
    }

    const authCtx = this.authContextByUser.get(userId);
    const aesKey = this.keyByUser.get(userId);
    if (!authCtx || !aesKey) {
      throw new Error('Vuelve a iniciar sesión para descargar desde Google Drive.');
    }

    const existingTimer = this.cloudSyncTimers.get(userId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      this.cloudSyncTimers.delete(userId);
    }

    this._setSaveState({ status: 'syncing', encrypted: true, error: null });

    try {
      const res = await this._callCloud({
        action: 'pullVault',
        email: authCtx.email,
        passwordHash: authCtx.passwordHash,
      });

      if (!res.ok) {
        throw new Error(res.error || 'No se pudo descargar desde Google Drive.');
      }

      let decryptedDb = createDefaultDatabase('COP');
      if (res.encryptedDb && isEncryptedEnvelope(res.encryptedDb)) {
        const plain = await decryptJsonPayload(res.encryptedDb, aesKey);
        decryptedDb = normalizeDatabase(plain);
        localStorage.setItem(this._dbKey(userId), JSON.stringify(res.encryptedDb));
      }

      this.memoryByUser.set(userId, decryptedDb);
      this._setRemoteUpdatedAt(userId, res.updatedAt);
      this._setSaveState({
        status: 'saved',
        encrypted: true,
        lastSavedAt: res.updatedAt,
        conflict: null,
        error: null,
      });
      return decryptedDb;
    } catch (err) {
      this._setSaveState({
        status: 'error',
        encrypted: true,
        error: err.message || 'Error al descargar desde Google Drive.',
      });
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Respaldo y restauración manual en formato JSON (`finanzas_db.json`)
  // ---------------------------------------------------------------------------
  exportDatabaseJson(data) {
    const normalized = normalizeDatabase(data);
    const blob = new Blob([JSON.stringify(normalized, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = new Date().toISOString().split('T')[0];
    link.href = url;
    link.download = `finanzas_db_${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  parseDatabaseJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('El archivo JSON no contiene un objeto válido.');
    }
    if (isEncryptedEnvelope(parsed)) {
      throw new Error('Este archivo es un sobre cifrado interno; importa un respaldo JSON estándar.');
    }
    return normalizeDatabase(parsed);
  }
}

export const StorageService = new StorageServiceClass();
export default StorageService;
