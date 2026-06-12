// /api/mid/config
// GET ?tenantSlug=<slug>  → configuración pública del infoproducto del tenant
// Incluye: hero_*, flags (show_groups/photos/marketplace), nombre cliente.
//
// PUT  body { tenantSlug, hero_title?, hero_subtitle?, cover_url? }
//   → actualiza la config del tenant. Solo admins del mismo tenant.
//   Authorization: Bearer <token> de infoproducto_users role='admin'.

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    if (req.method === 'GET') {
      const { data: cfg } = await supabase.from('infoproducto_config')
        .select('*').eq('tenant_slug', tenantSlug).maybeSingle()
      if (!cfg) return res.status(404).json({ error: 'tenant sin infoproducto' })

      // Trae nombre + logo del cliente para branding del header de /mid/.
      const { data: client } = await supabase.from('clients')
        .select('id, slug, name, logo_url').eq('slug', tenantSlug).maybeSingle()

      return res.status(200).json({ config: cfg, client: client || null })
    }

    if (req.method === 'PUT') {
      const admin = await authedAdmin(req, tenantSlug)
      if (!admin) return res.status(403).json({ error: 'solo admins pueden editar la config' })

      const body = req.body || {}
      const updates = {}

      const trim = (v, max) => {
        const s = String(v || '').trim()
        return { val: s || null, tooLong: s.length > max }
      }

      if (body.hero_title !== undefined) {
        const r = trim(body.hero_title, 200)
        if (r.tooLong) return res.status(400).json({ error: 'hero_title max 200 chars' })
        updates.hero_title = r.val
      }
      if (body.hero_subtitle !== undefined) {
        const r = trim(body.hero_subtitle, 400)
        if (r.tooLong) return res.status(400).json({ error: 'hero_subtitle max 400 chars' })
        updates.hero_subtitle = r.val
      }
      if (body.cover_url !== undefined) {
        const v = String(body.cover_url || '').trim()
        if (v && !/^https?:\/\//i.test(v)) {
          return res.status(400).json({ error: 'cover_url debe ser URL http(s)' })
        }
        updates.cover_url = v || null
      }
      if (body.cover_position !== undefined) {
        const n = Number(body.cover_position)
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          return res.status(400).json({ error: 'cover_position 0–100' })
        }
        updates.cover_position = Math.round(n)
      }
      // Host info (sidebar /about). Todos opcionales.
      if (body.host_name !== undefined) {
        const r = trim(body.host_name, 120)
        if (r.tooLong) return res.status(400).json({ error: 'host_name max 120 chars' })
        updates.host_name = r.val
      }
      if (body.host_role !== undefined) {
        const r = trim(body.host_role, 120)
        if (r.tooLong) return res.status(400).json({ error: 'host_role max 120 chars' })
        updates.host_role = r.val
      }
      if (body.host_avatar_url !== undefined) {
        const v = String(body.host_avatar_url || '').trim()
        if (v && !/^https?:\/\//i.test(v)) {
          return res.status(400).json({ error: 'host_avatar_url debe ser URL http(s)' })
        }
        updates.host_avatar_url = v || null
      }
      if (body.host_bio !== undefined) {
        const r = trim(body.host_bio, 600)
        if (r.tooLong) return res.status(400).json({ error: 'host_bio max 600 chars' })
        updates.host_bio = r.val
      }
      for (const key of ['host_instagram', 'host_youtube', 'host_tiktok', 'host_website']) {
        if (body[key] !== undefined) {
          const r = trim(body[key], 200)
          if (r.tooLong) return res.status(400).json({ error: `${key} max 200 chars` })
          updates[key] = r.val
        }
      }
      // Copy editable de /about (encabezado + CTA visitantes). Todos opcionales:
      // si quedan NULL el frontend cae al texto por defecto.
      const aboutCopyLimits = {
        about_page_title: 80,
        about_page_subtitle: 240,
        about_cta_title: 80,
        about_cta_subtitle: 240,
        about_cta_button: 60,
      }
      for (const [key, max] of Object.entries(aboutCopyLimits)) {
        if (body[key] !== undefined) {
          const r = trim(body[key], max)
          if (r.tooLong) return res.status(400).json({ error: `${key} max ${max} chars` })
          updates[key] = r.val
        }
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Sin cambios' })
      }
      updates.updated_at = new Date().toISOString()
      const { data, error } = await supabase.from('infoproducto_config')
        .update(updates).eq('tenant_slug', tenantSlug).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ config: data })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/config] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
