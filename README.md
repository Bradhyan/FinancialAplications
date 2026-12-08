# Financial Manager (100% Frontend / Serverless)

Aplicación de finanzas personales 100% cliente (sin backend ni bases de datos externas), diseñada para portafolio público y uso personal diario con **cuentas locales persistentes por usuario** e importación/exportación completa en **Excel (`.xlsx`)** mediante **SheetJS (`xlsx`)** y respaldos **`.json`**.

## Características Principales

- **Cuentas locales registradas con cifrado AES-256-GCM por usuario**:
  - Registro e inicio de sesión 100% local con verificación **PBKDF2-SHA256** (150,000 iteraciones + salt aleatorio).
  - Cada usuario tiene su propio `finanzas_db.json` cifrado con **AES-256-GCM** (IV aleatorio de 96 bits en cada escritura) en `localStorage` (`fm_finanzas_db_<userId>`).
  - **Persistencia segura:** cerrar sesión o cerrar la pestaña destruye la clave de descifrado en memoria/sesión, manteniendo intacto el archivo cifrado en el navegador para cuando vuelvas a ingresar.
  - **Modo Demo en 1 clic:** ideal para visitantes del portafolio que desean explorar el dashboard con datos reales precargados sin crear una cuenta.
- **Esquema JSON alineado con tu plantilla de Excel**:
  - `metadata` (versión, fecha de último guardado, moneda)
  - `cuentas` (saldos actuales calculados dinámicamente en memoria)
  - `categorias` (ingresos y gastos agrupados en Hogar, Comida, Transporte, Créditos/Deudas, Entretenimiento y Familia con clasificación `E` / `NE` / `DEUDA`)
  - `movimientos` (`ingreso` | `gasto` | `transferencia`)
  - `presupuestos` (Presupuesto Mensual/Anual con periodicidades + Flujo de Caja a 6 meses)
- **Importación y Exportación `.xlsx` (SheetJS) + Respaldo `.json`**:
  - Importa tu plantilla original (`Presupuesto Mensual y Anual` + `Flujo de caja (6 meses)`), respaldos `.xlsx` generados por la app o archivos `finanzas_db.json`.
  - Descarga tu información completa en `.xlsx` o `.json` en cualquier momento para respaldo o migración entre dispositivos.

## Desarrollo Local

```bash
npm install
npm run dev
```

## Compilación para Producción

```bash
npm run build
```
