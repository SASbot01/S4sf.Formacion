// /api/mid/users — gestión de usuarios del Infoproducto. Solo admins del
// propio tenant pueden operar (validado contra infoproducto_users.role).
//
// GET    ?tenantSlug=<>             → lista de users del tenant
// POST   { tenantSlug, email, password, name?, role? }
//                                   → crea user (member|admin)
// PUT    { tenantSlug, id, ...campos editables }
//                                   → name, role, active, password (opt)
// DELETE ?id=&tenantSlug=           → desactiva (active=false). NO hace
//                                     hard delete — preserva historial de
//                                     mensajes / progreso de formación.
//
// Reglas defensivas:
//   - Admin no puede borrar/desactivar/degradar su PROPIA cuenta (evita
//     dejarse fuera). Si quiere se lo hace otro admin.
//   - Password mínimo 8 chars. Hasheado con scrypt:salt:hash.
//   - Email único por tenant_slug.

import { createClient } from '@supabase/supabase-js'
import { hashPassword } from '../_lib/passwords.js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

async function authedMember(req, tenantSlug) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  if (!session || session.tenant_slug !== tenantSlug) return null
  const { data: user } = await supabase.from('infoproducto_users')
    .select('id, role, tenant_slug, name, email').eq('id', session.user_id).maybeSingle()
  return user || null
}

async function authedAdmin(req, tenantSlug) {
  const user = await authedMember(req, tenantSlug)
  if (!user || user.role !== 'admin') return null
  return user
}

function publicUser(u) {
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    avatar_url: u.avatar_url,
    bio: u.bio,
    points: u.points || 0,
    active: u.active,
    created_at: u.created_at,
  }
}

function validEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug || req.body?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })

    // ── GET: lista users (cualquier miembro logueado, para directorio + ranking) ──
    if (req.method === 'GET') {
      const member = await authedMember(req, tenantSlug)
      if (!member) return res.status(401).json({ error: 'login requerido' })
      const { data, error } = await supabase.from('infoproducto_users')
        .select('id, email, name, role, avatar_url, bio, points, active, created_at')
        .eq('tenant_slug', tenantSlug).eq('active', true)
        .order('points', { ascending: false })
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ users: (data || []).map(publicUser), me_id: member.id })
    }

    // ── POST/PUT/DELETE: solo admin ──
    const admin = await authedAdmin(req, tenantSlug)
    if (!admin) return res.status(401).json({ error: 'admin requerido' })

    // ── POST: crear user ──
    if (req.method === 'POST') {
      const { email, password, name, role } = req.body || {}
      if (!email || !validEmail(email)) return res.status(400).json({ error: 'email inválido' })
      if (!password || String(password).length < 8) {
        return res.status(400).json({ error: 'password mínimo 8 caracteres' })
      }
      const normEmail = String(email).trim().toLowerCase()

      // Check no duplicado por tenant
      const { data: existing } = await supabase.from('infoproducto_users')
        .select('id').eq('tenant_slug', tenantSlug)
        .ilike('email', normEmail).maybeSingle()
      if (existing) return res.status(409).json({ error: 'Email ya registrado en esta comunidad' })

      const { data: user, error } = await supabase.from('infoproducto_users').insert({
        tenant_slug: tenantSlug,
        email: normEmail,
        password_hash: hashPassword(String(password)),
        name: name?.trim() || null,
        role: role === 'admin' ? 'admin' : 'member',
        active: true,
      }).select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      return res.status(200).json({ user: publicUser(user) })
    }

    // ── PUT: editar user ──
    if (req.method === 'PUT') {
      const { id, name, role, active, password } = req.body || {}
      if (!id) return res.status(400).json({ error: 'id requerido' })
      const isSelf = id === admin.id

      const updates = {}
      if (name !== undefined) updates.name = name?.trim() || null
      if (role !== undefined) {
        if (isSelf && admin.role === 'admin' && role !== 'admin') {
          return res.status(400).json({ error: 'No puedes quitarte el rol admin a ti mismo' })
        }
        updates.role = role === 'admin' ? 'admin' : 'member'
      }
      if (active !== undefined) {
        if (isSelf && !active) return res.status(400).json({ error: 'No puedes desactivarte a ti mismo' })
        updates.active = !!active
      }
      if (password) {
        if (String(password).length < 8) return res.status(400).json({ error: 'password mínimo 8 caracteres' })
        updates.password_hash = hashPassword(String(password))
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Sin cambios' })
      }

      const { data, error } = await supabase.from('infoproducto_users')
        .update(updates).eq('id', id).eq('tenant_slug', tenantSlug)
        .select('*').single()
      if (error) return res.status(500).json({ error: error.message })
      if (!data) return res.status(404).json({ error: 'no encontrado' })
      return res.status(200).json({ user: publicUser(data) })
    }

    // ── DELETE: deactivate user (soft) ──
    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id requerido' })
      if (id === admin.id) return res.status(400).json({ error: 'No puedes borrarte a ti mismo' })
      const { error } = await supabase.from('infoproducto_users')
        .update({ active: false }).eq('id', id).eq('tenant_slug', tenantSlug)
      if (error) return res.status(500).json({ error: error.message })
      // Revoca todas las sesiones activas del user borrado para forzar logout.
      await supabase.from('infoproducto_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('user_id', id).is('revoked_at', null)
      return res.status(200).json({ ok: true })
    }

    return res.status(405).json({ error: 'method not allowed' })
  } catch (err) {
    console.error('[mid/users] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
