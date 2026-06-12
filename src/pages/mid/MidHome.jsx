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
import { btnPrimary, btnSecondary, CardHoverStyles, FadeInStyles } from './midUI'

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
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '8px 0 40px' }}>
      <CardHoverStyles />
      <Cover palette={palette} title={heroTitle} subtitle={heroSubtitle} coverUrl={coverUrl}
        coverPosition={coverPosition}
        memberCount={memberCount} onlineCount={onlineCount} postCount={posts.length}
        isAdmin={isAdmin} clientSlug={clientSlug} session={session} onCoverChanged={refreshConfig} />

      <div className="mid-skool-grid" style={{
        display: 'grid', gap: 28, gridTemplateColumns: 'minmax(0,1fr) 300px',
        marginTop: 24,
      }}>
        <div>
          {canPost
            ? <Composer palette={palette} clientSlug={clientSlug} session={session} onPosted={reload} />
            : <SubscribeToPostCard palette={palette} clientSlug={clientSlug} />}

          {loading ? (
            <>{Array.from({ length: 3 }).map((_, i) => <SkeletonPost key={i} palette={palette} />)}</>
          ) : feed.length === 0 ? (
            <EmptyState palette={palette} icon="💬">
              <div style={{ fontSize: 16, fontWeight: 600, color: palette.text, marginBottom: 6 }}>
                Aún no hay publicaciones
              </div>
              <div style={{ fontSize: 14, color: palette.textDim }}>
                Comparte la primera idea o pregunta con la comunidad.
              </div>
            </EmptyState>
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

        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <Sidebar palette={palette} clientSlug={clientSlug} users={users}
            memberCount={memberCount} onlineCount={onlineCount} />
        </aside>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .mid-skool-grid { grid-template-columns: 1fr !important; }
        }
        /* Mobile FAB para volver al composer rápido. Hidden en desktop. */
        .mid-fab-composer { display: none; }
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
      borderRadius: 14, padding: 18, marginBottom: 18,
      display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
    }}>
      <div style={{
        width: 40, height: 40, borderRadius: 10,
        background: `${palette.accent}1A`, color: palette.accent,
        display: 'grid', placeItems: 'center', flexShrink: 0,
        fontSize: 20,
      }}>🔒</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: palette.text }}>
          Inscríbete para publicar
        </div>
        <div style={{ fontSize: 13, color: palette.textDim, marginTop: 2 }}>
          Puedes leer el tablón, pero para postear y entrar a las comunidades
          necesitas estar suscrito a al menos una formación.
        </div>
      </div>
      <Link to={`/mid/${clientSlug}/formacion`} style={{
        background: palette.accent,
        color: palette.bg,
        padding: '8px 16px', borderRadius: 8, fontWeight: 600,
        textDecoration: 'none', fontSize: 13, letterSpacing: '-0.01em',
        flexShrink: 0,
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
      borderRadius: 14, padding: 16, marginBottom: 18,
    }}>
      <div style={{ display: 'flex', gap: 10 }}>
        <Avatar url={session.user?.avatar_url} name={userName} palette={palette} size={40} />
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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10, marginLeft: 50 }}>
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
        marginTop: 10, marginLeft: 50, gap: 8, flexWrap: 'wrap',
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
      borderRadius: 14, padding: 22, marginBottom: 14,
    }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Avatar name={tenantName} palette={palette} size={36} bgOverride={palette.accent} colorOverride={palette.bg} />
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
      {a.title && <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>{a.title}</h3>}
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: palette.text, whiteSpace: 'pre-wrap' }}>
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
      borderRadius: 14, padding: 22, marginBottom: 14,
    }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Link to={`/mid/${clientSlug}/perfil/${author.id || ''}`} style={{ textDecoration: 'none' }}>
          <Avatar url={author.avatar_url} name={author.name || author.email} palette={palette} size={36} />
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
          <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 2 }}>
            {typeof author.points === 'number' && (
              <span style={{ marginRight: 8 }}>🏆 {author.points} pts</span>
            )}
            {date}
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
      {post.title && <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700 }}>{post.title}</h3>}
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: palette.text, whiteSpace: 'pre-wrap' }}>
        {post.body}
      </p>
      {Array.isArray(post.images) && post.images.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {post.images.map((img, i) => (
            <a key={i} href={img.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
              <img src={img.url} alt="" style={{
                maxWidth: 280, maxHeight: 220, borderRadius: 10,
                border: `1px solid ${palette.border}`, display: 'block',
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
        position: 'relative', marginTop: 8, marginBottom: 24, borderRadius: 18, overflow: 'hidden',
        minHeight: 320,
        background: coverUrl
          ? `linear-gradient(180deg, rgba(0,0,0,0.3) 50%, rgba(0,0,0,0.6) 100%), url(${coverUrl}) center ${coverPosition}%/cover no-repeat`
          : `linear-gradient(135deg, ${palette.accent}55 0%, ${(palette.accent2 || palette.accent)}25 100%)`,
        display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
        padding: 36,
      }}>
        <div style={{ maxWidth: 700, color: coverUrl ? '#fff' : palette.text }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '5px 12px', borderRadius: 999,
            background: 'rgba(0,0,0,0.35)', color: '#fff',
            fontSize: 12, marginBottom: 16, fontWeight: 500,
            backdropFilter: 'blur(8px)',
          }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: palette.accent }} />
            Tablón privado
          </div>
          <h1 style={{
            fontSize: 'clamp(2.2rem, 4.5vw, 3.2rem)',
            letterSpacing: '-0.03em', margin: '0 0 14px',
            fontWeight: 700, lineHeight: 1.05, textShadow: coverUrl ? '0 2px 8px rgba(0,0,0,0.3)' : 'none',
          }}>{heroTitle}</h1>
          <p style={{
            fontSize: 17, opacity: 0.92, maxWidth: 580,
            lineHeight: 1.5, margin: '0 0 24px', letterSpacing: '-0.01em',
          }}>{heroSubtitle}</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Link to={`/mid/${clientSlug}/login`} style={{
              background: palette.accent, color: theme === 'light' ? '#FFFFFF' : palette.bg,
              padding: '13px 26px', borderRadius: 10, fontWeight: 600,
              textDecoration: 'none', fontSize: 15, letterSpacing: '-0.01em',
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
      position: 'relative', borderRadius: 18, overflow: 'hidden',
      minHeight: 240, marginTop: 8,
      background: coverUrl
        ? `linear-gradient(180deg, rgba(0,0,0,0.25) 50%, rgba(0,0,0,0.6) 100%), url(${coverUrl}) center ${localPos}%/cover no-repeat`
        : `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
      display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
      padding: 28,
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
        margin: 0, fontSize: 'clamp(1.7rem, 3.2vw, 2.4rem)',
        fontWeight: 800, letterSpacing: '-0.025em', lineHeight: 1.1,
        textShadow: '0 2px 8px rgba(0,0,0,0.3)',
      }}>{title}</h1>
      <p style={{
        margin: '8px 0 14px', fontSize: 15, opacity: 0.92, maxWidth: 600,
        textShadow: '0 1px 4px rgba(0,0,0,0.3)',
      }}>{subtitle}</p>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, fontWeight: 600 }}>
        <Stat label="miembros" value={memberCount} />
        <Stat label="online" value={onlineCount} dotColor="#10b981" />
        <Stat label="publicaciones" value={postCount} />
      </div>
    </div>
  )
}

function Stat({ label, value, dotColor }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#fff' }}>
      {dotColor && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor }} />}
      <span style={{ fontWeight: 700 }}>{value}</span>
      <span style={{ opacity: 0.85, fontWeight: 500 }}>{label}</span>
    </div>
  )
}

function SkeletonPost({ palette }) {
  return (
    <div style={{
      background: palette.surface, border: `1px solid ${palette.borderSoft || palette.border}`,
      borderRadius: 14, padding: 22, marginBottom: 14, height: 150,
    }}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', background: palette.surfaceHi }} />
        <div style={{ flex: 1 }}>
          <div style={{ width: '40%', height: 12, background: palette.surfaceHi, borderRadius: 6, marginBottom: 6 }} />
          <div style={{ width: '25%', height: 10, background: palette.surfaceHi, borderRadius: 6 }} />
        </div>
      </div>
      <div style={{ width: '70%', height: 14, background: palette.surfaceHi, borderRadius: 6, marginBottom: 10 }} />
      <div style={{ width: '95%', height: 12, background: palette.surfaceHi, borderRadius: 6, marginBottom: 5 }} />
      <div style={{ width: '88%', height: 12, background: palette.surfaceHi, borderRadius: 6 }} />
    </div>
  )
}

function EmptyState({ palette, icon, children }) {
  return (
    <div style={{
      padding: '56px 24px', textAlign: 'center',
      color: palette.textMuted, border: `1px dashed ${palette.border}`,
      borderRadius: 14, fontSize: 14, background: palette.surface,
    }}>
      {icon && (
        <div style={{
          fontSize: 36, marginBottom: 14, opacity: 0.6,
          display: 'inline-grid', placeItems: 'center',
          width: 64, height: 64, borderRadius: 16,
          background: `${palette.accent}15`,
        }}>{icon}</div>
      )}
      {children}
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

  return (
    <>
      <div style={{
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 14, padding: 18,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: palette.textMuted, marginBottom: 12 }}>
          Ranking
        </div>
        {topRanked.length === 0 ? (
          <div style={{ fontSize: 13, color: palette.textMuted }}>Sin miembros todavía.</div>
        ) : topRanked.map((u, i) => (
          <Link key={u.id} to={`/mid/${clientSlug}/perfil/${u.id}`} style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0',
            textDecoration: 'none', color: palette.text,
          }}>
            <span style={{
              width: 20, fontSize: 12, fontWeight: 700, color: palette.textMuted,
              textAlign: 'center',
            }}>{i + 1}</span>
            <Avatar url={u.avatar_url} name={u.name || u.email} palette={palette} size={28} />
            <span style={{
              flex: 1, fontSize: 13, fontWeight: 500,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{u.name || u.email}</span>
            {typeof u.points === 'number' && (
              <span style={{ fontSize: 12, color: palette.accent, fontWeight: 700 }}>
                {u.points}
              </span>
            )}
          </Link>
        ))}
      </div>

      <div style={{
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 14, padding: 18,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: palette.textMuted, marginBottom: 12 }}>
          Estadísticas
        </div>
        <StatRow palette={palette} label="Miembros" value={memberCount} />
        <StatRow palette={palette} label="Online" value={onlineCount} dot="#10b981" />
      </div>

      <div style={{
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 14, padding: 18,
      }}>
        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: palette.textMuted, marginBottom: 12 }}>
          Atajos
        </div>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/perfil`}>👤 Mi perfil</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/comunidad`}>💬 Chat en vivo</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/formacion`}>🎓 Classroom</SidebarLink>
        <SidebarLink palette={palette} to={`/mid/${clientSlug}/calendario`}>📅 Calendario</SidebarLink>
      </div>
    </>
  )
}

function StatRow({ palette, label, value, dot }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', fontSize: 14 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: palette.textDim }}>
        {dot && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dot }} />}
        {label}
      </span>
      <span style={{ fontWeight: 700, color: palette.text }}>{value}</span>
    </div>
  )
}

function SidebarLink({ palette, to, children }) {
  return (
    <Link to={to} style={{
      display: 'block', padding: '8px 10px', borderRadius: 8,
      textDecoration: 'none', color: palette.text, fontSize: 14, fontWeight: 500,
      marginBottom: 2,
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
