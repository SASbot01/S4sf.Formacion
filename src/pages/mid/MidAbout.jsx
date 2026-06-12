// /mid/<slug>/about — página About estilo Skool.
//
// Pública: cualquiera puede leerla sin login (sirve como landing pre-cuenta).
// Admins ven controles inline para añadir / editar / borrar bloques y editar
// la info del host (sidebar derecha).
//
// Layout (≥860px): dos columnas.
//   - Main (izquierda, flex): bloques de contenido.
//     - Media (image/video) → cards grandes, esquinas redondas, hover-lift.
//     - Heading → titular de sección.
//     - Text/quote → agrupan en un único bloque "Descripción" colapsable
//       (≤320 chars expandido por defecto, "Ver más" si excede).
//     - Bullet → lista compacta.
//   - Sidebar (derecha, 300px, sticky): host card con avatar, nombre, rol,
//     bio y enlaces sociales (Instagram, YouTube, TikTok, web).
// Layout (<860px): sidebar arriba, main debajo. Stack vertical.
//
// CTA al final si no hay sesión: banner para crear cuenta.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import {
  Plus, Edit2, Trash2, Image as ImageIcon, Type, Heading, Quote, ListOrdered,
  Video as VideoIcon, ArrowUp, ArrowDown, Instagram, Youtube, Globe, User,
  ChevronDown, ChevronUp,
} from 'lucide-react'
import { loadSession, midFetch } from './midSession'
import { btnPrimary, btnSecondary, btnIcon, Modal, FormField, inputStyle, Skeleton, SkeletonStyles, EmptyTile, CardHoverStyles, accentFocus } from './midUI'

const KIND_OPTIONS = [
  { kind: 'heading', label: 'Titular', icon: <Heading size={14} /> },
  { kind: 'text', label: 'Párrafo', icon: <Type size={14} /> },
  { kind: 'image', label: 'Imagen', icon: <ImageIcon size={14} /> },
  { kind: 'video', label: 'Vídeo', icon: <VideoIcon size={14} /> },
  { kind: 'quote', label: 'Cita', icon: <Quote size={14} /> },
  { kind: 'bullet', label: 'Ítem lista', icon: <ListOrdered size={14} /> },
]

// Umbral para considerar que un párrafo es "largo" y se renderiza con
// "ver más" expandible. Aplica a la versión colapsada del bloque Descripción.
const DESC_COLLAPSE_THRESHOLD = 320

