// /mid/<slug>/formacion/curso/<routeId> — detalle de un curso.
//
// Muestra las fases (training_formations) y dentro las lecciones agrupadas
// por módulo. Cada lección lleva al player. Indica progreso individual
// (lecciones completadas) y permite suscribirse/desuscribirse.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Circle, BookOpen, Trophy, Lock } from 'lucide-react'
import { midFetch } from './midSession'
import { btnPrimary, btnSecondary, Skeleton, SkeletonStyles, CardHoverStyles, FadeInStyles, EmptyTile } from './midUI'
import MidGateModal from './MidGateModal'

function formatPrice(cents, currency) {
  if (typeof cents !== 'number' || cents <= 0) return null
  const amount = cents / 100
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency', currency: currency || 'EUR',
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount)
  } catch { return `${amount}€` }
}

export default function MidCurso() {
  const { clientSlug, routeId } = useParams()
  const { palette, session } = useOutletContext()
  const [routes, setRoutes] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // Gate modal — se abre al pulsar una lección con lesson.locked=true.
  // {lessonId, lessonTitle} o null si está cerrado.
  const [gate, setGate] = useState(null)

  const load = useCallback(() => {
    if (!session) return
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
  }, [clientSlug, session])

  useEffect(() => { load() }, [load])

  const route = useMemo(() => routes.find(r => r.id === routeId), [routes, routeId])

  if (!session) return <Navigate to={`/mid/${clientSlug}/login`} replace />

  const isAdmin = session?.user?.role === 'admin'

  const subscribe = async () => {
    if (busy || !route) return
    if (route.access_type === 'paid' && !route.subscribed && !isAdmin) {
      if (route.payment_url) {
        window.open(route.payment_url, '_blank', 'noopener,noreferrer')
        return
      }
      alert('Esta formación es de pago. Contacta con el equipo para desbloquearla.')
      return
    }
    setBusy(true)
    try {
      const r = await midFetch(clientSlug, '/api/mid/subscriptions', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: clientSlug, routeId: route.id }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        if (r.status === 402 && j?.payment_url) {
          window.open(j.payment_url, '_blank', 'noopener,noreferrer')
          return
        }
        throw new Error(j?.error || 'Error')
      }
      load()
    } catch (e) {
      alert(`Error: ${e.message}`)
    } finally { setBusy(false) }
  }

  const unsubscribe = async () => {
    if (busy || !route) return
    if (!confirm('¿Salir del curso? Tu progreso se conserva.')) return
    setBusy(true)
    try {
      const r = await midFetch(clientSlug, `/api/mid/subscriptions?tenantSlug=${clientSlug}&routeId=${route.id}`, {
        method: 'DELETE',
      })
      if (!r.ok) throw new Error('Error')
      load()
    } catch (e) {
      alert(`Error: ${e.message}`)
    } finally { setBusy(false) }
  }

  if (loading) {
    return (
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '8px 0 40px' }}>
        <SkeletonStyles />
        <Skeleton palette={palette} width={120} height={14} style={{ marginBottom: 14 }} />
        <Skeleton palette={palette} width="100%" height={200} radius={18} style={{ display: 'block', marginBottom: 24 }} />
        <Skeleton palette={palette} width="100%" height={72} radius={14} style={{ display: 'block', marginBottom: 18 }} />
        {Array.from({ length: 2 }).map((_, i) => (
          <Skeleton key={i} palette={palette} width="100%" height={180} radius={14} style={{ display: 'block', marginBottom: 16 }} />
        ))}
      </div>
    )
  }
  if (err) return (
    <div style={{
      padding: '12px 16px', borderRadius: 10, color: palette.error,
      background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
    }}>{err}</div>
  )
  if (!route) {
    return (
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '8px 0 40px' }}>
        <Link to={`/mid/${clientSlug}/formacion`} style={{
          color: palette.textDim, textDecoration: 'none', fontSize: 13.5, fontWeight: 550,
          display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 18,
          padding: '5px 11px 5px 8px', borderRadius: 999,
          background: palette.surface, border: `1px solid ${palette.borderSoft}`,
        }}>
          <ArrowLeft size={14} /> Formaciones
        </Link>
        <EmptyTile palette={palette} icon="🔍"
          title="Formación no encontrada"
          description="Esta formación no existe o ya no está disponible." />
      </div>
    )
  }

  const formations = route.formations || []
  const pct = route.progressPct || 0

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '8px 0 40px' }}>
      <Link to={`/mid/${clientSlug}/formacion`} style={{
        color: palette.textDim, textDecoration: 'none', fontSize: 13.5, fontWeight: 550,
        display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16,
        padding: '5px 11px 5px 8px', borderRadius: 999,
        background: palette.surface, border: `1px solid ${palette.borderSoft}`,
        transition: 'color .15s ease, border-color .15s ease, transform .15s ease',
      }}
        onMouseEnter={e => { e.currentTarget.style.color = palette.text; e.currentTarget.style.borderColor = palette.border; e.currentTarget.style.transform = 'translateX(-2px)' }}
        onMouseLeave={e => { e.currentTarget.style.color = palette.textDim; e.currentTarget.style.borderColor = palette.borderSoft; e.currentTarget.style.transform = 'none' }}
      >
        <ArrowLeft size={14} /> Formaciones
      </Link>

      <CardHoverStyles />
      <FadeInStyles />

      {/* ── Header / cover ────────────────────────────────────────────── */}
      <section style={{
        position: 'relative', borderRadius: 20, overflow: 'hidden', minHeight: 220, marginBottom: 24,
        background: route.image_url
          ? `linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.42) 55%, rgba(0,0,0,0.78) 100%), url(${route.image_url}) center/cover`
          : `radial-gradient(120% 140% at 85% 0%, ${palette.accent2 || palette.accent} 0%, ${palette.accent} 55%, ${palette.accent} 100%)`,
        padding: 'clamp(22px, 4vw, 34px)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
        color: '#fff',
        border: `1px solid ${palette.border}`,
        boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 18px 44px rgba(0,0,0,0.20)',
      }}>
        {!route.image_url && (
          <div aria-hidden style={{
            position: 'absolute', inset: 0, pointerEvents: 'none',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0) 30%, rgba(0,0,0,0.18))',
            mixBlendMode: 'soft-light',
          }} />
        )}
        <div style={{ position: 'relative' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase',
            padding: '4px 11px', borderRadius: 999, marginBottom: 12,
            background: 'rgba(255,255,255,0.16)', backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)', border: '1px solid rgba(255,255,255,0.22)',
            color: 'rgba(255,255,255,0.95)',
          }}>
            {route.access_type === 'paid' ? <Lock size={12} /> : <BookOpen size={12} />}
            {route.access_type === 'paid' ? 'Formación premium' : 'Formación'}
          </div>
          <h1 style={{
            margin: 0, fontSize: 'clamp(1.65rem, 3.2vw, 2.4rem)', fontWeight: 800,
            lineHeight: 1.1, letterSpacing: '-0.03em', textShadow: '0 2px 14px rgba(0,0,0,0.4)',
          }}>{route.name}</h1>
          {route.description && (
            <p style={{
              margin: '12px 0 0', fontSize: 15, maxWidth: 720, lineHeight: 1.5,
              color: 'rgba(255,255,255,0.92)',
              textShadow: '0 1px 6px rgba(0,0,0,0.35)',
            }}>{route.description}</p>
          )}
        </div>
      </section>

      {/* ── Stats + suscripción ────────────────────────────────────────── */}
      <section style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        gap: 16, marginBottom: route.subscribed && route.totalLessons > 0 ? 14 : 28, flexWrap: 'wrap',
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 16, padding: '16px 20px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
      }}>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <Metric palette={palette} icon={<BookOpen size={17} />}
            value={`${formations.length} fase${formations.length !== 1 ? 's' : ''}`}
            label={`${route.totalLessons || 0} lecciones`} />
          {route.subscribed && (
            <Metric palette={palette} icon={<Trophy size={17} />}
              value={`${pct}%`}
              label={`${route.completedLessons || 0}/${route.totalLessons || 0} completadas`} />
          )}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {route.subscribed ? (
            <button onClick={unsubscribe} disabled={busy} style={btnSecondary(palette)}>
              {busy ? '…' : 'Salir del curso'}
            </button>
          ) : route.access_type === 'paid' ? (
            // Paid sin sub: NUNCA permitir inscripción gratis (ni admin viéndose
            // a sí mismo). Si hay payment_url, abrirlo; si no, mostrar mensaje
            // de "acceso desde Members". Para asignar a otro user, el admin
            // va a Members → Formación.
            route.payment_url ? (
              <button onClick={subscribe} disabled={busy} style={{
                ...btnPrimary(palette), display: 'inline-flex', alignItems: 'center', gap: 6,
              }}>
                <Lock size={14} />
                {busy ? 'Procesando…' :
                  `Pagar${formatPrice(route.price_cents, route.price_currency) ? ' · ' + formatPrice(route.price_cents, route.price_currency) : ''}`}
              </button>
            ) : (
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                padding: '8px 14px', borderRadius: 10, fontSize: 13,
                background: palette.surfaceHi, color: palette.textDim,
                border: `1px solid ${palette.border}`,
              }}>
                <Lock size={14} />
                {isAdmin
                  ? 'Sin payment_url — asigna manualmente desde Members'
                  : 'Formación de pago — el equipo te dará acceso al confirmar el pago'}
              </div>
            )
          ) : (
            <button onClick={subscribe} disabled={busy} style={btnPrimary(palette)}>
              {busy ? 'Inscribiendo…' : 'Inscribirme gratis'}
            </button>
          )}
        </div>
      </section>

      {route.subscribed && route.totalLessons > 0 && (
        <div style={{ marginBottom: 28 }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
            marginBottom: 8,
          }}>
            <span style={{
              fontSize: 11, fontWeight: 700, color: palette.textMuted,
              textTransform: 'uppercase', letterSpacing: '0.08em',
            }}>Tu progreso</span>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: palette.textDim }}>
              {route.completedLessons || 0}/{route.totalLessons || 0} · <span style={{ color: pct >= 100 ? palette.success : palette.accent }}>{pct}%</span>
            </span>
          </div>
          <ProgressBar palette={palette} pct={pct} />
        </div>
      )}

      {/* ── Fases / módulos / lecciones ─────────────────────────────────── */}
      {formations.length === 0 ? (
        <div style={{ marginTop: 18 }}>
          <EmptyTile palette={palette} icon="📚"
            title="Sin fases publicadas todavía"
            description="Este curso aún no tiene contenido. Vuelve pronto." />
        </div>
      ) : (
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {formations.map((f, i) => (
            <div key={f.id} className="mid-fade-in" style={{ animationDelay: `${i * 50}ms` }}>
              <PhaseCard
                phase={f}
                phaseIdx={i}
                palette={palette}
                clientSlug={clientSlug}
                phaseLocked={!route.subscribed}
                onLockedClick={(lesson) => setGate({ id: lesson.id, title: lesson.title })}
              />
            </div>
          ))}
        </div>
      )}

      <MidGateModal
        open={!!gate}
        onClose={() => setGate(null)}
        palette={palette}
        clientSlug={clientSlug}
        source="lesson_locked"
        referenceId={gate?.id}
        referenceLabel={gate?.title}
        prefillName={session?.user?.name || ''}
        prefillEmail={session?.user?.email || ''}
      />
    </div>
  )
}

