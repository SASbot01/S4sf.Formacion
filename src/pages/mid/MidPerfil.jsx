// /mid/<slug>/perfil[/<userId>]
//
// Perfil del miembro del Infoproducto. Sin userId, muestra el mío con todo
// editable (foto + bio + nombre). Con userId, muestra el del otro miembro
// en modo read-only.
//
// El perfil incluye:
//   - Avatar + bio + ranking (puntos, posición)
//   - Stats: cursos suscritos, lecciones completadas, posts
//   - Lista de cursos suscritos con progreso (solo en mi perfil)
//   - Posts recientes del user

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useOutletContext, useParams } from 'react-router-dom'
import { Edit2, Camera, Trophy, BookOpen, CheckCircle2, MessageSquare, Save } from 'lucide-react'
import { loadSession, midFetch, saveSession } from './midSession'
import { inputStyle, btnPrimary, btnSecondary, Skeleton, SkeletonStyles, CardHoverStyles } from './midUI'

export default function MidPerfil() {
  const { clientSlug, userId } = useParams()
  const { palette, session, setSession } = useOutletContext()
  const [data, setData] = useState(null)
  const [subs, setSubs] = useState([])
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  // Edición inline (solo mi perfil)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: '', bio: '', avatar_url: '' })
  const [saving, setSaving] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)

  const targetId = userId || session?.user?.id

  const load = useCallback(async () => {
    if (!session || !targetId) return
    setLoading(true); setErr('')
    try {
      const profPath = `/api/mid/profile?tenantSlug=${clientSlug}${userId ? `&userId=${userId}` : ''}`
      const [profRes, subsRes, postsRes] = await Promise.all([
        midFetch(clientSlug, profPath),
        // Subs sólo en mi perfil — la API no expone subs de otros users.
        userId ? Promise.resolve({ ok: true, json: async () => ({ subscriptions: [] }) }) :
          midFetch(clientSlug, `/api/mid/subscriptions?tenantSlug=${clientSlug}`),
        midFetch(clientSlug, `/api/mid/posts?tenantSlug=${clientSlug}&userId=${targetId}&limit=20`),
      ])
      const profJson = await profRes.json()
      if (!profRes.ok) throw new Error(profJson?.error || 'Error perfil')
      setData(profJson)
      const subsJson = await subsRes.json()
      setSubs(subsJson?.subscriptions || [])
      const postsJson = await postsRes.json()
      setPosts(postsJson?.posts || [])
      // Rellena el form si voy a editar
      if (profJson.isSelf) {
        setForm({
          name: profJson.profile?.name || '',
          bio: profJson.profile?.bio || '',
          avatar_url: profJson.profile?.avatar_url || '',
        })
      }
    } catch (e) {
      setErr(e?.message || 'Error')
    } finally {
      setLoading(false)
    }
  }, [clientSlug, session, targetId, userId])

  useEffect(() => { load() }, [load])

  if (!session) return <Navigate to={`/mid/${clientSlug}/login`} replace />

  const isSelf = !!data?.isSelf
  const profile = data?.profile
  const stats = data?.stats || {}

  const onPickAvatar = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); setSaveErr('')
    try {
      const sess = loadSession(clientSlug)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('tenantSlug', clientSlug)
      fd.append('kind', 'avatar')
      const r = await fetch('/api/mid/upload', {
        method: 'POST', body: fd,
        headers: { Authorization: `Bearer ${sess?.token}` },
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error subiendo')
      setForm(f => ({ ...f, avatar_url: j.url }))
    } catch (e) {
      setSaveErr(e?.message || 'Error subiendo')
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    if (saving) return
    setSaving(true); setSaveErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/profile', {
        method: 'PUT',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          name: form.name,
          bio: form.bio,
          avatar_url: form.avatar_url,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error guardando')
      // Reflejamos los cambios en la sesión local (header del shell lee el name).
      const sess = loadSession(clientSlug)
      if (sess) {
        const updated = { ...sess, user: { ...sess.user, ...j.profile } }
        saveSession(clientSlug, updated)
        setSession?.(updated)
      }
      setEditing(false)
      load()
    } catch (e) {
      setSaveErr(e?.message || 'Error guardando')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div style={{ maxWidth: 980, margin: '0 auto', padding: '8px 0 40px' }}>
        <SkeletonStyles />
        <section style={{
          background: palette.surface, border: `1px solid ${palette.border}`,
          borderRadius: 16, padding: 28, display: 'flex', gap: 24, flexWrap: 'wrap',
        }}>
          <Skeleton palette={palette} width={112} height={112} radius={56} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <Skeleton palette={palette} width="40%" height={28} style={{ marginBottom: 12 }} />
            <Skeleton palette={palette} width="90%" height={14} style={{ marginBottom: 6 }} />
            <Skeleton palette={palette} width="75%" height={14} />
          </div>
        </section>
        <section style={{
          marginTop: 18, display: 'grid', gap: 12,
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
        }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 14, padding: '16px 18px',
            }}>
              <Skeleton palette={palette} width="55%" height={12} style={{ marginBottom: 8 }} />
              <Skeleton palette={palette} width="35%" height={28} />
            </div>
          ))}
        </section>
      </div>
    )
  }
  if (err || !profile) {
    return (
      <div style={{
        padding: 24, borderRadius: 10, color: palette.error,
        background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
      }}>{err || 'No se pudo cargar el perfil.'}</div>
    )
  }

  return (
    <div style={{ maxWidth: 980, margin: '0 auto', padding: '8px 0 40px' }}>
      <CardHoverStyles />
      {/* ── Header card: avatar + name + bio + edit ─────────────────────── */}
      <section style={{
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 16, padding: 28, display: 'flex', gap: 24,
        flexWrap: 'wrap', alignItems: 'flex-start',
      }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <BigAvatar palette={palette} url={editing ? form.avatar_url : profile.avatar_url} name={profile.name || profile.email} />
          {editing && (
            <>
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Cambiar foto"
                style={{
                  position: 'absolute', bottom: 4, right: 4,
                  width: 36, height: 36, borderRadius: '50%',
                  background: palette.accent, color: palette.bg,
                  border: `2px solid ${palette.surface}`, cursor: 'pointer',
                  display: 'grid', placeItems: 'center',
                }}>
                {uploading ? '…' : <Camera size={16} />}
              </button>
              <input
                ref={fileInputRef} type="file" accept="image/*"
                onChange={onPickAvatar} hidden
              />
            </>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 240 }}>
          {editing ? (
            <>
              <label style={{ fontSize: 11, color: palette.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 6, display: 'block' }}>
                Nombre
              </label>
              <input
                value={form.name} maxLength={80}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="Tu nombre"
                style={{ ...inputStyle(palette), fontSize: 17, fontWeight: 600, marginBottom: 12 }}
              />
              <label style={{ fontSize: 11, color: palette.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600, marginBottom: 6, display: 'block' }}>
                Bio
              </label>
              <textarea
                value={form.bio} maxLength={600}
                onChange={e => setForm(f => ({ ...f, bio: e.target.value }))}
                placeholder="Cuéntale a la comunidad quién eres."
                rows={4}
                style={{ ...inputStyle(palette), resize: 'vertical', minHeight: 90, fontFamily: 'inherit', marginBottom: 12 }}
              />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button onClick={() => { setEditing(false); setSaveErr('') }} disabled={saving} style={btnSecondary(palette)}>
                  Cancelar
                </button>
                <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
                  <Save size={14} /> {saving ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
              {saveErr && (
                <div style={{ marginTop: 8, color: palette.error, fontSize: 13 }}>{saveErr}</div>
              )}
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
                <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
                  {profile.name || profile.email}
                </h1>
                {profile.role === 'admin' && (
                  <span style={{
                    background: palette.accent, color: palette.bg,
                    padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 700,
                    letterSpacing: '0.06em',
                  }}>ADMIN</span>
                )}
              </div>
              <p style={{
                margin: 0, fontSize: 14.5, lineHeight: 1.6, color: palette.textDim,
                whiteSpace: 'pre-wrap',
              }}>
                {profile.bio || (isSelf ? 'Aún no has escrito tu bio. Edita tu perfil para añadirla.' : 'Este miembro no ha añadido bio.')}
              </p>
              {isSelf && (
                <button onClick={() => setEditing(true)} style={{
                  ...btnSecondary(palette), marginTop: 14,
                }}>
                  <Edit2 size={13} /> Editar perfil
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* ── Stats row ──────────────────────────────────────────────────── */}
      <section style={{
        marginTop: 18, display: 'grid', gap: 12,
        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
      }}>
        <StatCard palette={palette} icon={<Trophy size={18} />}
          label="Puntos" value={profile.points || 0}
          subtitle={`Puesto #${stats.rank || '—'}`} />
        <StatCard palette={palette} icon={<BookOpen size={18} />}
          label="Cursos" value={stats.subscriptionsCount || 0}
          subtitle="suscripciones" />
        <StatCard palette={palette} icon={<CheckCircle2 size={18} />}
          label="Lecciones" value={stats.completedLessonsCount || 0}
          subtitle="completadas" />
        <StatCard palette={palette} icon={<MessageSquare size={18} />}
          label="Posts" value={stats.postsCount || 0}
          subtitle="publicados" />
      </section>

      {/* ── Gráfica de actividad ───────────────────────────────────────── */}
      <section style={{ marginTop: 18 }}>
        <ActivityChart palette={palette} points={profile.points || 0} stats={stats} />
      </section>

      {/* ── Mis cursos (solo en mi perfil) ─────────────────────────────── */}
      {isSelf && (
        <section style={{ marginTop: 28 }}>
          <SectionHeader palette={palette} title="Mis cursos" />
          {subs.length === 0 ? (
            <EmptyCard palette={palette}>
              Aún no estás inscrito a ningún curso.{' '}
              <Link to={`/mid/${clientSlug}/formacion`} style={{ color: palette.accent, fontWeight: 600 }}>
                Explorar formación →
              </Link>
            </EmptyCard>
          ) : (
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              {subs.map(s => <CourseCard key={s.id} sub={s} palette={palette} clientSlug={clientSlug} />)}
            </div>
          )}
        </section>
      )}

      {/* ── Posts recientes ────────────────────────────────────────────── */}
      <section style={{ marginTop: 28 }}>
        <SectionHeader palette={palette} title={isSelf ? 'Mis publicaciones' : `Publicaciones de ${profile.name || profile.email}`} />
        {posts.length === 0 ? (
          <EmptyCard palette={palette}>
            {isSelf
              ? <>Aún no has publicado nada. <Link to={`/mid/${clientSlug}`} style={{ color: palette.accent, fontWeight: 600 }}>Postea desde Community →</Link></>
              : 'Sin publicaciones todavía.'}
          </EmptyCard>
        ) : (
          posts.map(p => <PostPreview key={p.id} post={p} palette={palette} />)
        )}
      </section>
    </div>
  )
}

// ─── helpers visuales ───────────────────────────────────────────────────

function BigAvatar({ url, name, palette }) {
  if (url) {
    return (
      <img src={url} alt={name || 'avatar'} style={{
        width: 112, height: 112, borderRadius: '50%', objectFit: 'cover',
        border: `2px solid ${palette.border}`,
      }} />
    )
  }
  const initial = (name || '?').toString().trim().charAt(0).toUpperCase() || '?'
  return (
    <div style={{
      width: 112, height: 112, borderRadius: '50%',
      background: palette.accent, color: palette.bg,
      display: 'grid', placeItems: 'center',
      fontSize: 48, fontWeight: 800,
      border: `2px solid ${palette.border}`,
    }}>{initial}</div>
  )
}

function StatCard({ palette, icon, label, value, subtitle }) {
  return (
    <div className="mid-card-hover" style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 14, padding: '16px 18px',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        color: palette.textDim, fontSize: 12, fontWeight: 600,
        textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {icon} {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, letterSpacing: '-0.02em' }}>{value}</div>
      <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 2 }}>{subtitle}</div>
    </div>
  )
}

function SectionHeader({ palette, title }) {
  return (
    <h2 style={{
      fontSize: 18, fontWeight: 700, margin: '0 0 14px',
      letterSpacing: '-0.015em', color: palette.text,
    }}>{title}</h2>
  )
}

function CourseCard({ sub, palette, clientSlug }) {
  const route = sub.route || {}
  return (
    <Link to={`/mid/${clientSlug}/formacion`} style={{
      display: 'block', textDecoration: 'none', color: palette.text,
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 14, overflow: 'hidden',
    }}>
      <div style={{
        aspectRatio: '16 / 9',
        background: route.image_url
          ? `url(${route.image_url}) center/cover`
          : `linear-gradient(135deg, ${palette.accent}, ${palette.accent}99)`,
      }} />
      <div style={{ padding: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>
          {route.name || 'Curso'}
        </div>
        <ProgressBar palette={palette} pct={sub.progressPct} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: palette.textMuted, marginTop: 6 }}>
          <span>{sub.completedLessons}/{sub.totalLessons} lecciones</span>
          <span>{sub.progressPct}%</span>
        </div>
      </div>
    </Link>
  )
}

function ProgressBar({ palette, pct }) {
  return (
    <div style={{
      height: 6, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden',
    }}>
      <div style={{
        width: `${Math.min(100, Math.max(0, pct))}%`, height: '100%',
        background: palette.accent, transition: 'width .25s',
      }} />
    </div>
  )
}

function EmptyCard({ palette, children }) {
  return (
    <div style={{
      padding: '20px 18px', background: palette.surface,
      border: `1px dashed ${palette.border}`, borderRadius: 12,
      color: palette.textMuted, fontSize: 14,
    }}>{children}</div>
  )
}

// Gráfica de actividad: donut con desglose de puntos (posts ×5 + lecciones ×2)
// + barras horizontales con cursos / lecciones / posts en valor absoluto.
function ActivityChart({ palette, points, stats }) {
  const posts = stats.postsCount || 0
  const lessons = stats.completedLessonsCount || 0
  const courses = stats.subscriptionsCount || 0
  const postsPts = posts * 5
  const lessonsPts = lessons * 2
  const knownPts = postsPts + lessonsPts
  const otherPts = Math.max(0, (points || 0) - knownPts)
  const totalPts = Math.max(1, knownPts + otherPts)

  const segments = [
    { label: 'Posts', value: postsPts, color: palette.accent },
    { label: 'Lecciones', value: lessonsPts, color: palette.accent2 },
    ...(otherPts > 0 ? [{ label: 'Otros', value: otherPts, color: palette.textMuted }] : []),
  ].filter(s => s.value > 0)

  const maxBar = Math.max(courses, lessons, posts, 1)
  const bars = [
    { label: 'Cursos', value: courses, color: palette.accent },
    { label: 'Lecciones', value: lessons, color: palette.accent2 },
    { label: 'Posts', value: posts, color: palette.accent },
  ]

  return (
    <div className="mid-activity-chart" style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 16, padding: 20,
      display: 'grid', gap: 24,
      gridTemplateColumns: 'minmax(0, 240px) 1fr',
      alignItems: 'center',
    }}>
      <style>{`
        @media (max-width: 640px) {
          .mid-activity-chart { grid-template-columns: 1fr !important; }
        }
      `}</style>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <Donut segments={segments} total={totalPts} center={(points || 0).toString()} centerLabel="puntos" palette={palette} />
        {segments.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {segments.map(s => (
              <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: palette.textDim }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />
                <span>{s.label}: <strong style={{ color: palette.text }}>{s.value}</strong></span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ fontSize: 11, color: palette.textDim, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>
          Actividad
        </div>
        {bars.map(b => (
          <div key={b.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ color: palette.textDim }}>{b.label}</span>
              <span style={{ color: palette.text, fontWeight: 700 }}>{b.value}</span>
            </div>
            <div style={{ height: 10, background: palette.surfaceHi, borderRadius: 99, overflow: 'hidden' }}>
              <div style={{
                width: `${Math.max(2, (b.value / maxBar) * 100)}%`, height: '100%',
                background: `linear-gradient(90deg, ${b.color}, ${palette.accent2 || palette.accent})`,
                transition: 'width .4s ease',
                boxShadow: `0 0 12px ${b.color}66`,
              }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Donut({ segments, total, center, centerLabel, palette }) {
  const size = 160
  const strokeW = 18
  const r = (size - strokeW) / 2
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block' }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={palette.surfaceHi} strokeWidth={strokeW} />
      {segments.map((s, i) => {
        const len = (s.value / total) * c
        const dasharray = `${len} ${c - len}`
        const dashoffset = -offset
        offset += len
        return (
          <circle key={i} cx={size/2} cy={size/2} r={r} fill="none"
            stroke={s.color} strokeWidth={strokeW}
            strokeDasharray={dasharray} strokeDashoffset={dashoffset}
            transform={`rotate(-90 ${size/2} ${size/2})`}
            style={{ transition: 'stroke-dasharray .3s' }} />
        )
      })}
      <text x={size/2} y={size/2 - 2} textAnchor="middle" dominantBaseline="middle"
        style={{ fontSize: 30, fontWeight: 800, fill: palette.text, letterSpacing: '-0.02em' }}>
        {center}
      </text>
      <text x={size/2} y={size/2 + 22} textAnchor="middle" dominantBaseline="middle"
        style={{ fontSize: 11, fontWeight: 600, fill: palette.textDim, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
        {centerLabel}
      </text>
    </svg>
  )
}

function PostPreview({ post, palette }) {
  const date = post.created_at ? new Date(post.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''
  return (
    <article style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 12, padding: '14px 18px', marginBottom: 10,
    }}>
      <div style={{ fontSize: 12, color: palette.textMuted, marginBottom: 6 }}>{date}</div>
      {post.title && <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>{post.title}</h3>}
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: palette.text, whiteSpace: 'pre-wrap' }}>
        {post.body}
      </p>
      {Array.isArray(post.images) && post.images.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          {post.images.slice(0, 3).map((img, i) => (
            <img key={i} src={img.url} alt="" style={{
              width: 120, height: 90, objectFit: 'cover', borderRadius: 8,
              border: `1px solid ${palette.border}`,
            }} />
          ))}
        </div>
      )}
    </article>
  )
}
