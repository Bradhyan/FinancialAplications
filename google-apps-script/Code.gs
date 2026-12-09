/**
 * Google Apps Script — Puente Serverless hacia Google Drive (`finanzas_vault.json`)
 * con Recuperación de Contraseña por Correo (MailApp + Envelope Encryption DEK)
 *
 * INSTRUCCIONES DE DESPLIEGUE / ACTUALIZACIÓN:
 * 1. Ve a https://script.google.com y abre tu proyecto ("FinancialManagerDriveVault").
 * 2. Reemplaza TODO el código por este archivo y guarda (Ctrl + S).
 * 3. Haz clic en "Implementar" -> "Administrar implementaciones" -> icono de lápiz (Editar):
 *    - Versión: "Nueva versión" (ej. "v2 - Recuperación por correo")
 *    - Haz clic en "Implementar".
 *    (NOTA: Si usas "Administrar implementaciones -> Nueva versión", tu URL `/exec` en `.env`
 *    NO CAMBIA. Si creas una "Nueva implementación", actualiza la URL en `.env`.)
 * 4. Si Google solicita autorizar el permiso de envío de correos (`MailApp`), acepta el permiso.
 *
 * SEGURIDAD:
 * - Las contraseñas llegan hasheadas con PBKDF2-SHA256 (150,000 iteraciones).
 * - Los datos financieros (`encryptedDb`) llegan cifrados con AES-256-GCM desde el navegador.
 * - Las llaves de recuperación (DEK) y códigos de 6 dígitos se guardan en `PropertiesService`
 *   (almacenamiento privado del script, fuera del archivo `finanzas_vault.json` en Drive).
 * - Usa LockService para evitar corrupción ante escrituras simultáneas.
 */

var VAULT_FILENAME = 'finanzas_vault.json';
var VAULT_FOLDER_NAME = 'FinancialManagerApp';
var RESET_CODE_TTL_MS = 15 * 60 * 1000; // 15 minutos
var RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutos
var RESET_COOLDOWN_MS = 60 * 1000; // 1 minuto entre envíos
var MAX_RESET_ATTEMPTS = 5;

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateFolder_() {
  var folders = DriveApp.getFoldersByName(VAULT_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(VAULT_FOLDER_NAME);
}

function getOrCreateVaultFile_() {
  var props = PropertiesService.getScriptProperties();
  var cachedId = props.getProperty('vault_file_id');
  if (cachedId) {
    try {
      var cachedFile = DriveApp.getFileById(cachedId);
      if (cachedFile && !cachedFile.isTrashed()) {
        return cachedFile;
      }
    } catch (ignore) {}
  }

  var folder = getOrCreateFolder_();
  var files = folder.getFilesByName(VAULT_FILENAME);
  if (files.hasNext()) {
    var existing = files.next();
    props.setProperty('vault_file_id', existing.getId());
    return existing;
  }
  var initial = {
    version: 2,
    createdAt: new Date().toISOString(),
    users: {},
  };
  var created = folder.createFile(VAULT_FILENAME, JSON.stringify(initial, null, 2), MimeType.PLAIN_TEXT);
  props.setProperty('vault_file_id', created.getId());
  return created;
}

function readVault_(file) {
  var raw = file.getBlob().getDataAsString('UTF-8');
  if (!raw || !raw.trim()) {
    return { version: 2, users: {} };
  }
  var parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') {
    return { version: 2, users: {} };
  }
  if (!parsed.users || typeof parsed.users !== 'object') {
    parsed.users = {};
  }
  return parsed;
}

function writeVault_(file, vault) {
  vault.updatedAt = new Date().toISOString();
  file.setContent(JSON.stringify(vault, null, 2));
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  var out = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

function generateSixDigitCode_() {
  var seed = Utilities.getUuid() + ':' + new Date().getTime() + ':' + Math.random();
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed);
  var num =
    ((digest[0] & 0xff) << 24) |
    ((digest[1] & 0xff) << 16) |
    ((digest[2] & 0xff) << 8) |
    (digest[3] & 0xff);
  var positive = Math.abs(num) % 1000000;
  var str = String(positive);
  while (str.length < 6) {
    str = '0' + str;
  }
  return str;
}

function getRecoveryDekKey_(userId) {
  return 'rec_dek_' + String(userId);
}

function getResetReqKey_(email) {
  return 'reset_req_' + sha256Hex_(email).substring(0, 24);
}