function Metric({ palette, icon, value, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
      <span style={{
        width: 34, height: 34, borderRadius: 10, flexShrink: 0,
        display: 'grid', placeItems: 'center',
        background: `${palette.accent}14`, color: palette.accent,
        boxShadow: `inset 0 0 0 1px ${palette.accent}24`,
      }}>{icon}</span>
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontSize: 14.5, fontWeight: 700, color: palette.text, letterSpacing: '-0.01em', lineHeight: 1.2 }}>{value}</span>
        <span style={{ fontSize: 12, color: palette.textMuted, marginTop: 1 }}>{label}</span>
      </div>
    </div>
  )
}

function ProgressBar({ palette, pct }) {
  const done = pct >= 100
  return (
    <div style={{
      height: 9, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden',
      boxShadow: `inset 0 0 0 1px ${palette.borderSoft}`,
    }}>
      <div style={{
        width: `${pct}%`, height: '100%', borderRadius: 99,
        background: done
          ? `linear-gradient(90deg, ${palette.success}, ${palette.success})`
          : `linear-gradient(90deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
        transition: 'width .5s cubic-bezier(0.22,0.61,0.36,1)',
        boxShadow: `0 0 14px ${(done ? palette.success : palette.accent)}66`,
      }} />
    </div>
  )
}

function PhaseCard({ phase, phaseIdx, palette, clientSlug, phaseLocked, onLockedClick }) {
  const modules = phase.modules || []
  // Resumen de progreso de la fase (puramente visual, derivado de los datos ya cargados).
  const allLessons = modules.flatMap(m => m.lessons || [])
  const total = allLessons.length
  const done = allLessons.filter(l => l.completed).length
  const phaseComplete = total > 0 && done === total
  return (
    <article style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 16, padding: 'clamp(18px, 3vw, 24px)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
    }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', gap: 14, marginBottom: 16 }}>
        <span style={{
          flexShrink: 0, width: 38, height: 38, borderRadius: 12,
          display: 'grid', placeItems: 'center',
          fontSize: 15, fontWeight: 800, letterSpacing: '-0.02em',
          background: phaseComplete ? `${palette.success}1A` : `${palette.accent}14`,
          color: phaseComplete ? palette.success : palette.accent,
          boxShadow: `inset 0 0 0 1px ${(phaseComplete ? palette.success : palette.accent)}30`,
        }}>
          {phaseComplete ? <CheckCircle2 size={19} /> : phaseIdx + 1}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
            fontSize: 11, fontWeight: 700, color: palette.textMuted,
            textTransform: 'uppercase', letterSpacing: '0.08em',
          }}>
            <span>Fase {phaseIdx + 1}</span>
            {total > 0 && (
              <span style={{ color: palette.borderSoft }}>·</span>
            )}
            {total > 0 && (
              <span style={{ color: phaseComplete ? palette.success : palette.textMuted, letterSpacing: '0.04em' }}>
                {done}/{total} lecciones
              </span>
            )}
          </div>
          <h2 style={{ margin: '4px 0 0', fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.25 }}>
            {phase.name}
          </h2>
          {phase.description && (
            <p style={{ margin: '7px 0 0', color: palette.textDim, fontSize: 13.5, lineHeight: 1.55 }}>
              {phase.description}
            </p>
          )}
        </div>
      </header>

      {modules.length === 0 ? (
        <div style={{
          color: palette.textMuted, fontSize: 13, padding: '14px 16px',
          background: palette.surfaceHi, borderRadius: 10,
          border: `1px dashed ${palette.border}`,
        }}>
          Sin módulos publicados.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {modules.map(m => (
            <ModuleBlock
              key={m.id} mod={m} palette={palette}
              clientSlug={clientSlug}
              phaseLocked={phaseLocked}
              onLockedClick={onLockedClick}
            />
          ))}
        </div>
      )}
    </article>
  )
}

function ModuleBlock({ mod, palette, clientSlug, phaseLocked, onLockedClick }) {
  const lessons = mod.lessons || []
  return (
    <div>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
      }}>
        <div style={{
          fontSize: 12, fontWeight: 700, color: palette.textDim,
          textTransform: 'uppercase', letterSpacing: '0.05em',
        }}>{mod.name}</div>
        {lessons.length > 0 && (
          <span style={{ fontSize: 11.5, color: palette.textMuted, fontWeight: 600 }}>
            {lessons.length} lecc{lessons.length === 1 ? 'ión' : 'iones'}
          </span>
        )}
        <span style={{ flex: 1, height: 1, background: palette.borderSoft, marginLeft: 2 }} />
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
        {lessons.map((l, idx) => (
          <li key={l.id}>
            <LessonRow
              lesson={l} idx={idx + 1} palette={palette}
              clientSlug={clientSlug}
              phaseLocked={phaseLocked}
              onLockedClick={onLockedClick}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

function LessonRow({ lesson, idx, palette, clientSlug, phaseLocked, onLockedClick }) {
  const completed = !!lesson.completed
  // Lock combinado: la fase está bloqueada (user no suscrito) o la lección
  // tiene `locked=true` Y el viewer NO tiene grant individual ni full_access
  // a la ruta. El backend ya decide `unlocked` y nos lo da hecho — aquí
  // solo combinamos.
  const lessonGated = !!lesson.locked && !lesson.unlocked
  const locked = phaseLocked || lessonGated
  // Si la lección está gated y el user YA está suscrito (no phaseLocked),
  // queremos abrir el modal-formulario. Si es phaseLocked, el row queda
  // visualmente bloqueado sin handler (el camino es el botón "Inscribirme"
  // de arriba). Si está locked pero unlocked-for-viewer (grant), tratamos
  // la lesson como normal y abrimos el player.
  const opensGate = lessonGated && !phaseLocked
  const interactive = !locked || opensGate
  const body = (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '11px 14px', borderRadius: 12,
      background: completed ? `${palette.accent}0D` : palette.surfaceHi,
      color: locked ? palette.textDim : palette.text,
      transition: 'background .16s cubic-bezier(0.22,0.61,0.36,1), transform .16s cubic-bezier(0.22,0.61,0.36,1), box-shadow .16s ease, border-color .16s ease',
      cursor: interactive ? 'pointer' : 'default',
      border: completed
        ? `1px solid ${palette.accent}38`
        : `1px solid ${palette.borderSoft}`,
    }}
    onMouseEnter={e => {
      if (!interactive) return
      e.currentTarget.style.background = completed ? `${palette.accent}14` : palette.surface
      e.currentTarget.style.transform = 'translateX(3px)'
      e.currentTarget.style.boxShadow = '0 4px 14px rgba(0,0,0,0.09)'
      e.currentTarget.style.borderColor = palette.border
    }}
    onMouseLeave={e => {
      e.currentTarget.style.background = completed ? `${palette.accent}0D` : palette.surfaceHi
      e.currentTarget.style.transform = 'none'
      e.currentTarget.style.boxShadow = 'none'
      e.currentTarget.style.borderColor = completed ? `${palette.accent}38` : palette.borderSoft
    }}
    >
      {/* Indicador de estado: número por defecto, check si completada, candado si bloqueada */}
      <span style={{
        width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
        display: 'grid', placeItems: 'center', fontSize: 11.5, fontWeight: 700,
        background: completed
          ? palette.accent
          : locked
            ? palette.surface
            : palette.surface,
        color: completed ? '#fff' : locked ? palette.textMuted : palette.textDim,
        border: completed
          ? `1px solid ${palette.accent}`
          : `1px solid ${palette.border}`,
        boxShadow: completed ? `0 0 0 3px ${palette.accent}1F` : 'none',
      }}>
        {completed ? <CheckCircle2 size={16} /> : locked ? <Lock size={13} /> : idx}
      </span>
      <span style={{
        flex: 1, fontSize: 14, fontWeight: completed ? 500 : 550, lineHeight: 1.35,
        letterSpacing: '-0.005em',
        textDecoration: completed ? 'none' : 'none',
      }}>{lesson.title}</span>
      {lesson.duration && !locked && (
        <span style={{
          flexShrink: 0, color: palette.textMuted, fontSize: 11.5, fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          padding: '2px 8px', borderRadius: 999,
          background: palette.bg, border: `1px solid ${palette.borderSoft}`,
        }}>{lesson.duration}</span>
      )}
      {locked && (
        <span style={{
          flexShrink: 0,
          display: 'inline-flex', alignItems: 'center', gap: 4,
          fontSize: 10, fontWeight: 700, padding: '3px 9px', borderRadius: 999,
          background: `${palette.accent}12`, color: palette.accent,
          border: `1px solid ${palette.accent}28`,
          textTransform: 'uppercase', letterSpacing: '0.06em',
        }}>
          <Lock size={9} /> {opensGate ? 'Desbloquear' : 'Bloqueado'}
        </span>
      )}
    </div>
  )
  if (opensGate) {
    return (
      <button
        type="button"
        onClick={() => onLockedClick?.(lesson)}
        style={{ all: 'unset', display: 'block', width: '100%' }}
      >{body}</button>
    )
  }
  if (locked) return body
  return (
    <Link to={`/mid/${clientSlug}/formacion/${lesson.id}`} style={{
      textDecoration: 'none', display: 'block',
    }}>{body}</Link>
  )
}
