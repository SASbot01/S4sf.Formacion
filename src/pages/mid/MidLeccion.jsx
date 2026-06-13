// Player de lección + botón "Marcar como visto" (+2 puntos).
//
// Auth required. Si la lección ya está marcada, el botón cambia a
// "Marcada (deshacer)". El marcado es idempotente — la API no suma puntos
// dos veces.

import { useEffect, useState } from 'react'
import { Link, Navigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Circle, PlayCircle } from 'lucide-react'
import { midFetch } from './midSession'
import { btnPrimary, btnSecondary, Skeleton, SkeletonStyles, EmptyTile, FadeInStyles } from './midUI'

export default function MidLeccion() {
  const { clientSlug, lessonId } = useParams()
  const { palette, session } = useOutletContext()
  const [lesson, setLesson] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [marking, setMarking] = useState(false)
  const [flash, setFlash] = useState('')

  useEffect(() => {
    if (!session) return
    setLoading(true)
    midFetch(clientSlug, `/api/mid/lessons?tenantSlug=${clientSlug}&lessonId=${lessonId}`)
      .then(async r => {
        const j = await r.json()
        if (!r.ok) throw new Error(j?.error || 'Error')
        setLesson(j?.lesson || null)
      })
      .catch(e => setErr(e?.message || 'Error'))
      .finally(() => setLoading(false))
  }, [clientSlug, lessonId, session])

  if (!session) return <Navigate to={`/mid/${clientSlug}/login`} replace />

  const markComplete = async () => {
    if (marking) return
    setMarking(true); setFlash('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/progress', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: clientSlug, lessonId }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setLesson(prev => prev ? { ...prev, completed: true } : prev)
      if (!j.alreadyCompleted) setFlash(`+${j.pointsAdded || 2} puntos 🎉`)
      // El flash se autolimpia tras 2.5s
      setTimeout(() => setFlash(''), 2500)
    } catch (e) {
      setFlash(`Error: ${e.message}`)
    } finally { setMarking(false) }
  }

  const unmarkComplete = async () => {
    if (marking) return
    setMarking(true); setFlash('')
    try {
      const r = await midFetch(clientSlug, `/api/mid/progress?tenantSlug=${clientSlug}&lessonId=${lessonId}`, {
        method: 'DELETE',
      })
      if (!r.ok) throw new Error('Error')
      setLesson(prev => prev ? { ...prev, completed: false } : prev)
    } catch (e) {
      setFlash(`Error: ${e.message}`)
    } finally { setMarking(false) }
  }

  const dark = isDarkBg(palette)

  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
      <FadeInStyles />
      <style>{`
        .mid-lec-back { transition: color .15s cubic-bezier(0.22,0.61,0.36,1), transform .15s cubic-bezier(0.22,0.61,0.36,1); }
        .mid-lec-back:hover { color: ${palette.text}; }
        .mid-lec-back:hover .mid-lec-back-arrow { transform: translateX(-3px); }
        .mid-lec-cta { transition: transform .14s cubic-bezier(0.22,0.61,0.36,1), box-shadow .16s cubic-bezier(0.22,0.61,0.36,1), filter .14s ease; }
        .mid-lec-cta:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.04); }
        .mid-lec-cta:active:not(:disabled) { transform: translateY(0); }
        .mid-lec-cta:disabled { opacity: .65; cursor: default; }
        @media (prefers-reduced-motion: reduce) {
          .mid-lec-back, .mid-lec-back-arrow, .mid-lec-cta { transition: none !important; transform: none !important; }
        }
      `}</style>

      <Link to={`/mid/${clientSlug}/formacion`} className="mid-lec-back" style={{
        color: palette.textDim, textDecoration: 'none', fontSize: 13.5, fontWeight: 550,
        display: 'inline-flex', alignItems: 'center', gap: 7,
      }}>
        <ArrowLeft size={15} className="mid-lec-back-arrow" style={{ transition: 'transform .15s cubic-bezier(0.22,0.61,0.36,1)' }} />
        Volver a Formaciones
      </Link>

      {loading && (
        <>
          <SkeletonStyles />
          <div style={{ marginTop: 18 }}>
            <Skeleton palette={palette} width="55%" height={34} style={{ marginBottom: 22 }} />
            <Skeleton palette={palette} width="100%" height={0} radius={18} style={{ display: 'block', aspectRatio: '16 / 9', marginBottom: 22 }} />
            <Skeleton palette={palette} width="100%" height={140} radius={16} style={{ display: 'block' }} />
          </div>
        </>
      )}

      {err && (
        <div className="mid-fade-in" style={{
          marginTop: 18, padding: '13px 16px', borderRadius: 12,
          background: `${palette.error}14`, border: `1px solid ${palette.error}38`,
          color: palette.error, fontSize: 14, fontWeight: 500,
          display: 'flex', alignItems: 'center', gap: 9,
        }}>
          <span style={{
            flexShrink: 0, width: 7, height: 7, borderRadius: '50%',
            background: palette.error, boxShadow: `0 0 0 4px ${palette.error}26`,
          }} />
          {err}
        </div>
      )}

      {lesson && (
        <div className="mid-fade-in">
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', margin: '18px 0 20px' }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <h1 style={{ fontSize: 'clamp(22px, 5vw, 29px)', fontWeight: 750, margin: 0, letterSpacing: '-0.03em', lineHeight: 1.18, color: palette.text }}>
                {lesson.title}
              </h1>
              <div style={{
                display: 'inline-flex', alignItems: 'center', gap: 7, marginTop: 11,
                fontSize: 12.5, fontWeight: 600, padding: '4px 10px 4px 8px', borderRadius: 999,
                color: lesson.completed ? palette.success : palette.textDim,
                background: lesson.completed ? `${palette.success}14` : palette.surfaceHi,
                border: `1px solid ${lesson.completed ? `${palette.success}33` : palette.borderSoft}`,
              }}>
                {lesson.completed
                  ? <><CheckCircle2 size={14} /> Lección completada</>
                  : <><Circle size={13} /> Lección de la formación</>}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              {flash && (
                <span className="mid-fade-in" style={{
                  fontSize: 13, fontWeight: 650,
                  color: flash.startsWith('Error') ? palette.error : palette.success,
                }}>
                  {flash}
                </span>
              )}
              {lesson.completed ? (
                <button onClick={unmarkComplete} disabled={marking} className="mid-lec-cta"
                  style={{ ...btnSecondary(palette), display: 'inline-flex', alignItems: 'center', gap: 7,
                    background: `${palette.success}12`, border: `1px solid ${palette.success}3D`, color: palette.success, fontWeight: 650 }}>
                  <CheckCircle2 size={16} />
                  Completada
                </button>
              ) : (
                <button onClick={markComplete} disabled={marking} className="mid-lec-cta"
                  style={{ ...btnPrimary(palette) }}>
                  <Circle size={16} /> {marking ? 'Marcando…' : 'Marcar como visto'}
                </button>
              )}
            </div>
          </div>

          {lesson.video_url ? (
            <div style={{
              position: 'relative', aspectRatio: '16 / 9', background: '#000',
              borderRadius: 18, overflow: 'hidden', marginBottom: 26,
              border: `1px solid ${dark ? 'rgba(255,255,255,0.08)' : palette.border}`,
              boxShadow: dark
                ? '0 1px 2px rgba(0,0,0,0.4), 0 24px 60px rgba(0,0,0,0.5)'
                : '0 2px 6px rgba(16,16,24,0.08), 0 24px 50px rgba(16,16,24,0.14)',
            }}>
              <LessonVideo url={lesson.video_url} />
              <div aria-hidden style={{
                position: 'absolute', inset: 0, pointerEvents: 'none',
                borderRadius: 18, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.05)',
              }} />
            </div>
          ) : (
            <div style={{ marginBottom: 26 }}>
              <EmptyTile palette={palette} icon={<PlayCircle size={30} strokeWidth={1.75} />}
                title="Vídeo aún no disponible"
                description="El equipo está preparando el contenido. Vuelve pronto." />
            </div>
          )}

          {lesson.description && (
            <div style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 16, padding: 'clamp(20px, 4vw, 28px)', color: palette.text,
              lineHeight: 1.75, fontSize: 15.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              maxWidth: 720, boxShadow: dark
                ? '0 1px 2px rgba(0,0,0,0.22)'
                : '0 1px 2px rgba(16,16,24,0.04), 0 8px 24px rgba(16,16,24,0.05)',
            }}>{lesson.description}</div>
          )}
        </div>
      )}
    </div>
  )
}

