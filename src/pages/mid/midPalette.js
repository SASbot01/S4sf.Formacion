// Paleta per-tenant para /mid/<slug>. Soporta dark + light por tenant.
// Cuando se añada un tenant nuevo, copiar ambas variantes aquí.

const DEFAULT_DARK = {
  bg: '#08080C', bg2: '#0D0D14', surface: '#12121B', surfaceHi: '#1A1A25',
  border: '#262633', borderSoft: '#1C1C27',
  text: '#F6F6FA', textDim: '#A2A2B0', textMuted: '#65656F',
  accent: '#8B7CF6', accent2: '#5ED3F5',
  success: '#5FD49C', error: '#F0918F',
}

const DEFAULT_LIGHT = {
  bg: '#FBFBFC', bg2: '#FFFFFF', surface: '#FFFFFF', surfaceHi: '#F4F4F7',
  border: '#E6E6EC', borderSoft: '#EFEFF3',
  text: '#0B0B12', textDim: '#56565F', textMuted: '#9C9CA6',
  accent: '#6D49E8', accent2: '#0EA8C8',
  success: '#15A35C', error: '#E03B3B',
}

// Cada tenant define ambas variantes. Si una falta, cae al DEFAULT_*.
const TENANT_PALETTES = {
  'asesorias-suiza': {
    dark: {
      bg: '#0A0A0A', bg2: '#0F0F0F', surface: '#141414', surfaceHi: '#1A1A1A',
      border: '#262626', borderSoft: '#1D1D1D',
      text: '#FAFAF5', textDim: '#CFCFCA', textMuted: '#8A8A85',
      accent: '#F5C518', accent2: '#F5C518',
      success: '#7ED4A5', error: '#EF4444',
    },
    light: {
      bg: '#FFFEF7', bg2: '#FAF8EC', surface: '#FFFFFF', surfaceHi: '#FBF8E8',
      border: '#E8E2C8', borderSoft: '#F2EDD8',
      text: '#1A1A0F', textDim: '#4A4A35', textMuted: '#8A8870',
      accent: '#B8860B', accent2: '#D4A017',
      success: '#16A34A', error: '#DC2626',
    },
  },
  'fba-academy': {
    dark: {
      bg: '#0A0A0A', bg2: '#111111', surface: '#161616', surfaceHi: '#1C1C1C',
      border: '#2A2A2A', borderSoft: '#1F1F1F',
      text: '#F5F5F5', textDim: '#A8A8A8', textMuted: '#6B6B6B',
      accent: '#FF6B1A', accent2: '#F5A623',
      success: '#16A34A', error: '#DC2626',
    },
    light: {
      bg: '#FFFAF0', bg2: '#FFF4E0', surface: '#FFFFFF', surfaceHi: '#FFF4E0',
      border: '#F0E2C8', borderSoft: '#FAEED4',
      text: '#1F1408', textDim: '#5A4A30', textMuted: '#8A7A5A',
      accent: '#E85D04', accent2: '#F48C06',
      success: '#16A34A', error: '#DC2626',
    },
  },
  'detras-de-camara': {
    dark: {
      bg: '#0A0A0D', bg2: '#111113', surface: '#141417', surfaceHi: '#1A1A1E',
      border: '#1F2128', borderSoft: '#16161F',
      text: '#F5F6F7', textDim: '#8A8F9E', textMuted: '#6B7080',
      accent: '#C9A84C', accent2: '#E8D48B',
      success: '#7ED4A5', error: '#E69595',
    },
    light: {
      bg: '#FAFAFA', bg2: '#F2F2F2', surface: '#FFFFFF', surfaceHi: '#F8F6EE',
      border: '#E5E1D2', borderSoft: '#EFECDF',
      text: '#1A1A1F', textDim: '#52525B', textMuted: '#9A9A9A',
      accent: '#A88B3C', accent2: '#C9A84C',
      success: '#16A34A', error: '#DC2626',
    },
  },
}

export function paletteFor(slug, theme = 'dark') {
  const t = TENANT_PALETTES[slug]
  if (t && t[theme]) return t[theme]
  return theme === 'light' ? DEFAULT_LIGHT : DEFAULT_DARK
}

// Tenants forzados a un tema concreto (oculta toggle). null/ausente = libre.
export const FORCED_THEME = {
  // 'yc-logistics': 'light',
}

export const FONT = "'Inter', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', sans-serif"
