// Home Skool-style — Community tab.
//
// Cover + stats + feed con posts de comunidad + composer real (texto +
// imágenes). Mezcla en el mismo feed los anuncios del admin (anuncios
// oficiales) con los posts de miembros, ordenados por fecha desc.
//
// Composer:
//   - Cualquier miembro logueado puede postear (+5 puntos)
//   - Acepta texto (max 5000) + imágenes (max 10) via /api/mid/upload?kind=post
//   - Pintura el avatar del user a la izquierda como Skool/Twitter

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { Image as ImageIcon, X, Trash2, Send, Camera, Move } from 'lucide-react'
import { loadSession, midFetch } from './midSession'
import { btnPrimary, btnSecondary, CardHoverStyles, FadeInStyles, EmptyTile, Skeleton, SkeletonStyles } from './midUI'

// ─── Helpers visuales locales (derivados, no requieren keys nuevas) ─────
// Detecta si el fondo del tenant es oscuro para modular la profundidad de las
// sombras (más presencia en dark, más sutil en light). No toca data ni lógica.
function isDark(palette) {
  const hex = (palette?.bg || '').replace('#', '')
  if (hex.length !== 6) return true
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5
}

// Sombra suave en capas para cards/paneles. Tasteful, no flashy.
function softShadow(palette) {
  return isDark(palette)
    ? '0 1px 2px rgba(0,0,0,0.30), 0 8px 24px rgba(0,0,0,0.34)'
    : '0 1px 2px rgba(16,16,24,0.05), 0 8px 22px rgba(16,16,24,0.07)'
}

// Uppercase eyebrow para títulos de sección del sidebar.
function sectionLabelStyle(palette) {
  return {
    fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
    letterSpacing: '0.08em', color: palette.textMuted, marginBottom: 14,
    display: 'flex', alignItems: 'center', gap: 8,
  }
}

