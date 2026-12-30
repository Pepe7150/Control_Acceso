# Control de Acceso en Incendios — Séptima Compañía

Aplicación Android (Capacitor 9 + React + Vite + Tailwind v4 + Supabase) diseñada para tablets en posición horizontal con operación **offline-first** y lectura **NFC** rápida.

## Stack y estructura

- `appId`: `cl.septimacompania.controlacceso`
- Base local: IndexedDB `control-acceso-db` (con respaldo en `localStorage`).
- Tablas Supabase nuevas: `access_volunteers`, `access_incidents`, `access_entries`.
- **Compatibilidad con Bitácora ERA:** las tablas `era_*` no se modifican nunca. La app solo lee `era_equipment` (si existe) para mostrar el N° interno del ERA y alertar si figura como `No Operativo`.

## Pasos para poner en marcha

1. **Crear las tablas en Supabase**
   Abre el SQL Editor de tu proyecto Supabase compartido y ejecuta:
   `supabase/access_control_schema.sql`

2. **Configurar variables de entorno (opcional en desarrollo)**
   Copia `.env.example` a `.env` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
   También puedes ingresarlas directamente en la pestaña **Ajustes** dentro de la app.

3. **Probar en navegador**
   ```powershell
   npm run dev
   ```

4. **Compilar para tablet Android**
   ```powershell
   npm run cap:sync:android
   npm run cap:android
   ```
   O compilar en la nube con `codemagic.yaml` (workflow `android-tablet-debug`).

5. **Conectar a GitHub**
   ```powershell
   git remote add origin https://github.com/TU-USUARIO/Control-Acceso-Incendios.git
   git push -u origin main
   ```

> **Nota sobre OneDrive:** la carpeta `Idenitdad de marca Séptima Cia/` se mantiene local y está excluida en `.gitignore` para no subir ~137 MB al repositorio.
