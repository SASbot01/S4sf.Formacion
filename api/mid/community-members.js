// /api/mid/community-members — grant directo de acceso a una comunidad,
// independiente de mid_route_subscriptions.
//
// GET    ?tenantSlug=&forUserId=  (admin) → comunidades con grant del user
// POST   { tenantSlug, communityId, userId } (admin) → grant
// DELETE ?tenantSlug=&communityId=&userId= (admin) → revoke
//
// Idempotente: si ya existe el grant, POST devuelve 200 con alreadyGranted.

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

    if (req.method === 'GET') {
      const forUserId = req.query?.forUserId
      if (!forUserId) return res.status(400).json({ error: 'forUserId requerido' })
      const { data = [] } = await supabase.from('mid_community_members')
        .select('id, community_id, granted_at')
        .eq('tenant_slug', tenantSlug).eq('user_id', forUserId)
      return res.status(200).json({ grants: data })
    }

    if (req.method === 'POST') {
      const { communityId, userId } = req.body || {}
      if (!communityId || !userId) return res.status(400).json({ error: 'communityId y userId requeridos' })
      const { data: existing } = await supabase.from('mid_community_members')
        .select('id').eq('community_id', communityId).eq('user_id', userId).maybeSingle()
      if (existing) return res.status(200).json({ ok: true, alreadyGranted: true })
      const { data, error } = await supabase.from('mid_community_members').insert({
        tenant_slug: tenantSlug,
        community_id: communityId,
        user_id: userId,
        granted_by: admin.id,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ grant: data })
    }

    if (req.method === 'DELETE') {
      const communityId = req.query?.communityId
      const userId = req.query?.userId
      if (!communityId || !userId) return res.status(400).json({ error: 'communityId y userId requeridos' })
      const { error } = await supabase.from('mid_community_members')
        .delete()
        .eq('tenant_slug', tenantSlug)
        .eq('community_id', communityId)
        .eq('user_id', userId)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/community-members] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
