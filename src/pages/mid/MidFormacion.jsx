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
import { Settings, Plus, CheckCircle2, Lock, BookOpen, GraduationCap } from 'lucide-react'
import { midFetch } from './midSession'
import { btnPrimary, btnSecondary, Skeleton, SkeletonStyles, CardHoverStyles, FadeInStyles, EmptyTile } from './midUI'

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
        marginBottom: 30, flexWrap: 'wrap', gap: 16,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <div style={{
            flexShrink: 0,
            width: 46, height: 46, borderRadius: 14,
            display: 'grid', placeItems: 'center',
            color: palette.accent,
            background: `linear-gradient(145deg, ${palette.accent}1F, ${palette.accent}0A)`,
            boxShadow: `inset 0 0 0 1px ${palette.accent}2E`,
          }}>
            <GraduationCap size={24} strokeWidth={2} />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 30, fontWeight: 750, margin: '0 0 5px', letterSpacing: '-0.03em', lineHeight: 1.05 }}>
              Formaciones
            </h1>
            <p style={{ color: palette.textDim, margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>
              {isAdmin
                ? 'Cada formación es una ruta independiente. Los miembros pueden inscribirse y avanzar fase a fase.'
                : 'Inscríbete a las formaciones que más te interesen y avanza a tu ritmo.'}
            </p>
          </div>
        </div>
        {isAdmin && (
          <Link to={`/mid/${clientSlug}/formacion/admin`} style={{
            ...btnSecondary(palette), display: 'inline-flex', alignItems: 'center', gap: 6,
            textDecoration: 'none', flexShrink: 0,
          }}>
            <Settings size={14} /> Editar formación
          </Link>
        )}
      </header>

      {loading && (
        <>
          <SkeletonStyles />
          <div style={{
            display: 'grid', gap: 12,
            gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{
                background: palette.surface, border: `1px solid ${palette.border}`,
                borderRadius: 14, overflow: 'hidden',
              }}>
                <Skeleton palette={palette} width="100%" height={0} radius={0} style={{ display: 'block', aspectRatio: '1 / 1', height: 'auto' }} />
                <div style={{ padding: '10px 12px 12px' }}>
                  <Skeleton palette={palette} width="80%" height={14} style={{ marginBottom: 9 }} />
                  <Skeleton palette={palette} width="45%" height={10} style={{ marginBottom: 11 }} />
                  <Skeleton palette={palette} width="100%" height={30} radius={9} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {err && (
        <div style={{
          padding: '13px 16px', borderRadius: 12,
          background: `${palette.error}14`, border: `1px solid ${palette.error}40`,
          color: palette.error, fontSize: 14, fontWeight: 500,
          display: 'flex', alignItems: 'center', gap: 8,
        }}>
          <span style={{
            flexShrink: 0, width: 7, height: 7, borderRadius: '50%',
            background: palette.error, boxShadow: `0 0 8px ${palette.error}99`,
          }} />
          {err}
        </div>
      )}

      {!loading && routes.length === 0 && (
        <EmptyState palette={palette} isAdmin={isAdmin} clientSlug={clientSlug} />
      )}

      {routes.length > 0 && <CardHoverStyles />}
      {routes.length > 0 && <FadeInStyles />}
      {routes.length > 0 && (
        <div style={{
          display: 'grid', gap: 14,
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
        : `linear-gradient(140deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
      position: 'relative',
      display: 'grid', placeItems: 'center', color: '#fff',
      borderBottom: `1px solid ${palette.borderSoft}`,
    }}>
      {!route.image_url && (
        <>
          {/* Textura sutil para que el monograma no se sienta plano */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'radial-gradient(120% 90% at 25% 15%, rgba(255,255,255,0.22), rgba(255,255,255,0) 55%), radial-gradient(100% 80% at 85% 100%, rgba(0,0,0,0.20), rgba(0,0,0,0) 60%)',
          }} />
          <div style={{
            position: 'relative',
            fontSize: 46, fontWeight: 850, letterSpacing: '-0.05em',
            textShadow: '0 2px 10px rgba(0,0,0,0.22)',
          }}>{(route.name || '?').charAt(0).toUpperCase()}</div>
        </>
      )}
      {/* Velo inferior para legibilidad de badges sobre imágenes claras */}
      {route.image_url && (
        <div style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: 'linear-gradient(180deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0) 32%)',
        }} />
      )}
      {showLock && (
        <div style={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(180deg, rgba(0,0,0,0.18), rgba(0,0,0,0.58))',
          display: 'grid', placeItems: 'center',
        }}>
          <div style={{
            width: 54, height: 54, borderRadius: '50%',
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
            display: 'grid', placeItems: 'center', color: '#fff',
            border: '1px solid rgba(255,255,255,0.18)',
            boxShadow: '0 6px 18px rgba(0,0,0,0.45)',
          }}>
            <Lock size={22} />
          </div>
        </div>
      )}
      {finished && (
        <div style={{
          position: 'absolute', top: 8, right: 8,
          background: 'rgba(16,185,129,0.96)', color: '#fff',
          padding: '4px 9px', borderRadius: 999, fontSize: 10, fontWeight: 700,
          display: 'inline-flex', alignItems: 'center', gap: 3,
          border: '1px solid rgba(255,255,255,0.22)',
          boxShadow: '0 2px 10px rgba(0,0,0,0.28)',
        }}>
          <CheckCircle2 size={11} /> Hecho
        </div>
      )}
      {subscribed && !finished && (
        <div style={{
          position: 'absolute', top: 8, right: 8,
          background: 'rgba(0,0,0,0.5)', color: '#fff',
          backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)',
          padding: '4px 9px', borderRadius: 999, fontSize: 10, fontWeight: 600,
          border: '1px solid rgba(255,255,255,0.16)',
        }}>Inscrito</div>
      )}
      {isPaid && !subscribed && priceLabel && (
        <div style={{
          position: 'absolute', top: 8, left: 8,
          background: palette.accent, color: '#fff',
          padding: '4px 10px', borderRadius: 999, fontSize: 11, fontWeight: 800,
          letterSpacing: '-0.01em',
          border: '1px solid rgba(255,255,255,0.22)',
          boxShadow: '0 2px 10px rgba(0,0,0,0.32)',
        }}>{priceLabel}</div>
      )}
      {!isPaid && !subscribed && (
        <div style={{
          position: 'absolute', top: 8, left: 8,
          background: 'rgba(16,185,129,0.96)', color: '#fff',
          padding: '4px 9px', borderRadius: 999, fontSize: 9.5, fontWeight: 800,
          letterSpacing: '0.06em', textTransform: 'uppercase',
          border: '1px solid rgba(255,255,255,0.2)',
          boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
        }}>Gratis</div>
      )}
    </div>
  )

  return (
    <div className="mid-card-hover" style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column',
      boxShadow: '0 1px 2px rgba(16,16,24,0.04), 0 2px 8px rgba(16,16,24,0.05)',
    }}>
      {titleLink ? (
        <Link to={titleLink} style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
          {coverInner}
        </Link>
      ) : coverInner}
      <div style={{ padding: '11px 13px 13px', display: 'flex', flexDirection: 'column', gap: 7, flex: 1 }}>
        {titleLink ? (
          <Link to={titleLink} style={{ color: palette.text, textDecoration: 'none' }}>
            <h3 style={{
              margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{route.name}</h3>
          </Link>
        ) : (
          <h3 style={{
            margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            color: palette.text,
          }}>{route.name}</h3>
        )}

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          fontSize: 11.5, color: palette.textMuted, fontWeight: 500,
        }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <BookOpen size={12} strokeWidth={2.2} style={{ opacity: 0.85 }} />
            {totalLessons} lección{totalLessons !== 1 ? 'es' : ''}
          </span>
          {subscribed && totalLessons > 0 && (
            <span style={{
              color: finished ? palette.success : palette.accent, fontWeight: 700, fontSize: 11,
            }}>{pct}%</span>
          )}
        </div>

        {subscribed && totalLessons > 0 && (
          <div style={{
            height: 6, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden',
            boxShadow: `inset 0 0 0 1px ${palette.borderSoft}`,
          }}>
            <div style={{
              width: `${pct}%`, height: '100%', borderRadius: 99,
              background: finished
                ? palette.success
                : `linear-gradient(90deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
              transition: 'width .4s cubic-bezier(0.22,0.61,0.36,1)',
              boxShadow: finished ? `0 0 8px ${palette.success}55` : `0 0 8px ${palette.accent}66`,
            }} />
          </div>
        )}

        {!subscribed && (
          <button onClick={() => onSubscribe(route)} disabled={loading}
            style={{
              ...btnPrimary(palette),
              ...(showLock ? {
                background: palette.surfaceHi,
                backgroundImage: 'none',
                color: palette.text,
                border: `1px solid ${palette.border}`,
                boxShadow: 'none',
              } : {}),
              width: '100%', justifyContent: 'center',
              padding: '8px 10px', fontSize: 12.5, marginTop: 'auto',
              gap: 6, display: 'inline-flex', alignItems: 'center',
              opacity: loading ? 0.7 : 1,
              cursor: loading ? 'default' : 'pointer',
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
    <EmptyTile
      palette={palette}
      icon={<GraduationCap size={30} strokeWidth={1.9} />}
      title={isAdmin ? 'Aún no hay formaciones' : 'Formación en preparación'}
      description={isAdmin
        ? 'Crea tu primera formación desde el editor. Cada una es una ruta independiente con sus módulos y lecciones.'
        : 'La formación se está preparando. Te avisaremos en cuanto esté disponible.'}
      action={isAdmin ? (
        <Link to={`/mid/${clientSlug}/formacion/admin`} style={{
          ...btnPrimary(palette), display: 'inline-flex', textDecoration: 'none',
        }}>
          <Plus size={14} /> Crear formación
        </Link>
      ) : null}
    />
  )
}
