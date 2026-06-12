// /api/mid/lessons — formación per-tenant (Infoproducto).
//
// GET     ?tenantSlug=<slug>              (auth Bearer)       → árbol completo
// GET     ?tenantSlug=<slug>&lessonId=<>  (auth Bearer)       → contenido lección
// POST    body { tenantSlug, type, ... }  (admin Bearer)      → crear nodo
// PUT     body { tenantSlug, type, id, ... } (admin Bearer)   → editar nodo
// DELETE  ?type=&id=&tenantSlug=          (admin Bearer)      → borrar (soft donde aplique)
//
// type ∈ { route, formation, module, lesson }
//
// El árbol vive en las tablas existentes training_routes / training_formations /
// training_modules / training_lessons (mismo schema que Asesoría Suiza usa para
// el portal de formación interno).

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const TABLES = {
  route: 'training_routes',
  formation: 'training_formations',
  module: 'training_modules',
  lesson: 'training_lessons',
}

// Campos editables por tipo (defensa contra payloads con basura).
const FIELDS = {
  route:     ['name', 'description', 'image_url', 'position', 'active',
              // Gating de pago (migration 082):
              'access_type', 'price_cents', 'price_currency', 'payment_url'],
  formation: ['route_id', 'name', 'description', 'image_url', 'level', 'position', 'active', 'estimated_hours'],
  module:    ['formation_id', 'name', 'description', 'position', 'content_type', 'image_url'],
  // 'locked' (migration 091): si true, el frontend abre el modal de gating
  // en vez de reproducir la lección. Se persiste por lesson para soportar
  // mezclas como "primera abierta + resto bloqueado".
  lesson:    ['module_id', 'title', 'description', 'video_url', 'duration', 'position', 'locked'],
}

async function authedSession(req, tenantSlug) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session) return null
  if (session.tenant_slug !== tenantSlug) return null
  return session
}

async function authedAdmin(req, tenantSlug) {
  const session = await authedSession(req, tenantSlug)
  if (!session) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug').eq('id', session.user_id).maybeSingle()
  if (!user || user.role !== 'admin') return null
  return user
}

async function resolveClient(tenantSlug) {
  const { data: client } = await supabase.from('clients')
    .select('id').eq('slug', tenantSlug).maybeSingle()
  return client?.id || null
}

