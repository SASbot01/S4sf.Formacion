// /api/mid/subscriptions — inscripción de miembros a rutas/cursos.
//
// GET    ?tenantSlug=<>                                        → mis suscripciones con progreso
// POST   body { tenantSlug, routeId, [grantUserId] }           → suscríbeme (o grant admin)
// PATCH  body { tenantSlug, routeId, userId, fullAccess }      → admin set full_access
// DELETE ?tenantSlug=&routeId=&[revokeUserId]                  → desuscríbeme (o revoke admin)
//
// `full_access` (migration 092) marca una subscription como "este user ve
// TODAS las lessons locked de la ruta sin necesitar grants individuales".
// Es el atajo para members que ya pagaron — admin lo activa una vez y se
// olvida de ir lección por lección.
//
// El GET devuelve para cada route: meta (nombre, image, descripción),
// totalLessons, completedLessons, progressPct. Es lo que renderiza
// /mid/<slug>/perfil "mis cursos" y /mid/<slug>/formacion (cards Skool).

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

async function resolveClient(tenantSlug) {
  const { data: client } = await supabase.from('clients')
    .select('id').eq('slug', tenantSlug).maybeSingle()
  return client?.id || null
}

async function routeForTenant(routeId, clientId) {
  const { data } = await supabase.from('training_routes')
    .select('id, access_type, price_cents, price_currency, payment_url, name')
    .eq('id', routeId).eq('client_id', clientId).maybeSingle()
  return data || null
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const user = await authedUser(req, tenantSlug)
    if (!user) return res.status(401).json({ error: 'login requerido' })
    const clientId = await resolveClient(tenantSlug)
    if (!clientId) return res.status(404).json({ error: 'tenant inválido' })

    if (req.method === 'GET') {
      // forUserId: admin puede consultar subs de otro usuario (gestión desde
      // /mid/<slug>/usuarios). Sin él, devuelve las del logueado.
      let queryUserId = user.id
      const forUserId = req.query?.forUserId
      if (forUserId && forUserId !== user.id) {
        if (user.role !== 'admin') {
          return res.status(403).json({ error: 'solo admin puede ver subs de otros' })
        }
        queryUserId = forUserId
      }
      const { data: subs = [] } = await supabase.from('mid_route_subscriptions')
        .select('id, route_id, subscribed_at, full_access')
        .eq('tenant_slug', tenantSlug).eq('user_id', queryUserId)
      if (!subs.length) return res.status(200).json({ subscriptions: [] })

      const routeIds = subs.map(s => s.route_id)
      const [routesRes, formationsRes, modulesRes, lessonsRes, progRes] = await Promise.all([
        supabase.from('training_routes')
          .select('id, name, description, image_url, active')
          .in('id', routeIds),
        supabase.from('training_formations')
          .select('id, route_id, active').in('route_id', routeIds),
        supabase.from('training_modules')
          .select('id, formation_id').eq('client_id', clientId),
        supabase.from('training_lessons')
          .select('id, module_id').eq('client_id', clientId),
        supabase.from('mid_lesson_progress')
          .select('lesson_id').eq('tenant_slug', tenantSlug).eq('user_id', user.id),
      ])

      const routes = routesRes.data || []
      const formations = (formationsRes.data || []).filter(f => f.active !== false)
      const modulesByForm = {}
      for (const m of modulesRes.data || []) {
        (modulesByForm[m.formation_id] = modulesByForm[m.formation_id] || []).push(m.id)
      }
      const lessonsByMod = {}
      for (const l of lessonsRes.data || []) {
        (lessonsByMod[l.module_id] = lessonsByMod[l.module_id] || []).push(l.id)
      }
      const completedSet = new Set((progRes.data || []).map(p => p.lesson_id))

      const out = subs.map(s => {
        const route = routes.find(r => r.id === s.route_id)
        const formsOfRoute = formations.filter(f => f.route_id === s.route_id)
        const moduleIds = formsOfRoute.flatMap(f => modulesByForm[f.id] || [])
        const lessonIds = moduleIds.flatMap(mid => lessonsByMod[mid] || [])
        const total = lessonIds.length
        const completed = lessonIds.filter(id => completedSet.has(id)).length
        const pct = total > 0 ? Math.round((completed / total) * 100) : 0
        return {
          id: s.id,
          route_id: s.route_id,
          subscribed_at: s.subscribed_at,
          full_access: !!s.full_access,
          route: route ? {
            id: route.id, name: route.name, description: route.description,
            image_url: route.image_url, active: route.active,
          } : null,
          totalLessons: total,
          completedLessons: completed,
          progressPct: pct,
        }
      })
      return res.status(200).json({ subscriptions: out, userId: queryUserId })
    }

    if (req.method === 'POST') {
      const { routeId, grantUserId } = req.body || {}
      if (!routeId) return res.status(400).json({ error: 'routeId requerido' })
      const route = await routeForTenant(routeId, clientId)
      if (!route) return res.status(404).json({ error: 'ruta no encontrada' })

      // grantUserId: admin desbloquea manualmente a un user (típicamente tras
      // confirmar pago externo). Sin él, el target es el user logueado.
      let targetUserId = user.id
      if (grantUserId && grantUserId !== user.id) {
        if (user.role !== 'admin') {
          return res.status(403).json({ error: 'solo admin puede inscribir a otros users' })
        }
        targetUserId = grantUserId
      }

      // Free: cualquier user registrado se inscribe a sí mismo.
      // Paid: solo admin puede inscribir (a sí mismo o a otro user) — el user
      // normal recibe el payment_url y debe pagar externo + esperar grant.
      if (route.access_type === 'paid' && targetUserId === user.id && user.role !== 'admin') {
        return res.status(402).json({
          error: 'Esta formación es de pago. Completa el pago y el equipo te dará acceso.',
          reason: 'payment_required',
          payment_url: route.payment_url || null,
          price_cents: route.price_cents || null,
          price_currency: route.price_currency || 'EUR',
        })
      }

      // Idempotente: si ya está suscrito, devolvemos OK sin re-insertar
      // (la UNIQUE devolvería error que confunde al frontend).
      const { data: existing } = await supabase.from('mid_route_subscriptions')
        .select('id').eq('user_id', targetUserId).eq('route_id', routeId).maybeSingle()
      if (existing) return res.status(200).json({ ok: true, alreadySubscribed: true })

      const { data, error } = await supabase.from('mid_route_subscriptions').insert({
        tenant_slug: tenantSlug, user_id: targetUserId, route_id: routeId,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ subscription: data })
    }

    if (req.method === 'PATCH') {
      // Admin set/unset full_access para la subscription de un user concreto.
      // Sirve para el toggle "Acceso completo" en el panel Members.
      if (user.role !== 'admin') return res.status(403).json({ error: 'solo admin' })
      const { routeId, userId, fullAccess } = req.body || {}
      if (!routeId || !userId) {
        return res.status(400).json({ error: 'routeId y userId requeridos' })
      }
      const { data, error } = await supabase.from('mid_route_subscriptions')
        .update({ full_access: !!fullAccess })
        .eq('tenant_slug', tenantSlug)
        .eq('user_id', userId)
        .eq('route_id', routeId)
        .select('id, full_access')
        .maybeSingle()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'subscription no encontrada' })
      return res.status(200).json({ subscription: data })
    }

    if (req.method === 'DELETE') {
      const routeId = req.query?.routeId
      if (!routeId) return res.status(400).json({ error: 'routeId requerido' })
      // revokeUserId: admin puede revocar la suscripción de otro user
      // (típicamente porque devolvió el pago o se canceló manualmente).
      let targetUserId = user.id
      const revokeUserId = req.query?.revokeUserId
      if (revokeUserId && revokeUserId !== user.id) {
        if (user.role !== 'admin') {
          return res.status(403).json({ error: 'solo admin puede revocar a otros' })
        }
        targetUserId = revokeUserId
      }
      const { error } = await supabase.from('mid_route_subscriptions')
        .delete().eq('user_id', targetUserId).eq('route_id', routeId)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/subscriptions] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
