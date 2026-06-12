// MidSupportWidget — FAB de soporte en /mid/<slug>/*.
//
// Posición: esquina inferior izquierda. Aparece para cualquier user
// logueado (member o admin).
//
// User view: una conversación 1:1 con "el equipo" (cualquier admin del
// tenant). Polling 8s para mensajes nuevos.
//
// Admin view: inbox con todos los threads del tenant. Click en thread
// abre la conversación. Las nuevas respuestas se mandan al user que abrió
// el thread.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, X, ArrowLeft, Send, Inbox } from 'lucide-react'
import { midFetch } from './midSession'

const POLL_MS = 8000

export default function MidSupportWidget({ clientSlug, session, palette, tenantName }) {
  const [open, setOpen] = useState(false)
  // 'user' → conversación propia (member o admin viendo su propia bandeja
  // de soporte). 'inbox' → lista de threads (solo admin). 'thread' → un
  // thread concreto (solo admin tras click en inbox row).
  const [view, setView] = useState('user')
  const [data, setData] = useState(null)
  const [activeThreadId, setActiveThreadId] = useState(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState('')
  const [unread, setUnread] = useState(0)

  const isAdmin = session?.user?.role === 'admin'
  const endRef = useRef(null)

  // ── Load ──────────────────────────────────────────────────────────
  const load = useCallback(async (silent = false) => {
    if (!silent) setErr('')
    try {
      let url = `/api/mid/support?tenantSlug=${clientSlug}`
      if (view === 'inbox') url += '&inbox=1'
      else if (view === 'thread' && activeThreadId) url += `&threadId=${activeThreadId}`
      const r = await midFetch(clientSlug, url)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setData(j)
      // Computa unread del badge según vista
      if (view === 'inbox') {
        const total = (j.threads || []).reduce((acc, t) => acc + (t.unread_for_admin || 0), 0)
        setUnread(total)
      } else if (view === 'user') {
        setUnread(j.thread?.unread_for_user || 0)
      }
    } catch (e) {
      if (!silent) setErr(e?.message || 'Error')
    }
  }, [clientSlug, view, activeThreadId])

  // Poll del badge incluso con widget cerrado (admin recibe notif cuando
  // hay nuevos mensajes).
  useEffect(() => {
    if (!session) return
    if (open) return // mientras abierto, otro useEffect se encarga
    const fetchBadge = async () => {
      try {
        const url = isAdmin
          ? `/api/mid/support?tenantSlug=${clientSlug}&inbox=1`
          : `/api/mid/support?tenantSlug=${clientSlug}`
        const r = await midFetch(clientSlug, url)
        if (!r.ok) return
        const j = await r.json()
        if (isAdmin) {
          const total = (j.threads || []).reduce((acc, t) => acc + (t.unread_for_admin || 0), 0)
          setUnread(total)
        } else {
          setUnread(j.thread?.unread_for_user || 0)
        }
      } catch (e) { if (import.meta.env.DEV) console.debug('badge poll', e?.message) }
    }
    fetchBadge()
    const t = setInterval(fetchBadge, POLL_MS * 2)  // más relajado cuando cerrado
    return () => clearInterval(t)
  }, [session, open, clientSlug, isAdmin])

  // Carga inicial al abrir + cuando cambia view
  useEffect(() => {
    if (!open) return
    if (isAdmin && view === 'user') {
      // Admin acaba de abrir → ir directo a inbox
      setView('inbox')
      return
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view, activeThreadId, isAdmin])

  // Polling activo con widget abierto
  useEffect(() => {
    if (!open) return
    const t = setInterval(() => load(true), POLL_MS)
    return () => clearInterval(t)
  }, [open, load])

  // Auto-scroll al final cuando llegan mensajes nuevos en una conversación
  useEffect(() => {
    if (view === 'inbox') return
    if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [data?.messages?.length, view])

  // Mark as read al abrir thread/user view
  useEffect(() => {
    if (!open) return
    const threadId = view === 'thread' ? activeThreadId : data?.thread?.id
    if (!threadId) return
    midFetch(clientSlug, '/api/mid/support', {
      method: 'PUT',
      body: JSON.stringify({ tenantSlug: clientSlug, threadId, action: 'mark_read' }),
    }).then(() => setUnread(0)).catch(() => {})
  }, [open, view, activeThreadId, data?.thread?.id, clientSlug])

  // ── Send ──────────────────────────────────────────────────────────
  const send = useCallback(async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true); setErr('')
    const targetThreadId = view === 'thread' ? activeThreadId : null
    try {
      const r = await midFetch(clientSlug, '/api/mid/support', {
        method: 'POST',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          content,
          ...(targetThreadId ? { threadId: targetThreadId } : {}),
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setDraft('')
      // Append optimista
      setData(prev => prev ? {
        ...prev,
        messages: [...(prev.messages || []), j.message],
      } : prev)
    } catch (e) {
      setErr(e?.message || 'Error enviando')
    } finally { setSending(false) }
  }, [draft, sending, view, activeThreadId, clientSlug])

  // ── UI ────────────────────────────────────────────────────────────
  if (!session) return null

  return (
    <>
      {/* FAB ─────────────────────────── */}
      <button
        onClick={() => setOpen(o => !o)}
        title={isAdmin ? 'Soporte (admin)' : 'Habla con el equipo'}
        aria-label="Soporte"
        style={{
          position: 'fixed', left: 20, bottom: 20, zIndex: 90,
          width: 54, height: 54, borderRadius: '50%',
          background: open
            ? palette.surfaceHi
            : `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
          color: open ? palette.text : (palette.bg === '#FFFFFF' ? '#fff' : palette.bg),
          border: `1px solid ${open ? palette.border : palette.accent}`,
          cursor: 'pointer',
          display: 'grid', placeItems: 'center',
          boxShadow: open ? 'none' : `0 8px 24px ${palette.accent}55`,
          transition: 'all .2s ease',
        }}
      >
        {open ? <X size={22} /> : <Headphones size={22} />}
        {!open && unread > 0 && (
          <span style={{
            position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20,
            background: '#ef4444', color: '#fff',
            borderRadius: 999, fontSize: 11, fontWeight: 800,
            padding: '0 6px', display: 'grid', placeItems: 'center',
            border: `2px solid ${palette.bg}`,
          }}>{unread > 99 ? '99+' : unread}</span>
        )}
      </button>

      {/* Panel ───────────────────────── */}
      {open && (
        <div
          className="mid-support-panel"
          style={{
            position: 'fixed', left: 20, bottom: 86, zIndex: 89,
            width: 360, maxWidth: 'calc(100vw - 40px)',
            height: 520, maxHeight: 'calc(100vh - 120px)',
            background: palette.bg2, color: palette.text,
            border: `1px solid ${palette.border}`,
            borderRadius: 16, overflow: 'hidden',
            boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
            display: 'flex', flexDirection: 'column',
          }}
        >
          <SupportHeader
            palette={palette}
            view={view}
            tenantName={tenantName}
            data={data}
            isAdmin={isAdmin}
            onBack={() => { setView('inbox'); setActiveThreadId(null) }}
          />

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
            {err && (
              <div style={{
                margin: 10, padding: '8px 12px', borderRadius: 8, fontSize: 12.5,
                background: `${palette.error}15`, color: palette.error,
                border: `1px solid ${palette.error}40`,
              }}>{err}</div>
            )}

            {view === 'inbox' && (
              <InboxView
                palette={palette}
                threads={data?.threads || []}
                onOpenThread={(t) => { setActiveThreadId(t.id); setView('thread') }}
              />
            )}

            {(view === 'user' || view === 'thread') && (
              <ConversationView
                palette={palette}
                messages={data?.messages || []}
                meId={session.user.id}
                endRef={endRef}
                isAdmin={isAdmin}
                viewerUser={data?.thread?.user || null}
              />
            )}
          </div>

          {view !== 'inbox' && (
            <Composer
              palette={palette}
              draft={draft}
              onChange={setDraft}
              onSend={send}
              sending={sending}
            />
          )}
        </div>
      )}

      <style>{`
        @media (max-width: 600px) {
          .mid-support-panel {
            width: calc(100vw - 24px) !important;
            left: 12px !important;
            height: calc(100vh - 110px) !important;
            bottom: 80px !important;
          }
        }
      `}</style>
    </>
  )
}

function SupportHeader({ palette, view, tenantName, data, isAdmin, onBack }) {
  const title = useMemo(() => {
    if (view === 'inbox') return 'Soporte — Bandeja'
    if (view === 'thread') {
      const u = data?.thread?.user
      return u ? (u.name || u.email) : 'Conversación'
    }
    return `Habla con ${tenantName}`
  }, [view, tenantName, data])

  const subtitle = useMemo(() => {
    if (view === 'inbox') return `${(data?.threads || []).length} conversaciones`
    if (view === 'thread') return data?.thread?.user?.email || ''
    return 'Te respondemos en cuanto podamos.'
  }, [view, data])

  return (
    <header style={{
      padding: '14px 16px', borderBottom: `1px solid ${palette.border}`,
      background: palette.surface,
      display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
    }}>
      {isAdmin && view === 'thread' && (
        <button onClick={onBack} title="Volver" style={{
          background: 'transparent', border: 'none', cursor: 'pointer',
          color: palette.textDim, padding: 4,
        }}><ArrowLeft size={16} /></button>
      )}
      <div style={{
        width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
        background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
        color: '#fff', display: 'grid', placeItems: 'center',
      }}>
        {view === 'inbox' ? <Inbox size={16} /> : <Headphones size={16} />}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{
          fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{title}</div>
        <div style={{
          fontSize: 11.5, color: palette.textDim,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{subtitle}</div>
      </div>
    </header>
  )
}

function InboxView({ palette, threads, onOpenThread }) {
  if (threads.length === 0) {
    return (
      <div style={{ padding: '36px 20px', textAlign: 'center', color: palette.textMuted }}>
        <Inbox size={28} style={{ color: palette.textDim, marginBottom: 8 }} />
        <div style={{ fontSize: 13.5, fontWeight: 600, color: palette.text, marginBottom: 4 }}>
          Sin conversaciones todavía
        </div>
        <div style={{ fontSize: 12, color: palette.textDim }}>
          Cuando un miembro abra el widget, aparecerá aquí.
        </div>
      </div>
    )
  }
  return (
    <div style={{ flex: 1 }}>
      {threads.map((t, idx) => {
        const u = t.user || {}
        const display = u.name || u.email || 'Usuario'
        const initial = display.charAt(0).toUpperCase()
        const preview = t.last_message?.content
          ? (t.last_message.sender_role === 'admin' ? 'Tú: ' : '') + t.last_message.content.replace(/\n+/g, ' ').slice(0, 60)
          : 'Sin mensajes'
        const time = t.last_message_at
          ? new Date(t.last_message_at).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
          : ''
        return (
          <button key={t.id} onClick={() => onOpenThread(t)} style={{
            display: 'flex', alignItems: 'center', gap: 12, width: '100%',
            padding: '12px 14px', cursor: 'pointer', textAlign: 'left',
            background: 'transparent', border: 'none', color: palette.text,
            borderBottom: idx === threads.length - 1 ? 'none' : `1px solid ${palette.border}`,
            transition: 'background .15s',
          }}
          onMouseEnter={e => e.currentTarget.style.background = palette.surfaceHi}
          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <div style={{
              width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
              background: u.role === 'admin'
                ? `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`
                : palette.surfaceHi,
              color: u.role === 'admin' ? '#fff' : palette.textDim,
              display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 14,
            }}>{u.avatar_url
              ? <img src={u.avatar_url} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
              : initial}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{
                  fontWeight: 600, fontSize: 13.5,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>{display}</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: palette.textMuted, flexShrink: 0 }}>{time}</span>
              </div>
              <div style={{
                fontSize: 12, color: palette.textDim, marginTop: 2,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{preview}</div>
            </div>
            {t.unread_for_admin > 0 && (
              <span style={{
                background: palette.accent, color: palette.bg,
                fontSize: 10, fontWeight: 800, padding: '2px 7px',
                borderRadius: 999, flexShrink: 0,
              }}>{t.unread_for_admin}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function ConversationView({ palette, messages, meId, endRef }) {
  if (messages.length === 0) {
    return (
      <div style={{ padding: '40px 20px', textAlign: 'center', color: palette.textMuted, flex: 1 }}>
        <Headphones size={28} style={{ color: palette.textDim, marginBottom: 8 }} />
        <div style={{ fontSize: 13, color: palette.textDim }}>
          Escribe tu mensaje abajo y te respondemos.
        </div>
      </div>
    )
  }
  return (
    <div style={{ padding: '12px 12px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
      {messages.map(m => {
        const mine = m.sender_id === meId
        // Color: si es admin (equipo) → tinta accent; si es user → bubble neutro.
        const isAdminMsg = m.sender_role === 'admin'
        const bg = mine
          ? `linear-gradient(135deg, ${palette.accent}30, ${palette.accent2 || palette.accent}25)`
          : palette.surface
        const time = new Date(m.created_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
        return (
          <div key={m.id} style={{
            display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start',
          }}>
            <div style={{
              maxWidth: '82%', padding: '8px 12px',
              background: bg, color: palette.text,
              borderRadius: mine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
              fontSize: 13.5, lineHeight: 1.5, whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}>
              {!mine && (
                <div style={{
                  fontSize: 10, fontWeight: 700, marginBottom: 2,
                  color: isAdminMsg ? palette.accent : palette.textMuted,
                  textTransform: 'uppercase', letterSpacing: '0.05em',
                }}>{isAdminMsg ? 'Equipo' : 'Tú'}</div>
              )}
              {m.content}
              <div style={{
                fontSize: 10, color: palette.textMuted, marginTop: 4,
                textAlign: 'right',
              }}>{time}</div>
            </div>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}

function Composer({ palette, draft, onChange, onSend, sending }) {
  return (
    <div style={{
      padding: 10, borderTop: `1px solid ${palette.border}`,
      background: palette.surface, display: 'flex', gap: 6, alignItems: 'flex-end',
      flexShrink: 0,
    }}>
      <textarea
        value={draft}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend() } }}
        placeholder="Escribe tu mensaje…"
        rows={1}
        style={{
          flex: 1, resize: 'none', maxHeight: 100, lineHeight: 1.4,
          padding: '10px 12px', borderRadius: 18,
          background: palette.bg, color: palette.text,
          border: `1px solid ${palette.border}`,
          fontSize: 13.5, fontFamily: 'inherit', outline: 'none',
        }}
      />
      <button onClick={onSend} disabled={sending || !draft.trim()}
        style={{
          padding: 0, width: 38, height: 38, borderRadius: '50%',
          background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
          color: '#fff', border: 'none', cursor: sending ? 'wait' : 'pointer',
          display: 'grid', placeItems: 'center',
          opacity: !draft.trim() ? 0.5 : 1,
          boxShadow: `0 4px 12px ${palette.accent}40`,
        }}>
        <Send size={15} />
      </button>
    </div>
  )
}
