// /api/mid/progress — lecciones completadas por miembro del Infoproducto.
//
// GET    ?tenantSlug=<>                    → mi progreso (array lessonId)
// POST   body { tenantSlug, lessonId }     → marca completada (+2 puntos)
// DELETE ?tenantSlug=&lessonId=<>          → desmarca (–2 puntos)
//
// Cada lesson_id sólo cuenta una vez por user (UNIQUE). El segundo POST
// para la misma lección no suma puntos (idempotente).

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const POINTS_PER_LESSON = 2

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

async function lessonBelongsToTenant(lessonId, tenantSlug) {
  // training_lessons.client_id → clients.id → clients.slug == tenantSlug.
  // Hacemos el join manual para no asumir RLS.
  const { data: lesson } = await supabase.from('training_lessons')
    .select('id, client_id').eq('id', lessonId).maybeSingle()
  if (!lesson) return false
  const { data: client } = await supabase.from('clients')
    .select('slug').eq('id', lesson.client_id).maybeSingle()
  return client?.slug === tenantSlug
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
      const { data, error } = await supabase.from('mid_lesson_progress')
        .select('lesson_id, completed_at')
        .eq('tenant_slug', tenantSlug).eq('user_id', user.id)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ progress: data || [] })
    }

    if (req.method === 'POST') {
      const { lessonId } = req.body || {}
      if (!lessonId) return res.status(400).json({ error: 'lessonId requerido' })
      const ok = await lessonBelongsToTenant(lessonId, tenantSlug)
      if (!ok) return res.status(404).json({ error: 'lección no encontrada en este tenant' })

      // Idempotente: si ya está marcada, no sumes puntos.
      const { data: existing } = await supabase.from('mid_lesson_progress')
        .select('id').eq('user_id', user.id).eq('lesson_id', lessonId).maybeSingle()
      if (existing) return res.status(200).json({ ok: true, alreadyCompleted: true })

      const { error: insErr } = await supabase.from('mid_lesson_progress').insert({
        tenant_slug: tenantSlug, user_id: user.id, lesson_id: lessonId,
      })
      if (insErr) return res.status(500).json({ error: insErr.message })

      await supabase.from('infoproducto_users')
        .update({ points: (user.points || 0) + POINTS_PER_LESSON })
        .eq('id', user.id)

      return res.status(200).json({ ok: true, pointsAdded: POINTS_PER_LESSON })
    }

    if (req.method === 'DELETE') {
      const lessonId = req.query?.lessonId
      if (!lessonId) return res.status(400).json({ error: 'lessonId requerido' })

      const { data: existing } = await supabase.from('mid_lesson_progress')
        .select('id').eq('user_id', user.id).eq('lesson_id', lessonId).maybeSingle()
      if (!existing) return res.status(200).json({ ok: true, alreadyEmpty: true })

      const { error } = await supabase.from('mid_lesson_progress')
        .delete().eq('user_id', user.id).eq('lesson_id', lessonId)
      if (error) return res.status(500).json({ error: error.message })

      // Resta puntos pero nunca por debajo de 0.
      const newPoints = Math.max(0, (user.points || 0) - POINTS_PER_LESSON)
      await supabase.from('infoproducto_users')
        .update({ points: newPoints }).eq('id', user.id)

      return res.status(200).json({ ok: true, pointsRemoved: POINTS_PER_LESSON })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/progress] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
