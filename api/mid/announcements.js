// /api/mid/announcements
// GET    ?tenantSlug=<slug>                                  → lista publicada
// POST   { tenantSlug, title, body, ...}    (admin Bearer)   → crea
// PUT    { tenantSlug, id, ...campos }      (admin Bearer)   → edita
// DELETE ?id=<uuid>&tenantSlug=<>           (admin Bearer)   → soft delete (published=false)

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

async function authedAdmin(req) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug').eq('id', session.user_id).maybeSingle()
  if (!user || user.role !== 'admin') return null
  return user
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    if (req.method === 'GET') {
      const tenantSlug = req.query?.tenantSlug
      if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
      const { data, error } = await supabase.from('infoproducto_announcements')
        .select('id, title, body, category, cover_url, cta_label, cta_url, pinned, created_at')
        .eq('tenant_slug', tenantSlug)
        .eq('published', true)
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ announcements: data || [] })
    }

    if (req.method === 'POST') {
      const admin = await authedAdmin(req)
      if (!admin) return res.status(401).json({ error: 'admin requerido' })
      const { tenantSlug, title, body, category, cover_url, cta_label, cta_url, pinned } = req.body || {}
      if (!tenantSlug || !title || !body) return res.status(400).json({ error: 'tenantSlug, title, body requeridos' })
      if (admin.tenant_slug !== tenantSlug) return res.status(403).json({ error: 'tenant mismatch' })
      const { data, error } = await supabase.from('infoproducto_announcements').insert({
        tenant_slug: tenantSlug, title, body,
        category: category || null,
        cover_url: cover_url || null,
        cta_label: cta_label || null,
        cta_url: cta_url || null,
        pinned: !!pinned,
        author_user_id: admin.id,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ announcement: data })
    }

    if (req.method === 'PUT') {
      const admin = await authedAdmin(req)
      if (!admin) return res.status(401).json({ error: 'admin requerido' })
      const { id, tenantSlug, title, body, category, cover_url, cta_label, cta_url, pinned, published } = req.body || {}
      if (!id) return res.status(400).json({ error: 'id requerido' })
      if (!tenantSlug || admin.tenant_slug !== tenantSlug) return res.status(403).json({ error: 'tenant mismatch' })
      const updates = {}
      if (title !== undefined) updates.title = title
      if (body !== undefined) updates.body = body
      if (category !== undefined) updates.category = category
      if (cover_url !== undefined) updates.cover_url = cover_url
      if (cta_label !== undefined) updates.cta_label = cta_label
      if (cta_url !== undefined) updates.cta_url = cta_url
      if (pinned !== undefined) updates.pinned = !!pinned
      if (published !== undefined) updates.published = !!published
      updates.updated_at = new Date().toISOString()
      const { data, error } = await supabase.from('infoproducto_announcements')
        .update(updates).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ announcement: data })
    }

    if (req.method === 'DELETE') {
      const admin = await authedAdmin(req)
      if (!admin) return res.status(401).json({ error: 'admin requerido' })
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { error } = await supabase.from('infoproducto_announcements')
        .update({ published: false })
        .eq('id', id).eq('tenant_slug', admin.tenant_slug)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/announcements] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
