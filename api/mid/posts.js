// /api/mid/posts — feed social del Infoproducto.
//
// GET   ?tenantSlug=<>[&userId=<>]                → lista posts (más recientes primero)
// POST  body { tenantSlug, body, title?, images? }  → crea post (+5 puntos)
// DELETE ?id=&tenantSlug=                         → soft delete (autor o admin)
//
// images: array de objetos { url, filename, mime } subidos previamente a
// /api/mid/upload?kind=post. Sin re-upload aquí.
//
// Distinto de /api/mid/announcements: announcements son broadcasts del admin
// del tenant (anuncios oficiales). posts son lo que postea cualquier miembro.

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const POINTS_PER_POST = 5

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
    .select('id, role, tenant_slug, points').eq('id', session.user_id).maybeSingle()
  return user || null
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

    if (req.method === 'GET') {
      const userId = req.query?.userId
      const limit = Math.min(Number(req.query?.limit) || 50, 200)
      let q = supabase.from('mid_posts')
        .select(`
          id, tenant_slug, user_id, title, body, images, likes_count, comments_count,
          created_at, updated_at,
          author:infoproducto_users(id, name, email, avatar_url, role, points)
        `)
        .eq('tenant_slug', tenantSlug)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (userId) q = q.eq('user_id', userId)
      const { data: posts = [], error } = await q
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ posts: posts || [] })
    }

    if (req.method === 'POST') {
      const { title, body, images } = req.body || {}
      const text = String(body || '').trim()
      if (!text && (!Array.isArray(images) || images.length === 0)) {
        return res.status(400).json({ error: 'body o images requeridos' })
      }
      if (text.length > 5000) return res.status(400).json({ error: 'body max 5000 chars' })

      // Gating: solo los miembros con al menos UNA suscripción activa pueden
      // postear. Admin siempre puede. Sin sub el user ve el feed pero no
      // interactúa — mismo modelo Skool donde tienes que pagar/inscribirte
      // a una formación para ganarte el derecho de publicar.
      if (user.role !== 'admin') {
        const { count: subCount } = await supabase
          .from('mid_route_subscriptions')
          .select('id', { count: 'exact', head: true })
          .eq('tenant_slug', tenantSlug).eq('user_id', user.id)
        if (!subCount) {
          return res.status(403).json({
            error: 'Necesitas suscribirte a una formación para publicar.',
            reason: 'no_subscription',
          })
        }
      }

      const cleanImages = Array.isArray(images)
        ? images.filter(x => x && typeof x.url === 'string').slice(0, 10)
        : []

      const { data: post, error } = await supabase.from('mid_posts').insert({
        tenant_slug: tenantSlug,
        user_id: user.id,
        title: title ? String(title).trim().slice(0, 200) : null,
        body: text,
        images: cleanImages,
      }).select(`
        id, tenant_slug, user_id, title, body, images, likes_count, comments_count,
        created_at, updated_at,
        author:infoproducto_users(id, name, email, avatar_url, role, points)
      `).single()
      if (error) return res.status(500).json({ error: error.message })

      // +5 puntos. Best-effort: si falla NO revertimos el post (UX > consistencia
      // de ranking exacto). Si falla repetidamente, una tarea de mantenimiento
      // puede reconciliar contando posts*5 + lessons*2.
      await supabase.from('infoproducto_users')
        .update({ points: (user.points || 0) + POINTS_PER_POST })
        .eq('id', user.id)

      return res.status(200).json({ post })
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const { data: post } = await supabase.from('mid_posts')
        .select('id, user_id, tenant_slug, deleted_at')
        .eq('id', id).maybeSingle()
      if (!post || post.tenant_slug !== tenantSlug) {
        return res.status(404).json({ error: 'no encontrado' })
      }
      if (post.deleted_at) return res.status(200).json({ ok: true })
      if (post.user_id !== user.id && user.role !== 'admin') {
        return res.status(403).json({ error: 'no autorizado' })
      }
      const { error } = await supabase.from('mid_posts')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (error) return res.status(500).json({ error: error.message })
      // No restamos puntos al borrar — comportamiento Skool: tu reputación
      // no baja por arrepentirte. Si el admin spamea borrados podríamos
      // revisarlo, pero hoy day 1 no es problema.
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/posts] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
