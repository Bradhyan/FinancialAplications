/**
 * StorageService unificado (100% Frontend / Persistencia Local Cifrada AES-256-GCM)
 *
 * - Cuentas locales registradas con verificación PBKDF2-SHA256 (150,000 iteraciones).
 * - Cada usuario tiene su propio `finanzas_db.json` cifrado con AES-256-GCM en `localStorage`
 *   (`fm_finanzas_db_<userId>`) usando una clave derivada de su contraseña.
 * - Al cerrar sesión se destruyen las claves y los datos descifrados de RAM y `sessionStorage`,
 *   pero el archivo cifrado permanece guardado de forma persistente en `localStorage`.
 * - Migración transparente: si existía una cuenta/DB sin cifrar de una versión previa, se cifra
 *   automáticamente al iniciar sesión sin perder ningún dato.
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
  generateRandomSalt,
  hashPasswordPBKDF2,
  importKeyFromBase64,
  isEncryptedEnvelope,
  isWebCryptoAvailable,
  legacyHashPasswordSHA256,
} from '../utils/cryptoService.js';

const KEYS = {
  USERS: 'fm_users_v3',
  ACTIVE_SESSION: 'fm_active_session_v3',
  TAB_KEY: 'fm_tab_aes_key_v3',
  DB_PREFIX: 'fm_finanzas_db_',
};

export const DEMO_USER_ID = 'demo-portfolio';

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
// Servicio Unificado con Cifrado AES-256-GCM
// -----------------------------------------------------------------------------
class StorageServiceClass {
  constructor() {
    this.memoryByUser = new Map();
    this.keyByUser = new Map();
    this.writeQueues = new Map();
    this.saveState = {
      status: 'saved', // 'saved' | 'saving' | 'error'
      encrypted: false,
      lastSavedAt: null,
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
    this.saveState = { ...this.saveState, ...patch };
    const snapshot = { ...this.saveState };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  getSaveState() {
    return { ...this.saveState };
  }

  // ---------------------------------------------------------------------------
  // Gestión de usuarios locales
  // ---------------------------------------------------------------------------
  _readUsers() {
    try {
      const raw = localStorage.getItem(KEYS.USERS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeUsers(users) {
    localStorage.setItem(KEYS.USERS, JSON.stringify(users));
  }

  getRegisteredUsersCount() {
    return this._readUsers().length;
  }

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

    const users = this._readUsers();
    if (users.some((u) => u.email === cleanEmail)) {
      return {
        success: false,
        error: 'Ya existe una cuenta registrada con este correo en este navegador.',
      };
    }

    const userId = generateId('usr');
    const authSalt = generateRandomSalt(16);
    const encryptionSalt = generateRandomSalt(16);
    const passwordHash = await hashPasswordPBKDF2(cleanPass, authSalt);
    const aesKey = await deriveAesKeyFromPassword(cleanPass, encryptionSalt);

    const newUserRecord = {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      hashAlg: 'PBKDF2-SHA256',
      authSalt,
      encryptionSalt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    users.push(newUserRecord);
    this._writeUsers(users);

    this.keyByUser.set(userId, aesKey);

    const initialDb = createDefaultDatabase('COP');
    initialDb.metadata.ultima_sincronizacion = new Date().toISOString();
    await this._persistEncryptedNow(userId, initialDb, aesKey);

    const sessionUser = {
      id: userId,
      name: cleanName,
      email: cleanEmail,
      isDemo: false,
      encrypted: true,
    };
    await this._saveTabSession(sessionUser, aesKey);

    return { success: true, user: sessionUser };
  }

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

    const users = this._readUsers();
    const recordIdx = users.findIndex((u) => u.email === cleanEmail);
    if (recordIdx === -1) {
      return { success: false, error: 'No encontramos una cuenta con ese correo en este navegador.' };
    }

    let record = users[recordIdx];
    let verified = false;

    if (record.hashAlg === 'PBKDF2-SHA256' && record.authSalt) {
      const candidate = await hashPasswordPBKDF2(cleanPass, record.authSalt);
      verified = candidate === record.passwordHash;
    } else if (record.salt) {
      // Compatibilidad con cuenta previa a PBKDF2 -> migración automática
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
        this._writeUsers(users);
      }
    }

    if (!verified) {
      return { success: false, error: 'Contraseña incorrecta. Intenta de nuevo.' };
    }

    const aesKey = await deriveAesKeyFromPassword(cleanPass, record.encryptionSalt);
    this.keyByUser.set(record.id, aesKey);

    try {
      await this._unlockUserDatabase(record.id, aesKey);
    } catch {
      this.keyByUser.delete(record.id);
      return {
        success: false,
        error: 'No se pudieron descifrar tus datos locales. Verifica tu contraseña o restaura un respaldo.',
      };
    }

    const sessionUser = {
      id: record.id,
      name: record.name,
      email: record.email,
      isDemo: false,
      encrypted: true,
    };
    await this._saveTabSession(sessionUser, aesKey);

    return { success: true, user: sessionUser };
  }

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
    };

    try {
      sessionStorage.setItem(KEYS.ACTIVE_SESSION, JSON.stringify(demoUser));
      sessionStorage.removeItem(KEYS.TAB_KEY);
    } catch {
      // ignorar si sessionStorage no está disponible
    }

    this._setSaveState({ status: 'saved', encrypted: false, error: null });
    return { success: true, user: demoUser };
  }

  resetDemoDatabase() {
    const fresh = createDemoDatabase();
    this.memoryByUser.set(DEMO_USER_ID, fresh);
    localStorage.setItem(this._dbKey(DEMO_USER_ID), JSON.stringify(fresh));
    return fresh;
  }

  // ---------------------------------------------------------------------------
  // Sesión activa efímera en sessionStorage (la clave AES muere al cerrar pestaña o sesión)
  // ---------------------------------------------------------------------------
  async _saveTabSession(user, aesKey) {
    try {
      sessionStorage.setItem(KEYS.ACTIVE_SESSION, JSON.stringify(user));
      if (aesKey) {
        const exported = await exportKeyToBase64(aesKey);
        sessionStorage.setItem(KEYS.TAB_KEY, exported);
      }
      // Limpia cualquier clave antigua de sesión en localStorage de versiones anteriores
      localStorage.removeItem(KEYS.ACTIVE_SESSION);
    } catch (err) {
      console.warn('No se pudo persistir la sesión de pestaña:', err);
    }
  }

  /**
   * Restaura la sesión únicamente si la pestaña sigue abierta (sessionStorage intacto)
   * y descifra los datos en memoria RAM.
   */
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
      if (!rawKey || !isWebCryptoAvailable()) {
        this.clearActiveSession();
        return null;
      }

      const aesKey = await importKeyFromBase64(rawKey);
      this.keyByUser.set(user.id, aesKey);
      await this._unlockUserDatabase(user.id, aesKey);
      return user;
    } catch {
      this.clearActiveSession();
      return null;
    }
  }

  /**
   * Cierra la sesión destruyendo claves AES y datos descifrados en RAM/sessionStorage,
   * conservando intactas las cuentas registradas y los archivos cifrados en localStorage.
   */
  clearActiveSession() {
    this.keyByUser.clear();
    this.memoryByUser.clear();
    try {
      sessionStorage.removeItem(KEYS.ACTIVE_SESSION);
      sessionStorage.removeItem(KEYS.TAB_KEY);
      localStorage.removeItem(KEYS.ACTIVE_SESSION);
    } catch (err) {
      console.warn('Error al limpiar la sesión activa:', err);
    }
    this._setSaveState({ status: 'saved', encrypted: false, lastSavedAt: null, error: null });
  }

  // ---------------------------------------------------------------------------
  // Lectura, descifrado y escritura cifrada por usuario
  // ---------------------------------------------------------------------------
  _dbKey(userId) {
    return `${KEYS.DB_PREFIX}${userId}`;
  }

  async _unlockUserDatabase(userId, aesKey) {
    const raw = localStorage.getItem(this._dbKey(userId));
    if (!raw) {
      const fresh = createDefaultDatabase('COP');
      await this._persistEncryptedNow(userId, fresh, aesKey);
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

    // Migración transparente: los datos previos estaban en texto plano -> se cifran inmediatamente
    const normalized = normalizeDatabase(parsed);
    await this._persistEncryptedNow(userId, normalized, aesKey);
    return normalized;
  }

  async _persistEncryptedNow(userId, data, aesKey) {
    const nowIso = new Date().toISOString();
    const normalized = normalizeDatabase({
      ...data,
      metadata: {
        ...(data?.metadata || {}),
        ultima_sincronizacion: nowIso,
      },
    });

    this.memoryByUser.set(userId, normalized);

    const envelope = await encryptJsonPayload(normalized, aesKey);
    localStorage.setItem(this._dbKey(userId), JSON.stringify(envelope));

    this._setSaveState({
      status: 'saved',
      encrypted: true,
      lastSavedAt: nowIso,
      error: null,
    });

    return normalized;
  }

  /**
   * Lectura instantánea (0 ms) desde RAM (ya descifrada durante el inicio de sesión).
   */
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

  /**
   * Escritura instantánea (0 ms) en RAM + cifrado AES-256-GCM en cola hacia localStorage.
   */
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

    this.memoryByUser.set(userId, normalized);

    // Modo Demo: texto plano aislado
    if (userId === DEMO_USER_ID) {
      try {
        localStorage.setItem(this._dbKey(DEMO_USER_ID), JSON.stringify(normalized));
        this._setSaveState({ status: 'saved', encrypted: false, lastSavedAt: nowIso, error: null });
      } catch (err) {
        console.error('Error guardando datos demo:', err);
      }
      return normalized;
    }

    // Usuario registrado: cifrado AES-256-GCM secuencial (sin condiciones de carrera)
    const aesKey = this.keyByUser.get(userId);
    if (!aesKey) {
      this._setSaveState({
        status: 'error',
        encrypted: true,
        error: 'Clave de cifrado no disponible en memoria. Vuelve a iniciar sesión.',
      });
      return normalized;
    }

    this._setSaveState({ status: 'saving', encrypted: true, error: null });

    const prevPromise = this.writeQueues.get(userId) || Promise.resolve();
    const nextPromise = prevPromise
      .catch(() => {})
      .then(async () => {
        const envelope = await encryptJsonPayload(normalized, aesKey);
        localStorage.setItem(this._dbKey(userId), JSON.stringify(envelope));
        this._setSaveState({
          status: 'saved',
          encrypted: true,
          lastSavedAt: nowIso,
          error: null,
        });
      })
      .catch((err) => {
        console.error('Error cifrando y guardando en localStorage:', err);
        this._setSaveState({
          status: 'error',
          encrypted: true,
          error: 'No se pudo cifrar/guardar en el almacenamiento local del navegador.',
        });
      });

    this.writeQueues.set(userId, nextPromise);
    return normalized;
  }

  // ---------------------------------------------------------------------------
  // Respaldo y restauración en formato JSON (`finanzas_db.json`)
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
