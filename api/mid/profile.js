// /api/mid/profile — perfil del miembro del Infoproducto.
//
// GET  ?tenantSlug=<>                              → mi perfil + stats
// GET  ?tenantSlug=<>&userId=<uuid>                → perfil público de otro
// PUT  body { tenantSlug, name?, bio?, avatar_url? }  → edita mi perfil
//
// Stats devueltas: points, subscriptionsCount, completedLessonsCount,
// postsCount, rank (posición en el ranking del tenant por points DESC).
//
// El user que ve "su" perfil ve todo. Cuando ve el de otro user, ve:
// avatar/name/bio/points/rank + posts públicos. NO ve qué cursos consume
// otro user (por ahora) — modelo Skool oculta el detalle al resto.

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
    .select('*').eq('id', session.user_id).maybeSingle()
  return user || null
}

function publicProfile(u) {
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar_url: u.avatar_url,
    bio: u.bio,
    role: u.role,
    points: u.points || 0,
    created_at: u.created_at,
  }
}

async function computeStats(tenantSlug, userId) {
  const [subs, lessons, posts, rank] = await Promise.all([
    supabase.from('mid_route_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_slug', tenantSlug).eq('user_id', userId),
    supabase.from('mid_lesson_progress')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_slug', tenantSlug).eq('user_id', userId),
    supabase.from('mid_posts')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_slug', tenantSlug).eq('user_id', userId).is('deleted_at', null),
    // Rank: cuántos users del tenant tienen MÁS puntos que yo. +1 = mi
    // posición. No es perfecto en empates pero suficiente.
    supabase.from('infoproducto_users')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_slug', tenantSlug).eq('active', true)
      .gt('points', (await supabase.from('infoproducto_users')
        .select('points').eq('id', userId).maybeSingle()).data?.points ?? 0),
  ])
  return {
    subscriptionsCount: subs.count || 0,
    completedLessonsCount: lessons.count || 0,
    postsCount: posts.count || 0,
    rank: (rank.count || 0) + 1,
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const me = await authedUser(req, tenantSlug)
    if (!me) return res.status(401).json({ error: 'login requerido' })

    if (req.method === 'GET') {
      const userId = req.query?.userId || me.id
      let target = me
      if (userId !== me.id) {
        const { data } = await supabase.from('infoproducto_users')
          .select('*').eq('id', userId).eq('tenant_slug', tenantSlug).maybeSingle()
        if (!data) return res.status(404).json({ error: 'usuario no encontrado' })
        target = data
      }
      const stats = await computeStats(tenantSlug, target.id)
      return res.status(200).json({ profile: publicProfile(target), stats, isSelf: target.id === me.id })
    }

    if (req.method === 'PUT') {
      const { name, bio, avatar_url } = req.body || {}
      const updates = {}
      if (name !== undefined) {
        const v = String(name || '').trim()
        if (v.length > 80) return res.status(400).json({ error: 'name max 80 chars' })
        updates.name = v || null
      }
      if (bio !== undefined) {
        const v = String(bio || '').trim()
        if (v.length > 600) return res.status(400).json({ error: 'bio max 600 chars' })
        updates.bio = v || null
      }
      if (avatar_url !== undefined) {
        // Aceptamos string vacío para "quitar foto" o URL https.
        const v = String(avatar_url || '').trim()
        if (v && !/^https?:\/\//i.test(v)) {
          return res.status(400).json({ error: 'avatar_url debe ser URL http(s)' })
        }
        updates.avatar_url = v || null
      }
      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Sin cambios' })
      }
      const { data, error } = await supabase.from('infoproducto_users')
        .update(updates).eq('id', me.id).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ profile: publicProfile(data) })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/profile] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