export default function MidHome() {
  const { clientSlug } = useParams()
  const { palette, config, session, tenantName, theme, refreshConfig } = useOutletContext()
  const [anns, setAnns] = useState([])
  const [posts, setPosts] = useState([])
  const [users, setUsers] = useState([])
  const [subs, setSubs] = useState([])
  const [loading, setLoading] = useState(true)

  const hero = config?.config || {}
  const heroTitle = hero.hero_title || `Tablón de ${tenantName}`
  const heroSubtitle = hero.hero_subtitle || 'Tablón de la comunidad — comparte ideas, anuncios y novedades.'
  const coverUrl = hero.cover_url || config?.client?.cover_url
  // Posición vertical del crop del banner (0–100). Default 50 (center).
  // Persiste en infoproducto_config.cover_position. Editable inline por admin.
  const coverPosition = typeof hero.cover_position === 'number' ? hero.cover_position : 50
  const isAdmin = session?.user?.role === 'admin'

  const reload = useCallback(() => {
    setLoading(true)
    const token = session?.token
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}
    Promise.all([
      fetch(`/api/mid/announcements?tenantSlug=${clientSlug}`, { headers: authHeaders }).then(r => r.ok ? r.json() : { announcements: [] }).catch(() => ({ announcements: [] })),
      session ? fetch(`/api/mid/posts?tenantSlug=${clientSlug}`, { headers: authHeaders }).then(r => r.ok ? r.json() : { posts: [] }).catch(() => ({ posts: [] })) : Promise.resolve({ posts: [] }),
      session ? fetch(`/api/mid/users?tenantSlug=${clientSlug}`, { headers: authHeaders }).then(r => r.ok ? r.json() : { users: [] }).catch(() => ({ users: [] })) : Promise.resolve({ users: [] }),
      // Subs: para saber si puede postear en el tablón (necesita ≥1).
      session ? fetch(`/api/mid/subscriptions?tenantSlug=${clientSlug}`, { headers: authHeaders }).then(r => r.ok ? r.json() : { subscriptions: [] }).catch(() => ({ subscriptions: [] })) : Promise.resolve({ subscriptions: [] }),
    ]).then(([a, p, u, s]) => {
      setAnns(a?.announcements || [])
      setPosts(p?.posts || [])
      setUsers(u?.users || [])
      setSubs(s?.subscriptions || [])
      setLoading(false)
    })
  }, [clientSlug, session])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  // Feed unificado: anuncios + posts ordenados por created_at desc.
  const feed = useMemo(() => {
    const items = [
      ...anns.map(a => ({ kind: 'announcement', id: 'a-' + a.id, created_at: a.created_at, data: a })),
      ...posts.map(p => ({ kind: 'post', id: 'p-' + p.id, created_at: p.created_at, data: p })),
    ]
    items.sort((x, y) => new Date(y.created_at) - new Date(x.created_at))
    return items
  }, [anns, posts])

  // Public (no session)
  if (!session) return <PublicHero clientSlug={clientSlug} palette={palette} theme={theme} heroTitle={heroTitle} heroSubtitle={heroSubtitle} coverUrl={coverUrl} coverPosition={coverPosition} />

  const memberCount = users.length
  const onlineCount = users.filter(u => u.online).length || 0
  // Member sin subs → solo lectura del tablón (no composer, no ack-error
  // tras pulsar publicar). Admin siempre puede.
  const canPost = isAdmin || (subs && subs.length > 0)

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '8px 0 56px' }}>
      <CardHoverStyles />
      <Cover palette={palette} title={heroTitle} subtitle={heroSubtitle} coverUrl={coverUrl}
        coverPosition={coverPosition}
        memberCount={memberCount} onlineCount={onlineCount} postCount={posts.length}
        isAdmin={isAdmin} clientSlug={clientSlug} session={session} onCoverChanged={refreshConfig} />

      <div className="mid-skool-grid" style={{
        display: 'grid', gap: 32, gridTemplateColumns: 'minmax(0,1fr) 308px',
        marginTop: 28, alignItems: 'start',
      }}>
        <div>
          {canPost
            ? <Composer palette={palette} clientSlug={clientSlug} session={session} onPosted={reload} />
            : <SubscribeToPostCard palette={palette} clientSlug={clientSlug} />}

          {loading ? (
            <>{Array.from({ length: 3 }).map((_, i) => <SkeletonPost key={i} palette={palette} />)}</>
          ) : feed.length === 0 ? (
            <div className="mid-fade-in">
              <FadeInStyles />
              <EmptyTile
                palette={palette}
                icon="💬"
                title="Aún no hay publicaciones"
                description="Comparte la primera idea o pregunta con la comunidad y empieza la conversación."
              />
            </div>
          ) : (
            <>
              <FadeInStyles />
              {feed.map((item, i) => (
                <div key={item.id} className="mid-fade-in" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  {item.kind === 'announcement'
                    ? <AnnouncementCard a={item.data} palette={palette} tenantName={tenantName} />
                    : <PostCard post={item.data} palette={palette} clientSlug={clientSlug} sessionUserId={session.user?.id} onDeleted={reload} />}
                </div>
              ))}
            </>
          )}
        </div>

        <aside className="mid-sidebar" style={{
          display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0,
          position: 'sticky', top: 16,
        }}>
          <Sidebar palette={palette} clientSlug={clientSlug} users={users}
            memberCount={memberCount} onlineCount={onlineCount} />
        </aside>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .mid-skool-grid { grid-template-columns: 1fr !important; }
          .mid-sidebar { position: static !important; top: auto !important; }
        }
        /* Mobile FAB para volver al composer rápido. Hidden en desktop. */
        .mid-fab-composer { display: none; transition: transform .16s cubic-bezier(0.22,0.61,0.36,1), box-shadow .18s ease; }
        .mid-fab-composer:hover { transform: translateY(-2px) scale(1.04); }
        .mid-fab-composer:active { transform: scale(0.96); }
        @media (max-width: 700px) {
          .mid-fab-composer { display: inline-grid; }
        }
      `}</style>

      <button
        className="mid-fab-composer"
        onClick={() => {
          const el = document.getElementById('mid-composer-textarea')
          if (!el) return
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          setTimeout(() => el.focus(), 350)
        }}
        title="Nuevo post"
        style={{
          position: 'fixed', bottom: 22, right: 22, zIndex: 50,
          width: 56, height: 56, borderRadius: '50%',
          background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
          color: '#fff', border: 'none', cursor: 'pointer',
          placeItems: 'center',
          boxShadow: `0 8px 24px ${palette.accent}55, 0 4px 12px rgba(0,0,0,0.25)`,
        }}>
        <Send size={22} />
      </button>
    </div>
  )
}

// ─── Card que reemplaza al composer cuando no tienes suscripciones ────

function SubscribeToPostCard({ palette, clientSlug }) {
  return (
    <div style={{
      background: palette.surface,
      border: `1px dashed ${palette.border}`,
      borderRadius: 16, padding: 20, marginBottom: 20,
      display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap',
      boxShadow: softShadow(palette),
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 12,
        background: `${palette.accent}16`, color: palette.accent,
        display: 'grid', placeItems: 'center', flexShrink: 0,
        fontSize: 20, boxShadow: `inset 0 0 0 1px ${palette.accent}22`,
      }}>🔒</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14.5, color: palette.text, letterSpacing: '-0.01em' }}>
          Inscríbete para publicar
        </div>
        <div style={{ fontSize: 13.5, color: palette.textDim, marginTop: 3, lineHeight: 1.5 }}>
          Puedes leer el tablón, pero para postear y entrar a las comunidades
          necesitas estar suscrito a al menos una formación.
        </div>
      </div>
      <Link to={`/mid/${clientSlug}/formacion`} style={{
        ...btnPrimary(palette), flexShrink: 0, textDecoration: 'none',
      }}>Ver formaciones</Link>
    </div>
  )
}

// ─── Composer ───────────────────────────────────────────────────────────

function Composer({ palette, clientSlug, session, onPosted }) {
  const [body, setBody] = useState('')
  const [images, setImages] = useState([])
  const [posting, setPosting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)

  const pickImage = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); setErr('')
    try {
      const sess = loadSession(clientSlug)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('tenantSlug', clientSlug)
      fd.append('kind', 'post')
      const r = await fetch('/api/mid/upload', {
        method: 'POST', body: fd,
        headers: { Authorization: `Bearer ${sess?.token}` },
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error subiendo')
      setImages(arr => [...arr, j])
    } catch (e) {
      setErr(e?.message || 'Error subiendo')
    } finally { setUploading(false) }
  }

  const submit = async () => {
    if (!body.trim() && images.length === 0) return
    if (posting) return
    setPosting(true); setErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/posts', {
        method: 'POST',
        body: JSON.stringify({
          tenantSlug: clientSlug, body: body.trim(),
          images: images.map(i => ({ url: i.url, filename: i.filename, mime: i.mime })),
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error publicando')
      setBody(''); setImages([])
      onPosted?.()
    } catch (e) {
      setErr(e?.message || 'Error publicando')
    } finally { setPosting(false) }
  }

  const userName = session.user?.name || session.user?.email
  return (
    <div style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 16, padding: 18, marginBottom: 20,
      boxShadow: softShadow(palette),
    }}>
      <div style={{ display: 'flex', gap: 12 }}>
        <Avatar url={session.user?.avatar_url} name={userName} palette={palette} size={42} />
        <textarea
          id="mid-composer-textarea"
          value={body}
          onChange={e => setBody(e.target.value)}
          onFocus={e => { e.target.style.borderColor = palette.accent; e.target.style.boxShadow = `0 0 0 3px ${palette.accent}22` }}
          onBlur={e => { e.target.style.borderColor = palette.border; e.target.style.boxShadow = 'none' }}
          placeholder={`Hola ${(userName || '').split(' ')[0] || ''} — ¿qué quieres compartir hoy?`}
          rows={2}
          maxLength={5000}
          style={{
            flex: 1, resize: 'none', minHeight: 56,
            padding: '12px 14px', borderRadius: 10,
            background: palette.bg, color: palette.text,
            border: `1px solid ${palette.border}`,
            fontSize: 14, lineHeight: 1.5, fontFamily: 'inherit', outline: 'none',
            transition: 'border-color .15s, box-shadow .15s',
          }}
        />
      </div>

      {images.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, marginLeft: 54 }}>
          {images.map((img, i) => (
            <div key={i} style={{ position: 'relative' }}>
              <img src={img.url} alt="" style={{
                width: 88, height: 88, objectFit: 'cover', borderRadius: 8,
                border: `1px solid ${palette.border}`,
              }} />
              <button
                onClick={() => setImages(arr => arr.filter((_, idx) => idx !== i))}
                title="Quitar"
                style={{
                  position: 'absolute', top: -6, right: -6,
                  width: 22, height: 22, borderRadius: '50%',
                  background: palette.bg2, color: palette.text,
                  border: `1px solid ${palette.border}`, cursor: 'pointer',
                  display: 'grid', placeItems: 'center', padding: 0,
                }}><X size={12} /></button>
            </div>
          ))}
        </div>
      )}

      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginTop: 12, marginLeft: 54, gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button onClick={() => fileRef.current?.click()} disabled={uploading || posting}
            title="Adjuntar imagen"
            style={{
              ...btnSecondary(palette), padding: '6px 10px',
              display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5,
            }}>
            <ImageIcon size={14} /> {uploading ? 'Subiendo…' : 'Imagen'}
          </button>
          <input ref={fileRef} type="file" accept="image/*" onChange={pickImage} hidden />
          {err && <span style={{ color: palette.error, fontSize: 12 }}>{err}</span>}
        </div>
        <button onClick={submit} disabled={posting || (!body.trim() && images.length === 0)}
          style={{
            ...btnPrimary(palette), opacity: (posting || (!body.trim() && images.length === 0)) ? 0.6 : 1,
          }}>
          <Send size={13} /> {posting ? 'Publicando…' : 'Publicar'}
        </button>
      </div>
    </div>
  )
}

// ─── Cards: announcement (admin) y post (member) ──────────────────────

function AnnouncementCard({ a, palette, tenantName }) {
  const date = a.created_at ? new Date(a.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''
  return (
    <article className="mid-card-hover" style={{
      background: palette.surface, border: `1px solid ${palette.accent}30`,
      borderLeft: `3px solid ${palette.accent}`,
      borderRadius: 16, padding: 24, marginBottom: 16,
      boxShadow: softShadow(palette),
    }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <Avatar name={tenantName} palette={palette} size={38} bgOverride={palette.accent} colorOverride={palette.bg} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em' }}>
            {tenantName} <span style={{
              marginLeft: 6, background: palette.accent, color: palette.bg,
              fontSize: 9, padding: '1px 6px', borderRadius: 3,
              fontWeight: 700, letterSpacing: '0.04em', verticalAlign: 'middle',
            }}>ANUNCIO</span>
          </div>
          <div style={{ fontSize: 12, color: palette.textMuted }}>
            {a.category && <span style={{
              padding: '2px 8px', borderRadius: 999, background: palette.surfaceHi, color: palette.accent,
              fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: 8,
            }}>{a.category}</span>}
            {date}
          </div>
        </div>
      </header>
      {a.title && <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: palette.text }}>{a.title}</h3>}
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: palette.text, whiteSpace: 'pre-wrap' }}>
        {a.body}
      </p>
    </article>
  )
}

function PostCard({ post, palette, clientSlug, sessionUserId, onDeleted }) {
  const author = post.author || {}
  const date = post.created_at ? new Date(post.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : ''
  const isMine = author.id === sessionUserId
  const [busy, setBusy] = useState(false)

  const del = async () => {
    if (busy) return
    if (!confirm('¿Borrar esta publicación?')) return
    setBusy(true)
    try {
      const r = await midFetch(clientSlug, `/api/mid/posts?id=${post.id}&tenantSlug=${clientSlug}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Error')
      onDeleted?.()
    } catch (e) {
      alert(`Error: ${e.message}`)
    } finally { setBusy(false) }
  }

  return (
    <article className="mid-card-hover" style={{
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 16, padding: 24, marginBottom: 16,
      boxShadow: softShadow(palette),
    }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <Link to={`/mid/${clientSlug}/perfil/${author.id || ''}`} style={{ textDecoration: 'none' }}>
          <Avatar url={author.avatar_url} name={author.name || author.email} palette={palette} size={38} />
        </Link>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Link to={`/mid/${clientSlug}/perfil/${author.id || ''}`} style={{
            color: palette.text, textDecoration: 'none', fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em',
          }}>
            {author.name || author.email || 'Miembro'}
          </Link>
          {author.role === 'admin' && (
            <span style={{
              marginLeft: 6, background: palette.accent, color: palette.bg,
              fontSize: 9, padding: '1px 6px', borderRadius: 3,
              fontWeight: 700, letterSpacing: '0.04em',
            }}>ADMIN</span>
          )}
          <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 3, display: 'flex', alignItems: 'center', gap: 8 }}>
            {typeof author.points === 'number' && (
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 4,
                padding: '1px 8px', borderRadius: 999,
                background: `${palette.accent}14`, color: palette.accent,
                fontWeight: 700, fontSize: 11,
              }}>🏆 {author.points} pts</span>
            )}
            <span>{date}</span>
          </div>
        </div>
        {isMine && (
          <button onClick={del} disabled={busy}
            title="Borrar"
            style={{
              background: 'transparent', border: 'none', cursor: 'pointer',
              color: palette.textMuted, padding: 4,
            }}><Trash2 size={14} /></button>
        )}
      </header>
      {post.title && <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: palette.text }}>{post.title}</h3>}
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: palette.text, whiteSpace: 'pre-wrap' }}>
        {post.body}
      </p>
      {Array.isArray(post.images) && post.images.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
          {post.images.map((img, i) => (
            <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
              <img src={img.url} alt="" style={{
                maxWidth: 280, maxHeight: 220, borderRadius: 12,
                border: `1px solid ${palette.border}`, display: 'block',
                boxShadow: softShadow(palette),
              }} />
            </a>
          ))}
        </div>
      )}
    </article>
  )
}

