# Financial Manager (100% Frontend / Google Drive Vault + AES-256-GCM)

Aplicación de finanzas personales **sin servidores ni bases de datos externas** (costo \$0), diseñada para uso personal multi-navegador y portafolio público. Almacena las cuentas registradas y sus datos financieros **cifrados con AES-256-GCM** dentro de un archivo **`finanzas_vault.json`** en Google Drive a través de un puente serverless de **Google Apps Script**, con soporte completo de **Excel (`.xlsx`)** mediante **SheetJS**.

## Arquitectura de Seguridad y Persistencia

- **Acceso desde cualquier navegador o dispositivo:** las cuentas y sus bóvedas cifradas se guardan en `FinancialManagerApp/finanzas_vault.json` en Google Drive (vía `VITE_DRIVE_SCRIPT_URL`).
- **Cifrado Zero-Knowledge en el cliente (Web Crypto API):**
  - Verificación de contraseña con **PBKDF2-SHA256** (`150,000` iteraciones + salt aleatorio).
  - Cifrado autenticado **AES-256-GCM** con IV aleatorio de 96 bits en cada guardado antes de escribir en caché local o enviar a Google Drive.
  - Al cerrar sesión o cerrar la pestaña se destruye la clave AES en memoria/sesión, manteniendo intacta tu bóveda cifrada.
- **0 ms en la interfaz + detección de conflictos:** caché local instantánea con sincronización automática en segundo plano y validación optimista (`updatedAt`) si editas desde varios dispositivos.
- **Modo Demo en 1 clic:** cuenta aislada con datos de ejemplo para visitantes de tu portafolio.
- **Importación y Exportación `.xlsx` (SheetJS) + Respaldo `.json`:** compatible con tu plantilla `Presupuesto Mensual y Anual` + `Flujo de caja (6 meses)`.

---

## Configuración de Google Drive Vault (2 minutos, \$0)

1. Abre [script.google.com](https://script.google.com) con tu cuenta de Google y crea un **Nuevo proyecto**.
2. Copia y pega todo el contenido de [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) y guarda el proyecto.
3. Haz clic en **Implementar → Nueva implementación**:
   - Tipo: **Aplicación web**
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
4. Autoriza el permiso de Google Drive cuando Google te lo solicite.
5. Copia la **URL de la aplicación web** (termina en `/exec`).
6. Crea tu archivo `.env` en la raíz del proyecto (ver `.env.example`):

```env
VITE_DRIVE_SCRIPT_URL=https://script.google.com/macros/s/TU_DEPLOYMENT_ID/exec
```

> Si despliegas en **Vercel** o **Netlify**, agrega la misma variable `VITE_DRIVE_SCRIPT_URL` en las *Environment Variables* del proyecto.
> Si `VITE_DRIVE_SCRIPT_URL` no está definida, la app funciona automáticamente en modo local cifrado.

---

## Desarrollo y Compilación

```bash
npm install
npm run dev
npm run build
```
