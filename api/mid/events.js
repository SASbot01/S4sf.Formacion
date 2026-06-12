// /api/mid/events — calendario de clases en directo del Infoproducto.
//
// GET     ?tenantSlug=<>             (auth)  → todos los eventos del tenant
// POST    { tenantSlug, title, start_at, ... } (admin) → crea
// PUT     { tenantSlug, id, ... }    (admin) → edita
// DELETE  ?id=&tenantSlug=           (admin) → borra (hard, las grabaciones
//                                              en Formación se mantienen
//                                              por el ON DELETE SET NULL)
// POST    ?action=push-recording     (admin) → toma el recording_url del
//   body { tenantSlug, eventId, moduleId }  evento y crea/actualiza una
//                                              training_lessons en el módulo
//                                              indicado, guarda el id en
//                                              recording_lesson_id del evento.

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
    .select('id, role, tenant_slug').eq('id', session.user_id).maybeSingle()
  return user || null
}

const EVENT_FIELDS = ['title', 'description', 'start_at', 'end_at', 'zoom_url', 'recording_url', 'gated_route_id']
function pickEvent(body) {
  const out = {}
  for (const k of EVENT_FIELDS) if (body[k] !== undefined) out[k] = body[k] || null
  return out
}

async function resolveClient(tenantSlug) {
  const { data: client } = await supabase.from('clients')
    .select('id').eq('slug', tenantSlug).maybeSingle()
  return client?.id || null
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

    // ── GET ──
    // Gating: si gated_route_id está seteado, solo los suscritos lo ven.
    // Admins ven todos. Devolvemos también las routes del tenant para que
    // el frontend pueda renderizar el selector "para qué formación es".
    if (req.method === 'GET') {
      const { data: events = [], error } = await supabase.from('mid_events')
        .select('*').eq('tenant_slug', tenantSlug)
        .order('start_at', { ascending: false })
      if (error) return res.status(500).json({ error: error.message })

      let visible = events
      if (user.role !== 'admin') {
        const { data: subs = [] } = await supabase.from('mid_route_subscriptions')
          .select('route_id').eq('tenant_slug', tenantSlug).eq('user_id', user.id)
        const subscribedRouteIds = new Set((subs || []).map(s => s.route_id))
        visible = events.filter(ev =>
          !ev.gated_route_id || subscribedRouteIds.has(ev.gated_route_id)
        )
      }

      // Devolver routes del tenant (admin: para el selector, user: para
      // mostrar nombre en chip "Programa X" del evento).
      const clientId = await resolveClient(tenantSlug)
      let routes = []
      if (clientId) {
        const { data: r = [] } = await supabase.from('training_routes')
          .select('id, name, access_type')
          .eq('client_id', clientId).eq('active', true)
          .order('position', { ascending: true })
        routes = r || []
      }

      return res.status(200).json({
        events: visible, routes,
        isAdmin: user.role === 'admin',
      })
    }

    // Resto solo admin
    if (user.role !== 'admin') return res.status(403).json({ error: 'admin requerido' })

    const action = req.query?.action

    // ── Push grabación a Formación ──
    if (req.method === 'POST' && action === 'push-recording') {
      const { eventId, moduleId } = req.body || {}
      if (!eventId || !moduleId) return res.status(400).json({ error: 'eventId y moduleId requeridos' })

      const { data: ev } = await supabase.from('mid_events')
        .select('*').eq('id', eventId).eq('tenant_slug', tenantSlug).maybeSingle()
      if (!ev) return res.status(404).json({ error: 'evento no encontrado' })
      if (!ev.recording_url) return res.status(400).json({ error: 'el evento no tiene recording_url' })

      const clientId = await resolveClient(tenantSlug)
      if (!clientId) return res.status(404).json({ error: 'tenant inválido' })

      // Verifica que el módulo pertenece al cliente
      const { data: mod } = await supabase.from('training_modules')
        .select('id, client_id').eq('id', moduleId).eq('client_id', clientId).maybeSingle()
      if (!mod) return res.status(404).json({ error: 'módulo no encontrado' })

      // Si ya existe una lesson vinculada, actualízala con el url + título
      // actual; si no, crea una nueva.
      let lessonId = ev.recording_lesson_id
      if (lessonId) {
        const { error: upErr } = await supabase.from('training_lessons')
          .update({
            title: ev.title,
            description: ev.description || null,
            video_url: ev.recording_url,
            module_id: moduleId,
          }).eq('id', lessonId).eq('client_id', clientId)
        if (upErr) return res.status(500).json({ error: upErr.message })
      } else {
        // Position al final del módulo
        const { data: last } = await supabase.from('training_lessons')
          .select('position').eq('module_id', moduleId)
          .order('position', { ascending: false }).limit(1).maybeSingle()
        const nextPos = (last?.position ?? -1) + 1

        const { data: lesson, error: insErr } = await supabase.from('training_lessons').insert({
          client_id: clientId,
          module_id: moduleId,
          title: ev.title,
          description: ev.description || null,
          video_url: ev.recording_url,
          position: nextPos,
        }).select('id').single()
        if (insErr) return res.status(500).json({ error: insErr.message })
        lessonId = lesson.id

        await supabase.from('mid_events')
          .update({ recording_lesson_id: lessonId, updated_at: new Date().toISOString() })
          .eq('id', eventId)
      }
      return res.status(200).json({ ok: true, lesson_id: lessonId })
    }

    // ── POST: crear evento ──
    if (req.method === 'POST') {
      const payload = pickEvent(req.body || {})
      if (!payload.title || !String(payload.title).trim()) return res.status(400).json({ error: 'title requerido' })
      if (!payload.start_at) return res.status(400).json({ error: 'start_at requerido' })
      payload.tenant_slug = tenantSlug
      payload.created_by = user.id
      const { data, error } = await supabase.from('mid_events').insert(payload).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ event: data })
    }

    // ── PUT: editar evento ──
    if (req.method === 'PUT') {
      const id = req.body?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const updates = pickEvent(req.body || {})
      if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'sin cambios' })
      updates.updated_at = new Date().toISOString()
      const { data, error } = await supabase.from('mid_events')
        .update(updates).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ event: data })
    }

    // ── DELETE ──
    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { error } = await supabase.from('mid_events')
        .delete().eq('id', id).eq('tenant_slug', tenantSlug)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/events] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
