// /api/mid/photos
// GET ?tenantSlug=<slug>  → galería pública

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
)

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(200).end()

  try {
    const tenantSlug = req.query?.tenantSlug
    if (!tenantSlug) return res.status(400).json({ error: 'tenantSlug requerido' })
    const { data, error } = await supabase.from('infoproducto_photos')
      .select('id, url, caption, created_at')
      .eq('tenant_slug', tenantSlug)
      .order('created_at', { ascending: false })
      .limit(60)
    if (error) return res.status(500).json({ error: error.message })
    return res.status(200).json({ photos: data || [] })
  } catch (err) {
    console.error('[mid/photos] error:', err)
    return res.status(500).json({ error: err.message })
  }
}

export const config = { runtime: 'nodejs' }