function getResetTokenKey_(email) {
  return 'reset_tok_' + sha256Hex_(email).substring(0, 24);
}

function sendResetEmail_(toEmail, userName, code) {
  var subject = 'Financial Manager — Código de recuperación de contraseña';
  var plainBody =
    'Hola ' + userName + ',\n\n' +
    'Recibimos una solicitud para restablecer tu contraseña en Financial Manager.\n\n' +
    'Tu código de verificación de 6 dígitos es: ' + code + '\n\n' +
    'Este código vence en 15 minutos.\n' +
    'Si tú no solicitaste este cambio, puedes ignorar este correo de forma segura.\n';

  var htmlBody =
    '<div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #0f1115; color: #f3f4f6; border-radius: 12px;">' +
      '<h2 style="margin-top: 0; color: #a5b4fc;">Financial Manager</h2>' +
      '<p>Hola <strong>' + userName + '</strong>,</p>' +
      '<p>Recibimos una solicitud para restablecer tu contraseña. Usa el siguiente código de verificación:</p>' +
      '<div style="text-align: center; margin: 24px 0;">' +
        '<span style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 8px; padding: 14px 24px; background: #1e2230; color: #6ee7b7; border: 1px solid #374151; border-radius: 10px;">' +
          code +
        '</span>' +
      '</div>' +
      '<p style="color: #9ca3af; font-size: 13px;">Este código expira en <strong>15 minutos</strong> y conserva todos tus datos financieros cifrados.</p>' +
      '<p style="color: #6b7280; font-size: 12px;">Si no realizaste esta solicitud, ignora este mensaje.</p>' +
    '</div>';

  MailApp.sendEmail({
    to: toEmail,
    subject: subject,
    body: plainBody,
    htmlBody: htmlBody,
  });
}

/**
 * EJECUTA ESTA FUNCIÓN UNA SOLA VEZ DESDE EL EDITOR DE APPS SCRIPT ("▶ Ejecutar")
 * para forzar el permiso `script.send_mail` y recibir un correo de prueba.
 * Luego actualiza la implementación (Implementar -> Administrar implementaciones -> Nueva versión).
 */
function autorizarPermisos() {
  var folder = getOrCreateFolder_();
  var myEmail = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({
    to: myEmail,
    subject: 'Financial Manager — Permiso de correos activado',
    body: '¡Listo! Tu Google Apps Script ya tiene permiso para enviar códigos de recuperación desde Financial Manager.',
  });
  Logger.log('Permiso autorizado y correo de prueba enviado a: ' + myEmail + ' | Carpeta: ' + folder.getName());
  return { ok: true, email: myEmail, folder: folder.getName() };
}

/**
 * Health check rápido (GET)
 */
