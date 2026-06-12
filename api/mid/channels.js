// /api/mid/channels — CRUD de canales de comunidad Discord-style.
//
// GET    ?tenantSlug=                 (auth)  → lista canales + auto-seed "general"
// POST   { tenantSlug, name, ... }    (admin) → crea canal
// PUT    { tenantSlug, id, ... }      (admin) → edita canal
// DELETE ?id=&tenantSlug=             (admin) → soft delete (active=false)

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

async function authedUser(req, tenantSlug) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session || session.tenant_slug !== tenantSlug) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug, name, email').eq('id', session.user_id).maybeSingle()
  return user || null
}

function slugifyName(s) {
  return String(s || '').toLowerCase().trim()
    .replace(/[^a-z0-9\-_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    .slice(0, 40) || 'canal'
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    const user = await authedUser(req, tenantSlug)
    if (!user) return res.status(401).json({ error: 'login requerido' })

    // ── GET (lista + auto-seed general) ──
    // Si se pasa communityId, filtra solo los canales de esa community.
    if (req.method === 'GET') {
      const communityId = req.query?.communityId || null

      // Gating de acceso a community: si la community está atada a una route
      // (route_id NOT NULL) y el user no es admin ni está suscrito a esa
      // route, devolvemos 403 — coherente con communities.js que ya no la
      // lista. Esto cubre que el frontend no use el id de community por
      // bookmark o llamada directa.
      if (communityId && user.role !== 'admin') {
        const { data: comm } = await supabase.from('mid_communities')
          .select('route_id').eq('id', communityId)
          .eq('tenant_slug', tenantSlug).eq('active', true).maybeSingle()
        if (!comm) return res.status(404).json({ error: 'comunidad no encontrada' })
        // Grant directo via mid_community_members siempre desbloquea.
        const { data: directGrant } = await supabase.from('mid_community_members')
          .select('id').eq('community_id', communityId).eq('user_id', user.id).maybeSingle()
        if (!directGrant) {
          if (comm.route_id) {
            const { data: sub } = await supabase.from('mid_route_subscriptions')
              .select('id').eq('user_id', user.id).eq('route_id', comm.route_id).maybeSingle()
            if (!sub) return res.status(403).json({
              error: 'Suscríbete a la formación para acceder a esta comunidad.',
              reason: 'no_subscription',
            })
          } else {
            // Comunidad suelta (sin route_id) — exigir al menos una sub o grant.
            const { count } = await supabase.from('mid_route_subscriptions')
              .select('id', { count: 'exact', head: true })
              .eq('tenant_slug', tenantSlug).eq('user_id', user.id)
            if (!count) return res.status(403).json({
              error: 'Suscríbete a una formación o pide acceso al admin.',
              reason: 'no_subscription',
            })
          }
        }
      }

      let q = supabase.from('mid_channels')
        .select('id, name, description, position, active, community_id, locked')
        .eq('tenant_slug', tenantSlug).eq('active', true)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true })
      if (communityId) q = q.eq('community_id', communityId)
      let { data: channels } = await q

      // Auto-seed: si pasaron communityId pero no hay canales, crea "general"
      // dentro de esa community. Si no pasaron communityId y no hay nada,
      // mantenemos el comportamiento legacy (crea uno tenant-wide sin community).
      if (!channels || channels.length === 0) {
        const seedPayload = {
          tenant_slug: tenantSlug,
          name: 'general',
          description: 'Bienvenido — canal principal.',
          position: 0,
        }
        if (communityId) seedPayload.community_id = communityId
        const { data: seed } = await supabase.from('mid_channels').insert(seedPayload)
          .select('id, name, description, position, active, community_id').single()
        channels = seed ? [seed] : []
      }

      // Enriquecer cada canal con el último mensaje (para preview tipo
      // WhatsApp en la lista). Una query por canal — para comunidades de
      // ≤ 20 canales activos es aceptable; si crece, agregamos un view.
      const enriched = await Promise.all((channels || []).map(async (c) => {
        const { data: last } = await supabase.from('mid_messages')
          .select('content, attachments, created_at, author:infoproducto_users(name, email)')
          .eq('channel_id', c.id).is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(1).maybeSingle()
        return {
          ...c,
          last_message: last ? {
            content: last.content,
            has_attachments: Array.isArray(last.attachments) && last.attachments.length > 0,
            created_at: last.created_at,
            author_name: last.author?.name || last.author?.email || null,
          } : null,
        }
      }))

      return res.status(200).json({ channels: enriched, isAdmin: user.role === 'admin' })
    }

    // Resto requiere admin
    if (user.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })

    if (req.method === 'POST') {
      const { name, description, position, communityId } = req.body || {}
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'name requerido' })
      const cleanName = slugifyName(name)
      const { data, error } = await supabase.from('mid_channels').insert({
        tenant_slug: tenantSlug,
        name: cleanName,
        description: description || null,
        position: Number.isFinite(Number(position)) ? Number(position) : 0,
        community_id: communityId || null,
      }).select('*').single()
      if (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'Ya existe un canal con ese nombre' })
        return res.status(500).json({ error: error.message })
      }
      return res.status(200).json({ channel: data })
    }

    if (req.method === 'PUT') {
      const { id, name, description, position } = req.body || {}
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const updates = { updated_at: new Date().toISOString() }
      if (name !== undefined) updates.name = slugifyName(name)
      if (description !== undefined) updates.description = description || null
      if (position !== undefined) {
        const n = Number(position)
        if (Number.isFinite(n)) updates.position = n
      }
      const { data, error } = await supabase.from('mid_channels')
        .update(updates).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ channel: data })
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { error } = await supabase.from('mid_channels')
        .update({ active: false })
        .eq('id', id).eq('tenant_slug', tenantSlug)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/channels] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
