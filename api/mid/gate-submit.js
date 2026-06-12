// /api/mid/gate-submit
//
// POST  { tenantSlug, source, referenceId?, referenceLabel?,
//         name, email, phone, phoneCountry, instagram, notes? }
//
// Recoge el formulario neutro de "solicitar acceso" en /mid/<slug>. El mismo
// formulario se usa para:
//   - source = lesson_locked   → click en una lección bloqueada
//   - source = channel_locked  → click en un canal bloqueado
//   - source = bonus_form      → click en un bonus marcado como gated (p.ej. "Cómo elaborar presupuestos")
//
// 4 campos obligatorios: nombre, email, teléfono (con prefijo país separado),
// Instagram. El follow-up lo hace el equipo entrando por Instagram a la cuenta
// del lead, así que el handle es crítico — sin él la submission no entra.
//
// No requiere login (el modal puede abrirse incluso a un visitante recién
// registrado). Si llega Authorization Bearer válida, correlacionamos el user.
//
// Rate-limit suave: bloqueamos si la misma IP mandó >10 submissions en la
// última hora. No es defensa anti-bot dura — es para que un fail-click en
// bucle no inunde la tabla.

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const ALLOWED_SOURCES = new Set(['lesson_locked', 'channel_locked', 'bonus_form'])

async function resolveUser(req) {
  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) return null
  const { data: session } = await supabase.from('infoproducto_sessions')
    .select('user_id, tenant_slug, expires_at, revoked_at')
    .eq('token', token).is('revoked_at', null)
    .gt('expires_at', new Date().toISOString()).maybeSingle()
  return session?.user_id || null
}

function clientIp(req) {
  const xf = req.headers['x-forwarded-for']
  if (typeof xf === 'string' && xf.length) return xf.split(',')[0].trim()
  return req.socket?.remoteAddress || null
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' })

  try {
    const body = req.body || {}
    const tenantSlug = String(body.tenantSlug || '').trim()
    const source = String(body.source || '').trim()
    const name = String(body.name || '').trim()
    const email = String(body.email || '').trim().toLowerCase()
    const phone = body.phone ? String(body.phone).trim() : null
    const phoneCountry = body.phoneCountry ? String(body.phoneCountry).trim() : null
    // Instagram handle — aceptamos con o sin '@'. Normalizamos a sin '@' y
    // lowercase para deduplicar y para que el equipo lo pueda abrir como URL.
    const igRaw = body.instagram ? String(body.instagram).trim() : ''
    const instagram = igRaw ? igRaw.replace(/^@+/, '').toLowerCase().slice(0, 60) : null
    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null
    const referenceId = body.referenceId || null
    const referenceLabel = body.referenceLabel ? String(body.referenceLabel).slice(0, 80) : null

    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    if (!ALLOWED_SOURCES.has(source)) return res.status(400).json({ error: 'source inválido' })
    if (!name) return res.status(400).json({ error: 'nombre requerido' })
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'email inválido' })
    }
    if (!phone || phone.replace(/\D/g, '').length < 5) {
      return res.status(400).json({ error: 'teléfono requerido' })
    }
    if (!phoneCountry || !/^\+\d{1,4}$/.test(phoneCountry)) {
      return res.status(400).json({ error: 'prefijo país requerido' })
    }
    if (!instagram || !/^[a-z0-9._]{1,30}$/.test(instagram)) {
      return res.status(400).json({ error: 'Instagram inválido' })
    }

    const ip = clientIp(req)
    if (ip) {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString()
      const { count } = await supabase
        .from('mid_gate_submissions')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_slug', tenantSlug)
        .eq('ip_addr', ip)
        .gte('created_at', oneHourAgo)
      if ((count || 0) >= 10) {
        return res.status(429).json({ error: 'demasiados envíos, prueba más tarde' })
      }
    }

    const userId = await resolveUser(req)
    const ua = (req.headers['user-agent'] || '').toString().slice(0, 240)

    const { data, error } = await supabase
      .from('mid_gate_submissions')
      .insert({
        tenant_slug: tenantSlug,
        source,
        reference_id: referenceId,
        reference_label: referenceLabel,
        name, email, phone, phone_country: phoneCountry, instagram, notes,
        user_id: userId,
        user_agent: ua,
        ip_addr: ip,
      })
      .select('id, created_at')
      .single()

    if (error) {
      console.error('[mid/gate-submit] insert error:', error)
      return res.status(500).json({ error: error.message })
    }

    return res.status(200).json({ ok: true, id: data.id })
  } catch (err) {
    console.error('[mid/gate-submit] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