export default function MidAbout() {
  const { clientSlug } = useParams()
  const { palette, session, tenantName, theme, config, refreshConfig } = useOutletContext()
  const [blocks, setBlocks] = useState(null)
  const [err, setErr] = useState('')
  const [modal, setModal] = useState(null) // null | { mode:'create'|'edit', block? }
  const [hostModalOpen, setHostModalOpen] = useState(false)

  const isAdmin = session?.user?.role === 'admin'

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/mid/about?tenantSlug=${clientSlug}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setBlocks(j.blocks || [])
      setErr('')
    } catch (e) {
      setErr(e?.message || 'Error')
      setBlocks([])
    }
  }, [clientSlug])

  useEffect(() => { load() }, [load])

  const move = async (b, dir) => {
    if (!blocks) return
    const idx = blocks.findIndex(x => x.id === b.id)
    const swapIdx = idx + (dir === 'up' ? -1 : 1)
    if (swapIdx < 0 || swapIdx >= blocks.length) return
    const other = blocks[swapIdx]
    const next = [...blocks]
    next[idx] = { ...b, position: other.position }
    next[swapIdx] = { ...other, position: b.position }
    next.sort((a, z) => a.position - z.position)
    setBlocks(next)
    try {
      await Promise.all([
        midFetch(clientSlug, '/api/mid/about', { method: 'PUT', body: JSON.stringify({ tenantSlug: clientSlug, id: b.id, position: other.position }) }),
        midFetch(clientSlug, '/api/mid/about', { method: 'PUT', body: JSON.stringify({ tenantSlug: clientSlug, id: other.id, position: b.position }) }),
      ])
    } catch (e) {
      alert(`Error moviendo: ${e.message}`)
      load()
    }
  }

  const removeBlock = async (b) => {
    if (!confirm('¿Borrar este bloque?')) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/about?id=${b.id}&tenantSlug=${clientSlug}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Error')
      setBlocks(prev => (prev || []).filter(x => x.id !== b.id))
    } catch (e) {
      alert(`Error: ${e.message}`)
    }
  }

  // Agrupamos text+quote consecutivos en un único bloque "Descripción" para
  // que se renderice como una tarjeta colapsable estilo Skool, dejando los
  // bloques de media (image/video), heading y bullet como elementos
  // independientes que conservan su posición. Devuelve un array donde cada
  // item es {type:'block', block} o {type:'desc', blocks:[…]}.
  const items = useMemo(() => {
    if (!blocks) return null
    const out = []
    let descBuf = []
    const flush = () => {
      if (descBuf.length) {
        out.push({ type: 'desc', blocks: descBuf })
        descBuf = []
      }
    }
    for (const b of blocks) {
      if (b.kind === 'text' || b.kind === 'quote') {
        descBuf.push(b)
      } else {
        flush()
        out.push({ type: 'block', block: b })
      }
    }
    flush()
    return out
  }, [blocks])

  const cfg = config?.config || {}
  const hasHostInfo = cfg.host_name || cfg.host_bio || cfg.host_instagram
    || cfg.host_youtube || cfg.host_tiktok || cfg.host_website || cfg.host_avatar_url

  const pageTitle = cfg.about_page_title || 'About'
  const pageSubtitle = cfg.about_page_subtitle
    || (isAdmin ? 'Cuenta lo que enseñas y por qué importa.' : `Conoce ${tenantName}.`)
  const ctaTitle = cfg.about_cta_title || '¿Te interesa unirte?'
  const ctaSubtitle = cfg.about_cta_subtitle
    || 'Crea tu cuenta gratis y empieza a explorar la comunidad.'
  const ctaButton = cfg.about_cta_button || 'Crear cuenta gratis'

  if (blocks === null) {
    return (
      <div style={{ padding: '8px 0 40px' }}>
        <SkeletonStyles />
        <div className="mid-about-grid">
          <div>
            <Skeleton palette={palette} width="60%" height={36} style={{ marginBottom: 16 }} />
            <Skeleton palette={palette} width="100%" height={280} radius={18} style={{ display: 'block', marginBottom: 14 }} />
            <Skeleton palette={palette} width="100%" height={140} radius={14} style={{ display: 'block', marginBottom: 14 }} />
            <Skeleton palette={palette} width="100%" height={280} radius={18} style={{ display: 'block' }} />
          </div>
          <div>
            <Skeleton palette={palette} width="100%" height={260} radius={18} style={{ display: 'block' }} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ padding: '8px 0 40px' }}>
      <ResponsiveStyles />
      <CardHoverStyles />

      <header className="mid-about-header" style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
        marginBottom: 24, flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 800, margin: '0 0 6px', letterSpacing: '-0.025em' }}>
            {pageTitle}
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 15, whiteSpace: 'pre-wrap' }}>
            {pageSubtitle}
          </p>
        </div>
        {isAdmin && (
          <div className="mid-about-actions-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={() => setHostModalOpen(true)} style={btnSecondary(palette)}>
              <Edit2 size={14} style={{ marginRight: 6 }} /> Editar página
            </button>
            <button onClick={() => setModal({ mode: 'create' })} style={btnPrimary(palette)}>
              <Plus size={14} /> Añadir bloque
            </button>
          </div>
        )}
      </header>

      {err && (
        <div style={{
          padding: '12px 16px', borderRadius: 10, marginBottom: 16,
          background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
          color: palette.error, fontSize: 14,
        }}>{err}</div>
      )}

      <div className="mid-about-grid">
        {/* ── Main column ───────────────────────────────────────────── */}
        <div style={{ minWidth: 0 }}>
          {items.length === 0 && (
            <EmptyTile palette={palette} icon="📖"
              title={isAdmin ? 'Aún no has escrito tu About' : 'About en construcción'}
              description={isAdmin
                ? 'Añade un titular, una foto/vídeo y un párrafo describiendo lo que enseñas.'
                : 'El equipo está preparando esta sección. Vuelve pronto.'}
              action={isAdmin && (
                <button onClick={() => setModal({ mode: 'create' })} style={btnPrimary(palette)}>
                  <Plus size={14} /> Primer bloque
                </button>
              )}
            />
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {items.map((item, idx) => {
              if (item.type === 'desc') {
                return (
                  <DescriptionCard
                    key={`desc-${item.blocks[0].id}`}
                    blocks={item.blocks} palette={palette} isAdmin={isAdmin}
                    onEdit={(b) => setModal({ mode: 'edit', block: b })}
                    onDelete={(b) => removeBlock(b)}
                  />
                )
              }
              const b = item.block
              // Posición real para los controles up/down dentro del array original.
              const realIdx = blocks.findIndex(x => x.id === b.id)
              return (
                <BlockCard
                  key={b.id} block={b} palette={palette} isAdmin={isAdmin}
                  canUp={realIdx > 0} canDown={realIdx < blocks.length - 1}
                  onEdit={() => setModal({ mode: 'edit', block: b })}
                  onDelete={() => removeBlock(b)}
                  onMoveUp={() => move(b, 'up')}
                  onMoveDown={() => move(b, 'down')}
                />
              )
            })}
          </div>

          {!session && items.length > 0 && (
            <div style={{
              marginTop: 28, padding: 24, borderRadius: 16, textAlign: 'center',
              background: `linear-gradient(135deg, ${palette.accent}1A, ${(palette.accent2 || palette.accent)}0D)`,
              border: `1px solid ${palette.accent}30`,
            }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700, letterSpacing: '-0.015em' }}>
                {ctaTitle}
              </h3>
              <p style={{ margin: '0 0 16px', color: palette.textDim, fontSize: 14.5, whiteSpace: 'pre-wrap' }}>
                {ctaSubtitle}
              </p>
              <Link to={`/mid/${clientSlug}/register`} style={{
                background: palette.accent,
                color: theme === 'light' ? '#FFFFFF' : palette.bg,
                padding: '12px 24px', borderRadius: 10, fontWeight: 600,
                textDecoration: 'none', fontSize: 15, letterSpacing: '-0.01em',
                display: 'inline-block',
              }}>{ctaButton}</Link>
            </div>
          )}
        </div>

        {/* ── Sidebar (host info) ──────────────────────────────────── */}
        <aside className="mid-about-sidebar">
          <HostCard
            palette={palette}
            tenantName={tenantName}
            cfg={cfg}
            hasInfo={hasHostInfo}
            isAdmin={isAdmin}
            onEdit={() => setHostModalOpen(true)}
          />
        </aside>
      </div>

      {modal && (
        <BlockModal
          clientSlug={clientSlug} palette={palette}
          mode={modal.mode} block={modal.block}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load() }}
        />
      )}

      {hostModalOpen && (
        <HostInfoModal
          clientSlug={clientSlug} palette={palette} cfg={cfg}
          onClose={() => setHostModalOpen(false)}
          onSaved={() => { setHostModalOpen(false); refreshConfig?.() }}
        />
      )}
    </div>
  )
}

