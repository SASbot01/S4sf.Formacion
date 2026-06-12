// Configuración white-label del despliegue. Un server = un infoproducto.
// El plumbing multi-tenant (tenant_slug) se conserva intacto, pero el tenant
// por defecto se fija aquí vía env para que la instancia sirva un solo
// producto sin tocar código.
//
//   VITE_DEFAULT_TENANT  → slug del cliente/infoproducto principal.
//
// Si no se define, cae a 'demo'. La ruta raíz "/" redirige a /mid/<tenant>.

export const DEFAULT_TENANT =
  (import.meta.env.VITE_DEFAULT_TENANT || 'demo').trim()
