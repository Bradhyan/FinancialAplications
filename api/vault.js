/**
 * Proxy Serverless Same-Origin en Vercel (`/api/vault`) hacia Google Apps Script (`finanzas_vault.json`).
 *
 * Beneficios:
 * - Elimina redirecciones cross-origin (`script.google.com` -> `script.googleusercontent.com`)
 *   y bloqueos de escudos de privacidad (Brave Shields / Safari ITP).
 * - Conecta servidor-a-servidor desde Vercel hacia Google Drive sin cabecera Origin ni CORS.
 * - Usa automáticamente la variable `VITE_DRIVE_SCRIPT_URL` (o `DRIVE_SCRIPT_URL`) de Vercel.
 */

export default async function handler(req, res) {
  const targetUrl = (process.env.DRIVE_SCRIPT_URL || process.env.VITE_DRIVE_SCRIPT_URL || '').trim();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: Boolean(targetUrl),
      proxy: 'vercel-drive-vault',
      configured: Boolean(targetUrl),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!targetUrl || !targetUrl.startsWith('http')) {
    return res.status(500).json({
      ok: false,
      error: 'Falta configurar VITE_DRIVE_SCRIPT_URL en las variables de entorno de Vercel.',
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    const rawBody =
      typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body && typeof req.body === 'object' ? req.body : {});

    const upstream = await fetch(targetUrl, {
      method: 'POST',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: rawBody,
    });

    const text = await upstream.text();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(upstream.status).send(text);
  } catch (err) {
    const isAbort = err?.name === 'AbortError' || err?.name === 'TimeoutError';
    return res.status(504).json({
      ok: false,
      error: isAbort
        ? 'Google Drive tardó demasiado en responder. Intenta nuevamente.'
        : `Error conectando con Google Drive: ${err.message}`,
    });
  } finally {
    clearTimeout(timer);
  }
}
