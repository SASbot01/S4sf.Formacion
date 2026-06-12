// /api/mid/auth — autenticación de usuarios "Infoproducto" (alumnos / miembros
// de la comunidad pública en /mid/<slug>). Separado completamente de team_members
// del CRM. Mismo patrón que /api/auth pero contra la tabla infoproducto_users.
//
//   POST /api/mid/auth?action=register
//     body: { tenantSlug, email, password, name? }
//     → { token, user, tenantSlug }
//     Público (self-signup). El user queda role='member' sin suscripción.
//     Sin suscripción solo puede ver el tablón, no postear ni acceder a
//     comunidades / contenido de formaciones.
//
//   POST /api/mid/auth?action=login
//     body: { tenantSlug, email, password }
//     → { token, user, tenantSlug }
//
//   GET  /api/mid/auth?action=me   header Authorization: Bearer <token>
//     → { user, tenantSlug }  o 401
//
//   POST /api/mid/auth?action=logout
//     body: { token }
//     → { ok: true }

import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'
import { hashPassword, verifyPassword } from '../_lib/passwords.js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

function token32() {
  return crypto.randomBytes(32).toString('hex')
}

function getIp(req) {
  const xf = req.headers['x-forwarded-for']
  if (xf) return String(xf).split(',')[0].trim() || null
  return req.socket?.remoteAddress || null
}

function publicUser(u) {
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatar_url: u.avatar_url,
    bio: u.bio,
    role: u.role,
    tenant_slug: u.tenant_slug,
    points: u.points || 0,
  }
}

async function findActiveSession(token) {
  if (!token) return null
  const { data } = await supabase.from('infoproducto_sessions')
    .select('id, token, user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()
  return data
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  const action = req.query?.action || (req.body && req.body.action) || ''

  try {
    // ── REGISTER ── Self-signup público.
    //
    // Cualquiera puede crear su cuenta member en cualquier tenant válido.
    // Sin suscripción no podrá postear ni ver comunidades / contenido de
    // formaciones — solo el tablón en modo lectura. La invitación admin
    // (crear cuentas en bulk, role=admin) vive en /api/mid/users.
    if (action === 'register') {
      const { tenantSlug, email, password, name } = req.body || {}
      if (!tenantSlug || !email || !password) {
        return res.status(400).json({ error: 'tenantSlug, email y password requeridos' })
      }
      if (String(password).length < 8) {
        return res.status(400).json({ error: 'password mínimo 8 caracteres' })
      }

      const { data: cfg } = await supabase.from('infoproducto_config')
        .select('tenant_slug').eq('tenant_slug', tenantSlug).maybeSingle()
      if (!cfg) return res.status(404).json({ error: 'tenant inválido' })

      const normEmail = String(email).trim().toLowerCase()
      const { data: existing } = await supabase.from('infoproducto_users')
        .select('id').eq('tenant_slug', tenantSlug).ilike('email', normEmail).maybeSingle()
      if (existing) return res.status(409).json({ error: 'Este email ya está registrado. Inicia sesión.' })

      const password_hash = hashPassword(password)
      const { data: user, error: insErr } = await supabase.from('infoproducto_users')
        .insert({
          tenant_slug: tenantSlug, email: normEmail, password_hash,
          name: name ? String(name).trim().slice(0, 80) : null,
          role: 'member',
        })
        .select('*').single()
      if (insErr) return res.status(500).json({ error: insErr.message })

      // Emitimos sesión inmediatamente para que el user entre directo.
      const tk = token32()
      const { error: sErr } = await supabase.from('infoproducto_sessions').insert({
        token: tk, user_id: user.id, tenant_slug: tenantSlug,
        ip: getIp(req), user_agent: req.headers['user-agent'] || null,
      })
      if (sErr) return res.status(500).json({ error: sErr.message })
      return res.status(200).json({ token: tk, user: publicUser(user), tenantSlug })
    }

    // ── LOGIN ──
    if (action === 'login') {
      const { tenantSlug, email, password } = req.body || {}
      if (!tenantSlug || !email || !password) {
        return res.status(400).json({ error: 'tenantSlug, email y password requeridos' })
      }
      const normEmail = String(email).trim().toLowerCase()
      const { data: user } = await supabase.from('infoproducto_users')
        .select('*').eq('tenant_slug', tenantSlug).ilike('email', normEmail).maybeSingle()
      if (!user || user.active === false) {
        return res.status(401).json({ error: 'credenciales inválidas' })
      }
      if (!verifyPassword(password, user)) {
        return res.status(401).json({ error: 'credenciales inválidas' })
      }
      const tk = token32()
      const { error: sErr } = await supabase.from('infoproducto_sessions').insert({
        token: tk, user_id: user.id, tenant_slug: tenantSlug,
        ip: getIp(req), user_agent: req.headers['user-agent'] || null,
      })
      if (sErr) return res.status(500).json({ error: sErr.message })
      return res.status(200).json({ token: tk, user: publicUser(user), tenantSlug })
    }

    // ── ME ──
    if (action === 'me' || (req.method === 'GET' && !action)) {
      const auth = req.headers.authorization || ''
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
      const session = await findActiveSession(token)
      if (!session) return res.status(401).json({ error: 'sesión inválida o expirada' })

      // touch best-effort
      supabase.from('infoproducto_sessions').update({ last_used_at: new Date().toISOString() })
        .eq('id', session.id).then(() => {}, () => {})

      const { data: user } = await supabase.from('infoproducto_users')
        .select('*').eq('id', session.user_id).maybeSingle()
      if (!user) return res.status(401).json({ error: 'usuario no encontrado' })
      return res.status(200).json({ user: publicUser(user), tenantSlug: session.tenant_slug })
    }

    // ── LOGOUT ──
    if (action === 'logout') {
      const token = req.body?.token || (req.headers.authorization || '').replace(/^Bearer\s+/, '')
      if (!token) return res.status(400).json({ error: 'token requerido' })
      await supabase.from('infoproducto_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('token', token).is('revoked_at', null)
      return res.status(200).json({ ok: true })
    }

    return res.status(400).json({ error: 'action inválido (register|login|me|logout)' })
  } catch (err) {
    console.error('[mid/auth] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
