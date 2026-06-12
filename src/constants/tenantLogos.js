// Tenant logo registry — centralizado fuera de BookPublic.jsx.
//
// Antes vivía como `const TENANT_LOGOS = {...}` inline en BookPublic.jsx.
// Lo extraemos para que cualquier surface (header del CRM, dashboard,
// emails) pueda reutilizarlo sin duplicar el mapping.
//
// Convención: archivos en `public/assets/logos/{slug}.{ext}`. Servidos
// directos por Vercel sin pasar por Supabase storage (más rápido,
// CDN-friendly).
//
// Para añadir un tenant nuevo:
//   1. Subir el archivo a `public/assets/logos/<slug>.<ext>` (PNG/JPEG ≤ 30 KB).
//   2. Añadir entrada aquí.
//   3. Listo — todas las pantallas que llamen a `getTenantLogo(slug)` lo recogen.

const TENANT_LOGOS = Object.freeze({
  'fba-academy': '/assets/logos/fba-academy.jpeg',
})

/**
 * Devuelve la URL del logo del tenant o `null` si no hay override.
 * Las pantallas deben caer a un placeholder (monograma, iniciales, etc.)
 * cuando recibe `null`.
 */
export function getTenantLogo(clientSlug) {
  if (!clientSlug) return null
  return TENANT_LOGOS[clientSlug] || null
}

/** Slugs con logo registrado — útil para listar en docs / debug. */
export function listTenantSlugsWithLogo() {
  return Object.keys(TENANT_LOGOS)
}

export default TENANT_LOGOS
