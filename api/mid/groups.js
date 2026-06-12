// /api/mid/groups
// GET ?tenantSlug=<slug>               → lista pública (is_public=true)
// GET ?tenantSlug=<slug>&id=<uuid>     → detalle del grupo + últimos 30 posts (público
//                                        si el grupo es público; si no, requiere auth)

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

async function tokenUser(req) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug').eq('id', session.user_id).maybeSingle()
  return user || null
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug
    const id = req.query?.id
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    if (id) {
      const { data: group } = await supabase.from('infoproducto_groups')
        .select('*').eq('id', id).eq('tenant_slug', tenantSlug).maybeSingle()
      if (!group) return res.status(404).json({ error: 'grupo no encontrado' })
      if (!group.is_public) {
        const user = await tokenUser(req)
        if (!user) return res.status(401).json({ error: 'login requerido' })
      }
      const { data: posts } = await supabase.from('infoproducto_group_posts')
        .select('id, body, image_url, created_at, user_id')
        .eq('group_id', id).order('created_at', { ascending: false }).limit(30)
      // Resuelve nombres de autores en una sola query
      const userIds = Array.from(new Set((posts || []).map(p => p.user_id).filter(Boolean)))
      let users = []
      if (userIds.length) {
        const { data } = await supabase.from('infoproducto_users')
          .select('id, name, avatar_url').in('id', userIds)
        users = data || []
      }
      const userMap = Object.fromEntries(users.map(u => [u.id, u]))
      const enriched = (posts || []).map(p => ({
        ...p, author: userMap[p.user_id] || null,
      }))
      return res.status(200).json({ group, posts: enriched })
    }

    const { data, error } = await supabase.from('infoproducto_groups')
      .select('id, name, description, cover_url, member_count, created_at')
      .eq('tenant_slug', tenantSlug).eq('is_public', true)
      .order('created_at', { ascending: true })
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ groups: data || [] })
  } catch (err) {
    console.error('[mid/groups] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