function doGet() {
  try {
    var file = getOrCreateVaultFile_();
    var vault = readVault_(file);
    var count = Object.keys(vault.users || {}).length;
    return jsonResponse({
      ok: true,
      service: 'FinancialManagerDriveVault',
      version: 2,
      recoverySupported: true,
      file: VAULT_FOLDER_NAME + '/' + VAULT_FILENAME,
      usersCount: count,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

/**
 * Operaciones principales (POST con Content-Type: text/plain para evitar preflight CORS)
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var hasLock = false;
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(rawBody);
    var action = body.action;

    // Solo adquirir LockService para operaciones de escritura (evita bloqueos en login/lectura)
    var writeActions = {
      register: true,
      upgradeEnvelope: true,
      saveVault: true,
      completePasswordReset: true,
    };
    if (writeActions[action]) {
      lock.waitLock(12000);
      hasLock = true;
    }

    var file = getOrCreateVaultFile_();
    var vault = readVault_(file);
    var props = PropertiesService.getScriptProperties();

    // 1. Ping
    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        version: 2,
        recoverySupported: true,
        usersCount: Object.keys(vault.users).length,
      });
    }

    // 2. Obtener salts públicos de un usuario
    if (action === 'getUserMeta') {
      var metaEmail = normalizeEmail_(body.email);
      var metaUser = vault.users[metaEmail];
      if (!metaUser) {
        return jsonResponse({
          ok: false,
          code: 'USER_NOT_FOUND',
          error: 'No existe una cuenta registrada con ese correo.',
        });
      }
      return jsonResponse({
        ok: true,
        user: {
          id: metaUser.id,
          name: metaUser.name,
          email: metaUser.email,
          hashAlg: metaUser.hashAlg || 'PBKDF2-SHA256',
          authSalt: metaUser.authSalt,
          encryptionSalt: metaUser.encryptionSalt,
          envelopeVersion: metaUser.wrappedDekByPassword ? 2 : 1,
          updatedAt: metaUser.updatedAt || metaUser.createdAt,
        },
      });
    }

    // 3. Registrar nueva cuenta (Envelope Encryption v2)
    if (action === 'register') {
      var regEmail = normalizeEmail_(body.email);
      if (!regEmail || !body.passwordHash || !body.authSalt || !body.encryptionSalt) {
        return jsonResponse({ ok: false, code: 'INVALID_PAYLOAD', error: 'Datos de registro incompletos.' });
      }
      if (vault.users[regEmail]) {
        return jsonResponse({
          ok: false,
          code: 'EMAIL_EXISTS',
          error: 'Ya existe una cuenta registrada con este correo.',
        });
      }

      var now = new Date().toISOString();
      var newUserId = String(body.id || 'usr-' + Utilities.getUuid());
      vault.users[regEmail] = {
        id: newUserId,
        name: String(body.name || 'Usuario').trim(),
        email: regEmail,
        hashAlg: String(body.hashAlg || 'PBKDF2-SHA256'),
        authSalt: String(body.authSalt),
        encryptionSalt: String(body.encryptionSalt),
        passwordHash: String(body.passwordHash),
        wrappedDekByPassword: body.wrappedDekByPassword || null,
        createdAt: now,
        updatedAt: now,
        encryptedDb: body.encryptedDb || null,
      };

      // Guardar DEK de recuperación en PropertiesService (aislado fuera de Google Drive)
      if (body.recoveryDekB64) {
        props.setProperty(getRecoveryDekKey_(newUserId), String(body.recoveryDekB64));
      }

      writeVault_(file, vault);

      return jsonResponse({
        ok: true,
        user: {
          id: newUserId,
          name: vault.users[regEmail].name,
          email: regEmail,
          updatedAt: now,
        },
      });
    }

    // 4. Iniciar sesión
    if (action === 'login') {
      var loginEmail = normalizeEmail_(body.email);
      var loginUser = vault.users[loginEmail];
      if (!loginUser) {
        return jsonResponse({
          ok: false,
          code: 'USER_NOT_FOUND',
          error: 'No existe una cuenta registrada con ese correo.',
        });
      }
      if (!body.passwordHash || loginUser.passwordHash !== String(body.passwordHash)) {
        return jsonResponse({
          ok: false,
          code: 'INVALID_PASSWORD',
          error: 'Contraseña incorrecta. Intenta de nuevo.',
        });
      }

      return jsonResponse({
        ok: true,
        user: {
          id: loginUser.id,
          name: loginUser.name,
          email: loginUser.email,
          encryptionSalt: loginUser.encryptionSalt,
          wrappedDekByPassword: loginUser.wrappedDekByPassword || null,
          updatedAt: loginUser.updatedAt || loginUser.createdAt,
        },
        encryptedDb: loginUser.encryptedDb || null,
      });
    }

    // 5. Migración automática v1 -> v2 (habilita recuperación sin pérdida en cuentas existentes)
    if (action === 'upgradeEnvelope') {
      var upEmail = normalizeEmail_(body.email);
      var upUser = vault.users[upEmail];
      if (!upUser || !body.passwordHash || upUser.passwordHash !== String(body.passwordHash)) {
        return jsonResponse({ ok: false, code: 'UNAUTHORIZED', error: 'No autorizado.' });
      }
      if (!body.wrappedDekByPassword || !body.recoveryDekB64 || !body.encryptedDb) {
        return jsonResponse({ ok: false, code: 'INVALID_PAYLOAD', error: 'Faltan datos de migración.' });
      }

      var upNow = new Date().toISOString();
      upUser.wrappedDekByPassword = body.wrappedDekByPassword;
      upUser.encryptedDb = body.encryptedDb;
      upUser.updatedAt = upNow;

      props.setProperty(getRecoveryDekKey_(upUser.id), String(body.recoveryDekB64));
      writeVault_(file, vault);

      return jsonResponse({ ok: true, updatedAt: upNow });
    }

    // 6. Guardar bóveda cifrada con validación de conflictos
    if (action === 'saveVault') {
      var saveEmail = normalizeEmail_(body.email);
      var saveUser = vault.users[saveEmail];
      if (!saveUser || !body.passwordHash || saveUser.passwordHash !== String(body.passwordHash)) {
        return jsonResponse({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Sesión no autorizada. Vuelve a iniciar sesión.',
        });
      }

      if (
        !body.force &&
        body.expectedUpdatedAt &&
        saveUser.updatedAt &&
        saveUser.updatedAt !== body.expectedUpdatedAt
      ) {
        return jsonResponse({
          ok: false,
          code: 'CONFLICT',
          remoteUpdatedAt: saveUser.updatedAt,
          error: 'Se detectaron cambios más recientes desde otro navegador o dispositivo.',
        });
      }

      var saveNow = new Date().toISOString();
      saveUser.encryptedDb = body.encryptedDb;
      saveUser.updatedAt = saveNow;
      writeVault_(file, vault);

      return jsonResponse({
        ok: true,
        updatedAt: saveNow,
      });
    }

    // 7. Descargar última versión cifrada desde Google Drive
    if (action === 'pullVault') {
      var pullEmail = normalizeEmail_(body.email);
      var pullUser = vault.users[pullEmail];
      if (!pullUser || !body.passwordHash || pullUser.passwordHash !== String(body.passwordHash)) {
        return jsonResponse({
          ok: false,
          code: 'UNAUTHORIZED',
          error: 'Sesión no autorizada.',
        });
      }

      return jsonResponse({
        ok: true,
        updatedAt: pullUser.updatedAt || pullUser.createdAt,
        encryptedDb: pullUser.encryptedDb || null,
      });
    }

    // 8. Olvidé mi contraseña — Paso 1: Enviar código de 6 dígitos al correo
    if (action === 'requestPasswordReset') {
      var reqEmail = normalizeEmail_(body.email);
      var reqUser = vault.users[reqEmail];
      if (!reqUser) {
        return jsonResponse({
          ok: false,
          code: 'USER_NOT_FOUND',
          error: 'No encontramos una cuenta registrada con ese correo.',
        });
      }

      var reqKey = getResetReqKey_(reqEmail);
      var existingReqRaw = props.getProperty(reqKey);
      var nowMs = new Date().getTime();
      if (existingReqRaw) {
        try {
          var existingReq = JSON.parse(existingReqRaw);
          if (existingReq.requestedAt && nowMs - existingReq.requestedAt < RESET_COOLDOWN_MS) {
            return jsonResponse({
              ok: false,
              code: 'RATE_LIMITED',
              error: 'Ya enviamos un código hace menos de 1 minuto. Revisa tu bandeja o spam.',
            });
          }
        } catch (ignore) {}
      }

      var code = generateSixDigitCode_();
      var codeSalt = Utilities.getUuid();
      var codeHash = sha256Hex_(codeSalt + ':' + code);

      props.setProperty(
        reqKey,
        JSON.stringify({
          codeHash: codeHash,
          codeSalt: codeSalt,
          requestedAt: nowMs,
          expiresAt: nowMs + RESET_CODE_TTL_MS,
          attempts: 0,
        })
      );

      sendResetEmail_(reqEmail, reqUser.name || 'Usuario', code);

      return jsonResponse({
        ok: true,
        expiresInMinutes: 15,
        hasRecoveryDek: Boolean(props.getProperty(getRecoveryDekKey_(reqUser.id))),
      });
    }

    // 9. Olvidé mi contraseña — Paso 2: Verificar código de 6 dígitos
    if (action === 'verifyResetCode') {
      var verEmail = normalizeEmail_(body.email);
      var verUser = vault.users[verEmail];
      var inputCode = String(body.code || '').replace(/\s+/g, '');

      if (!verUser) {
        return jsonResponse({ ok: false, code: 'USER_NOT_FOUND', error: 'Cuenta no encontrada.' });
      }

      var verKey = getResetReqKey_(verEmail);
      var reqRaw = props.getProperty(verKey);
      if (!reqRaw) {
        return jsonResponse({
          ok: false,
          code: 'NO_ACTIVE_CODE',
          error: 'No hay un código activo. Solicita un código nuevo.',
        });
      }

      var reqData = JSON.parse(reqRaw);
      var currentMs = new Date().getTime();

      if (currentMs > reqData.expiresAt) {
        props.deleteProperty(verKey);
        return jsonResponse({
          ok: false,
          code: 'CODE_EXPIRED',
          error: 'El código expiró. Solicita uno nuevo.',
        });
      }

      if ((reqData.attempts || 0) >= MAX_RESET_ATTEMPTS) {
        props.deleteProperty(verKey);
        return jsonResponse({
          ok: false,
          code: 'TOO_MANY_ATTEMPTS',
          error: 'Demasiados intentos fallidos. Solicita un nuevo código.',
        });
      }

      var expectedHash = sha256Hex_(reqData.codeSalt + ':' + inputCode);
      if (expectedHash !== reqData.codeHash) {
        reqData.attempts = (reqData.attempts || 0) + 1;
        props.setProperty(verKey, JSON.stringify(reqData));
        return jsonResponse({
          ok: false,
          code: 'INVALID_CODE',
          error: 'Código incorrecto. Te quedan ' + (MAX_RESET_ATTEMPTS - reqData.attempts) + ' intento(s).',
        });
      }

      // Código válido -> emitir token de un solo uso y devolver DEK de recuperación
      props.deleteProperty(verKey);
      var resetToken = Utilities.getUuid() + '-' + sha256Hex_(verEmail + ':' + currentMs).substring(0, 16);
      props.setProperty(
        getResetTokenKey_(verEmail),
        JSON.stringify({
          tokenHash: sha256Hex_(resetToken),
          expiresAt: currentMs + RESET_TOKEN_TTL_MS,
        })
      );

      var recoveryDekB64 = props.getProperty(getRecoveryDekKey_(verUser.id)) || null;

      return jsonResponse({
        ok: true,
        resetToken: resetToken,
        recoveryDekB64: recoveryDekB64,
        hasRecoveryDek: Boolean(recoveryDekB64),
      });
    }

    // 10. Olvidé mi contraseña — Paso 3: Guardar nueva contraseña y nueva envoltura DEK
    if (action === 'completePasswordReset') {
      var compEmail = normalizeEmail_(body.email);
      var compUser = vault.users[compEmail];
      if (!compUser) {
        return jsonResponse({ ok: false, code: 'USER_NOT_FOUND', error: 'Cuenta no encontrada.' });
      }

      var tokKey = getResetTokenKey_(compEmail);
      var tokRaw = props.getProperty(tokKey);
      if (!tokRaw) {
        return jsonResponse({
          ok: false,
          code: 'INVALID_TOKEN',
          error: 'La sesión de recuperación expiró. Solicita un nuevo código.',
        });
      }

      var tokData = JSON.parse(tokRaw);
      if (new Date().getTime() > tokData.expiresAt || sha256Hex_(String(body.resetToken || '')) !== tokData.tokenHash) {
        return jsonResponse({
          ok: false,
          code: 'INVALID_TOKEN',
          error: 'Token de recuperación inválido o expirado.',
        });
      }

      if (!body.authSalt || !body.encryptionSalt || !body.passwordHash || !body.wrappedDekByPassword) {
        return jsonResponse({ ok: false, code: 'INVALID_PAYLOAD', error: 'Faltan parámetros de nueva contraseña.' });
      }

      var resetNow = new Date().toISOString();
      compUser.hashAlg = 'PBKDF2-SHA256';
      compUser.authSalt = String(body.authSalt);
      compUser.encryptionSalt = String(body.encryptionSalt);
      compUser.passwordHash = String(body.passwordHash);
      compUser.wrappedDekByPassword = body.wrappedDekByPassword;
      compUser.updatedAt = resetNow;

      // Solo si era una cuenta heredada sin DEK previa, se inicializa nueva bóveda cifrada
      if (body.encryptedDb) {
        compUser.encryptedDb = body.encryptedDb;
      }
      if (body.recoveryDekB64) {
        props.setProperty(getRecoveryDekKey_(compUser.id), String(body.recoveryDekB64));
      }

      props.deleteProperty(tokKey);
      writeVault_(file, vault);

      return jsonResponse({
        ok: true,
        updatedAt: resetNow,
      });
    }

    return jsonResponse({ ok: false, code: 'UNKNOWN_ACTION', error: 'Acción no reconocida.' });
  } catch (err) {
    return jsonResponse({ ok: false, code: 'SERVER_ERROR', error: String(err) });
  } finally {
    if (hasLock) {
      try {
        lock.releaseLock();
      } catch (ignore) {}
    }
  }
}
