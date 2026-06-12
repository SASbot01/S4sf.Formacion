// server.js — adaptador portable para correr en CUALQUIER server Node.
//
// Los handlers en api/mid/*.js son funciones estilo Vercel:
//   export default async function handler(req, res) { ... }
// usando req.query / req.body / req.method / req.headers y
// res.status().json() / res.setHeader() / res.end(). Express es compatible
// con esa firma, así que los montamos tal cual sin reescribirlos.
//
// Dev:   `node server.js` levanta solo la API en :3001 (Vite proxya /api).
// Prod:  build con `vite build` y luego `node server.js` sirve /dist + la API.
//
// Variables de entorno requeridas (ver .env.example):
//   SUPABASE_URL, SUPABASE_SERVICE_KEY   → usados por los handlers.
//   PORT (default 3001)

import express from 'express'
import { readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import dotenv from 'dotenv'

dotenv.config()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3001
const API_DIR = path.join(__dirname, 'api', 'mid')
const DIST_DIR = path.join(__dirname, 'dist')

// Rutas que NO deben recibir body-parsing JSON (leen el raw stream).
const RAW_BODY_ROUTES = new Set(['upload'])

async function loadHandlers() {
  const files = (await readdir(API_DIR)).filter((f) => f.endsWith('.js'))
  const map = {}
  for (const file of files) {
    const name = file.replace(/\.js$/, '')
    const mod = await import(pathToFileURL(path.join(API_DIR, file)).href)
    if (typeof mod.default === 'function') map[name] = mod.default
  }
  return map
}

function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res)
    } catch (err) {
      console.error(`[api/mid] handler error:`, err)
      if (!res.headersSent) res.status(500).json({ error: err?.message || 'Internal error' })
    }
  }
}

async function main() {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    console.warn('⚠️  Falta SUPABASE_URL / SUPABASE_SERVICE_KEY en el entorno (.env). La API fallará hasta configurarlos.')
  }

  const handlers = await loadHandlers()
  const app = express()

  // CORS básico (mismo origen en prod; útil en dev / despliegues split).
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') return res.status(204).end()
    next()
  })

  // Rutas raw (multipart): se montan ANTES del json parser.
  for (const name of RAW_BODY_ROUTES) {
    if (handlers[name]) app.all(`/api/mid/${name}`, wrap(handlers[name]))
  }

  // JSON para el resto.
  app.use(express.json({ limit: '15mb' }))

  // Dispatch del resto de handlers.
  for (const [name, handler] of Object.entries(handlers)) {
    if (RAW_BODY_ROUTES.has(name)) continue
    app.all(`/api/mid/${name}`, wrap(handler))
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true, handlers: Object.keys(handlers).length }))

  app.all('/api/*', (_req, res) => res.status(404).json({ error: 'Not found' }))

  // En prod servimos el build estático + fallback SPA.
  if (existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR))
    app.get('*', (_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')))
    console.log('📦 Sirviendo build estático desde /dist')
  } else {
    console.log('🔌 Modo API-only (sin /dist). El frontend lo sirve Vite en dev.')
  }

  app.listen(PORT, () => {
    console.log(`✅ API S4sf.Formacion en http://localhost:${PORT}  (${Object.keys(handlers).length} endpoints)`)
  })
}

main().catch((err) => {
  console.error('Fallo al arrancar el server:', err)
  process.exit(1)
})
