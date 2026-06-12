// /api/mid/support — chat de soporte 1:1 entre miembros y equipo (admins).
//
// Modelo: un thread por (tenant_slug, user_id). Cualquier admin del tenant
// puede leer y responder. Aparece como FAB bottom-left en /mid/<slug>/*.
//
// GET ?tenantSlug=                       (user)  → mi thread + mensajes
// GET ?tenantSlug=&inbox=1               (admin) → lista de threads + last
// GET ?tenantSlug=&threadId=             (admin) → thread + mensajes + user
// POST { tenantSlug, content }           (user)  → enviar a mi thread (crea si no existe)
// POST { tenantSlug, threadId, content } (admin) → responder a thread
// PUT  { tenantSlug, threadId, action }  → mark_read | close | reopen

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

async function ensureThread(tenantSlug, userId) {
  const { data: existing } = await supabase.from('mid_support_threads')
    .select('*').eq('tenant_slug', tenantSlug).eq('user_id', userId).maybeSingle()
  if (existing) return existing
  const { data: created } = await supabase.from('mid_support_threads').insert({
    tenant_slug: tenantSlug, user_id: userId,
  }).select('*').single()
  return created
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const me = await authedUser(req, tenantSlug)
    if (!me) return res.status(401).json({ error: 'login requerido' })

    // ─── GET ─────────────────────────────────────────────────────────
    if (req.method === 'GET') {
      const inbox = req.query?.inbox === '1' || req.query?.inbox === 'true'
      const threadId = req.query?.threadId

      // Admin pidiendo inbox
      if (inbox) {
        if (me.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })
        const { data: threads = [] } = await supabase.from('mid_support_threads')
          .select(`
            id, user_id, status, last_message_at, unread_for_admin, created_at,
            user:infoproducto_users(id, name, email, avatar_url, role)
          `)
          .eq('tenant_slug', tenantSlug)
          .order('last_message_at', { ascending: false })
        // Enriquecer con preview del último mensaje
        const enriched = await Promise.all(threads.map(async t => {
          const { data: last } = await supabase.from('mid_support_messages')
            .select('content, sender_role, created_at')
            .eq('thread_id', t.id).is('deleted_at', null)
            .order('created_at', { ascending: false }).limit(1).maybeSingle()
          return { ...t, last_message: last || null }
        }))
        return res.status(200).json({ threads: enriched })
      }

      // Admin pidiendo un thread concreto
      if (threadId) {
        if (me.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })
        const { data: thread } = await supabase.from('mid_support_threads')
          .select(`
            id, user_id, status, last_message_at, unread_for_admin, unread_for_user, created_at,
            user:infoproducto_users(id, name, email, avatar_url, role)
          `)
          .eq('id', threadId).eq('tenant_slug', tenantSlug).maybeSingle()
        if (!thread) return res.status(404).json({ error: 'thread no encontrado' })
        const { data: messages = [] } = await supabase.from('mid_support_messages')
          .select('id, sender_id, sender_role, content, created_at')
          .eq('thread_id', threadId).is('deleted_at', null)
          .order('created_at', { ascending: true })
        return res.status(200).json({ thread, messages })
      }

      // User: su propio thread (lo crea si hace falta)
      const thread = await ensureThread(tenantSlug, me.id)
      if (!thread) return res.status(500).json({ error: 'No se pudo crear thread' })
      const { data: messages = [] } = await supabase.from('mid_support_messages')
        .select('id, sender_id, sender_role, content, created_at')
        .eq('thread_id', thread.id).is('deleted_at', null)
        .order('created_at', { ascending: true })
      return res.status(200).json({ thread, messages, me: { id: me.id, role: me.role } })
    }

    // ─── POST ────────────────────────────────────────────────────────
    if (req.method === 'POST') {
      const content = String(req.body?.content || '').trim()
      if (!content) return res.status(400).json({ error: 'content requerido' })
      if (content.length > 4000) return res.status(400).json({ error: 'mensaje demasiado largo' })

      let threadId = req.body?.threadId
      let isAdminReply = false

      if (me.role === 'admin' && threadId) {
        // Admin respondiendo a un thread existente
        const { data: t } = await supabase.from('mid_support_threads')
          .select('id, user_id').eq('id', threadId).eq('tenant_slug', tenantSlug).maybeSingle()
        if (!t) return res.status(404).json({ error: 'thread no encontrado' })
        isAdminReply = true
      } else {
        // User enviando a su propio thread (lo crea si hace falta)
        const thread = await ensureThread(tenantSlug, me.id)
        if (!thread) return res.status(500).json({ error: 'No se pudo crear thread' })
        threadId = thread.id
      }

      const { data: msg, error } = await supabase.from('mid_support_messages').insert({
        thread_id: threadId,
        tenant_slug: tenantSlug,
        sender_id: me.id,
        sender_role: isAdminReply ? 'admin' : 'user',
        content,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })

      // Update thread metadata
      const updates = { last_message_at: new Date().toISOString() }
      if (isAdminReply) {
        updates.unread_for_user = await (async () => {
          const { data: t } = await supabase.from('mid_support_threads')
            .select('unread_for_user').eq('id', threadId).single()
          return (t?.unread_for_user || 0) + 1
        })()
      } else {
        updates.unread_for_admin = await (async () => {
          const { data: t } = await supabase.from('mid_support_threads')
            .select('unread_for_admin').eq('id', threadId).single()
          return (t?.unread_for_admin || 0) + 1
        })()
        // Si el user escribe, asume que ha leído todo lo del admin.
        updates.unread_for_user = 0
      }
      await supabase.from('mid_support_threads').update(updates).eq('id', threadId)

      return res.status(200).json({ message: msg })
    }

    // ─── PUT (mark_read / close / reopen) ────────────────────────────
    if (req.method === 'PUT') {
      const { threadId, action } = req.body || {}
      if (!threadId || !action) return res.status(400).json({ error: 'threadId y action requeridos' })
      const updates = {}
      if (action === 'mark_read') {
        if (me.role === 'admin') updates.unread_for_admin = 0
        else updates.unread_for_user = 0
      } else if (action === 'close') {
        if (me.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })
        updates.status = 'closed'
      } else if (action === 'reopen') {
        if (me.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })
        updates.status = 'open'
      } else {
        return res.status(400).json({ error: 'action inválida (mark_read|close|reopen)' })
      }
      // Para users solo permitir tocar su propio thread.
      let q = supabase.from('mid_support_threads').update(updates)
        .eq('id', threadId).eq('tenant_slug', tenantSlug)
      if (me.role !== 'admin') q = q.eq('user_id', me.id)
      const { error } = await q
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/support] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
