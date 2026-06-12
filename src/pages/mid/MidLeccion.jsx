// Player de lección + botón "Marcar como visto" (+2 puntos).
//
// Auth required. Si la lección ya está marcada, el botón cambia a
// "Marcada (deshacer)". El marcado es idempotente — la API no suma puntos
// dos veces.

import { useEffect, useState } from 'react'
import { Link, Navigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Circle } from 'lucide-react'
import { midFetch } from './midSession'
import { btnPrimary, btnSecondary, Skeleton, SkeletonStyles, EmptyTile } from './midUI'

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

  return (
    <div style={{ maxWidth: 920, margin: '0 auto' }}>
      <Link to={`/mid/${clientSlug}/formacion`} style={{
        color: palette.textDim, textDecoration: 'none', fontSize: 14,
        display: 'inline-flex', alignItems: 'center', gap: 6,
      }}>
        <ArrowLeft size={14} /> Volver a Formaciones
      </Link>
      {loading && (
        <>
          <SkeletonStyles />
          <div style={{ marginTop: 16 }}>
            <Skeleton palette={palette} width="60%" height={32} style={{ marginBottom: 18 }} />
            <Skeleton palette={palette} width="100%" height={360} radius={14} style={{ display: 'block', marginBottom: 18 }} />
            <Skeleton palette={palette} width="100%" height={120} radius={14} style={{ display: 'block' }} />
          </div>
        </>
      )}
      {err && (
        <div style={{
          marginTop: 16, padding: '12px 16px', borderRadius: 10,
          background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
          color: palette.error, fontSize: 14,
        }}>{err}</div>
      )}
      {lesson && (
        <>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', margin: '14px 0 20px' }}>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: '-0.025em', flex: 1, minWidth: 240 }}>
              {lesson.title}
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {flash && (
                <span style={{ fontSize: 13, color: flash.startsWith('Error') ? palette.error : '#10b981', fontWeight: 600 }}>
                  {flash}
                </span>
              )}
              {lesson.completed ? (
                <button onClick={unmarkComplete} disabled={marking}
                  style={{ ...btnSecondary(palette), display: 'inline-flex', alignItems: 'center', gap: 6,
                    background: `${palette.accent}15`, border: `1px solid ${palette.accent}40`, color: palette.accent }}>
                  <CheckCircle2 size={16} />
                  Completada
                </button>
              ) : (
                <button onClick={markComplete} disabled={marking}
                  style={{
                    ...btnPrimary(palette), display: 'inline-flex', alignItems: 'center', gap: 6,
                    background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
                    boxShadow: `0 4px 14px ${palette.accent}44`, color: '#fff',
                  }}>
                  <Circle size={16} /> {marking ? 'Marcando…' : 'Marcar como visto'}
                </button>
              )}
            </div>
          </div>

          {lesson.video_url ? (
            <div style={{
              aspectRatio: '16 / 9', background: '#000', borderRadius: 14,
              overflow: 'hidden', marginBottom: 24,
              border: `1px solid ${palette.border}`,
            }}>
              <LessonVideo url={lesson.video_url} />
            </div>
          ) : (
            <div style={{ marginBottom: 24 }}>
              <EmptyTile palette={palette} icon="🎥"
                title="Vídeo aún no disponible"
                description="El equipo está preparando el contenido. Vuelve pronto." />
            </div>
          )}
          {lesson.description && (
            <div style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 14, padding: 24, color: palette.text,
              lineHeight: 1.7, fontSize: 15, whiteSpace: 'pre-wrap',
            }}>{lesson.description}</div>
          )}
        </>
      )}
    </div>
  )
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
