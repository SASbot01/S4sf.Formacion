// /api/mid/communities — communities (servidores estilo Discord) que agrupan
// canales de chat de un tenant. Cada formación (training_route) puede crear
// auto su propia community con canales default — eso lo hace lessons.js.
//
// GET    ?tenantSlug=                 (auth)  → lista communities + count canales
// POST   { tenantSlug, name, ... }    (admin) → crea community
// PUT    { tenantSlug, id, ... }      (admin) → edita community
// DELETE ?id=&tenantSlug=             (admin) → soft delete (active=false) +
//                                                cascada soft a sus canales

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

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    const user = await authedUser(req, tenantSlug)
    // GET es público (catálogo visible sin login). El resto requiere auth.
    if (req.method !== 'GET' && !user) return res.status(401).json({ error: 'login requerido' })

    if (req.method === 'GET') {
      const { data: communities } = await supabase.from('mid_communities')
        .select('id, name, description, cover_url, route_id, position, active, created_at')
        .eq('tenant_slug', tenantSlug).eq('active', true)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true })

      let list = communities || []

      // Gating: el member (o visitante público) solo ve las comunidades
      // cuya route_id está entre sus suscripciones. Comunidades sueltas
      // (route_id NULL, ej. la "General" auto-seed legacy) se ocultan al
      // member — la idea es que cada comunidad cuelgue de una formación.
      //   - Visitante público (sin sesión): catálogo = todas las
      //     comunidades atadas a route (route_id IS NOT NULL). Cuando
      //     pulse entrar, frontend lo redirige a /register.
      //   - Member: solo las suyas.
      //   - Admin: todas.
      if (!user) {
        list = list.filter(c => !!c.route_id)
      } else if (user.role !== 'admin') {
        // Member ve una comunidad si: (a) tiene subscription a la route ligada,
        // o (b) tiene grant directo via mid_community_members (alumnos antiguos,
        // team, beta — el admin se lo dio desde Members → "Comunidades").
        const [{ data: subs = [] }, { data: grants = [] }] = await Promise.all([
          supabase.from('mid_route_subscriptions')
            .select('route_id').eq('tenant_slug', tenantSlug).eq('user_id', user.id),
          supabase.from('mid_community_members')
            .select('community_id').eq('tenant_slug', tenantSlug).eq('user_id', user.id),
        ])
        const subscribedRouteIds = new Set((subs || []).map(s => s.route_id))
        const grantedCommunityIds = new Set((grants || []).map(g => g.community_id))
        list = list.filter(c =>
          (c.route_id && subscribedRouteIds.has(c.route_id))
          || grantedCommunityIds.has(c.id)
        )
      }

      // Auto-seed solo para admin: si la lista está vacía y es admin (member
      // sin subs verá empty state explicando que se inscriba), creamos una
      // "General" para no dejarle el panel vacío.
      if (list.length === 0 && user?.role === 'admin') {
        const { data: existing } = await supabase.from('mid_communities')
          .select('id').eq('tenant_slug', tenantSlug).eq('active', true).limit(1).maybeSingle()
        if (!existing) {
          const { data: seed } = await supabase.from('mid_communities').insert({
            tenant_slug: tenantSlug,
            name: 'General',
            description: 'Comunidad principal del tenant.',
            position: 0,
          }).select('id, name, description, cover_url, route_id, position, active, created_at').single()
          if (seed) list = [seed]
        }
      }

      // Enriquecer con count de canales activos por community.
      const enriched = await Promise.all(list.map(async (c) => {
        const { count } = await supabase.from('mid_channels')
          .select('id', { count: 'exact', head: true })
          .eq('community_id', c.id).eq('active', true)
        return { ...c, channels_count: count || 0 }
      }))
      return res.status(200).json({ communities: enriched, isAdmin: user?.role === 'admin' })
    }

    if (req.method === 'POST') {
      if (user.role !== 'admin') return res.status(403).json({ error: 'solo admins crean communities' })
      const { name, description, cover_url, route_id } = req.body || {}
      if (!name || !String(name).trim()) return res.status(400).json({ error: 'name requerido' })
      const { data: lastPos } = await supabase.from('mid_communities')
        .select('position').eq('tenant_slug', tenantSlug)
        .order('position', { ascending: false }).limit(1).maybeSingle()
      const position = (lastPos?.position ?? -1) + 1
      const { data, error } = await supabase.from('mid_communities').insert({
        tenant_slug: tenantSlug,
        name: String(name).trim().slice(0, 80),
        description: description ? String(description).slice(0, 400) : null,
        cover_url: cover_url || null,
        route_id: route_id || null,
        position,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ community: data })
    }

    if (req.method === 'PUT') {
      if (user.role !== 'admin') return res.status(403).json({ error: 'solo admins editan communities' })
      const { id, name, description, cover_url, position } = req.body || {}
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const updates = { updated_at: new Date().toISOString() }
      if (name !== undefined) updates.name = String(name).trim().slice(0, 80)
      if (description !== undefined) updates.description = description ? String(description).slice(0, 400) : null
      if (cover_url !== undefined) updates.cover_url = cover_url || null
      if (position !== undefined && Number.isFinite(+position)) updates.position = +position
      const { data, error } = await supabase.from('mid_communities')
        .update(updates).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ community: data })
    }

    if (req.method === 'DELETE') {
      if (user.role !== 'admin') return res.status(403).json({ error: 'solo admins borran communities' })
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      // Soft delete: community + cascade a canales.
      await supabase.from('mid_channels').update({ active: false })
        .eq('community_id', id).eq('tenant_slug', tenantSlug)
      const { error } = await supabase.from('mid_communities')
        .update({ active: false, updated_at: new Date().toISOString() })
        .eq('id', id).eq('tenant_slug', tenantSlug)
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/communities] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
