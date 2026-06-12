// /mid/<slug>/comunidad — communities estilo Discord/Skool.
//
// 3 niveles de vista:
//   0. CommunityGrid — grid de communities (cards cuadrados Skool). Vista
//      por defecto. Cada card → entra a la community.
//   1. ChannelList — lista de canales de la community activa con preview
//      del último mensaje. Click → abre chat.
//   2. ChatView — chat individual del canal.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Send, Trash2, Paperclip, X, MessageCircle, Hash, Users, Lock } from 'lucide-react'
import { midFetch, loadSession } from './midSession'
import { Modal, FormField, inputStyle, btnPrimary, btnSecondary, btnIcon, Skeleton, SkeletonStyles, EmptyTile, FadeInStyles, CardHoverStyles, accentFocus } from './midUI'
import MidGateModal from './MidGateModal'

const POLL_MS = 5000

export default function MidComunidad() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const navigate = useNavigate()
  const [communities, setCommunities] = useState(null)
  const [activeCommunityId, setActiveCommunityId] = useState(null)
  const [channels, setChannels] = useState(null)
  const [activeChannelId, setActiveChannelId] = useState(null)
  // Gate modal — se abre al pulsar un canal con channel.locked=true.
  const [gate, setGate] = useState(null)

  // Channel create modal (admin)
  const [chModal, setChModal] = useState(false)
  const [chForm, setChForm] = useState({ name: '', description: '' })
  const [chSaving, setChSaving] = useState(false)
  const [chErr, setChErr] = useState('')

  // Community create modal (admin)
  const [coModal, setCoModal] = useState(false)
  const [coForm, setCoForm] = useState({ name: '', description: '' })
  const [coSaving, setCoSaving] = useState(false)
  const [coErr, setCoErr] = useState('')

  const isAdmin = session?.user?.role === 'admin'

  // Catálogo público: visitante sin sesión ve el grid de comunidades (las
  // atadas a routes publicadas). Al pulsar entrar a una community → /register.
  const openCommunity = (id) => {
    if (!session) {
      navigate(`/mid/${clientSlug}/register`)
      return
    }
    setActiveCommunityId(id)
  }

  // ── Load communities ──
  const loadCommunities = useCallback(async () => {
    try {
      const r = await midFetch(clientSlug, `/api/mid/communities?tenantSlug=${clientSlug}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setCommunities(j.communities || [])
    } catch (e) {
      console.error('loadCommunities', e)
      setCommunities([])
    }
  }, [clientSlug])

  useEffect(() => { loadCommunities() }, [loadCommunities])

  // ── Load channels list (de la community activa) ──
  const loadChannels = useCallback(async () => {
    if (!activeCommunityId) { setChannels(null); return }
    try {
      const r = await midFetch(clientSlug, `/api/mid/channels?tenantSlug=${clientSlug}&communityId=${activeCommunityId}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setChannels(j.channels || [])
    } catch (e) {
      console.error('loadChannels', e)
      setChannels([])
    }
  }, [clientSlug, activeCommunityId])

  useEffect(() => { loadChannels() }, [loadChannels])

  // Poll list slowly cuando estamos en la lista (no en un chat) para
  // refrescar previews del último mensaje.
  useEffect(() => {
    if (activeChannelId || !activeCommunityId) return
    const t = setInterval(loadChannels, 10000)
    return () => clearInterval(t)
  }, [activeChannelId, activeCommunityId, loadChannels])

  // ── Create community (admin) ──
  const createCommunity = async () => {
    if (!coForm.name.trim()) { setCoErr('Nombre requerido'); return }
    setCoSaving(true); setCoErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/communities', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: clientSlug, ...coForm }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setCoModal(false)
      setCoForm({ name: '', description: '' })
      await loadCommunities()
      setActiveCommunityId(j.community.id)
    } catch (e) {
      setCoErr(e?.message || 'Error')
    } finally {
      setCoSaving(false)
    }
  }

  // ── Create channel (admin) ──
  const createChannel = async () => {
    if (!chForm.name.trim()) { setChErr('Nombre requerido'); return }
    if (!activeCommunityId) { setChErr('Selecciona una comunidad primero'); return }
    setChSaving(true); setChErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/channels', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: clientSlug, communityId: activeCommunityId, ...chForm }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setChModal(false)
      setChForm({ name: '', description: '' })
      loadChannels()
      // Auto-abrir el canal nuevo para que el admin empiece a usarlo.
      setActiveChannelId(j.channel.id)
    } catch (e) {
      setChErr(e?.message || 'Error')
    } finally {
      setChSaving(false)
    }
  }

  const deleteCommunity = async (co) => {
    if (!confirm(`¿Borrar la comunidad "${co.name}"? Sus canales y mensajes se ocultan (soft delete).`)) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/communities?id=${co.id}&tenantSlug=${clientSlug}`, {
        method: 'DELETE',
      })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j?.error || 'Error')
      }
      if (activeCommunityId === co.id) {
        setActiveCommunityId(null)
        setChannels(null)
      }
      loadCommunities()
    } catch (e) {
      alert(`Error: ${e.message}`)
    }
  }

  const deleteChannel = async (ch) => {
    if (!confirm(`¿Borrar canal "${ch.name}"? Los mensajes se conservan en histórico.`)) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/channels?id=${ch.id}&tenantSlug=${clientSlug}`, {
        method: 'DELETE',
      })
      if (!r.ok) throw new Error('Error')
      loadChannels()
      if (activeChannelId === ch.id) setActiveChannelId(null)
    } catch (e) {
      alert(`Error: ${e.message}`)
    }
  }

  // ── Loading communities ──
  if (!communities) {
    return (
      <div>
        <SkeletonStyles />
        <Skeleton palette={palette} width={200} height={28} style={{ marginBottom: 18 }} />
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} palette={palette} width="100%" height={180} radius={14} style={{ display: 'block' }} />
          ))}
        </div>
      </div>
    )
  }

  // ── Vista C: chat individual ──
  if (activeChannelId && channels) {
    const ch = channels.find(c => c.id === activeChannelId)
    if (ch) {
      return (
        <ChatView
          channel={ch}
          clientSlug={clientSlug}
          session={session}
          palette={palette}
          isAdmin={isAdmin}
          onBack={() => { setActiveChannelId(null); loadChannels() }}
          onDeleteChannel={() => deleteChannel(ch)}
        />
      )
    }
  }

  // ── Vista B: lista de canales de la community activa ──
  if (activeCommunityId) {
    const community = communities.find(c => c.id === activeCommunityId)
    return (
      <div>
        <button onClick={() => { setActiveCommunityId(null); setChannels(null) }}
          style={{
            background: 'transparent', border: 'none', color: palette.textDim,
            cursor: 'pointer', padding: 0, marginBottom: 14,
            display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5,
          }}>
          <ArrowLeft size={14} /> Comunidades
        </button>

        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 20, flexWrap: 'wrap', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <CommunityIcon name={community?.name || '?'} cover={community?.cover_url} palette={palette} size={48} />
            <div>
              <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 2px', letterSpacing: '-0.02em' }}>
                {community?.name || 'Comunidad'}
              </h1>
              {community?.description && (
                <p style={{ color: palette.textDim, margin: 0, fontSize: 13 }}>{community.description}</p>
              )}
            </div>
          </div>
          {isAdmin && (
            <button onClick={() => setChModal(true)} style={btnPrimary(palette)}>
              <Plus size={15} /> Canal
            </button>
          )}
        </div>

        {!channels && (
          <>
            <SkeletonStyles />
            <div style={{ background: palette.surface, border: `1px solid ${palette.border}`, borderRadius: 14, overflow: 'hidden' }}>
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} style={{ display: 'flex', gap: 14, padding: '14px 16px', borderBottom: i === 2 ? 'none' : `1px solid ${palette.border}` }}>
                  <Skeleton palette={palette} width={48} height={48} radius={24} />
                  <div style={{ flex: 1 }}>
                    <Skeleton palette={palette} width="35%" height={15} style={{ marginBottom: 6 }} />
                    <Skeleton palette={palette} width="70%" height={12} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {channels && channels.length === 0 && (
          <EmptyTile palette={palette}
            icon={<MessageCircle size={28} />}
            title={isAdmin ? 'Crea el primer canal' : 'Sin canales todavía'}
            description={isAdmin
              ? 'Los canales agrupan conversaciones de esta comunidad. Crea uno para empezar.'
              : 'El equipo activará los canales pronto. Vuelve más tarde.'}
            action={isAdmin && (
              <button onClick={() => setChModal(true)} style={btnPrimary(palette)}>
                <Plus size={14} /> Crear canal
              </button>
            )}
          />
        )}

        {channels && channels.length > 0 && (
          <>
            <FadeInStyles />
            <div style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 14, overflow: 'hidden',
            }}>
              {channels.map((c, idx) => (
                <div key={c.id} className="mid-fade-in" style={{ animationDelay: `${idx * 30}ms` }}>
                  <ChannelRow
                    channel={c}
                    palette={palette}
                    isLast={idx === channels.length - 1}
                    onOpen={() => {
                      // Canal bloqueado → abrir formulario de acceso en vez del chat.
                      // Admin pasa siempre (puede comprobar el contenido del canal).
                      if (c.locked && !isAdmin) {
                        setGate({ id: c.id, name: c.name })
                      } else {
                        setActiveChannelId(c.id)
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          </>
        )}

        {chModal && (
          <Modal palette={palette} title="Nuevo canal" onClose={() => setChModal(false)}>
            <FormField label="Nombre del canal *" palette={palette}>
              <input value={chForm.name} onChange={e => setChForm(f => ({ ...f, name: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="general, avisos, off-topic…" autoFocus />
              <div style={{ fontSize: 11, color: palette.textMuted, marginTop: 4 }}>
                Solo letras, números, guión y guión bajo. Lo demás se normaliza.
              </div>
            </FormField>
            <FormField label="Descripción" palette={palette}>
              <input value={chForm.description} onChange={e => setChForm(f => ({ ...f, description: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="Para qué sirve este canal" />
            </FormField>
            {chErr && (
              <div style={{
                marginTop: 8, padding: '8px 12px', borderRadius: 6, fontSize: 13,
                background: `${palette.error}15`, color: palette.error,
                border: `1px solid ${palette.error}40`,
              }}>{chErr}</div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button onClick={() => setChModal(false)} disabled={chSaving} style={btnSecondary(palette)}>Cancelar</button>
              <button onClick={createChannel} disabled={chSaving} style={btnPrimary(palette)}>
                {chSaving ? 'Creando…' : 'Crear canal'}
              </button>
            </div>
          </Modal>
        )}
      </div>
    )
  }

  // ── Vista A: grid de communities (cards cuadrados Skool) ──
  return (
    <div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
        marginBottom: 24, flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
            Comunidad
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 14 }}>
            {communities.length} {communities.length === 1 ? 'comunidad' : 'comunidades'} · entra para ver canales
          </p>
        </div>
        {isAdmin && (
          <button onClick={() => setCoModal(true)} style={btnPrimary(palette)}>
            <Plus size={15} /> Comunidad
          </button>
        )}
      </div>

      {communities.length === 0 ? (
        <EmptyTile palette={palette}
          icon={<Users size={28} />}
          title={isAdmin
            ? 'Crea la primera comunidad'
            : !session
              ? 'Aún no hay comunidades públicas'
              : 'Suscríbete a una formación para entrar'}
          description={isAdmin
            ? 'Las comunidades agrupan canales (chat). Cada formación crea su propia comunidad automáticamente.'
            : !session
              ? 'Crea tu cuenta y descubre lo que hay dentro.'
              : 'Cada comunidad está atada a una formación. Inscríbete a una formación gratuita o desbloquea una de pago y tendrás acceso a su comunidad.'}
          action={isAdmin ? (
            <button onClick={() => setCoModal(true)} style={btnPrimary(palette)}>
              <Plus size={14} /> Crear comunidad
            </button>
          ) : !session ? (
            <a href={`/mid/${clientSlug}/register`} style={{
              ...btnPrimary(palette), textDecoration: 'none', display: 'inline-flex', gap: 6,
            }}>Crear cuenta gratis</a>
          ) : (
            <a href={`/mid/${clientSlug}/formacion`} style={{
              ...btnPrimary(palette), textDecoration: 'none', display: 'inline-flex', gap: 6,
            }}>Ver formaciones</a>
          )}
        />
      ) : (
        <>
          <CardHoverStyles />
          <FadeInStyles />
          <div style={{
            display: 'grid', gap: 14,
            gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
          }}>
            {communities.map((c, idx) => (
              <div key={c.id} className="mid-fade-in" style={{ animationDelay: `${idx * 30}ms` }}>
                <CommunityCard community={c} palette={palette} isAdmin={isAdmin}
                  onOpen={() => openCommunity(c.id)}
                  onDelete={() => deleteCommunity(c)} />
              </div>
            ))}
          </div>
        </>
      )}

      {coModal && (
        <Modal palette={palette} title="Nueva comunidad" onClose={() => setCoModal(false)}>
          <FormField label="Nombre *" palette={palette}>
            <input value={coForm.name} onChange={e => setCoForm(f => ({ ...f, name: e.target.value }))}
              {...accentFocus(palette)}
              style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
              placeholder="Ej: Bootcamp 2026" autoFocus />
          </FormField>
          <FormField label="Descripción" palette={palette}>
            <input value={coForm.description} onChange={e => setCoForm(f => ({ ...f, description: e.target.value }))}
              {...accentFocus(palette)}
              style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
              placeholder="De qué va esta comunidad" />
          </FormField>
          {coErr && (
            <div style={{
              marginTop: 8, padding: '8px 12px', borderRadius: 6, fontSize: 13,
              background: `${palette.error}15`, color: palette.error,
              border: `1px solid ${palette.error}40`,
            }}>{coErr}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button onClick={() => setCoModal(false)} disabled={coSaving} style={btnSecondary(palette)}>Cancelar</button>
            <button onClick={createCommunity} disabled={coSaving} style={btnPrimary(palette)}>
              {coSaving ? 'Creando…' : 'Crear comunidad'}
            </button>
          </div>
        </Modal>
      )}

      <MidGateModal
        open={!!gate}
        onClose={() => setGate(null)}
        palette={palette}
        clientSlug={clientSlug}
        source="channel_locked"
        referenceId={gate?.id}
        referenceLabel={gate ? `#${gate.name}` : ''}
        prefillName={session?.user?.name || ''}
        prefillEmail={session?.user?.email || ''}
      />
    </div>
  )
}

// ── CommunityCard: card cuadrado estilo Skool ────────────────────────────

function CommunityCard({ community, palette, isAdmin, onOpen, onDelete }) {
  return (
    <div className="mid-card-hover" style={{
      position: 'relative',
      background: palette.surface, border: `1px solid ${palette.border}`,
      borderRadius: 14, overflow: 'hidden',
    }}>
      {isAdmin && (
        <button onClick={(e) => { e.stopPropagation(); onDelete() }}
          title="Borrar comunidad"
          style={{
            position: 'absolute', top: 8, right: 8, zIndex: 2,
            width: 28, height: 28, borderRadius: 8,
            background: 'rgba(0,0,0,0.55)', color: '#fff', backdropFilter: 'blur(6px)',
            border: 'none', cursor: 'pointer',
            display: 'grid', placeItems: 'center', transition: 'background .15s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = palette.error}
          onMouseLeave={e => e.currentTarget.style.background = 'rgba(0,0,0,0.55)'}
        ><Trash2 size={13} /></button>
      )}
      <button onClick={onOpen} style={{
        width: '100%', padding: 0, cursor: 'pointer', textAlign: 'left',
        background: 'transparent', border: 'none', color: 'inherit',
        display: 'flex', flexDirection: 'column',
      }}>
        <div style={{
          aspectRatio: '1 / 1', position: 'relative', width: '100%',
          background: community.cover_url
            ? `linear-gradient(180deg, rgba(0,0,0,0.1) 50%, rgba(0,0,0,0.5) 100%), url(${community.cover_url}) center/cover`
            : `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accent2 || palette.accent} 100%)`,
          display: 'grid', placeItems: 'center', color: '#fff',
        }}>
          {!community.cover_url && (
            <div style={{
              fontSize: 38, fontWeight: 800, letterSpacing: '-0.04em',
              textShadow: '0 2px 8px rgba(0,0,0,0.2)',
            }}>{(community.name || '?').charAt(0).toUpperCase()}</div>
          )}
          <div style={{
            position: 'absolute', bottom: 8, right: 8,
            background: 'rgba(0,0,0,0.55)', color: '#fff', backdropFilter: 'blur(6px)',
            padding: '3px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', gap: 4,
          }}>
            <Hash size={10} /> {community.channels_count || 0}
          </div>
        </div>
        <div style={{ padding: '10px 12px 12px', width: '100%', boxSizing: 'border-box' }}>
          <div style={{
            fontSize: 14, fontWeight: 700, color: palette.text,
            letterSpacing: '-0.01em', overflow: 'hidden',
            textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{community.name}</div>
          {community.description && (
            <div style={{
              fontSize: 12, color: palette.textDim, marginTop: 2,
              display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
              overflow: 'hidden', lineHeight: 1.35,
            }}>{community.description}</div>
          )}
        </div>
      </button>
    </div>
  )
}

// ── CommunityIcon: avatar pequeño para el header del view canales ──────────

function CommunityIcon({ name, cover, palette, size = 40 }) {
  if (cover) {
    return (
      <div style={{
        width: size, height: size, borderRadius: 12, flexShrink: 0,
        background: `url(${cover}) center/cover`,
        boxShadow: `0 4px 10px rgba(0,0,0,0.15)`,
      }} />
    )
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: 12, flexShrink: 0,
      background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
      color: '#fff',
      display: 'grid', placeItems: 'center',
      fontWeight: 800, fontSize: size * 0.42,
      boxShadow: `0 4px 10px ${palette.accent}30`,
    }}>{(name || '?').charAt(0).toUpperCase()}</div>
  )
}

// ── ChannelRow: una fila de la lista, estilo WhatsApp ──────────────────

function ChannelRow({ channel, palette, isLast, onOpen }) {
  const last = channel.last_message
  const preview = useMemo(() => {
    if (!last) return 'Sin mensajes todavía'
    if (!last.content && last.has_attachments) return '📎 Adjunto'
    const c = (last.content || '').replace(/\n+/g, ' ').slice(0, 80)
    return last.author_name ? `${last.author_name}: ${c}` : c
  }, [last])
  const time = useMemo(() => {
    if (!last?.created_at) return ''
    const d = new Date(last.created_at)
    const now = new Date()
    const sameDay = d.toDateString() === now.toDateString()
    if (sameDay) return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1)
    if (d.toDateString() === yesterday.toDateString()) return 'Ayer'
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })
  }, [last])
  const initial = (channel.name || '?').charAt(0).toUpperCase()

  return (
    <button
      onClick={onOpen}
      style={{
        display: 'flex', alignItems: 'center', gap: 14, width: '100%',
        padding: '14px 16px', background: 'transparent',
        border: 'none', borderBottom: isLast ? 'none' : `1px solid ${palette.border}`,
        cursor: 'pointer', textAlign: 'left', color: palette.text,
        transition: 'background .12s',
      }}
      onMouseEnter={e => e.currentTarget.style.background = palette.surfaceHi}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
    >
      <div style={{
        width: 48, height: 48, borderRadius: '50%', flexShrink: 0,
        background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
        color: '#fff',
        display: 'grid', placeItems: 'center',
        fontWeight: 700, fontSize: 19,
        boxShadow: `0 4px 10px ${palette.accent}30`,
      }}>{initial}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{
            fontWeight: 600, fontSize: 15,
            color: channel.locked ? palette.textDim : palette.text,
            display: 'inline-flex', alignItems: 'center', gap: 6,
          }}>
            {channel.locked && (
              <Lock size={13} style={{ color: palette.textMuted }} />
            )}
            # {channel.name}
          </span>
          <span style={{
            marginLeft: 'auto', flexShrink: 0,
            color: palette.textMuted, fontSize: 12,
          }}>{channel.locked ? 'Bloqueado' : time}</span>
        </div>
        <div style={{
          color: palette.textDim, fontSize: 13, marginTop: 2,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {channel.locked
            ? 'Solicita acceso al equipo para entrar a este canal.'
            : preview}
        </div>
      </div>
    </button>
  )
}

// ── ChatView: pantalla de un chat individual ────────────────────────────

function ChatView({ channel, clientSlug, session, palette, isAdmin, onBack, onDeleteChannel }) {
  const [messages, setMessages] = useState([])
  const [members, setMembers] = useState([])
  const [me, setMe] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sendErr, setSendErr] = useState('')

  // Composer
  const [draft, setDraft] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [draftAtts, setDraftAtts] = useState([])
  const [uploading, setUploading] = useState(false)
  const [mentionState, setMentionState] = useState({ open: false, query: '', start: 0 })

  const endRef = useRef(null)
  const textareaRef = useRef(null)
  const containerRef = useRef(null)
  // Track si el user está cerca del final — solo entonces auto-scrollamos
  // al recibir mensajes nuevos (no interrumpe la lectura de mensajes viejos).
  const stickyBottom = useRef(true)

  // Load mensajes (con since= incremental)
  const loadMessages = useCallback(async (incremental = false) => {
    if (!channel?.id) return
    try {
      const sinceParam = incremental && messages.length
        ? `&since=${encodeURIComponent(messages[messages.length - 1].created_at)}`
        : ''
      const r = await midFetch(clientSlug, `/api/mid/messages?tenantSlug=${clientSlug}&channelId=${channel.id}${sinceParam}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      if (incremental) {
        if (j.messages?.length) setMessages(prev => [...prev, ...j.messages])
      } else {
        setMessages(j.messages || [])
      }
      if (j.members) setMembers(j.members)
      if (j.me) setMe(j.me)
    } catch (e) {
      console.error('loadMessages', e)
    } finally {
      if (!incremental) setLoading(false)
    }
  }, [clientSlug, channel?.id, messages])

  // Initial fetch
  useEffect(() => {
    setLoading(true); setMessages([])
    loadMessages(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel?.id])

  // Polling 5s
  useEffect(() => {
    const t = setInterval(() => loadMessages(true), POLL_MS)
    return () => clearInterval(t)
  }, [loadMessages])

  // Auto-scroll a último mensaje cuando el user está cerca del final
  useEffect(() => {
    if (stickyBottom.current && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [messages.length])

  const onScroll = (e) => {
    const el = e.currentTarget
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    stickyBottom.current = distFromBottom < 120
  }

  // Send
  const send = useCallback(async () => {
    if (!draft.trim() && draftAtts.length === 0) return
    if (drafting) return
    setDrafting(true); setSendErr('')
    try {
      const mentionIds = []
      const pattern = /@([a-zA-ZáéíóúñÁÉÍÓÚÑ0-9_.-]+)/g
      let m
      while ((m = pattern.exec(draft)) !== null) {
        const target = m[1].toLowerCase()
        const found = members.find(u =>
          (u.name || '').toLowerCase().replace(/\s+/g, '') === target.replace(/\s+/g, '')
          || (u.email || '').toLowerCase().startsWith(target)
        )
        if (found && !mentionIds.includes(found.id)) mentionIds.push(found.id)
      }
      const r = await midFetch(clientSlug, '/api/mid/messages', {
        method: 'POST',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          channelId: channel.id,
          content: draft,
          mentions: mentionIds,
          attachments: draftAtts,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      setMessages(prev => [...prev, j.message])
      stickyBottom.current = true
      setDraft(''); setDraftAtts([])
      setMentionState({ open: false, query: '', start: 0 })
    } catch (e) {
      setSendErr(e?.message || 'Error enviando')
    } finally { setDrafting(false) }
  }, [draft, draftAtts, drafting, clientSlug, channel?.id, members])

  const removeMessage = async (msg) => {
    if (!confirm('¿Borrar este mensaje?')) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/messages?id=${msg.id}&tenantSlug=${clientSlug}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Error')
      setMessages(prev => prev.filter(m => m.id !== msg.id))
    } catch (e) { alert(`Error: ${e.message}`) }
  }

  const onFilePick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const sess = loadSession(clientSlug)
      const fd = new FormData()
      fd.append('file', file); fd.append('tenantSlug', clientSlug); fd.append('channelId', channel.id)
      const r = await fetch('/api/mid/upload', {
        method: 'POST', body: fd,
        headers: { Authorization: `Bearer ${sess?.token}` },
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setDraftAtts(prev => [...prev, j])
    } catch (e) { alert(`Error subiendo: ${e.message}`) }
    finally { setUploading(false) }
  }

  // Mention autocomplete
  const filteredMentions = useMemo(() => {
    if (!mentionState.open) return []
    const q = mentionState.query.toLowerCase()
    return members
      .filter(u => (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
      .slice(0, 6)
  }, [mentionState, members])

  const onTextChange = (e) => {
    const v = e.target.value
    setDraft(v)
    const caret = e.target.selectionStart || v.length
    const before = v.slice(0, caret)
    const m = before.match(/@([a-zA-ZáéíóúñÁÉÍÓÚÑ0-9_.-]*)$/)
    if (m) setMentionState({ open: true, query: m[1], start: caret - m[0].length })
    else setMentionState({ open: false, query: '', start: 0 })
  }
  const insertMention = (u) => {
    const display = (u.name || u.email).replace(/\s+/g, '')
    const before = draft.slice(0, mentionState.start)
    const after = draft.slice(mentionState.start + 1 + mentionState.query.length)
    setDraft(`${before}@${display} ${after}`)
    setMentionState({ open: false, query: '', start: 0 })
    textareaRef.current?.focus()
  }

  // Member sidebar toggle — abierto por defecto en desktop, cerrado en mobile.
  const [showMembers, setShowMembers] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 860 : true)

  return (
    <div style={{
      display: 'flex', gap: 12,
      height: 'calc(100vh - 180px)', minHeight: 500,
    }}>
    <div className="mid-chat-shell" style={{
      display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0,
      background: palette.bg2, border: `1px solid ${palette.border}`,
      borderRadius: 14, overflow: 'hidden',
    }}>
      {/* Header con back + nombre */}
      <header style={{
        padding: '12px 14px', borderBottom: `1px solid ${palette.border}`,
        display: 'flex', alignItems: 'center', gap: 10, background: palette.surface,
        flexShrink: 0,
      }}>
        <button onClick={onBack} title="Volver" style={{
          ...btnIcon(palette), padding: 8,
        }}>
          <ArrowLeft size={16} />
        </button>
        <div style={{
          width: 36, height: 36, borderRadius: '50%',
          background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
          color: '#fff',
          display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 15,
          flexShrink: 0,
          boxShadow: `0 3px 8px ${palette.accent}30`,
        }}>{(channel?.name || '?').charAt(0).toUpperCase()}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, color: palette.text, fontSize: 15 }}>
            # {channel?.name}
          </div>
          {channel?.description && (
            <div style={{
              fontSize: 12, color: palette.textMuted,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{channel.description}</div>
          )}
        </div>
        <button onClick={() => setShowMembers(v => !v)} title="Mostrar miembros"
          style={{ ...btnIcon(palette), padding: 6 }}>
          <Users size={14} />
        </button>
        {isAdmin && (
          <button onClick={onDeleteChannel} title="Borrar canal"
            style={{ ...btnIcon(palette, true), padding: 6 }}>
            <Trash2 size={13} />
          </button>
        )}
      </header>

      {/* Mensajes scroll */}
      <div ref={containerRef} onScroll={onScroll} style={{
        flex: 1, overflowY: 'auto', padding: '16px 12px',
        display: 'flex', flexDirection: 'column', gap: 6,
      }}>
        {loading && (
          <>
            <SkeletonStyles />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: i % 2 ? 'flex-end' : 'flex-start' }}>
                <Skeleton palette={palette} width={`${40 + (i * 8) % 30}%`} height={32} radius={16} />
              </div>
            ))}
          </>
        )}
        {!loading && messages.length === 0 && (
          <div style={{ textAlign: 'center', padding: '36px 20px', color: palette.textMuted }}>
            <div style={{
              fontSize: 28, marginBottom: 10,
              display: 'inline-grid', placeItems: 'center',
              width: 56, height: 56, borderRadius: 14,
              background: `${palette.accent}15`, color: palette.accent,
            }}>💬</div>
            <p style={{ margin: 0, fontSize: 14 }}>Sé el primero en escribir aquí.</p>
          </div>
        )}
        {messages.map((msg, i) => {
          const prev = messages[i - 1]
          const sameAuthor = prev && prev.user_id === msg.user_id
            && (new Date(msg.created_at) - new Date(prev.created_at)) < 5 * 60 * 1000
          const mine = msg.user_id === me?.id
          const canDelete = mine || isAdmin
          return (
            <Bubble
              key={msg.id}
              msg={msg}
              members={members}
              palette={palette}
              mine={mine}
              compact={sameAuthor}
              canDelete={canDelete}
              onDelete={() => removeMessage(msg)}
            />
          )
        })}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div style={{
        padding: 10, borderTop: `1px solid ${palette.border}`,
        background: palette.surface, position: 'relative', flexShrink: 0,
      }}>
        {mentionState.open && filteredMentions.length > 0 && (
          <div style={{
            position: 'absolute', bottom: '100%', left: 10, right: 10,
            background: palette.bg2, border: `1px solid ${palette.border}`,
            borderRadius: 8, padding: 6, maxHeight: 200, overflowY: 'auto',
            boxShadow: '0 -4px 20px rgba(0,0,0,0.2)',
          }}>
            {filteredMentions.map(u => (
              <button key={u.id} onClick={() => insertMention(u)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                  padding: '6px 8px', borderRadius: 6, cursor: 'pointer',
                  background: 'transparent', border: 'none', textAlign: 'left',
                  color: palette.text, fontSize: 13,
                }}
                onMouseEnter={e => e.currentTarget.style.background = palette.surfaceHi}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <div style={{
                  width: 22, height: 22, borderRadius: '50%',
                  background: palette.accent, color: palette.bg,
                  display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 11,
                }}>{(u.name || u.email || '?').charAt(0).toUpperCase()}</div>
                <span>{u.name || u.email}</span>
                {u.role === 'admin' && (
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: palette.accent, fontWeight: 600 }}>ADMIN</span>
                )}
              </button>
            ))}
          </div>
        )}

        {draftAtts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {draftAtts.map((a, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: palette.bg, border: `1px solid ${palette.border}`,
                borderRadius: 6, padding: '3px 8px', fontSize: 12, color: palette.textDim,
              }}>
                <Paperclip size={10} /> {a.filename}
                <button onClick={() => setDraftAtts(p => p.filter((_, idx) => idx !== i))}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: palette.textMuted, padding: 0 }}>
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
          <label style={{ ...btnIcon(palette), cursor: uploading ? 'wait' : 'pointer', padding: 9 }}>
            <Paperclip size={15} />
            <input type="file" accept="image/*,application/pdf" onChange={onFilePick} hidden disabled={uploading} />
          </label>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={onTextChange}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !mentionState.open) {
                e.preventDefault(); send()
              }
            }}
            {...accentFocus(palette)}
            placeholder={`Mensaje a #${channel?.name || ''}`}
            rows={1}
            style={{
              flex: 1, resize: 'none',
              padding: '10px 14px', borderRadius: 20,
              background: palette.bg, color: palette.text,
              border: `1px solid ${palette.border}`,
              fontSize: 14, fontFamily: 'inherit', outline: 'none',
              maxHeight: 140, lineHeight: 1.4,
              transition: 'border-color .15s, box-shadow .15s',
            }}
          />
          <button onClick={send} disabled={drafting || (!draft.trim() && draftAtts.length === 0)}
            style={{
              ...btnPrimary(palette), padding: 0,
              borderRadius: '50%', width: 40, height: 40,
              opacity: drafting ? 0.6 : 1,
              background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
              boxShadow: `0 4px 12px ${palette.accent}40`,
              display: 'inline-grid', placeItems: 'center',
            }}>
            <Send size={15} />
          </button>
        </div>
        {sendErr && (
          <div style={{ marginTop: 6, color: palette.error, fontSize: 12 }}>{sendErr}</div>
        )}
      </div>
    </div>
    {showMembers && (
      <MembersSidebar members={members} meId={me?.id} palette={palette} />
    )}
    </div>
  )
}

// ── MembersSidebar: panel derecho estilo Discord con miembros del tenant ──

function MembersSidebar({ members, meId, palette }) {
  // Agrupamos admins arriba, miembros debajo. No tenemos presence real —
  // todos se muestran como disponibles con dot tenue.
  const grouped = useMemo(() => {
    const admins = members.filter(m => m.role === 'admin')
    const regular = members.filter(m => m.role !== 'admin')
    const byName = (a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || '')
    return { admins: admins.sort(byName), regular: regular.sort(byName) }
  }, [members])

  return (
    <aside className="mid-members-sidebar" style={{
      width: 240, flexShrink: 0,
      background: palette.bg2, border: `1px solid ${palette.border}`,
      borderRadius: 14, overflow: 'hidden',
      display: 'flex', flexDirection: 'column',
    }}>
      <div style={{
        padding: '12px 14px', borderBottom: `1px solid ${palette.border}`,
        background: palette.surface, flexShrink: 0,
        display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <Users size={14} style={{ color: palette.textDim }} />
        <div style={{ fontWeight: 600, fontSize: 13, color: palette.text }}>
          Miembros — {members.length}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
        {grouped.admins.length > 0 && (
          <MembersGroup label="Administradores" users={grouped.admins} meId={meId} palette={palette} />
        )}
        {grouped.regular.length > 0 && (
          <MembersGroup label="Miembros" users={grouped.regular} meId={meId} palette={palette} />
        )}
        {members.length === 0 && (
          <div style={{ padding: '20px 14px', color: palette.textMuted, fontSize: 12, textAlign: 'center' }}>
            Sin miembros todavía.
          </div>
        )}
      </div>
    </aside>
  )
}

function MembersGroup({ label, users, meId, palette }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{
        padding: '6px 14px 4px', fontSize: 10, fontWeight: 700,
        color: palette.textMuted, textTransform: 'uppercase', letterSpacing: '0.06em',
      }}>{label} — {users.length}</div>
      {users.map(u => {
        const display = u.name || u.email
        const initial = (display || '?').charAt(0).toUpperCase()
        return (
          <div key={u.id} style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '5px 14px',
            color: u.id === meId ? palette.text : palette.textDim,
            fontSize: 13,
          }}>
            <div style={{ position: 'relative', flexShrink: 0 }}>
              {u.avatar_url ? (
                <img src={u.avatar_url} alt="" style={{
                  width: 26, height: 26, borderRadius: '50%', objectFit: 'cover',
                  border: `1px solid ${palette.border}`,
                }} />
              ) : (
                <div style={{
                  width: 26, height: 26, borderRadius: '50%',
                  background: u.role === 'admin'
                    ? `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`
                    : palette.surfaceHi,
                  color: u.role === 'admin' ? '#fff' : palette.textDim,
                  display: 'grid', placeItems: 'center',
                  fontWeight: 700, fontSize: 11,
                }}>{initial}</div>
              )}
              <span style={{
                position: 'absolute', bottom: -1, right: -1,
                width: 8, height: 8, borderRadius: '50%',
                background: '#22c55e',
                border: `2px solid ${palette.bg2}`,
              }} />
            </div>
            <span style={{
              flex: 1, fontWeight: u.id === meId ? 600 : 500,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>{display}</span>
            {u.role === 'admin' && (
              <span style={{
                fontSize: 9, fontWeight: 700, letterSpacing: '0.04em',
                background: palette.accent, color: palette.bg,
                padding: '1px 5px', borderRadius: 3,
              }}>ADMIN</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── Bubble: mensaje individual estilo WhatsApp ─────────────────────────

function Bubble({ msg, members, palette, mine, compact, canDelete, onDelete }) {
  const author = msg.author || {}
  const time = useMemo(() => {
    const d = new Date(msg.created_at)
    return d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  }, [msg.created_at])

  // Colores estilo WhatsApp:
  //   - Mensaje propio: gradient accent translúcido (duotone), alineado derecha
  //   - Mensaje ajeno: bg surface neutro, alineado izquierda
  const myBg = `linear-gradient(135deg, ${palette.accent}30, ${palette.accent2 || palette.accent}25)`
  const otherBg = palette.surface
  const bg = mine ? myBg : otherBg
  const myFg = palette.text
  const otherFg = palette.text

  return (
    <div style={{
      display: 'flex',
      justifyContent: mine ? 'flex-end' : 'flex-start',
      marginTop: compact ? 1 : 6,
    }}>
      <div style={{
        maxWidth: '78%', display: 'flex', flexDirection: 'column',
        alignItems: mine ? 'flex-end' : 'flex-start', position: 'relative',
        gap: 1,
      }}>
        {!compact && !mine && (
          <div style={{
            fontSize: 11, color: palette.accent, fontWeight: 600,
            paddingLeft: 14, marginBottom: 2,
          }}>
            {author.name || author.email || 'Usuario'}
            {author.role === 'admin' && (
              <span style={{
                marginLeft: 6, background: palette.accent, color: palette.bg,
                fontSize: 9, padding: '0 5px', borderRadius: 3,
                fontWeight: 700, letterSpacing: '0.04em',
              }}>ADMIN</span>
            )}
          </div>
        )}
        <div style={{
          background: bg,
          color: mine ? myFg : otherFg,
          padding: '8px 12px 4px',
          borderRadius: mine
            ? '16px 16px 4px 16px'
            : '16px 16px 16px 4px',
          fontSize: 14, lineHeight: 1.45,
          wordBreak: 'break-word', whiteSpace: 'pre-wrap',
          position: 'relative',
        }}>
          <div>
            <RenderContent content={msg.content} mentions={msg.mentions || []} members={members} palette={palette} />
          </div>
          {msg.attachments?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {msg.attachments.map((a, i) => (
                <AttachmentPreview key={i} a={a} palette={palette} />
              ))}
            </div>
          )}
          <div style={{
            color: palette.textMuted, fontSize: 10.5,
            marginTop: 4, textAlign: 'right',
            display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4,
          }}>
            {time}
            {canDelete && (
              <button onClick={onDelete} title="Borrar"
                style={{
                  background: 'transparent', border: 'none', cursor: 'pointer',
                  color: palette.textMuted, padding: 0, marginLeft: 4,
                  opacity: 0.6,
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = 1}
                onMouseLeave={e => e.currentTarget.style.opacity = 0.6}
              >
                <Trash2 size={11} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function RenderContent({ content, mentions, members, palette }) {
  if (!content) return null
  const parts = []
  const pattern = /@([a-zA-ZáéíóúñÁÉÍÓÚÑ0-9_.-]+)/g
  let last = 0
  let m
  while ((m = pattern.exec(content)) !== null) {
    if (m.index > last) parts.push({ kind: 'text', text: content.slice(last, m.index) })
    const tag = m[1]
    const target = members.find(u => mentions.includes(u.id) && (
      (u.name || '').replace(/\s+/g, '').toLowerCase() === tag.toLowerCase()
      || (u.email || '').toLowerCase().startsWith(tag.toLowerCase())
    ))
    parts.push({ kind: target ? 'mention' : 'text', text: '@' + tag })
    last = m.index + m[0].length
  }
  if (last < content.length) parts.push({ kind: 'text', text: content.slice(last) })
  return parts.map((p, i) => p.kind === 'mention'
    ? <span key={i} style={{
        background: `${palette.accent}40`, color: palette.accent,
        padding: '1px 5px', borderRadius: 3, fontWeight: 600,
      }}>{p.text}</span>
    : <span key={i}>{p.text}</span>
  )
}

function AttachmentPreview({ a, palette }) {
  if ((a.mime || '').startsWith('image/')) {
    return (
      <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
        <img src={a.url} alt={a.filename}
          style={{
            maxWidth: 280, maxHeight: 220, borderRadius: 10,
            border: `1px solid ${palette.border}`, display: 'block',
          }} />
      </a>
    )
  }
  return (
    <a href={a.url} target="_blank" rel="noopener noreferrer" style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '6px 10px', borderRadius: 8,
      background: palette.bg, border: `1px solid ${palette.border}`,
      color: palette.text, textDecoration: 'none', fontSize: 13,
    }}>
      <Paperclip size={12} /> {a.filename}
    </a>
  )
}
