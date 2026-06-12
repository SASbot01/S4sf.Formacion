// Shell del módulo Infoproducto público — /mid/:clientSlug/*
// Header sticky con branding (paleta + logo per-tenant), nav pública
// (Anuncios | Comunidad | Fotos), toggle tema dark/light, botón
// login/cuenta. Outlet renderiza la sub-ruta.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, NavLink, useParams, Link, useNavigate, useLocation, Navigate } from 'react-router-dom'
import { paletteFor, FORCED_THEME, FONT } from './midPalette'
import { loadSession, clearSession, loadTheme, saveTheme } from './midSession'
import { getTenantLogo } from '../../constants/tenantLogos'
import MidSupportWidget from './MidSupportWidget'

// Sub-rutas que requieren sesión. Si el user navega directo (URL pegada) sin
// estar logueado, el guard de abajo lo manda a /login.
//
// Catálogo público: /formacion (cards) y /comunidad (grid) son visibles sin
// sesión, pero al interactuar (inscribirse, abrir comunidad) el componente
// redirige a /register. Las URLs profundas (curso/lección, canal de chat,
// anuncios, calendario, usuarios, perfil, admin) siguen requiriendo sesión.
const SESSION_REQUIRED_RE = /\/(anuncios|calendario|usuarios|perfil|formacion\/(?:admin|curso|[0-9a-f-]{36})|comunidad\/g\/)/