// ─── Layout responsive ──────────────────────────────────────────────
function ResponsiveStyles() {
  return (
    <style>{`
      .mid-about-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 320px;
        gap: 28px;
        align-items: start;
      }
      .mid-about-sidebar {
        position: sticky;
        top: 84px;
      }
      @media (max-width: 980px) {
        .mid-about-grid { grid-template-columns: minmax(0, 1fr) 280px; gap: 20px; }
      }
      @media (max-width: 860px) {
        .mid-about-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
        .mid-about-sidebar { position: static; order: -1; }
      }
      /* iPhone 15 Pro 393×852 — paddings y radius más amables. */
      @media (max-width: 600px) {
        .mid-about-card { padding: 16px !important; border-radius: 14px !important; }
        .mid-about-media-card { border-radius: 14px !important; }
        .mid-about-card-tight { padding: 14px 16px !important; }
        .mid-about-hostcard-padding { padding: 18px 16px !important; }
        .mid-about-hostcard-avatar { width: 76px !important; height: 76px !important; }
        .mid-about-hostcard-avatar-letter { font-size: 28px !important; }
        .mid-about-modal-grid-2 { grid-template-columns: 1fr !important; }
        .mid-about-block-heading { font-size: 22px !important; }
        .mid-about-block-img { max-height: 360px !important; }
        .mid-about-block-text { font-size: 15px !important; line-height: 1.6 !important; }
        .mid-about-actions-row { flex-direction: column !important; align-items: stretch !important; }
        .mid-about-actions-row > * { width: 100% !important; justify-content: center !important; }
        /* Header del About: en móvil, h1 + acciones uno debajo del otro. */
        .mid-about-header { align-items: flex-start !important; }
      }
    `}</style>
  )
}

