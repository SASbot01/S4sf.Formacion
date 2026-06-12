// /api/mid/lesson-grants
//
// Grants individuales de lecciones a un user concreto. Solo admin.
//
// GET    ?tenantSlug=<>&userId=<>             → lista de lesson_ids granted al user
// POST   { tenantSlug, userId, lessonId }     → admin desbloquea esa lesson para ese user
// DELETE ?tenantSlug=<>&userId=<>&lessonId=<> → admin revoca el grant
//
// Modelo: la columna `training_lessons.locked` marca lecciones que requieren
// permiso. Una lesson `locked=true` es invisible para todo user sin uno de:
//   - role admin
//   - `mid_route_subscriptions.full_access = true` para la ruta padre
//   - fila en `mid_lesson_grants (user_id, lesson_id)`
//
// Este endpoint maneja el último mecanismo (grants individuales). El full
// access vive en /api/mid/subscriptions (PATCH).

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

async function resolveClient(tenantSlug) {
  const { data: client } = await supabase.from('clients')
    .select('id').eq('slug', tenantSlug).maybeSingle()
  return client?.id || null
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const admin = await authedAdmin(req, tenantSlug)
    if (!admin) return res.status(401).json({ error: 'admin requerido' })
    const clientId = await resolveClient(tenantSlug)
    if (!clientId) return res.status(404).json({ error: 'tenant inválido' })

    if (req.method === 'GET') {
      const userId = req.query?.userId
      if (!userId) return res.status(400).json({ error: 'userId requerido' })
      const { data: grants = [] } = await supabase.from('mid_lesson_grants')
        .select('lesson_id, granted_at, granted_by')
        .eq('tenant_slug', tenantSlug).eq('user_id', userId)
      return res.status(200).json({ grants })
    }

    if (req.method === 'POST') {
      const { userId, lessonId } = req.body || {}
      if (!userId || !lessonId) {
        return res.status(400).json({ error: 'userId y lessonId requeridos' })
      }
      // La lesson debe pertenecer al mismo tenant (client_id), si no
      // dejaríamos que un admin se cuele a grantar lessons cross-tenant.
      const { data: lesson } = await supabase.from('training_lessons')
        .select('id').eq('id', lessonId).eq('client_id', clientId).maybeSingle()
      if (!lesson) return res.status(404).json({ error: 'lesson no encontrada en este tenant' })

      const { error } = await supabase.from('mid_lesson_grants').upsert({
        tenant_slug: tenantSlug,
        user_id: userId,
        lesson_id: lessonId,
        granted_by: admin.id,
      }, { onConflict: 'user_id,lesson_id' })
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    if (req.method === 'DELETE') {
      const userId = req.query?.userId
      const lessonId = req.query?.lessonId
      if (!userId || !lessonId) {
        return res.status(400).json({ error: 'userId y lessonId requeridos' })
      }
      const { error } = await supabase.from('mid_lesson_grants')
        .delete()
        .eq('tenant_slug', tenantSlug)
        .eq('user_id', userId)
        .eq('lesson_id', lessonId)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/lesson-grants] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
