// /api/mid/about — bloques de la página About del Infoproducto.
//
// Pública: cualquiera puede LEER (sin login) — la About sirve como landing
// pre-registro al estilo Skool/Latido. Solo admins del tenant pueden
// crear/editar/borrar bloques.
//
// GET    ?tenantSlug=                          → lista bloques ordenados
// POST   { tenantSlug, kind, content?, media_url?, position? }  (admin)
// PUT    { tenantSlug, id, ...fields }         (admin)
// DELETE ?id=&tenantSlug=                      (admin) — hard delete
//
// kind ∈ heading | text | image | video | quote | bullet
//   heading  → titular grande (content = texto)
//   text     → párrafo (content = texto, soporta \n)
//   image    → media_url + content (caption opcional)
//   video    → media_url (YouTube/Vimeo/MP4) + content (caption opcional)
//   quote    → cita destacada (content = texto)
//   bullet   → ítem de lista — varios consecutivos se renderizan juntos

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const FIELDS = ['kind', 'content', 'media_url', 'position']
const KINDS = new Set(['heading', 'text', 'image', 'video', 'quote', 'bullet'])

async function authedAdmin(req, tenantSlug) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session || session.tenant_slug !== tenantSlug) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug').eq('id', session.user_id).maybeSingle()
  if (!user || user.role !== 'admin') return null
  return user
}

function pickAllowed(body) {
  const out = {}
  for (const k of FIELDS) {
    if (body[k] !== undefined) out[k] = body[k]
  }
  return out
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    // ── GET: público ──
    if (req.method === 'GET') {
      const { data: blocks = [], error } = await supabase.from('infoproducto_about')
        .select('id, kind, content, media_url, position, created_at, updated_at')
        .eq('tenant_slug', tenantSlug)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true })
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ blocks })
    }

    // ── Resto: admin ──
    const admin = await authedAdmin(req, tenantSlug)
    if (!admin) return res.status(401).json({ error: 'admin requerido' })

    if (req.method === 'POST') {
      const payload = pickAllowed(req.body || {})
      if (!payload.kind || !KINDS.has(payload.kind)) {
        return res.status(400).json({ error: 'kind inválido (heading|text|image|video|quote|bullet)' })
      }
      if (!payload.content && !payload.media_url) {
        return res.status(400).json({ error: 'content o media_url requerido' })
      }
      if (payload.position === undefined) {
        const { data: last } = await supabase.from('infoproducto_about')
          .select('position').eq('tenant_slug', tenantSlug)
          .order('position', { ascending: false }).limit(1).maybeSingle()
        payload.position = (last?.position ?? -1) + 1
      }
      payload.tenant_slug = tenantSlug
      const { data, error } = await supabase.from('infoproducto_about')
        .insert(payload).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ block: data })
    }

    if (req.method === 'PUT') {
      const id = req.body?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const payload = pickAllowed(req.body || {})
      if (payload.kind !== undefined && !KINDS.has(payload.kind)) {
        return res.status(400).json({ error: 'kind inválido' })
      }
      payload.updated_at = new Date().toISOString()
      const { data, error } = await supabase.from('infoproducto_about')
        .update(payload).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ block: data })
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { error } = await supabase.from('infoproducto_about')
        .delete().eq('id', id).eq('tenant_slug', tenantSlug)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/about] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
