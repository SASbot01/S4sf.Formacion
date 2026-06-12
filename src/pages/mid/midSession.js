// Sesión local del usuario "Infoproducto". Separada del CRM (key distinta).
// Storage: localStorage[ bw_mid_<slug> ] = { token, user }
// Tema:    localStorage[ bw_mid_theme  ] = 'dark' | 'light'

const SESS_KEY = (slug) => `bw_mid_${slug}`
const THEME_KEY = 'bw_mid_theme'

export function loadSession(slug) {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(SESS_KEY(slug))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function saveSession(slug, sess) {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(SESS_KEY(slug), JSON.stringify(sess)) } catch (e) { if (import.meta.env.DEV) console.debug('silent catch', e?.message) }
}

export function clearSession(slug) {
  if (typeof window === 'undefined') return
  try { localStorage.removeItem(SESS_KEY(slug)) } catch (e) { if (import.meta.env.DEV) console.debug('silent catch', e?.message) }
}

export function loadTheme(defaultTheme = 'dark') {
  if (typeof window === 'undefined') return defaultTheme
  try {
    const v = localStorage.getItem(THEME_KEY)
    return (v === 'light' || v === 'dark') ? v : defaultTheme
  } catch { return defaultTheme }
}

export function saveTheme(theme) {
  if (typeof window === 'undefined') return
  try { localStorage.setItem(THEME_KEY, theme) } catch (e) { if (import.meta.env.DEV) console.debug('silent catch', e?.message) }
}

export async function midFetch(slug, path, opts = {}) {
  const sess = loadSession(slug)
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  if (sess?.token) headers.Authorization = `Bearer ${sess.token}`
  const res = await fetch(path, { ...opts, headers })
  return res
}