// ─── Sidebar: Host card ────────────────────────────────────────────
function HostCard({ palette, tenantName, cfg, hasInfo, isAdmin, onEdit }) {
  if (!hasInfo && !isAdmin) return null

  if (!hasInfo && isAdmin) {
    return (
      <div style={{
        padding: 20, borderRadius: 16, background: palette.bg2,
        border: `1px dashed ${palette.border}`, textAlign: 'center',
      }}>
        <div style={{
          width: 64, height: 64, borderRadius: '50%',
          background: palette.surface, color: palette.textDim,
          display: 'grid', placeItems: 'center', margin: '0 auto 12px',
        }}><User size={28} /></div>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>Añade tu info</div>
        <div style={{ fontSize: 13, color: palette.textDim, marginBottom: 14 }}>
          Avatar, nombre, rol y enlaces sociales aparecen aquí.
        </div>
        <button onClick={onEdit} style={btnPrimary(palette)}>Editar info</button>
      </div>
    )
  }

  const name = cfg.host_name || tenantName
  const role = cfg.host_role
  const bio = cfg.host_bio
  const ig = normalizeIg(cfg.host_instagram)
  const yt = normalizeUrl(cfg.host_youtube)
  const tk = normalizeTikTok(cfg.host_tiktok)
  const web = normalizeUrl(cfg.host_website)

  return (
    <div className="mid-about-media-card" style={{
      background: palette.bg2, borderRadius: 16,
      border: `1px solid ${palette.border}`,
      overflow: 'hidden',
    }}>
      <div className="mid-about-hostcard-padding" style={{ padding: 20, textAlign: 'center' }}>
        <div className="mid-about-hostcard-avatar" style={{ position: 'relative', width: 88, height: 88, margin: '0 auto 12px' }}>
          {cfg.host_avatar_url ? (
            <img src={cfg.host_avatar_url} alt={name} style={{
              width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover',
              border: `2px solid ${palette.border}`,
            }} />
          ) : (
            <div className="mid-about-hostcard-avatar-letter" style={{
              width: '100%', height: '100%', borderRadius: '50%',
              background: palette.accent, color: palette.bg,
              display: 'grid', placeItems: 'center',
              fontSize: 32, fontWeight: 800, letterSpacing: '-0.02em',
            }}>{(name || '?').charAt(0).toUpperCase()}</div>
          )}
        </div>
        <div style={{ fontWeight: 800, fontSize: 18, lineHeight: 1.2, letterSpacing: '-0.015em' }}>{name}</div>
        {role && (
          <div style={{ fontSize: 13, color: palette.textDim, marginTop: 4 }}>{role}</div>
        )}
      </div>

      {bio && (
        <div style={{
          padding: '0 20px 16px', fontSize: 14, lineHeight: 1.5,
          color: palette.text, whiteSpace: 'pre-wrap', textAlign: 'center',
        }}>{bio}</div>
      )}

      {(ig || yt || tk || web) && (
        <div style={{
          padding: '14px 20px',
          borderTop: `1px solid ${palette.border}`,
          display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap',
        }}>
          {ig && <SocialIcon href={ig.url} label={ig.label} palette={palette} icon={<Instagram size={16} />} />}
          {yt && <SocialIcon href={yt} label="YouTube" palette={palette} icon={<Youtube size={16} />} />}
          {tk && <SocialIcon href={tk.url} label={tk.label} palette={palette} icon={<TikTokIcon />} />}
          {web && <SocialIcon href={web} label="Web" palette={palette} icon={<Globe size={16} />} />}
        </div>
      )}

      {isAdmin && (
        <div style={{ padding: 12, borderTop: `1px solid ${palette.border}`, background: palette.surface }}>
          <button onClick={onEdit} style={{
            ...btnSecondary(palette), width: '100%', justifyContent: 'center',
            display: 'inline-flex', alignItems: 'center', gap: 6,
          }}>
            <Edit2 size={13} /> Editar info
          </button>
        </div>
      )}
    </div>
  )
}

function SocialIcon({ href, label, icon, palette }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" title={label} aria-label={label}
      style={{
        width: 38, height: 38, borderRadius: 10,
        background: palette.surface, color: palette.text,
        border: `1px solid ${palette.border}`,
        display: 'grid', placeItems: 'center',
        textDecoration: 'none', transition: 'all .15s',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = palette.accent; e.currentTarget.style.color = palette.bg; e.currentTarget.style.borderColor = palette.accent }}
      onMouseLeave={e => { e.currentTarget.style.background = palette.surface; e.currentTarget.style.color = palette.text; e.currentTarget.style.borderColor = palette.border }}
    >{icon}</a>
  )
}

function TikTokIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.5 6.6a5.7 5.7 0 0 1-3.4-1.1V15a5.5 5.5 0 1 1-4.7-5.4v3a2.5 2.5 0 1 0 1.7 2.4V2h3a4.7 4.7 0 0 0 3.4 4.6z" />
    </svg>
  )
}

// Normaliza un handle de Instagram (ej "@hugo" o "hugo" o URL) a {url, label}.
function normalizeIg(raw) {
  if (!raw) return null
  const v = String(raw).trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) {
    const handle = v.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '')
    return { url: v, label: handle ? `@${handle}` : 'Instagram' }
  }
  const handle = v.replace(/^@/, '')
  return { url: `https://instagram.com/${handle}`, label: `@${handle}` }
}

function normalizeTikTok(raw) {
  if (!raw) return null
  const v = String(raw).trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) {
    return { url: v, label: 'TikTok' }
  }
  const handle = v.replace(/^@/, '')
  return { url: `https://tiktok.com/@${handle}`, label: `@${handle}` }
}

function normalizeUrl(raw) {
  if (!raw) return null
  const v = String(raw).trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) return v
  return `https://${v}`
}