// Luminancia del bg del tenant: define profundidad de sombras y overlays.
function isDarkBg(palette) {
  const hex = (palette.bg || '').replace('#', '')
  if (hex.length !== 6) return true
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5
}

// Player que soporta YouTube, Vimeo, Google Drive y MP4 directo.
// La detección es greedy: si la URL casa con un provider conocido, embed.
function LessonVideo({ url }) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/)
  if (yt) {
    return (
      <iframe title="Vídeo" src={`https://www.youtube.com/embed/${yt[1]}`}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        style={{ width: '100%', height: '100%', border: 0 }} />
    )
  }
  const vim = url.match(/vimeo\.com\/(\d+)/)
  if (vim) {
    return (
      <iframe title="Vídeo" src={`https://player.vimeo.com/video/${vim[1]}`}
        allow="autoplay; fullscreen; picture-in-picture" allowFullScreen
        style={{ width: '100%', height: '100%', border: 0 }} />
    )
  }
  const drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{8,})/)
  if (drive) {
    return (
      <iframe title="Vídeo" src={`https://drive.google.com/file/d/${drive[1]}/preview`}
        allow="autoplay; fullscreen" allowFullScreen
        style={{ width: '100%', height: '100%', border: 0 }} />
    )
  }
  return <video controls src={url} style={{ width: '100%', height: '100%' }} />
}
