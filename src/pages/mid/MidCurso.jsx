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
      <div style={{ padding: 24 }}>
        <Link to={`/mid/${clientSlug}/formacion`} style={{ color: palette.accent, textDecoration: 'none', fontSize: 14 }}>
          ← Volver a Formaciones
        </Link>
        <p style={{ color: palette.textMuted, marginTop: 18 }}>Formación no encontrada.</p>
      </div>
    )
  }

  const formations = route.formations || []
  const pct = route.progressPct || 0

  return (
    <div style={{ maxWidth: 1000, margin: '0 auto', padding: '8px 0 40px' }}>
      <Link to={`/mid/${clientSlug}/formacion`} style={{
        color: palette.textDim, textDecoration: 'none', fontSize: 13.5,
        display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 14,
      }}>
        <ArrowLeft size={14} /> Formaciones
      </Link>

      <CardHoverStyles />
      <FadeInStyles />

      {/* ── Header / cover ────────────────────────────────────────────── */}
      <section style={{
        borderRadius: 18, overflow: 'hidden', minHeight: 200, marginBottom: 24,
        background: route.image_url
          ? `linear-gradient(180deg, rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.65) 100%), url(${route.image_url}) center/cover`
          : `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
        padding: 28, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
        color: '#fff',
      }}>
        <h1 style={{
          margin: 0, fontSize: 'clamp(1.6rem, 3vw, 2.3rem)', fontWeight: 800,
          letterSpacing: '-0.025em', textShadow: '0 2px 10px rgba(0,0,0,0.35)',
        }}>{route.name}</h1>
        {route.description && (
          <p style={{
            margin: '10px 0 0', fontSize: 15, maxWidth: 720, opacity: 0.92,
            textShadow: '0 1px 4px rgba(0,0,0,0.3)',
          }}>{route.description}</p>
        )}
      </section>

      {/* ── Stats + suscripción ────────────────────────────────────────── */}
      <section style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        gap: 16, marginBottom: 28, flexWrap: 'wrap',
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 14, padding: '16px 20px',
      }}>
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <Metric palette={palette} icon={<BookOpen size={15} />}
            value={`${formations.length} fase${formations.length !== 1 ? 's' : ''}`}
            label={`${route.totalLessons || 0} lecciones`} />
          {route.subscribed && (
            <Metric palette={palette} icon={<Trophy size={15} />}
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
        <ProgressBar palette={palette} pct={pct} />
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
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: palette.textDim, fontSize: 12, fontWeight: 600 }}>
        {icon} <span>{value}</span>
      </div>
      <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 2 }}>{label}</div>
    </div>
  )
}

function ProgressBar({ palette, pct }) {
  return (
    <div style={{
      height: 10, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden',
      marginBottom: 6,
    }}>
      <div style={{
        width: `${pct}%`, height: '100%',
        background: `linear-gradient(90deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
        transition: 'width .4s ease',
        boxShadow: `0 0 14px ${palette.accent}66`,
      }} />
    </div>
  )
}

function PhaseCard({ phase, phaseIdx, palette, clientSlug, phaseLocked, onLockedClick }) {
  const modules = phase.modules || []
  return (
    <article style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 14, padding: '20px 24px',
    }}>
      <header style={{ marginBottom: 12 }}>
        <div style={{
          fontSize: 11, fontWeight: 700, color: palette.textMuted,
          textTransform: 'uppercase', letterSpacing: '0.08em',
        }}>
          Fase {phaseIdx}
        </div>
        <h2 style={{ margin: '4px 0 0', fontSize: 19, fontWeight: 700, letterSpacing: '-0.015em' }}>
          {phase.name}
        </h2>
        {phase.description && (
          <p style={{ margin: '6px 0 0', color: palette.textDim, fontSize: 13.5, lineHeight: 1.55 }}>
            {phase.description}
          </p>
        )}
      </header>

      {modules.length === 0 ? (
        <div style={{ color: palette.textMuted, fontSize: 13, padding: '8px 0' }}>
          Sin módulos publicados.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
        fontSize: 12, fontWeight: 700, color: palette.textMuted,
        textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6,
      }}>{mod.name}</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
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
  const body = (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '12px 14px', borderRadius: 10,
      background: palette.surfaceHi,
      color: locked ? palette.textMuted : palette.text,
      transition: 'background .15s, transform .15s, box-shadow .15s',
      cursor: locked && !opensGate ? 'default' : 'pointer',
      border: completed ? `1px solid ${palette.accent}40` : `1px solid transparent`,
    }}
    onMouseEnter={e => {
      if (locked && !opensGate) return
      e.currentTarget.style.background = palette.surface
      e.currentTarget.style.transform = 'translateX(4px)'
      e.currentTarget.style.boxShadow = `0 4px 12px rgba(0,0,0,0.08)`
    }}
    onMouseLeave={e => {
      e.currentTarget.style.background = palette.surfaceHi
      e.currentTarget.style.transform = 'none'
      e.currentTarget.style.boxShadow = 'none'
    }}
    >
      {locked ? (
        <Lock size={18} style={{ color: palette.textMuted, flexShrink: 0 }} />
      ) : completed ? (
        <CheckCircle2 size={18} style={{ color: palette.accent, flexShrink: 0 }} />
      ) : (
        <Circle size={18} style={{ color: palette.textMuted, flexShrink: 0 }} />
      )}
      <span style={{
        width: 22, height: 22, borderRadius: '50%',
        background: palette.surface, color: palette.textDim,
        display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600,
        border: `1px solid ${palette.border}`, flexShrink: 0,
      }}>{idx}</span>
      <span style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>{lesson.title}</span>
      {lesson.duration && (
        <span style={{ color: palette.textMuted, fontSize: 12 }}>{lesson.duration}</span>
      )}
      {locked && (
        <span style={{
          fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 999,
          background: palette.border, color: palette.textMuted,
          textTransform: 'uppercase', letterSpacing: '0.06em',
        }}>Bloqueado</span>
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