// ─── Main column: bloque agrupado "Descripción" (text + quote) ──────
function DescriptionCard({ blocks, palette, isAdmin, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false)
  // Suma de chars de todos los párrafos para decidir si colapsar.
  const totalLen = useMemo(
    () => blocks.reduce((acc, b) => acc + (b.content?.length || 0), 0),
    [blocks],
  )
  const collapsible = totalLen > DESC_COLLAPSE_THRESHOLD

  return (
    <section className="mid-about-card" style={{
      background: palette.bg2,
      border: `1px solid ${palette.border}`,
      borderRadius: 16, padding: '20px 22px',
    }}>
      <header style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 14, gap: 12,
      }}>
        <h2 style={{
          margin: 0, fontWeight: 700, color: palette.textDim,
          textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 12,
        }}>Descripción</h2>
        {collapsible && (
          <button onClick={() => setExpanded(e => !e)} style={{
            background: 'transparent', color: palette.textDim,
            border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', gap: 4,
          }}>
            {expanded ? <>Ocultar <ChevronUp size={14} /></> : <>Ver más <ChevronDown size={14} /></>}
          </button>
        )}
      </header>

      <div style={{
        display: 'flex', flexDirection: 'column', gap: 14,
        maxHeight: collapsible && !expanded ? 200 : 'none',
        overflow: collapsible && !expanded ? 'hidden' : 'visible',
        position: 'relative',
        WebkitMaskImage: collapsible && !expanded
          ? `linear-gradient(180deg, #000 60%, transparent 100%)`
          : 'none',
        maskImage: collapsible && !expanded
          ? `linear-gradient(180deg, #000 60%, transparent 100%)`
          : 'none',
      }}>
        {blocks.map(b => (
          <DescParagraph
            key={b.id} block={b} palette={palette}
            isAdmin={isAdmin}
            onEdit={() => onEdit(b)}
            onDelete={() => onDelete(b)}
          />
        ))}
      </div>
    </section>
  )
}

function DescParagraph({ block, palette, isAdmin, onEdit, onDelete }) {
  return (
    <div style={{ position: 'relative' }}>
      {isAdmin && (
        <div style={{
          position: 'absolute', top: -6, right: -6, zIndex: 2,
          display: 'flex', gap: 4,
          background: palette.bg2, borderRadius: 8,
          border: `1px solid ${palette.border}`, padding: 3,
          opacity: 0, transition: 'opacity .15s',
        }} className="mid-block-actions">
          <button onClick={onEdit} title="Editar" style={btnIcon(palette)}><Edit2 size={12} /></button>
          <button onClick={onDelete} title="Borrar" style={btnIcon(palette, true)}><Trash2 size={12} /></button>
        </div>
      )}
      {block.kind === 'quote' ? (
        <blockquote style={{
          margin: 0, padding: '8px 16px',
          borderLeft: `3px solid ${palette.accent}`,
          fontStyle: 'italic', fontSize: 16, lineHeight: 1.55,
          color: palette.text,
        }}>{block.content}</blockquote>
      ) : (
        <p style={{
          margin: 0, fontSize: 16, lineHeight: 1.65, color: palette.text,
          whiteSpace: 'pre-wrap',
        }}>{block.content}</p>
      )}
    </div>
  )
}

// ─── Main column: bloque individual (heading | image | video | bullet) ──
function BlockCard({ block, palette, isAdmin, canUp, canDown, onEdit, onDelete, onMoveUp, onMoveDown }) {
  const k = block.kind
  const isMedia = k === 'image' || k === 'video'

  // Heading: sin card, integrado en el flujo.
  if (k === 'heading') {
    return (
      <section style={{ position: 'relative', marginTop: 8 }}>
        {isAdmin && (
          <AdminControls
            palette={palette} canUp={canUp} canDown={canDown}
            onEdit={onEdit} onDelete={onDelete}
            onMoveUp={onMoveUp} onMoveDown={onMoveDown}
          />
        )}
        <h2 className="mid-about-block-heading" style={{
          fontSize: 24, fontWeight: 800, margin: '0 0 4px',
          letterSpacing: '-0.025em', lineHeight: 1.2,
        }}>{block.content}</h2>
      </section>
    )
  }

  // Bullet: sin card, lista compacta.
  if (k === 'bullet') {
    return (
      <section style={{ position: 'relative', padding: '4px 0' }}>
        {isAdmin && (
          <AdminControls
            palette={palette} canUp={canUp} canDown={canDown}
            onEdit={onEdit} onDelete={onDelete}
            onMoveUp={onMoveUp} onMoveDown={onMoveDown}
          />
        )}
        <div style={{
          display: 'flex', alignItems: 'flex-start', gap: 12,
          fontSize: 15.5, lineHeight: 1.55,
        }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
            marginTop: 8, background: palette.accent,
          }} />
          <span>{block.content}</span>
        </div>
      </section>
    )
  }

  // Media (image/video): card grande estilo Skool.
  if (isMedia) {
    return (
      <section className="mid-card-hover mid-about-media-card" style={{
        position: 'relative',
        background: palette.bg2,
        border: `1px solid ${palette.border}`,
        borderRadius: 18, overflow: 'hidden',
      }}>
        {isAdmin && (
          <AdminControls
            palette={palette} canUp={canUp} canDown={canDown}
            onEdit={onEdit} onDelete={onDelete}
            onMoveUp={onMoveUp} onMoveDown={onMoveDown}
          />
        )}
        <MediaBody block={block} palette={palette} />
      </section>
    )
  }

  return null
}

