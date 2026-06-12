// /mid/<slug>/formacion — Classroom estilo Skool.
//
// Cards-grid de "cursos" (training_routes). Cada card es una formación
// independiente con su portada, descripción y barra de progreso. Click →
// /formacion/curso/:routeId (detalle con módulos/lecciones).
//
// Miembros ven solo cards. Admin además ve "Editar formación" que va al
// árbol-editor en /formacion/admin.

import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { Settings, Plus, CheckCircle2, Lock } from 'lucide-react'
import { midFetch } from './midSession'
import { btnPrimary, btnSecondary, Skeleton, SkeletonStyles, CardHoverStyles, FadeInStyles } from './midUI'

function formatPrice(cents, currency) {
  if (typeof cents !== 'number' || cents <= 0) return null
  const amount = cents / 100
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency', currency: currency || 'EUR',
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount)
  } catch {
    return `${amount}€`
  }
}

export default function MidFormacion() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const navigate = useNavigate()
  const [routes, setRoutes] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [busyRoute, setBusyRoute] = useState(null)

  const isAdmin = session?.user?.role === 'admin'

  // Catálogo público: cargamos siempre, con o sin sesión. El backend devuelve
  // el árbol sin progreso si no hay token. Frontend usa session para decidir
  // entre "Regístrate para inscribirte" e "Inscribirme gratis/pago".
  const load = useCallback(() => {
    setLoading(true)
    midFetch(clientSlug, `/api/mid/lessons?tenantSlug=${clientSlug}`)
      .then(async r => {
        const j = await r.json()
        if (!r.ok) throw new Error(j?.error || 'Error')
        setRoutes(j?.routes || [])
        setErr('')
      })
      .catch(e => setErr(e?.message || 'Error'))
      .finally(() => setLoading(false))
  }, [clientSlug])

  useEffect(() => { load() }, [load])

  const subscribe = async (route) => {
    if (busyRoute) return
    // Sin sesión: cualquier intento de inscribirse → register. Nada de
    // candado pre-cuenta — la regla es "regístrate y entonces verás el
    // precio / pago".
    if (!session) {
      navigate(`/mid/${clientSlug}/register`)
      return
    }
    // Paid: nadie se auto-inscribe (ni siquiera admin desde aquí). El admin
    // asigna a otros desde Members → Formación. Si hay payment_url, abrimos
    // el checkout externo; si no, mensaje claro.
    if (route.access_type === 'paid') {
      if (route.payment_url) {
        window.open(route.payment_url, '_blank', 'noopener,noreferrer')
        return
      }
      alert(isAdmin
        ? 'Sin payment_url configurada. Asigna esta formación manualmente desde Members → botón Formación.'
        : 'Esta formación es de pago. Contacta con el equipo y te darán acceso al confirmar el pago.')
      return
    }
    setBusyRoute(route.id)
    try {
      const r = await midFetch(clientSlug, '/api/mid/subscriptions', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: clientSlug, routeId: route.id }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        // 402: backend nos indicó que es paid + nos devolvió payment_url
        if (r.status === 402 && j?.payment_url) {
          window.open(j.payment_url, '_blank', 'noopener,noreferrer')
          return
        }
        throw new Error(j?.error || 'Error')
      }
      setRoutes(rs => rs.map(x => x.id === route.id ? { ...x, subscribed: true } : x))
    } catch (e) {
      alert(`Error: ${e.message}`)
    } finally {
      setBusyRoute(null)
    }
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '8px 0 40px' }}>
      <header style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
        marginBottom: 28, flexWrap: 'wrap', gap: 16,
      }}>
        <div>
          <h1 style={{ fontSize: 30, fontWeight: 700, margin: '0 0 6px', letterSpacing: '-0.025em' }}>
            Formaciones
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 14.5 }}>
            {isAdmin
              ? 'Cada formación es una ruta independiente. Los miembros pueden inscribirse y avanzar fase a fase.'
              : 'Inscríbete a las formaciones que más te interesen y avanza a tu ritmo.'}
          </p>
        </div>
        {isAdmin && (
          <Link to={`/mid/${clientSlug}/formacion/admin`} style={{
            ...btnSecondary(palette), display: 'inline-flex', alignItems: 'center', gap: 6,
            textDecoration: 'none',
          }}>
            <Settings size={14} /> Editar formación
          </Link>
        )}
      </header>

      {loading && (
        <>
          <SkeletonStyles />
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} style={{
                background: palette.surface, border: `1px solid ${palette.border}`,
                borderRadius: 16, overflow: 'hidden',
              }}>
                <Skeleton palette={palette} width="100%" height={160} radius={0} style={{ display: 'block' }} />
                <div style={{ padding: '14px 18px 18px' }}>
                  <Skeleton palette={palette} width="65%" height={18} style={{ marginBottom: 10 }} />
                  <Skeleton palette={palette} width="100%" height={12} style={{ marginBottom: 6 }} />
                  <Skeleton palette={palette} width="90%" height={12} style={{ marginBottom: 14 }} />
                  <Skeleton palette={palette} width="100%" height={36} radius={8} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {err && (
        <div style={{
          padding: '12px 16px', borderRadius: 10,
          background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
          color: palette.error, fontSize: 14,
        }}>{err}</div>
      )}

      {!loading && routes.length === 0 && (
        <EmptyState palette={palette} isAdmin={isAdmin} clientSlug={clientSlug} />
      )}

      {routes.length > 0 && <CardHoverStyles />}
      {routes.length > 0 && <FadeInStyles />}
      {routes.length > 0 && (
        <div style={{
          display: 'grid', gap: 12,
          // 160px min → en 393 caben 2 cols (369 ÷ 2 ≈ 178, justo). En
          // desktop hace 5-6 cols cómodamente.
          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        }}>
          {routes.map((r, i) => (
            <div key={r.id} className="mid-fade-in" style={{ animationDelay: `${i * 30}ms` }}>
              <CourseCard
                route={r}
                palette={palette}
                clientSlug={clientSlug}
                isAdmin={isAdmin}
                hasSession={!!session}
                onSubscribe={subscribe}
                loading={busyRoute === r.id}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function CourseCard({ route, palette, clientSlug, isAdmin, hasSession, onSubscribe, loading }) {
  const totalLessons = route.totalLessons || 0
  const completed = route.completedLessons || 0
  const pct = route.progressPct || 0
  const subscribed = !!route.subscribed
  const finished = pct === 100 && totalLessons > 0
  const isPaid = route.access_type === 'paid'
  // Sin sesión NO hay candado: queremos que vea las cards como cualquier
  // suscrito (sin distinción visual paid/free). El gating se aplica al
  // pulsar "Empezar" → redirige a /register. El candado solo lo enseñamos
  // a member ya registrado (es decir, hasSession=true) que aún no ha
  // pagado una formación paid — eso le indica que necesita pagar.
  const showLock = hasSession && isPaid && !subscribed && !isAdmin
  const priceLabel = formatPrice(route.price_cents, route.price_currency)

  // Sin sub y es paid → la card NO lleva al detalle (lo gateamos atrás también
  // por progress en curso, pero mejor no romper UX). Sin sesión tampoco
  // queremos que entre al detalle (que requiere sesión); el tap en card =
  // tap en botón = redirect a register.
  const titleLink = (showLock || !hasSession) ? null : `/mid/${clientSlug}/formacion/curso/${route.id}`

  const coverInner = (
    <div style={{
      aspectRatio: '1 / 1',
      background: route.image_url
        ? `url(${route.image_url}) center/cover`
        : `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
      position: 'relative',
      display: 'grid', placeItems: 'center', color: '#fff',
    }}>
      {!route.image_url && (
        <div style={{
          fontSize: 44, fontWeight: 800, letterSpacing: '-0.04em',
          textShadow: '0 2px 8px rgba(0,0,0,0.2)',
        }}>{(route.name || '?').charAt(0).toUpperCase()}</div>
      )}
      {showLock && (
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.15), rgba(0,0,0,0.55))',
          display: 'grid', placeItems: 'center',
        }}>
          <div style={{
            width: 52, height: 52, borderRadius: '50%',
            background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)',
            display: 'grid', placeItems: 'center', color: '#fff',
            boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
          }}>
            <Lock size={22} />
          </div>
        </div>
      )}
      {finished && (
        <div style={{
          position: 'absolute', top: 8, right: 8,
          background: '#10b981', color: '#fff',
          padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700,
          display: 'flex', alignItems: 'center', gap: 3,
          boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
        }}>
          <CheckCircle2 size={11} /> Hecho
        </div>
      )}
      {subscribed && !finished && (
        <div style={{
          position: 'absolute', top: 8, right: 8,
          background: 'rgba(0,0,0,0.55)', color: '#fff', backdropFilter: 'blur(4px)',
          padding: '3px 8px', borderRadius: 999, fontSize: 10, fontWeight: 600,
        }}>Inscrito</div>
      )}
      {isPaid && !subscribed && priceLabel && (
        <div style={{
          position: 'absolute', top: 8, left: 8,
          background: palette.accent, color: '#fff',
          padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 800,
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
        }}>{priceLabel}</div>
      )}
      {!isPaid && !subscribed && (
        <div style={{
          position: 'absolute', top: 8, left: 8,
          background: 'rgba(16,185,129,0.95)', color: '#fff',
          padding: '3px 9px', borderRadius: 999, fontSize: 10, fontWeight: 700,
          letterSpacing: '0.04em', textTransform: 'uppercase',
        }}>Gratis</div>
      )}
    </div>
  )

  return (
    <div className="mid-card-hover" style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column',
    }}>
      {titleLink ? (
        <Link to={titleLink} style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
          {coverInner}
        </Link>
      ) : coverInner}
      <div style={{ padding: '10px 12px 12px', display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {titleLink ? (
          <Link to={titleLink} style={{ color: palette.text, textDecoration: 'none' }}>
            <h3 style={{
              margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{route.name}</h3>
          </Link>
        ) : (
          <h3 style={{
            margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            color: palette.text,
          }}>{route.name}</h3>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: palette.textMuted }}>
          <span>{totalLessons} lección{totalLessons !== 1 ? 'es' : ''}</span>
          {subscribed && totalLessons > 0 && <span>{pct}%</span>}
        </div>

        {subscribed && totalLessons > 0 && (
          <div style={{
            height: 5, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden',
          }}>
            <div style={{
              width: `${pct}%`, height: '100%',
              background: `linear-gradient(90deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
              transition: 'width .35s ease',
              boxShadow: `0 0 8px ${palette.accent}66`,
            }} />
          </div>
        )}

        {!subscribed && (
          <button onClick={() => onSubscribe(route)} disabled={loading}
            style={{
              ...btnPrimary(palette), width: '100%', justifyContent: 'center',
              padding: '7px 10px', fontSize: 12.5, marginTop: 2,
              gap: 6, display: 'inline-flex', alignItems: 'center',
            }}>
            {loading
              ? 'Procesando…'
              : !hasSession
                ? 'Empezar →'
                : showLock
                  ? <><Lock size={12} /> Desbloquear{priceLabel ? ` · ${priceLabel}` : ''}</>
                  : 'Inscribirme gratis'}
          </button>
        )}
      </div>
    </div>
  )
}

function EmptyState({ palette, isAdmin, clientSlug }) {
  return (
    <div style={{
      padding: 56, textAlign: 'center', color: palette.textMuted,
      border: `1px dashed ${palette.border}`, borderRadius: 14,
    }}>
      <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.4 }}>🎓</div>
      {isAdmin ? (
        <>
          <p style={{ margin: '0 0 14px', fontSize: 15 }}>
            Aún no hay cursos creados. Crea el primero desde el editor.
          </p>
          <Link to={`/mid/${clientSlug}/formacion/admin`} style={{
            ...btnPrimary(palette), display: 'inline-flex', textDecoration: 'none',
          }}>
            <Plus size={14} /> Crear curso
          </Link>
        </>
      ) : (
        <p style={{ margin: 0, fontSize: 15 }}>
          La formación se está preparando. Te avisaremos cuando esté disponible.
        </p>
      )}
    </div>
  )
}