// ─── Cover & sidebar ───────────────────────────────────────────────────

function PublicHero({ clientSlug, palette, theme, heroTitle, heroSubtitle, coverUrl, coverPosition = 50 }) {
  return (
    <div>
      <section style={{
        position: 'relative', marginTop: 8, marginBottom: 28, borderRadius: 20, overflow: 'hidden',
        minHeight: 340,
        background: coverUrl
          ? `linear-gradient(180deg, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.32) 50%, rgba(0,0,0,0.68) 100%), url(${coverUrl}) center ${coverPosition}%/cover no-repeat`
          : `radial-gradient(120% 140% at 0% 0%, ${palette.accent}55 0%, transparent 55%), linear-gradient(135deg, ${palette.accent}48 0%, ${(palette.accent2 || palette.accent)}22 100%)`,
        boxShadow: softShadow(palette),
        display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
        padding: 44,
      }}>
        <div style={{ maxWidth: 700, color: coverUrl ? '#fff' : palette.text }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '6px 13px', borderRadius: 999,
            background: 'rgba(0,0,0,0.38)', color: '#fff',
            border: '1px solid rgba(255,255,255,0.16)',
            fontSize: 12, marginBottom: 18, fontWeight: 600, letterSpacing: '0.01em',
            backdropFilter: 'blur(8px)',
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: palette.accent, boxShadow: `0 0 8px ${palette.accent}` }} />
            Tablón privado
          </div>
          <h1 style={{
            fontSize: 'clamp(2.3rem, 4.5vw, 3.3rem)',
            letterSpacing: '-0.035em', margin: '0 0 16px',
            fontWeight: 800, lineHeight: 1.04, textShadow: coverUrl ? '0 2px 12px rgba(0,0,0,0.35)' : 'none',
          }}>{heroTitle}</h1>
          <p style={{
            fontSize: 17.5, opacity: 0.94, maxWidth: 580,
            lineHeight: 1.55, margin: '0 0 28px', letterSpacing: '-0.01em',
            textShadow: coverUrl ? '0 1px 6px rgba(0,0,0,0.3)' : 'none',
          }}>{heroSubtitle}</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link to={`/mid/${clientSlug}/login`} style={{
              background: palette.accent,
              backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0) 48%, rgba(0,0,0,0.08))',
              color: theme === 'light' ? '#FFFFFF' : palette.bg,
              padding: '14px 28px', borderRadius: 12, fontWeight: 650,
              textDecoration: 'none', fontSize: 15, letterSpacing: '-0.01em',
              boxShadow: `0 1px 2px rgba(0,0,0,0.18), 0 10px 26px ${palette.accent}48`,
            }}>Acceder a la comunidad</Link>
          </div>
        </div>
      </section>
    </div>
  )
}

