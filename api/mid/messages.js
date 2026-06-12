// /api/mid/messages — mensajes de canales de comunidad.
//
// GET  ?tenantSlug=&channelId=&since=ISO       (auth)
//        Lista paginada DESC por created_at. Si since= → solo mensajes
//        creados después (usado por el polling para deltas incrementales).
//        Limit fijo 100. Devuelve también la lista de miembros del tenant
//        (para autocomplete de menciones y resolución de avatares).
//
// POST { tenantSlug, channelId, content, attachments?, mentions? }   (auth)
//        Cualquier miembro logueado puede postear. mentions y attachments
//        opcionales: arrays JSON.
//
// DELETE ?id=&tenantSlug=                       (auth, autor o admin)
//        Soft delete (deleted_at). El autor de un mensaje o un admin del
//        tenant pueden borrarlo. El histórico se conserva.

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
    .select('id, role, tenant_slug, name, email, avatar_url').eq('id', session.user_id).maybeSingle()
  return user || null
}

// Whitelist de atributos visibles del miembro (no exponemos password ni email
// completos a otros usuarios sin necesidad). Por ahora SI exponemos email
// para soportar mentions tipo "@email" si el name está vacío — endurecer
// más adelante si hace falta.
function publicMember(u) {
  return { id: u.id, name: u.name, email: u.email, avatar_url: u.avatar_url, role: u.role }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const user = await authedUser(req, tenantSlug)
    if (!user) return res.status(401).json({ error: 'login requerido' })

    // Comprueba que el user logueado tiene acceso al canal (mismo tenant
    // y, si el canal pertenece a una community ligada a una route, que esté
    // suscrito a esa route). Admin pasa siempre.
    async function assertCanAccessChannel(channelId) {
      const { data: ch } = await supabase.from('mid_channels')
        .select('id, tenant_slug, active, community_id').eq('id', channelId).maybeSingle()
      if (!ch || ch.tenant_slug !== tenantSlug) return { ok: false, code: 404, error: 'canal no encontrado' }
      if (ch.active === false) return { ok: false, code: 404, error: 'canal no encontrado' }
      if (user.role === 'admin') return { ok: true, channel: ch }
      if (ch.community_id) {
        const { data: comm } = await supabase.from('mid_communities')
          .select('route_id').eq('id', ch.community_id).maybeSingle()
        if (comm?.route_id) {
          const { data: sub } = await supabase.from('mid_route_subscriptions')
            .select('id').eq('user_id', user.id).eq('route_id', comm.route_id).maybeSingle()
          if (!sub) return { ok: false, code: 403, error: 'Suscríbete a la formación para acceder a este canal.', reason: 'no_subscription' }
        }
      }
      return { ok: true, channel: ch }
    }

    // ── GET ──
    if (req.method === 'GET') {
      const channelId = req.query?.channelId
      const since = req.query?.since
      if (!channelId) return res.status(400).json({ error: 'channelId requerido' })

      const access = await assertCanAccessChannel(channelId)
      if (!access.ok) return res.status(access.code).json({ error: access.error, reason: access.reason })

      let q = supabase.from('mid_messages')
        .select(`
          id, channel_id, user_id, content, mentions, attachments, edited_at, deleted_at, created_at,
          author:infoproducto_users(id, name, email, avatar_url, role)
        `)
        .eq('channel_id', channelId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(100)
      if (since) q = q.gt('created_at', since)
      const { data: messages = [], error } = await q
      if (error) return res.status(500).json({ error: error.message })

      // Lista de miembros del tenant para autocomplete de @mention.
      // No filtramos active aquí: si un user fue desactivado pero ya está
      // mencionado, el frontend igualmente lo necesita para renderizar.
      const { data: members = [] } = await supabase.from('infoproducto_users')
        .select('id, name, email, avatar_url, role')
        .eq('tenant_slug', tenantSlug)
        .order('name', { ascending: true })

      // El cliente espera el orden cronológico ASC para append, así que invertimos.
      return res.status(200).json({
        messages: (messages || []).reverse(),
        members: (members || []).map(publicMember),
        me: publicMember(user),
      })
    }

    // ── POST ──
    if (req.method === 'POST') {
      const { channelId, content, attachments, mentions } = req.body || {}
      if (!channelId) return res.status(400).json({ error: 'channelId requerido' })
      const text = String(content ?? '').trim()
      const atts = Array.isArray(attachments) ? attachments.slice(0, 10) : []
      if (!text && atts.length === 0) {
        return res.status(400).json({ error: 'content o attachments requeridos' })
      }
      if (text.length > 5000) return res.status(400).json({ error: 'content demasiado largo (max 5000)' })

      const access = await assertCanAccessChannel(channelId)
      if (!access.ok) return res.status(access.code).json({ error: access.error, reason: access.reason })

      // Sanea mentions: array de UUIDs válidos
      const mentionIds = Array.isArray(mentions)
        ? mentions.filter(x => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50)
        : []

      const { data: msg, error } = await supabase.from('mid_messages').insert({
        channel_id: channelId,
        tenant_slug: tenantSlug,
        user_id: user.id,
        content: text,
        mentions: mentionIds,
        attachments: atts,
      }).select(`
        id, channel_id, user_id, content, mentions, attachments, edited_at, deleted_at, created_at,
        author:infoproducto_users(id, name, email, avatar_url, role)
      `).single()
      if (error) return res.status(500).json({ error: error.message })

      return res.status(200).json({ message: msg })
    }

    // ── DELETE ──
    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { data: msg } = await supabase.from('mid_messages')
        .select('id, user_id, tenant_slug').eq('id', id).maybeSingle()
      if (!msg || msg.tenant_slug !== tenantSlug) {
        return res.status(404).json({ error: 'no encontrado' })
      }
      // Solo el autor o un admin pueden borrar.
      if (msg.user_id !== user.id && user.role !== 'admin') {
        return res.status(403).json({ error: 'no autorizado' })
      }
      const { error } = await supabase.from('mid_messages')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/messages] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