export default function MidLayout() {
  const { clientSlug } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const forced = FORCED_THEME[clientSlug] || null
  const [theme, setTheme] = useState(() => forced || loadTheme('dark'))
  const palette = useMemo(() => paletteFor(clientSlug, theme), [clientSlug, theme])
  const [config, setConfig] = useState(null)
  const [session, setSession] = useState(() => loadSession(clientSlug))
  const [menuOpen, setMenuOpen] = useState(false)
  // Cierra menú al cambiar de ruta — evita que quede el drawer abierto
  // después de un tap en una NavLink en móvil.
  useEffect(() => { setMenuOpen(false) }, [location.pathname])
  // Prioridad logo: lo que el cliente ha subido a clients.logo_url
  // (gestionable desde Dashboard) > override hardcoded en tenantLogos.js
  // (legacy, para tenants pre-migración) > null (placeholder con inicial).
  const logo = config?.client?.logo_url || getTenantLogo(clientSlug)

  const refreshConfig = useCallback(() => {
    fetch(`/api/mid/config?tenantSlug=${encodeURIComponent(clientSlug)}`)
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (j) setConfig(j) })
      .catch(() => {})
  }, [clientSlug])

  useEffect(() => {
    let cancelled = false
    fetch(`/api/mid/config?tenantSlug=${encodeURIComponent(clientSlug)}`)
      .then(r => r.ok ? r.json() : null)
      .then(j => { if (!cancelled) setConfig(j) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [clientSlug])

  useEffect(() => { setSession(loadSession(clientSlug)) }, [clientSlug])

  const tenantName = config?.client?.name || config?.config?.hero_title || clientSlug

  const toggleTheme = () => {
    if (forced) return
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    saveTheme(next)
  }

  const handleLogout = async () => {
    if (session?.token) {
      try {
        await fetch('/api/mid/auth?action=logout', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: session.token }),
        })
      } catch (e) { if (import.meta.env.DEV) console.debug('silent catch', e?.message) }
    }
    clearSession(clientSlug)
    setSession(null)
    navigate(`/mid/${clientSlug}`)
  }

  const navItem = ({ isActive }) => ({
    color: isActive ? palette.text : palette.textDim,
    fontWeight: isActive ? 600 : 500,
    textDecoration: 'none',
    padding: '8px 4px',
    margin: '0 10px',
    fontSize: 14,
    letterSpacing: '-0.01em',
    borderBottom: `2px solid ${isActive ? palette.accent : 'transparent'}`,
    transition: 'color .15s, border-color .15s',
  })

  return (
    <div className="mid-shell" style={{
      minHeight: '100vh', background: palette.bg, color: palette.text,
      fontFamily: FONT, display: 'flex', flexDirection: 'column',
      WebkitFontSmoothing: 'antialiased', MozOsxFontSmoothing: 'grayscale',
    }}>
      {/* Estilos mobile-first específicos del Infoproducto.
        * Target principal: iPhone 15 Pro 393×852.
        * Breakpoints:
        *   ≤860px → nav inline desaparece, sale hamburguesa + drawer
        *   ≤600px → paddings tight, tipografía compacta, chat full-screen
        *   ≤393px → cards 1 col, cover compacto, etc. */}
      <style>{`
        .mid-shell .mid-header-inner { padding: 14px 24px; }
        .mid-shell main { padding: 40px 24px 56px; }
        .mid-shell .mid-burger { display: none; }
        .mid-shell .mid-drawer { display: none; }
        @media (max-width: 860px) {
          .mid-shell .mid-header-nav { display: none !important; }
          .mid-shell .mid-burger { display: inline-grid; }
        }
        @media (max-width: 600px) {
          .mid-shell .mid-header-logo { display: none !important; }
          .mid-shell .mid-header-inner { padding: 10px 14px !important; gap: 6px !important; }
          .mid-shell .mid-header-tenant { font-size: 14px !important; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .mid-shell .mid-header-actions { gap: 6px !important; }
          .mid-shell .mid-header-actions .mid-username { display: none !important; }
          .mid-shell .mid-header-actions .mid-cta-secondary { display: none !important; }
          .mid-shell .mid-header-actions button,
          .mid-shell .mid-header-actions a { padding: 6px 10px !important; font-size: 12px !important; }
          .mid-shell main { padding: 16px 14px 36px !important; }
          .mid-shell h1 { font-size: 22px !important; line-height: 1.15 !important; }
          .mid-shell h2 { font-size: 17px !important; }
          .mid-shell h3 { font-size: 15px !important; }
          /* Chat full-screen feel: aprovecha todo el viewport disponible
             quitando el cap de altura cuando estamos en mobile. */
          .mid-chat-shell { height: calc(100vh - 100px) !important; min-height: 360px !important; border-radius: 10px !important; }
          .mid-chat-row { gap: 8px !important; }
        }
        @media (max-width: 420px) {
          /* iPhone 15 Pro (393): paddings aún más justos, cards
             cards más anchas (menos columnas), font-size principal +1 */
          .mid-shell .mid-header-inner { padding: 8px 12px !important; }
          .mid-shell main { padding: 14px 12px 32px !important; }
          .mid-shell h1 { font-size: 21px !important; }
        }
        /* Safe-area insets para notch/Dynamic Island del iPhone — el header
           sticky respeta el inset top, el contenido respeta el inset bottom. */
        @supports (padding: env(safe-area-inset-top)) {
          @media (max-width: 600px) {
            .mid-shell main {
              padding-bottom: calc(36px + env(safe-area-inset-bottom)) !important;
            }
          }
        }
      `}</style>
      <header style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: theme === 'dark' ? `${palette.bg2}D9` : `${palette.bg2}E6`,
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        borderBottom: `1px solid ${palette.border}`,
      }}>
        <div className="mid-header-inner" style={{
          maxWidth: 1200, margin: '0 auto',
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <Link to={`/mid/${clientSlug}`} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            color: palette.text, textDecoration: 'none', fontWeight: 700,
          }}>
            {/* Logo del tenant — oculto en mobile para liberar espacio. */}
            {logo
              ? <img className="mid-header-logo" src={logo} alt={tenantName} style={{ height: 30, width: 'auto', objectFit: 'contain' }} />
              : <span className="mid-header-logo" style={{
                  width: 30, height: 30, borderRadius: 8,
                  background: palette.accent, color: palette.bg,
                  display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 14,
                }}>{(tenantName || '?').charAt(0).toUpperCase()}</span>
            }
            <span className="mid-header-tenant" style={{ fontSize: 15, letterSpacing: '-0.015em' }}>{tenantName}</span>
          </Link>
          {/* Nav Skool-style. Visible inline ≥860px; en mobile se sustituye
            * por el botón hamburguesa que abre el drawer (definido más abajo).
            * Catálogo público: Tablón + Comunidad + Formaciones + About son
            * navegables sin sesión (ven cards, interacción gateada). */}
          <nav className="mid-header-nav" style={{ display: 'flex', marginLeft: 24, gap: 0 }}>
            <NavLink to={`/mid/${clientSlug}`} end style={navItem}>Tablón</NavLink>
            <NavLink to={`/mid/${clientSlug}/comunidad`} style={navItem}>Comunidad</NavLink>
            <NavLink to={`/mid/${clientSlug}/formacion`} style={navItem}>Formaciones</NavLink>
            {session && <NavLink to={`/mid/${clientSlug}/calendario`} style={navItem}>Calendar</NavLink>}
            {session && <NavLink to={`/mid/${clientSlug}/usuarios`} style={navItem}>Members</NavLink>}
            <NavLink to={`/mid/${clientSlug}/about`} style={navItem}>About</NavLink>
          </nav>
          <div className="mid-header-actions" style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            {/* Hamburger — solo visible <860px (ver <style> arriba) */}
            <button className="mid-burger" onClick={() => setMenuOpen(o => !o)}
              aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={menuOpen}
              style={{
                width: 38, height: 38, borderRadius: 8,
                background: menuOpen ? palette.surfaceHi : 'transparent', color: palette.text,
                border: `1px solid ${palette.border}`, cursor: 'pointer',
                placeItems: 'center', transition: 'all .15s',
              }}>
              {menuOpen ? <CloseIcon /> : <BurgerIcon />}
            </button>
            {!forced && (
              <button onClick={toggleTheme} title={theme === 'dark' ? 'Cambiar a claro' : 'Cambiar a oscuro'}
                aria-label="Cambiar tema"
                style={{
                  width: 36, height: 36, borderRadius: 8,
                  background: 'transparent', color: palette.textDim,
                  border: `1px solid ${palette.border}`, cursor: 'pointer',
                  display: 'grid', placeItems: 'center', transition: 'all .15s',
                }}>
                {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
              </button>
            )}
            {session ? (
              <>
                <Link to={`/mid/${clientSlug}/perfil`} title="Mi perfil"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8,
                    padding: '4px 8px', borderRadius: 999, textDecoration: 'none',
                    color: palette.textDim,
                  }}>
                  {session.user?.avatar_url ? (
                    <img src={session.user.avatar_url} alt=""
                      style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${palette.border}` }} />
                  ) : (
                    <span style={{
                      width: 28, height: 28, borderRadius: '50%',
                      background: palette.accent, color: palette.bg,
                      display: 'grid', placeItems: 'center',
                      fontWeight: 700, fontSize: 12,
                    }}>{((session.user?.name || session.user?.email || '?')[0] || '?').toUpperCase()}</span>
                  )}
                  <span className="mid-username" style={{
                    fontSize: 13, fontWeight: 500,
                    maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>{session.user?.name || session.user?.email}</span>
                  {typeof session.user?.points === 'number' && (
                    <span style={{
                      fontSize: 11, fontWeight: 700, color: palette.accent,
                      padding: '1px 6px', borderRadius: 999, background: `${palette.accent}1A`,
                    }}>{session.user.points}</span>
                  )}
                </Link>
                <button className="mid-cta-secondary" onClick={handleLogout} style={{
                  background: 'transparent', color: palette.textDim,
                  border: `1px solid ${palette.border}`, borderRadius: 8,
                  padding: '7px 14px', fontSize: 13, cursor: 'pointer',
                  fontWeight: 500, transition: 'all .15s',
                }}>Salir</button>
              </>
            ) : (
              <>
                <Link className="mid-cta-secondary" to={`/mid/${clientSlug}/login`} style={{
                  background: 'transparent', color: palette.textDim,
                  border: `1px solid ${palette.border}`, borderRadius: 8,
                  padding: '7px 14px', fontWeight: 500, textDecoration: 'none',
                  fontSize: 13, letterSpacing: '-0.01em',
                }}>Acceder</Link>
                <Link to={`/mid/${clientSlug}/register`} style={{
                  background: palette.accent,
                  color: theme === 'light' ? '#FFFFFF' : palette.bg,
                  padding: '8px 16px', borderRadius: 8, fontWeight: 600,
                  textDecoration: 'none', fontSize: 13, letterSpacing: '-0.01em',
                }}>Crear cuenta</Link>
              </>
            )}
          </div>
        </div>

        {/* Mobile drawer — desplegable bajo el header. Visible solo cuando
          * hamburguesa abierto y viewport <860px (display:none por defecto,
          * el JS no necesita gestionar visibilidad responsive porque CSS
          * hace media query y el botón hamburguesa solo aparece <860px).
          * Backdrop con tap-to-close para cerrar fuera. */}
        {menuOpen && (
          <>
            <div onClick={() => setMenuOpen(false)} style={{
              position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
              zIndex: 49, animation: 'mid-fade 0.15s ease',
            }} />
            <nav style={{
              position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 51,
              background: palette.bg2, borderBottom: `1px solid ${palette.border}`,
              boxShadow: '0 12px 24px rgba(0,0,0,0.18)',
              padding: '12px 14px',
              display: 'flex', flexDirection: 'column', gap: 2,
            }}>
              <DrawerLink to={`/mid/${clientSlug}`} end palette={palette}>Tablón</DrawerLink>
              <DrawerLink to={`/mid/${clientSlug}/comunidad`} palette={palette}>Comunidad</DrawerLink>
              <DrawerLink to={`/mid/${clientSlug}/formacion`} palette={palette}>Formaciones</DrawerLink>
              {session && <DrawerLink to={`/mid/${clientSlug}/calendario`} palette={palette}>Calendar</DrawerLink>}
              {session && <DrawerLink to={`/mid/${clientSlug}/usuarios`} palette={palette}>Members</DrawerLink>}
              <DrawerLink to={`/mid/${clientSlug}/about`} palette={palette}>About</DrawerLink>
              {session ? (
                <>
                  <DrawerLink to={`/mid/${clientSlug}/perfil`} palette={palette}>Mi perfil</DrawerLink>
                  <button onClick={() => { setMenuOpen(false); handleLogout() }} style={{
                    marginTop: 8, padding: '12px 14px', borderRadius: 10,
                    background: 'transparent', color: palette.textDim,
                    border: `1px solid ${palette.border}`, cursor: 'pointer',
                    fontSize: 15, fontWeight: 600, textAlign: 'left',
                  }}>Cerrar sesión</button>
                </>
              ) : (
                <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                  <Link to={`/mid/${clientSlug}/register`} style={{
                    background: palette.accent,
                    color: theme === 'light' ? '#FFFFFF' : palette.bg,
                    padding: '12px 14px', borderRadius: 10, fontWeight: 700,
                    textDecoration: 'none', fontSize: 15, textAlign: 'center',
                  }}>Crear cuenta gratis</Link>
                  <Link to={`/mid/${clientSlug}/login`} style={{
                    background: 'transparent', color: palette.text,
                    border: `1px solid ${palette.border}`, borderRadius: 10,
                    padding: '12px 14px', fontWeight: 600,
                    textDecoration: 'none', fontSize: 15, textAlign: 'center',
                  }}>Ya tengo cuenta</Link>
                </div>
              )}
            </nav>
          </>
        )}
      </header>

      {/* padding lo gestiona el <style> block arriba: 40/24/56 en desktop,
        * 18/14/40 en ≤600px. Inline no debería sobrescribirlo. */}
      <main style={{ flex: 1, maxWidth: 1200, width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
        {SESSION_REQUIRED_RE.test(location.pathname) && !session
          ? <Navigate to={`/mid/${clientSlug}/login`} replace state={{ from: location.pathname }} />
          : <Outlet context={{ palette, config, session, setSession, tenantName, theme, refreshConfig }} />}
      </main>

      <footer style={{
        borderTop: `1px solid ${palette.border}`, padding: '24px',
        textAlign: 'center', color: palette.textMuted, fontSize: 12,
      }}>
        © {new Date().getFullYear()} {tenantName} · Comunidad
      </footer>

      {/* Soporte FAB esquina inferior izquierda — visible solo con sesión.
        * El widget se monta fuera del <main> para que flote sobre todas las
        * sub-rutas. Renderiza null si no hay session, así que esto es seguro
        * de poner aquí incondicionalmente. */}
      <MidSupportWidget
        clientSlug={clientSlug}
        session={session}
        palette={palette}
        tenantName={tenantName}
      />
    </div>
  )
}

function SunIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
}
function MoonIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
}
function BurgerIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
}
function CloseIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
}

function DrawerLink({ to, end, palette, children }) {
  return (
    <NavLink to={to} end={end} style={({ isActive }) => ({
      display: 'block', padding: '13px 14px', borderRadius: 10,
      textDecoration: 'none',
      background: isActive ? `${palette.accent}1A` : 'transparent',
      color: isActive ? palette.accent : palette.text,
      fontWeight: isActive ? 700 : 600,
      fontSize: 15.5, letterSpacing: '-0.01em',
    })}>{children}</NavLink>
  )
}
