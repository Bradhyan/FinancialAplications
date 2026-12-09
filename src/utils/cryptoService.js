/**
 * Servicio criptográfico 100% cliente usando Web Crypto API nativa del navegador.
 * - Derivación de clave: PBKDF2 (HMAC-SHA-256, 150,000 iteraciones)
 * - Cifrado autenticado: AES-256-GCM con IV aleatorio de 96 bits (12 bytes) por escritura
 */

const PBKDF2_ITERATIONS = 150_000;

const getSubtle = () => {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  return null;
};

export const isWebCryptoAvailable = () => Boolean(getSubtle());

const bytesToBase64 = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const base64ToBytes = (b64) => {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

const bytesToHex = (bytes) =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

export const generateRandomSalt = (byteLength = 16) => {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
};

/**
 * Hash de contraseña para verificación de login (PBKDF2-SHA256).
 */
export const hashPasswordPBKDF2 = async (password, saltB64) => {
  const subtle = getSubtle();
  if (!subtle) {
    throw new Error('Web Crypto API no está disponible. Usa HTTPS o localhost.');
  }

  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(saltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return bytesToHex(new Uint8Array(bits));
};

/**
 * Hash SHA-256 heredado (compatibilidad con cuentas creadas antes de PBKDF2).
 */
export const legacyHashPasswordSHA256 = async (password, salt) => {
  const subtle = getSubtle();
  if (!subtle) return '';
  const encoded = new TextEncoder().encode(`${salt}::${password}`);
  const buffer = await subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(buffer));
};

/**
 * Deriva una clave AES-256-GCM a partir de la contraseña y un salt dedicado de cifrado.
 * Se marca `extractable: true` únicamente para conservarla de forma temporal en sessionStorage
 * durante la pestaña abierta (se destruye al cerrar sesión o cerrar la pestaña).
 */
export const deriveAesKeyFromPassword = async (password, encryptionSaltB64) => {
  const subtle = getSubtle();
  if (!subtle) {
    throw new Error('Web Crypto API no está disponible. Usa HTTPS o localhost.');
  }

  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(encryptionSaltB64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
};

export const exportKeyToBase64 = async (cryptoKey) => {
  const subtle = getSubtle();
  const raw = await subtle.exportKey('raw', cryptoKey);
  return bytesToBase64(new Uint8Array(raw));
};

export const importKeyFromBase64 = async (rawB64) => {
  const subtle = getSubtle();
  return subtle.importKey(
    'raw',
    base64ToBytes(rawB64),
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
};

/**
 * Genera una clave maestra aleatoria AES-256-GCM (DEK) para cifrar los datos del usuario.
 */
export const generateRandomAesKey = async () => {
  const subtle = getSubtle();
  if (!subtle) {
    throw new Error('Web Crypto API no está disponible. Usa HTTPS o localhost.');
  }
  return subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
};

/**
 * Envuelve (cifra) una clave DEK usando una clave KEK derivada de la contraseña.
 */
export const wrapAesKeyWithKek = async (dek, kek) => {
  const rawDekB64 = await exportKeyToBase64(dek);
  return encryptJsonPayload({ dek: rawDekB64 }, kek);
};

/**
 * Desenvuelve (descifra) una clave DEK cifrada con la KEK del usuario.
 */
export const unwrapAesKeyWithKek = async (wrappedEnvelope, kek) => {
  const payload = await decryptJsonPayload(wrappedEnvelope, kek);
  if (!payload?.dek) {
    throw new Error('Envoltura de clave inválida.');
  }
  return importKeyFromBase64(payload.dek);
};

/**
 * Cifra un objeto JSON usando AES-256-GCM con IV aleatorio de 12 bytes.
 */
export const encryptJsonPayload = async (data, cryptoKey) => {
  const subtle = getSubtle();
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    plaintext
  );

  return {
    encrypted: true,
    v: 1,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
};

/**
 * Descifra un sobre AES-256-GCM y retorna el objeto JSON original.
 * Si la clave no coincide o los datos fueron alterados, Web Crypto rechaza automáticamente (GCM tag).
 */
export const decryptJsonPayload = async (envelope, cryptoKey) => {
  const subtle = getSubtle();
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ct);

  const plainBuffer = await subtle.decrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    ciphertext
  );

  const decoded = new TextDecoder().decode(plainBuffer);
  return JSON.parse(decoded);
};

export const isEncryptedEnvelope = (obj) => {
  return Boolean(
    obj &&
      typeof obj === 'object' &&
      obj.encrypted === true &&
      typeof obj.iv === 'string' &&
      typeof obj.ct === 'string'
  );
};
