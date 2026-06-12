# S4sf.Formacion

Plataforma de **formación + comunidad estilo Skool**, standalone y white-label.
Extraída del módulo `/mid` de Apex/Dashboard-Ops y desacoplada como producto
propio: una instancia = un infoproducto, con tu dominio.

Incluye:

- **Formación**: rutas → formaciones → módulos → lecciones (vídeo + progreso),
  con gating free/paid, grants por lección y suscripciones.
- **Comunidad** estilo Discord (canales + mensajes + adjuntos).
- **Feed social** (posts con puntos), **perfil** y **ranking/leaderboard**.
- **Anuncios**, **calendario de eventos**, **página About** editable.
- **Soporte** 1:1 usuario↔admin. **Gestión de miembros** (admin).
- Auth propia (`infoproducto_users`, sesiones por token Bearer).

---

## Stack

- **Frontend**: React 19 + React Router 7 + Vite. Estilos inline + `<style>`
  inyectado (sin dependencia de CSS global). Animaciones con framer-motion,
  iconos lucide-react, charts recharts.
- **Backend**: funciones estilo Vercel en `api/mid/*.js`, servidas por un
  adaptador Express portable (`server.js`) — corre en cualquier server Node,
  no solo Vercel.
- **DB / Storage**: Supabase (Postgres + bucket de adjuntos).

---

## Puesta en marcha (en tu server)

### 1. Requisitos
- Node ≥ 18
- Un proyecto **Supabase** nuevo y propio (gratis sirve para empezar).

### 2. Configurar entorno
```bash
cp .env.example .env
# edita .env con tus claves de Supabase y el admin inicial
```
Necesitas de Supabase:
- `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` (Settings → API)
- `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (Settings → API)
- `DATABASE_URL` (Settings → Database → Connection string, URI puerto 5432)

Y define tu producto:
- `VITE_DEFAULT_TENANT` = el slug de tu formación (ej. `formacion`)
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` = tu acceso admin inicial

### 3. Instalar y preparar la base de datos
```bash
npm install
npm run setup:db      # aplica migrations/000_schema.sql (idempotente)
npm run seed:admin    # crea el tenant + tu usuario admin
```

### 4. Crear el bucket de adjuntos (una vez)
En Supabase → Storage → New bucket: **`mid-attachments`**, marcado **público**.
(Lo usan avatares, adjuntos de mensajes y portadas.)

### 5. Arrancar
**Desarrollo** (frontend con HMR + API):
```bash
npm run dev
# Frontend: http://localhost:5173
# API:      http://localhost:3001
```

**Producción** (build + un solo proceso Node sirviendo todo):
```bash
npm run build
npm start         # sirve /dist + /api en el puerto PORT (default 3001)
```

Entra en `http://localhost:5173/mid/<VITE_DEFAULT_TENANT>/login` (dev) y
loguéate con el admin. La raíz `/` redirige a tu tenant automáticamente.

---

## Despliegue con dominio propio

- **Opción A — Node server (VPS):** `npm run build && npm start` detrás de
  Nginx/Caddy con tu dominio apuntando al puerto. Pon `CORS_ORIGIN` a tu dominio.
- **Opción B — Vercel:** el repo trae `vercel.json`; importa el proyecto, mete
  las env vars y deploya. Las funciones `api/mid/*` corren nativas.

---

## Estructura
```
api/mid/         21 endpoints (auth, lessons, posts, channels, support, ...)
api/_lib/        helpers (passwords scrypt)
src/pages/mid/   22 componentes (UI + páginas + midUI/midPalette/midSession)
src/main.jsx     rutas (/mid/:clientSlug/*)
src/lib/         config white-label (DEFAULT_TENANT)
migrations/      000_schema.sql consolidado (+ migraciones originales de ref.)
server.js        adaptador Express portable
scripts/         setup-db, seed-admin
```

## Notas
- Es **multi-tenant por dentro** (`tenant_slug`); el `.env` fija el tenant por
  defecto para operar como producto de un solo infoproducto. Puedes alojar
  varios cambiando el slug en la URL `/mid/<otro-slug>`.
- Todas las escrituras pasan por la API con la **service key** (el frontend
  nunca escribe directo a la DB).