function Cover({ palette, title, subtitle, coverUrl, coverPosition = 50, memberCount, onlineCount, postCount, isAdmin, clientSlug, session, onCoverChanged }) {
  const fileRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  // Reframe inline: slider 0-100. localPos cambia en vivo; al soltar persiste.
  const [reframing, setReframing] = useState(false)
  const [localPos, setLocalPos] = useState(coverPosition)
  const [savingPos, setSavingPos] = useState(false)
  useEffect(() => { setLocalPos(coverPosition) }, [coverPosition])

  const commitPos = async (value) => {
    setSavingPos(true)
    try {
      await midFetch(clientSlug, '/api/mid/config', {
        method: 'PUT',
        body: JSON.stringify({ tenantSlug: clientSlug, cover_position: value }),
      })
      onCoverChanged?.()
    } catch (ex) {
      setErr(ex?.message || 'Error guardando posición')
    } finally { setSavingPos(false) }
  }

  const onPickCover = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); setErr('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('tenantSlug', clientSlug)
      fd.append('kind', 'cover')
      const upRes = await fetch('/api/mid/upload', {
        method: 'POST', body: fd,
        headers: { Authorization: `Bearer ${session?.token}` },
      })
      const upJson = await upRes.json()
      if (!upRes.ok) throw new Error(upJson?.error || 'Error subiendo')
      const cfgRes = await midFetch(clientSlug, '/api/mid/config', {
        method: 'PUT',
        body: JSON.stringify({ tenantSlug: clientSlug, cover_url: upJson.url }),
      })
      const cfgJson = await cfgRes.json()
      if (!cfgRes.ok) throw new Error(cfgJson?.error || 'Error guardando portada')
      onCoverChanged?.()
    } catch (ex) {
      setErr(ex?.message || 'Error')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="mid-cover" style={{
      position: 'relative', borderRadius: 20, overflow: 'hidden',
      minHeight: 248, marginTop: 8,
      background: coverUrl
        ? `linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.28) 52%, rgba(0,0,0,0.66) 100%), url(${coverUrl}) center ${localPos}%/cover no-repeat`
        : `radial-gradient(110% 130% at 100% 0%, ${(palette.accent2 || palette.accent)} 0%, transparent 60%), linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
      boxShadow: softShadow(palette),
      display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
      padding: 32,
      color: '#fff',
    }}>
      <style>{`
        @media (max-width: 600px) {
          .mid-cover { min-height: 160px !important; padding: 16px !important; border-radius: 14px !important; }
          .mid-cover h1 { font-size: 22px !important; }
          .mid-cover p { font-size: 13px !important; margin: 6px 0 10px !important; }
        }
      `}</style>
      {isAdmin && (
        <>
          <div style={{
            position: 'absolute', top: 14, right: 14, zIndex: 2,
            display: 'flex', gap: 8,
          }}>
            {coverUrl && (
              <button onClick={() => setReframing(r => !r)}
                title={reframing ? 'Cerrar recorte' : 'Recortar (mover encuadre)'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '7px 12px', borderRadius: 999, cursor: 'pointer',
                  background: reframing ? `${palette.accent}` : 'rgba(0,0,0,0.55)',
                  color: '#fff',
                  border: `1px solid ${reframing ? palette.accent : 'rgba(255,255,255,0.25)'}`,
                  fontSize: 12, fontWeight: 600, backdropFilter: 'blur(8px)',
                }}>
                <Move size={14} /> {reframing ? 'Cerrar' : 'Recortar'}
              </button>
            )}
            <button onClick={() => fileRef.current?.click()} disabled={uploading}
              title="Cambiar portada" style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '7px 12px', borderRadius: 999, cursor: uploading ? 'wait' : 'pointer',
                background: 'rgba(0,0,0,0.55)', color: '#fff',
                border: '1px solid rgba(255,255,255,0.25)', fontSize: 12, fontWeight: 600,
                backdropFilter: 'blur(8px)',
              }}>
              <Camera size={14} /> {uploading ? 'Subiendo…' : 'Cambiar portada'}
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={onPickCover} hidden />

          {reframing && (
            <div style={{
              position: 'absolute', top: 56, right: 14, zIndex: 3,
              background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255,255,255,0.2)', borderRadius: 12,
              padding: '12px 14px', minWidth: 220,
              display: 'flex', flexDirection: 'column', gap: 8,
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#fff', fontSize: 12 }}>
                <span style={{ opacity: 0.85, fontWeight: 600 }}>Posición vertical</span>
                <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{localPos}%</span>
              </div>
              <input type="range" min="0" max="100" step="1" value={localPos}
                onChange={e => setLocalPos(Number(e.target.value))}
                onMouseUp={e => commitPos(Number(e.target.value))}
                onTouchEnd={e => commitPos(Number(e.target.value))}
                style={{ width: '100%', accentColor: palette.accent, cursor: 'pointer' }}
                disabled={savingPos}
              />
              <div style={{ color: '#fff', fontSize: 11, opacity: 0.7, lineHeight: 1.4 }}>
                Arrastra para mover el encuadre. 0 = top, 100 = bottom.
              </div>
            </div>
          )}

          {err && (
            <div style={{
              position: 'absolute', top: reframing ? 200 : 56, right: 14, zIndex: 2,
              maxWidth: 280, padding: '6px 10px', borderRadius: 8,
              background: 'rgba(220,38,38,0.85)', color: '#fff', fontSize: 12,
            }}>{err}</div>
          )}
        </>
      )}
      <h1 style={{
        margin: 0, fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)',
        fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.08,
        textShadow: '0 2px 12px rgba(0,0,0,0.35)',
      }}>{title}</h1>
      <p style={{
        margin: '10px 0 18px', fontSize: 15.5, opacity: 0.94, maxWidth: 600,
        lineHeight: 1.5,
        textShadow: '0 1px 6px rgba(0,0,0,0.3)',
      }}>{subtitle}</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 13, fontWeight: 600 }}>
        <Stat label="miembros" value={memberCount} />
        <Stat label="online" value={onlineCount} dotColor="#10b981" />
        <Stat label="publicaciones" value={postCount} />
      </div>
    </div>
  )
}

function Stat({ label, value, dotColor }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 7, color: '#fff',
      padding: '6px 13px', borderRadius: 999,
      background: 'rgba(0,0,0,0.30)', border: '1px solid rgba(255,255,255,0.14)',
      backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
    }}>
      {dotColor && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, boxShadow: `0 0 7px ${dotColor}` }} />}
      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      <span style={{ opacity: 0.82, fontWeight: 500 }}>{label}</span>
    </div>
  )
}

function SkeletonPost({ palette }) {
  return (
    <div style={{
      background: palette.surface, border: `1px solid ${palette.borderSoft || palette.border}`,
      borderRadius: 16, padding: 24, marginBottom: 16, height: 156,
      boxShadow: softShadow(palette),
    }}>
      <SkeletonStyles />
      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <Skeleton palette={palette} width={38} height={38} radius="50%" />
        <div style={{ flex: 1 }}>
          <Skeleton palette={palette} width="40%" height={12} style={{ marginBottom: 7 }} />
          <Skeleton palette={palette} width="25%" height={10} />
        </div>
      </div>
      <Skeleton palette={palette} width="70%" height={14} style={{ marginBottom: 11 }} />
      <Skeleton palette={palette} width="95%" height={12} style={{ marginBottom: 6 }} />
      <Skeleton palette={palette} width="88%" height={12} />
    </div>
  )
}

function Sidebar({ palette, clientSlug, users, memberCount, onlineCount }) {
  // Ranking lateral: top 5 por puntos. users no trae points por ahora — pedimos
  // /users sin orden y ordenamos local. Si /users no devuelve points, simplemente
  // mostramos los más recientes.
  const topRanked = useMemo(() => {
    const withPts = (users || []).filter(u => typeof u.points === 'number')
    if (withPts.length) return withPts.sort((a, b) => (b.points || 0) - (a.points || 0)).slice(0, 5)
    return (users || []).slice(0, 5)
  }, [users])

  // Medallas para los 3 primeros del ranking (Skool-like).
  const medal = ['🥇', '🥈', '🥉']

  const panelStyle = {
    background: palette.surface, border: `1px solid ${palette.border}`,
    borderRadius: 16, padding: 18, boxShadow: softShadow(palette),
  }

  return (
    <>
      <div style={panelStyle}>
        <div style={sectionLabelStyle(palette)}>Ranking</div>
        {topRanked.length === 0 ? (
          <div style={{ fontSize: 13, color: palette.textMuted }}>Sin miembros todavía.</div>
        ) : topRanked.map((u, i) => (
          <Link key={u.id} to={`/mid/${clientSlug}/perfil/${u.id}`}
            className="mid-rank-row"
            style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '7px 8px',
              margin: '0 -8px', borderRadius: 10,
              textDecoration: 'none', color: palette.text,
              transition: 'background .15s ease',
            }}>
            <span style={{
              width: 22, fontSize: i < 3 ? 15 : 12, fontWeight: 700,
              color: palette.textMuted, textAlign: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}>{i < 3 ? medal[i] : i + 1}</span>
            <Avatar url={u.avatar_url} name={u.name || u.email} palette={palette} size={30} />
            <span style={{
              flex: 1, fontSize: 13.5, fontWeight: 600,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{u.name || u.email}</span>
            {typeof u.points === 'number' && (
              <span style={{
                fontSize: 11.5, color: palette.accent, fontWeight: 700,
                padding: '2px 8px', borderRadius: 999, background: `${palette.accent}14`,
                fontVariantNumeric: 'tabular-nums',
              }}>{u.points}</span>
            )}
          </Link>
        ))}
      </div>

      <div style={panelStyle}>
        <div style={sectionLabelStyle(palette)}>Estadísticas</div>
        <StatRow palette={palette} label="Miembros" value={memberCount} />
        <StatRow palette={palette} label="Online" value={onlineCount} dot="#10b981" />
      </div>

      <div style={panelStyle}>
        <div style={sectionLabelStyle(palette)}>Atajos</div>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/perfil`}>👤 Mi perfil</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/comunidad`}>💬 Chat en vivo</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/formacion`}>🎓 Classroom</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/calendario`}>📅 Calendario</SidebarLink>
      </div>

      <style>{`
        .mid-rank-row:hover { background: ${palette.surfaceHi}; }
        .mid-shortcut:hover { background: ${palette.surfaceHi}; }
        .mid-shortcut { transition: background .15s ease, transform .15s ease; }
        .mid-shortcut:hover { transform: translateX(2px); }
        @media (prefers-reduced-motion: reduce) {
          .mid-shortcut:hover { transform: none; }
        }
      `}</style>
    </>
  )
}

function StatRow({ palette, label, value, dot }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', fontSize: 14 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, color: palette.textDim }}>
        {dot && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dot, boxShadow: `0 0 6px ${dot}` }} />}
        {label}
      </span>
      <span style={{ fontWeight: 700, color: palette.text, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </div>
  )
}

function SidebarLink({ palette, to, children }) {
  return (
    <Link to={to} className="mid-shortcut" style={{
      display: 'block', padding: '9px 10px', margin: '0 -10px', borderRadius: 10,
      textDecoration: 'none', color: palette.text, fontSize: 14, fontWeight: 550,
      marginBottom: 1,
    }}>{children}</Link>
  )
}

function Avatar({ url, name, palette, size = 36, bgOverride, colorOverride, title }) {
  if (url) {
    return (
      <img src={url} alt={name || 'avatar'} title={title || name}
        style={{
          width: size, height: size, borderRadius: '50%', objectFit: 'cover',
          border: `1px solid ${palette.border}`, flexShrink: 0,
        }} />
    )
  }
  const initial = (name || '?').toString().trim().charAt(0).toUpperCase() || '?'
  const bg = bgOverride || palette.surfaceHi
  const color = colorOverride || palette.text
  return (
    <div title={title || name} style={{
      width: size, height: size, borderRadius: '50%',
      background: bg, color, display: 'grid', placeItems: 'center',
      fontWeight: 700, fontSize: size * 0.4, flexShrink: 0,
      border: `1px solid ${palette.border}`,
    }}>{initial}</div>
  )
}