function MediaBody({ block, palette }) {
  if (block.kind === 'image') {
    if (!block.media_url) return null
    return (
      <>
        <img src={block.media_url} alt={block.content || ''}
          style={{
            width: '100%', maxHeight: 520, objectFit: 'cover',
            display: 'block',
          }} />
        {block.content && (
          <div style={{
            padding: '12px 18px 14px', fontSize: 14, color: palette.textDim,
            borderTop: `1px solid ${palette.border}`,
          }}>{block.content}</div>
        )}
      </>
    )
  }
  // video
  if (!block.media_url) return null
  return (
    <>
      <VideoEmbed url={block.media_url} palette={palette} />
      {block.content && (
        <div style={{
          padding: '12px 18px 14px', fontSize: 14, color: palette.textDim,
          borderTop: `1px solid ${palette.border}`,
        }}>{block.content}</div>
      )}
    </>
  )
}

function AdminControls({ palette, canUp, canDown, onEdit, onDelete, onMoveUp, onMoveDown }) {
  return (
    <div style={{
      position: 'absolute', top: 8, right: 8, zIndex: 3,
      display: 'flex', gap: 4,
      background: palette.bg2, borderRadius: 8,
      border: `1px solid ${palette.border}`, padding: 3,
      boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
    }}>
      <button onClick={onMoveUp} disabled={!canUp} title="Subir" style={btnIcon(palette)}>
        <ArrowUp size={12} />
      </button>
      <button onClick={onMoveDown} disabled={!canDown} title="Bajar" style={btnIcon(palette)}>
        <ArrowDown size={12} />
      </button>
      <button onClick={onEdit} title="Editar" style={btnIcon(palette)}>
        <Edit2 size={12} />
      </button>
      <button onClick={onDelete} title="Borrar" style={btnIcon(palette, true)}>
        <Trash2 size={12} />
      </button>
    </div>
  )
}

function VideoEmbed({ url, palette }) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/)
  if (yt) {
    const id = yt[1]
    return (
      <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden' }}>
        <iframe title="Video" src={`https://www.youtube.com/embed/${id}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
      </div>
    )
  }
  const vim = url.match(/vimeo\.com\/(\d+)/)
  if (vim) {
    const id = vim[1]
    return (
      <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden' }}>
        <iframe title="Video" src={`https://player.vimeo.com/video/${id}`}
          allow="autoplay; fullscreen; picture-in-picture" allowFullScreen
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
      </div>
    )
  }
  // Google Drive: tanto /file/d/{ID}/view como /open?id={ID} → embed /preview.
  const drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{8,})/)
  if (drive) {
    const id = drive[1]
    return (
      <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden' }}>
        <iframe title="Video" src={`https://drive.google.com/file/d/${id}/preview`}
          allow="autoplay; fullscreen" allowFullScreen
          style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
      </div>
    )
  }
  return (
    <video controls src={url}
      style={{ width: '100%', display: 'block' }} />
  )
}