function pickAllowed(type, body) {
  const allowed = FIELDS[type]
  if (!allowed) return {}
  const out = {}
  for (const k of allowed) {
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

    // ── GET ──
    //
    // Catálogo público: sin auth devolvemos el árbol de routes con sus
    // formations/modules/lessons (counts), pero SIN progreso ni flag
    // subscribed. Esto permite que un visitante vea las formaciones
    // disponibles y los módulos antes de registrarse — al pulsar
    // "Inscribirme" el frontend lo manda a /register.
    if (req.method === 'GET') {
      const session = await authedSession(req, tenantSlug)
      const clientId = await resolveClient(tenantSlug)
      if (!clientId) return res.status(404).json({ error: 'tenant inválido' })

      const lessonId = req.query?.lessonId
      if (lessonId) {
        // El contenido de una lección sigue siendo gated — sin sesión 401.
        if (!session) return res.status(401).json({ error: 'login requerido' })
        const { data: lesson } = await supabase.from('training_lessons')
          .select('id, title, description, video_url, duration, position, module_id, client_id, locked')
          .eq('id', lessonId).eq('client_id', clientId).maybeSingle()
        if (!lesson) return res.status(404).json({ error: 'lección no encontrada' })

        // Lección bloqueada: el endpoint NO devuelve video_url salvo que el
        // user tenga grant (full_access en la ruta o grant individual en
        // mid_lesson_grants). El frontend ya filtra antes — este 403 es la
        // defensa contra acceso por URL directa.
        if (lesson.locked) {
          const { data: user } = await supabase.from('infoproducto_users')
            .select('role').eq('id', session.user_id).maybeSingle()
          let allowed = user?.role === 'admin'
          if (!allowed) {
            const { data: grant } = await supabase.from('mid_lesson_grants')
              .select('user_id')
              .eq('user_id', session.user_id)
              .eq('lesson_id', lessonId)
              .maybeSingle()
            allowed = !!grant
          }
          if (!allowed) {
            const { data: mod } = await supabase.from('training_modules')
              .select('formation_id').eq('id', lesson.module_id).maybeSingle()
            const { data: form } = mod ? await supabase.from('training_formations')
              .select('route_id').eq('id', mod.formation_id).maybeSingle() : { data: null }
            if (form?.route_id) {
              const { data: sub } = await supabase.from('mid_route_subscriptions')
                .select('full_access')
                .eq('user_id', session.user_id)
                .eq('route_id', form.route_id)
                .maybeSingle()
              if (sub?.full_access) allowed = true
            }
          }
          if (!allowed) {
            return res.status(403).json({
              error: 'Esta lección está bloqueada. Pide acceso al equipo.',
              reason: 'locked',
            })
          }
        }

        // Gating de pago: si la route que contiene esta lección es access_type=paid,
        // requerimos que el user esté suscrito (admins pasan siempre). Evita
        // que un user adivine lessonIds y se descargue el contenido sin pagar.
        const { data: user } = await supabase.from('infoproducto_users')
          .select('role').eq('id', session.user_id).maybeSingle()
        if (user?.role !== 'admin') {
          const { data: mod } = await supabase.from('training_modules')
            .select('formation_id').eq('id', lesson.module_id).maybeSingle()
          const { data: form } = mod ? await supabase.from('training_formations')
            .select('route_id').eq('id', mod.formation_id).maybeSingle() : { data: null }
          const { data: route } = form ? await supabase.from('training_routes')
            .select('access_type').eq('id', form.route_id).maybeSingle() : { data: null }
          if (route?.access_type === 'paid') {
            const { data: sub } = await supabase.from('mid_route_subscriptions')
              .select('id').eq('user_id', session.user_id).eq('route_id', form.route_id).maybeSingle()
            if (!sub) return res.status(403).json({
              error: 'Esta lección pertenece a una formación de pago. Pide acceso al equipo.',
              reason: 'no_subscription',
            })
          }
        }

        const { data: prog } = await supabase.from('mid_lesson_progress')
          .select('completed_at').eq('user_id', session.user_id).eq('lesson_id', lessonId)
          .maybeSingle()
        return res.status(200).json({
          lesson: { ...lesson, completed: !!prog, completed_at: prog?.completed_at || null },
        })
      }

      // Árbol completo. Siempre filtramos active=true — el delete ahora
      // hace hard delete con cascade, así que active=false solo aparece
      // si quedó basura de versiones anteriores. No queremos pintarlo
      // como "(inactivo)" en la UI al admin (confunde más de lo que ayuda).
      let isAdmin = false
      if (session) {
        const { data: user } = await supabase.from('infoproducto_users')
          .select('role').eq('id', session.user_id).maybeSingle()
        isAdmin = user?.role === 'admin'
      }

      const { data: routes = [] } = await supabase.from('training_routes')
        .select('id, name, description, image_url, position, active, access_type, price_cents, price_currency, payment_url')
        .eq('client_id', clientId).eq('active', true).order('position')

      const { data: formations = [] } = await supabase.from('training_formations')
        .select('id, route_id, name, description, image_url, level, position, active, estimated_hours')
        .eq('client_id', clientId).eq('active', true).order('position')

      const { data: modules = [] } = await supabase.from('training_modules')
        .select('id, formation_id, name, description, position, content_type, image_url')
        .eq('client_id', clientId).order('position')

      const { data: lessons = [] } = await supabase.from('training_lessons')
        .select('id, module_id, title, description, video_url, duration, position, locked')
        .eq('client_id', clientId).order('position')

      // Progreso + suscripciones + grants individuales del user actual.
      // Sin sesión: todos los sets vacíos → frontend pinta "Regístrate".
      // - subsRes lleva `full_access` para saber si el user tiene acceso
      //   completo a la ruta entera (members ya pagados).
      // - grantsRes lleva los lesson_ids con grant individual (modelo nuevo
      //   "el admin desbloquea lecciones una a una").
      const [progRes, subsRes, grantsRes] = session ? await Promise.all([
        supabase.from('mid_lesson_progress')
          .select('lesson_id').eq('tenant_slug', tenantSlug).eq('user_id', session.user_id),
        supabase.from('mid_route_subscriptions')
          .select('route_id, full_access').eq('tenant_slug', tenantSlug).eq('user_id', session.user_id),
        supabase.from('mid_lesson_grants')
          .select('lesson_id').eq('tenant_slug', tenantSlug).eq('user_id', session.user_id),
      ]) : [{ data: [] }, { data: [] }, { data: [] }]
      const completedSet = new Set((progRes.data || []).map(p => p.lesson_id))
      const subscribedSet = new Set((subsRes.data || []).map(s => s.route_id))
      const fullAccessRoutes = new Set(
        (subsRes.data || []).filter(s => s.full_access).map(s => s.route_id)
      )
      const grantedLessons = new Set((grantsRes.data || []).map(g => g.lesson_id))

      // Mapa lesson_id → route_id para resolver `unlocked` por lesson sin
      // tener que recorrer todo el árbol. Lo armamos en una pasada.
      const moduleToRoute = {}  // module_id → route_id
      const formToRoute = {}    // formation_id → route_id
      for (const f of formations) formToRoute[f.id] = f.route_id
      for (const m of modules) moduleToRoute[m.id] = formToRoute[m.formation_id] || null

      // Para decidir si una lesson locked está unlocked para este viewer:
      // admin pasa siempre; sino, OR de full_access en la ruta padre o
      // grant individual en mid_lesson_grants.
      const computeUnlocked = (l) => {
        if (!l.locked) return true
        if (!session) return false
        if (isAdmin) return true
        if (grantedLessons.has(l.id)) return true
        const routeId = moduleToRoute[l.module_id]
        if (routeId && fullAccessRoutes.has(routeId)) return true
        return false
      }

      const lessonsByMod = {}
      for (const l of lessons) {
        const decorated = {
          ...l,
          completed: completedSet.has(l.id),
          unlocked: computeUnlocked(l),
        }
        ;(lessonsByMod[l.module_id] = lessonsByMod[l.module_id] || []).push(decorated)
      }
      const modulesByForm = {}
      for (const m of modules) {
        const ls = lessonsByMod[m.id] || []
        const completed = ls.filter(l => l.completed).length
        ;(modulesByForm[m.formation_id] = modulesByForm[m.formation_id] || []).push({
          ...m, lessons: ls,
          totalLessons: ls.length, completedLessons: completed,
        })
      }
      const formsByRoute = {}
      for (const f of formations) {
        const mods = modulesByForm[f.id] || []
        const total = mods.reduce((acc, x) => acc + x.totalLessons, 0)
        const done = mods.reduce((acc, x) => acc + x.completedLessons, 0)
        ;(formsByRoute[f.route_id] = formsByRoute[f.route_id] || []).push({
          ...f, modules: mods,
          totalLessons: total, completedLessons: done,
        })
      }
      const tree = routes.map(r => {
        const fs = formsByRoute[r.id] || []
        const total = fs.reduce((acc, x) => acc + x.totalLessons, 0)
        const done = fs.reduce((acc, x) => acc + x.completedLessons, 0)
        return {
          ...r,
          formations: fs,
          totalLessons: total,
          completedLessons: done,
          progressPct: total > 0 ? Math.round((done / total) * 100) : 0,
          subscribed: subscribedSet.has(r.id),
          full_access: fullAccessRoutes.has(r.id),
        }
      })

      return res.status(200).json({ routes: tree, isAdmin })
    }

    // ── POST / PUT / DELETE: solo admin ──
    const admin = await authedAdmin(req, tenantSlug)
    if (!admin) return res.status(401).json({ error: 'admin requerido' })
    const clientId = await resolveClient(tenantSlug)
    if (!clientId) return res.status(404).json({ error: 'tenant inválido' })

    const type = req.body?.type || req.query?.type
    const table = TABLES[type]
    if (!table) return res.status(400).json({ error: 'type inválido (route|formation|module|lesson)' })

    if (req.method === 'POST') {
      const payload = pickAllowed(type, req.body || {})
      // Validaciones mínimas: route necesita name, formation route_id+name,
      // module formation_id+name, lesson module_id+title.
      const required = {
        route:     ['name'],
        formation: ['route_id', 'name'],
        module:    ['formation_id', 'name'],
        lesson:    ['module_id', 'title'],
      }
      for (const k of required[type]) {
        if (!payload[k]) return res.status(400).json({ error: `${k} requerido para ${type}` })
      }
      payload.client_id = clientId
      const { data, error } = await supabase.from(table).insert(payload).select('*').single()
      if (error) return res.status(500).json({ error: error.message })

      // Auto-crear comunidad ligada a la formación + 3 canales default
      // (general, preguntas, off-topic). Best-effort: si falla no rompe la
      // creación de la formación. Si ya existe una community con route_id =
      // data.id (caso de retry), la reusamos.
      if (type === 'route' && data?.name) {
        try {
          let { data: existing } = await supabase.from('mid_communities')
            .select('id').eq('tenant_slug', tenantSlug).eq('route_id', data.id)
            .eq('active', true).maybeSingle()
          let communityId = existing?.id
          if (!communityId) {
            const { data: lastPos } = await supabase.from('mid_communities')
              .select('position').eq('tenant_slug', tenantSlug).eq('active', true)
              .order('position', { ascending: false }).limit(1).maybeSingle()
            const position = (lastPos?.position ?? -1) + 1
            const { data: comm } = await supabase.from('mid_communities').insert({
              tenant_slug: tenantSlug,
              name: data.name,
              description: `Comunidad de la formación "${data.name}".`,
              cover_url: data.image_url || null,
              route_id: data.id,
              position,
            }).select('id').single()
            communityId = comm?.id
          }
          if (communityId) {
            const defaults = [
              { name: 'general', description: 'Canal principal de la comunidad.', position: 0 },
              { name: 'preguntas', description: 'Resuelve dudas con el resto.', position: 1 },
              { name: 'off-topic', description: 'Conversación libre.', position: 2 },
            ]
            // Insertamos solo si la community recién se creó (no existía antes).
            // Si ya existía la comunidad, no duplicamos canales.
            if (!existing) {
              await supabase.from('mid_channels').insert(
                defaults.map(d => ({ tenant_slug: tenantSlug, community_id: communityId, ...d }))
              )
            }
          }
        } catch (e) {
          console.warn('[mid/lessons] auto-comunidad falló:', e?.message)
        }
      }

      return res.status(200).json({ [type]: data })
    }

    if (req.method === 'PUT') {
      const id = req.body?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const payload = pickAllowed(type, req.body || {})
      delete payload.client_id  // no se permite cambiar de cliente
      const { data, error } = await supabase.from(table).update(payload)
        .eq('id', id).eq('client_id', clientId).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ [type]: data })
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })

      // Hard delete con cascade manual — el soft delete dejaba items
      // visibles como "(inactivo)" al admin y confundía. Cuando el admin
      // clica papelera quiere que desaparezca de verdad.
      //
      // Orden: borramos primero las hojas (lessons → modules → formations
      // → routes). Para route/formation hay que enumerar IDs descendientes
      // y borrarlos en cascada manualmente porque las FKs no tienen ON
      // DELETE CASCADE en este árbol.
      try {
        if (type === 'route') {
          const { data: forms = [] } = await supabase.from('training_formations')
            .select('id').eq('client_id', clientId).eq('route_id', id)
          const formIds = forms.map(f => f.id)
          if (formIds.length > 0) {
            const { data: mods = [] } = await supabase.from('training_modules')
              .select('id').eq('client_id', clientId).in('formation_id', formIds)
            const modIds = mods.map(m => m.id)
            if (modIds.length > 0) {
              await supabase.from('training_lessons').delete()
                .eq('client_id', clientId).in('module_id', modIds)
              await supabase.from('training_modules').delete()
                .eq('client_id', clientId).in('id', modIds)
            }
            await supabase.from('training_formations').delete()
              .eq('client_id', clientId).in('id', formIds)
          }
          const { error } = await supabase.from('training_routes').delete()
            .eq('id', id).eq('client_id', clientId)
          if (error) return res.status(500).json({ error: error.message })
        } else if (type === 'formation') {
          const { data: mods = [] } = await supabase.from('training_modules')
            .select('id').eq('client_id', clientId).eq('formation_id', id)
          const modIds = mods.map(m => m.id)
          if (modIds.length > 0) {
            await supabase.from('training_lessons').delete()
              .eq('client_id', clientId).in('module_id', modIds)
            await supabase.from('training_modules').delete()
              .eq('client_id', clientId).in('id', modIds)
          }
          const { error } = await supabase.from('training_formations').delete()
            .eq('id', id).eq('client_id', clientId)
          if (error) return res.status(500).json({ error: error.message })
        } else if (type === 'module') {
          await supabase.from('training_lessons').delete()
            .eq('client_id', clientId).eq('module_id', id)
          const { error } = await supabase.from('training_modules').delete()
            .eq('id', id).eq('client_id', clientId)
          if (error) return res.status(500).json({ error: error.message })
        } else {
          // lesson — limpiamos progress primero por si la FK no es CASCADE.
          await supabase.from('training_progress').delete()
            .eq('client_id', clientId).eq('lesson_id', id)
          const { error } = await supabase.from('training_lessons').delete()
            .eq('id', id).eq('client_id', clientId)
          if (error) return res.status(500).json({ error: error.message })
        }
      } catch (e) {
        return res.status(500).json({ error: e?.message || 'delete cascade failed' })
      }
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/lessons] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
