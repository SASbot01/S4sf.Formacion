// /api/mid/upload — sube un attachment al bucket mid-attachments y devuelve
// la URL pública. Usado por la composer de mensajes en MidComunidad, el
// post-composer en MidHome y el editor de perfil en MidPerfil.
//
// POST multipart/form-data:
//   file: <File>
//   tenantSlug: <slug>
//   kind: 'channel' (default) | 'avatar' | 'post' | 'cover' | 'about'
//   channelId: <uuid>     (requerido si kind='channel')
// → { url, filename, size, mime }
//
// Permite: cualquier user logueado del tenant.
// Límites: tipo MIME image/* o application/pdf, max 10MB. Avatares solo
//   aceptan image/*.
// Bucket: mid-attachments (público, lectura abierta).
//   Paths:
//     kind=channel → <tenant>/<channelId>/<uuid>-<filename>
//     kind=avatar  → <tenant>/avatars/<userId>-<uuid>-<filename>
//     kind=post    → <tenant>/posts/<userId>/<uuid>-<filename>

import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'
import { Buffer } from 'node:buffer'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

const ALLOWED_MIME = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/i
const MAX_BYTES = 10 * 1024 * 1024  // 10MB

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

// Parse multipart manualmente sin formidable: leemos todo el body y partimos
// por boundary. Simple y suficiente para 1 archivo + 2 text fields.
async function parseMultipart(req) {
  const ct = req.headers['content-type'] || ''
  const m = ct.match(/boundary=(.+)$/i)
  if (!m) throw new Error('Content-Type sin boundary')
  const boundary = '--' + m[1]

  const chunks = []
  for await (const ch of req) chunks.push(ch)
  const buf = Buffer.concat(chunks)

  const sep = Buffer.from(boundary)
  const parts = []
  let start = 0
  let idx = buf.indexOf(sep, start)
  while (idx !== -1) {
    const next = buf.indexOf(sep, idx + sep.length)
    if (next === -1) break
    const partRaw = buf.slice(idx + sep.length + 2, next - 2)  // strip \r\n boundary \r\n
    const headerEnd = partRaw.indexOf('\r\n\r\n')
    if (headerEnd !== -1) {
      const headerStr = partRaw.slice(0, headerEnd).toString('utf8')
      const body = partRaw.slice(headerEnd + 4)
      const nameMatch = headerStr.match(/name="([^"]+)"/)
      const filenameMatch = headerStr.match(/filename="([^"]*)"/)
      const ctMatch = headerStr.match(/Content-Type: (.+)/i)
      parts.push({
        name: nameMatch?.[1],
        filename: filenameMatch?.[1] || null,
        contentType: ctMatch?.[1]?.trim() || null,
        data: body,
      })
    }
    start = next
    idx = next
  }
  return parts
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' })

  try {
    const parts = await parseMultipart(req)
    const fields = Object.fromEntries(parts.filter(p => !p.filename).map(p => [p.name, p.data.toString('utf8')]))
    const file = parts.find(p => p.name === 'file' && p.filename)
    if (!file) return res.status(400).json({ error: 'file requerido' })
    const tenantSlug = fields.tenantSlug
    const kind = fields.kind || 'channel'
    const channelId = fields.channelId
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    if (kind === 'channel' && !channelId) {
      return res.status(400).json({ error: 'channelId requerido para kind=channel' })
    }
    if (!['channel', 'avatar', 'post', 'cover', 'about'].includes(kind)) {
      return res.status(400).json({ error: 'kind inválido (channel|avatar|post|cover|about)' })
    }
    const user = await authedUser(req, tenantSlug)
    if (!user) return res.status(401).json({ error: 'login requerido' })
    if (kind === 'cover' && user.role !== 'admin') {
      return res.status(403).json({ error: 'solo admins pueden subir portada' })
    }
    if (kind === 'about' && user.role !== 'admin') {
      return res.status(403).json({ error: 'solo admins pueden subir media a About' })
    }

    if (!ALLOWED_MIME.test(file.contentType || '')) {
      return res.status(400).json({ error: 'Tipo de archivo no permitido (img / pdf)' })
    }
    // Los avatares y portadas no aceptan PDF — solo imágenes.
    if ((kind === 'avatar' || kind === 'cover') && !/^image\//i.test(file.contentType || '')) {
      return res.status(400).json({ error: kind === 'avatar' ? 'Avatar debe ser una imagen' : 'Portada debe ser una imagen' })
    }
    if (file.data.length > MAX_BYTES) {
      return res.status(400).json({ error: 'Archivo demasiado grande (max 10MB)' })
    }

    const safeName = (file.filename || 'file').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80)
    let path
    if (kind === 'avatar') {
      path = `${tenantSlug}/avatars/${user.id}-${crypto.randomUUID()}-${safeName}`
    } else if (kind === 'post') {
      path = `${tenantSlug}/posts/${user.id}/${crypto.randomUUID()}-${safeName}`
    } else if (kind === 'cover') {
      path = `${tenantSlug}/cover/${crypto.randomUUID()}-${safeName}`
    } else if (kind === 'about') {
      path = `${tenantSlug}/about/${crypto.randomUUID()}-${safeName}`
    } else {
      path = `${tenantSlug}/${channelId}/${crypto.randomUUID()}-${safeName}`
    }

    const { error: upErr } = await supabase.storage
      .from('mid-attachments')
      .upload(path, file.data, {
        contentType: file.contentType,
        cacheControl: '604800',  // 7 días
        upsert: false,
      })
    if (upErr) return res.status(500).json({ error: upErr.message })

    const { data: pub } = supabase.storage.from('mid-attachments').getPublicUrl(path)
    return res.status(200).json({
      url: pub.publicUrl,
      filename: safeName,
      size: file.data.length,
      mime: file.contentType,
    })
  } catch (err) {
    console.error('[mid/upload] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

// Necesario para que Vercel NO parsee el body automáticamente — queremos
// el raw stream para procesar multipart.
export const config = {
  runtime: 'nodejs',
  api: { bodyParser: false },
}