// ─── Modal: editar bloque (heading|text|image|video|quote|bullet) ────
function BlockModal({ clientSlug, palette, mode, block, onClose, onSaved }) {
  const [kind, setKind] = useState(block?.kind || 'text')
  const [content, setContent] = useState(block?.content || '')
  const [mediaUrl, setMediaUrl] = useState(block?.media_url || '')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)

  const needsMedia = kind === 'image' || kind === 'video'

  const save = async () => {
    setErr('')
    if (!content && !mediaUrl) { setErr('Añade contenido o media'); return }
    if (needsMedia && !mediaUrl) { setErr('URL de media requerida'); return }
    setSaving(true)
    try {
      const body = mode === 'create'
        ? { tenantSlug: clientSlug, kind, content: content || null, media_url: mediaUrl || null }
        : { tenantSlug: clientSlug, id: block.id, kind, content: content || null, media_url: mediaUrl || null }
      const r = await midFetch(clientSlug, '/api/mid/about', {
        method: mode === 'create' ? 'POST' : 'PUT',
        body: JSON.stringify(body),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      onSaved()
    } catch (e) {
      setErr(e?.message || 'Error')
    } finally { setSaving(false) }
  }

  const pickFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); setErr('')
    try {
      const sess = loadSession(clientSlug)
      const fd = new FormData()
      fd.append('file', file)
      fd.append('tenantSlug', clientSlug)
      fd.append('kind', 'about')
      const r = await fetch('/api/mid/upload', {
        method: 'POST', body: fd,
        headers: { Authorization: `Bearer ${sess?.token}` },
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error subiendo')
      setMediaUrl(j.url)
    } catch (e) {
      setErr(e?.message || 'Error subiendo')
    } finally { setUploading(false) }
  }

  return (
    <Modal palette={palette} title={mode === 'create' ? 'Añadir bloque' : 'Editar bloque'} onClose={onClose}>
      <FormField label="Tipo" palette={palette}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {KIND_OPTIONS.map(opt => (
            <button key={opt.kind} onClick={() => setKind(opt.kind)} type="button" style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '7px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 600,
              cursor: 'pointer',
              background: kind === opt.kind ? palette.accent : palette.surface,
              color: kind === opt.kind ? (palette.bg) : palette.textDim,
              border: `1px solid ${kind === opt.kind ? palette.accent : palette.border}`,
            }}>{opt.icon} {opt.label}</button>
          ))}
        </div>
      </FormField>

      {needsMedia && (
        <FormField label={kind === 'image' ? 'Imagen' : 'Vídeo'} palette={palette}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={mediaUrl} onChange={e => setMediaUrl(e.target.value)}
              placeholder={kind === 'image' ? 'https://… imagen' : 'https://youtube.com/... o URL MP4'}
              style={{ ...inputStyle(palette), flex: 1 }} />
            {kind === 'image' && (
              <>
                <button onClick={() => fileRef.current?.click()} disabled={uploading}
                  type="button" style={{ ...btnSecondary(palette), padding: '8px 12px', fontSize: 12.5 }}>
                  {uploading ? 'Subiendo…' : 'Subir'}
                </button>
                <input ref={fileRef} type="file" accept="image/*" onChange={pickFile} hidden />
              </>
            )}
          </div>
          {mediaUrl && kind === 'image' && (
            <img src={mediaUrl} alt="" style={{
              marginTop: 10, maxWidth: '100%', maxHeight: 160, borderRadius: 8,
              border: `1px solid ${palette.border}`, display: 'block',
            }} />
          )}
        </FormField>
      )}

      <FormField label={
        kind === 'heading' ? 'Titular' :
        kind === 'bullet' ? 'Ítem' :
        kind === 'quote' ? 'Cita' :
        needsMedia ? 'Caption (opcional)' : 'Texto'
      } palette={palette}>
        {kind === 'text' || kind === 'quote' ? (
          <textarea value={content} onChange={e => setContent(e.target.value)}
            style={{ ...inputStyle(palette), minHeight: 110, resize: 'vertical', fontFamily: 'inherit' }}
            placeholder={kind === 'text' ? 'Escribe aquí…' : 'Cita destacada…'} />
        ) : (
          <input value={content} onChange={e => setContent(e.target.value)}
            style={inputStyle(palette)}
            placeholder={
              kind === 'heading' ? 'Ej: Lo que enseñamos' :
              kind === 'bullet' ? 'Ej: Estrategia paso a paso' :
              'Caption opcional…'
            } />
        )}
      </FormField>

      {err && (
        <div style={{
          marginTop: 10, padding: '8px 12px', borderRadius: 6, fontSize: 13,
          background: `${palette.error}15`, color: palette.error,
          border: `1px solid ${palette.error}40`,
        }}>{err}</div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button onClick={onClose} disabled={saving} style={btnSecondary(palette)}>Cancelar</button>
        <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
          {saving ? 'Guardando…' : (mode === 'create' ? 'Añadir' : 'Guardar')}
        </button>
      </div>
    </Modal>
  )
}

function SectionHeader({ palette, label }) {
  return (
    <div style={{
      fontSize: 11, fontWeight: 700, letterSpacing: '0.08em',
      textTransform: 'uppercase', color: palette.textDim,
      margin: '14px 0 8px',
    }}>{label}</div>
  )
}

// ─── Modal: editar info del host (sidebar) ──────────────────────────
function HostInfoModal({ clientSlug, palette, cfg, onClose, onSaved }) {
  const [form, setForm] = useState({
    host_name: cfg.host_name || '',
    host_role: cfg.host_role || '',
    host_avatar_url: cfg.host_avatar_url || '',
    host_bio: cfg.host_bio || '',
    host_instagram: cfg.host_instagram || '',
    host_youtube: cfg.host_youtube || '',
    host_tiktok: cfg.host_tiktok || '',
    host_website: cfg.host_website || '',
    about_page_title: cfg.about_page_title || '',
    about_page_subtitle: cfg.about_page_subtitle || '',
    about_cta_title: cfg.about_cta_title || '',
    about_cta_subtitle: cfg.about_cta_subtitle || '',
    about_cta_button: cfg.about_cta_button || '',
  })
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const save = async () => {
    setErr(''); setSaving(true)
    try {
      const r = await midFetch(clientSlug, '/api/mid/config', {
        method: 'PUT',
        body: JSON.stringify({ tenantSlug: clientSlug, ...form }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      onSaved()
    } catch (e) {
      setErr(e?.message || 'Error')
    } finally { setSaving(false) }
  }

  const pickAvatar = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true); setErr('')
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
      set('host_avatar_url', j.url)
    } catch (e) {
      setErr(e?.message || 'Error subiendo')
    } finally { setUploading(false) }
  }

  return (
    <Modal palette={palette} title="Editar página About" onClose={onClose}>
      <SectionHeader palette={palette} label="Encabezado" />
      <div className="mid-about-modal-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FormField label="Título" palette={palette}>
          <input value={form.about_page_title} onChange={e => set('about_page_title', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="About" />
        </FormField>
        <FormField label="Subtítulo" palette={palette}>
          <input value={form.about_page_subtitle} onChange={e => set('about_page_subtitle', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="Conoce el proyecto." />
        </FormField>
      </div>

      <SectionHeader palette={palette} label="Host" />
      <FormField label="Avatar" palette={palette}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {form.host_avatar_url ? (
            <img src={form.host_avatar_url} alt="" style={{
              width: 56, height: 56, borderRadius: '50%', objectFit: 'cover',
              border: `1px solid ${palette.border}`,
            }} />
          ) : (
            <div style={{
              width: 56, height: 56, borderRadius: '50%',
              background: palette.surface, color: palette.textDim,
              display: 'grid', placeItems: 'center',
            }}><User size={24} /></div>
          )}
          <button onClick={() => fileRef.current?.click()} disabled={uploading}
            type="button" style={btnSecondary(palette)}>
            {uploading ? 'Subiendo…' : 'Subir foto'}
          </button>
          {form.host_avatar_url && (
            <button onClick={() => set('host_avatar_url', '')} type="button"
              style={{ ...btnSecondary(palette), color: palette.error }}>
              Quitar
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" onChange={pickAvatar} hidden />
        </div>
      </FormField>

      <div className="mid-about-modal-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FormField label="Nombre" palette={palette}>
          <input value={form.host_name} onChange={e => set('host_name', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="Ej: Hugo Domínguez" />
        </FormField>
        <FormField label="Rol" palette={palette}>
          <input value={form.host_role} onChange={e => set('host_role', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="Fundador y mentor" />
        </FormField>
      </div>

      <FormField label="Bio" palette={palette}>
        <textarea value={form.host_bio} onChange={e => set('host_bio', e.target.value)}
          {...accentFocus(palette)}
          style={{ ...inputStyle(palette), minHeight: 90, resize: 'vertical', fontFamily: 'inherit' }}
          placeholder="2-3 líneas sobre ti." />
      </FormField>

      <div className="mid-about-modal-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FormField label="Instagram" palette={palette}>
          <input value={form.host_instagram} onChange={e => set('host_instagram', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="@usuario o URL" />
        </FormField>
        <FormField label="YouTube" palette={palette}>
          <input value={form.host_youtube} onChange={e => set('host_youtube', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="https://youtube.com/@…" />
        </FormField>
        <FormField label="TikTok" palette={palette}>
          <input value={form.host_tiktok} onChange={e => set('host_tiktok', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="@usuario o URL" />
        </FormField>
        <FormField label="Web" palette={palette}>
          <input value={form.host_website} onChange={e => set('host_website', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="https://tu-web.com" />
        </FormField>
      </div>

      <SectionHeader palette={palette} label="CTA visitantes (sin sesión)" />
      <div className="mid-about-modal-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <FormField label="Título" palette={palette}>
          <input value={form.about_cta_title} onChange={e => set('about_cta_title', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="¿Te interesa unirte?" />
        </FormField>
        <FormField label="Botón" palette={palette}>
          <input value={form.about_cta_button} onChange={e => set('about_cta_button', e.target.value)}
            {...accentFocus(palette)} style={inputStyle(palette)} placeholder="Crear cuenta gratis" />
        </FormField>
      </div>
      <FormField label="Subtítulo" palette={palette}>
        <textarea value={form.about_cta_subtitle} onChange={e => set('about_cta_subtitle', e.target.value)}
          {...accentFocus(palette)}
          style={{ ...inputStyle(palette), minHeight: 64, resize: 'vertical', fontFamily: 'inherit' }}
          placeholder="Crea tu cuenta gratis y empieza a explorar la comunidad." />
      </FormField>

      {err && (
        <div style={{
          marginTop: 10, padding: '8px 12px', borderRadius: 6, fontSize: 13,
          background: `${palette.error}15`, color: palette.error,
          border: `1px solid ${palette.error}40`,
        }}>{err}</div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button onClick={onClose} disabled={saving} style={btnSecondary(palette)}>Cancelar</button>
        <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </Modal>
  )
}
