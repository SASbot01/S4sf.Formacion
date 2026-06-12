// /mid/<slug>/anuncios — feed de anuncios.
//
// Para users normales: lista de cards en read-only.
// Para admin (role === 'admin'): además ve botones "Nuevo anuncio", editar y
// borrar cada anuncio, todos accionados desde un modal con form.

import { useCallback, useEffect, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import { Plus, Edit2, Trash2, Pin } from 'lucide-react'
import { Modal, FormField, inputStyle, btnPrimary, btnSecondary, btnIcon, Skeleton, SkeletonStyles, EmptyTile, CardHoverStyles, FadeInStyles, accentFocus } from './midUI'

const EMPTY_FORM = {
  title: '',
  body: '',
  category: '',
  cover_url: '',
  cta_label: '',
  cta_url: '',
  pinned: false,
}

export default function MidAnuncios() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)        // null = nuevo, {id, ...} = editar
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')

  const isAdmin = session?.user?.role === 'admin'

  const load = useCallback(() => {
    setLoading(true)
    fetch(`/api/mid/announcements?tenantSlug=${clientSlug}`)
      .then(r => r.json())
      .then(j => setList(j?.announcements || []))
      .catch(() => setList([]))
      .finally(() => setLoading(false))
  }, [clientSlug])

  useEffect(() => { load() }, [load])

  function openCreate() {
    setEditing(null)
    setForm(EMPTY_FORM)
    setErr('')
    setModalOpen(true)
  }
  function openEdit(a) {
    setEditing(a)
    setForm({
      title: a.title || '',
      body: a.body || '',
      category: a.category || '',
      cover_url: a.cover_url || '',
      cta_label: a.cta_label || '',
      cta_url: a.cta_url || '',
      pinned: !!a.pinned,
    })
    setErr('')
    setModalOpen(true)
  }
  function closeModal() {
    setModalOpen(false)
    setEditing(null)
    setErr('')
  }

  async function save() {
    if (!form.title.trim() || !form.body.trim()) {
      setErr('Título y contenido son obligatorios')
      return
    }
    setSaving(true)
    setErr('')
    try {
      const url = '/api/mid/announcements'
      const method = editing ? 'PUT' : 'POST'
      const body = editing
        ? { tenantSlug: clientSlug, id: editing.id, ...form }
        : { tenantSlug: clientSlug, ...form }
      const r = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.token}`,
        },
        body: JSON.stringify(body),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      closeModal()
      load()
    } catch (e) {
      setErr(e?.message || 'Error guardando')
    } finally {
      setSaving(false)
    }
  }

  async function remove(a) {
    if (!confirm(`¿Borrar anuncio "${a.title}"?`)) return
    try {
      const r = await fetch(`/api/mid/announcements?id=${a.id}&tenantSlug=${clientSlug}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${session.token}` },
      })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j?.error || `Error ${r.status}`)
      }
      load()
    } catch (e) {
      alert(`Error borrando: ${e.message}`)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 32, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.025em' }}>
            Anuncios
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
            Novedades, eventos y avisos para la comunidad.
          </p>
        </div>
        {isAdmin && (
          <button onClick={openCreate} style={btnPrimary(palette)}>
            <Plus size={16} /> Nuevo anuncio
          </button>
        )}
      </div>

      {loading && (
        <>
          <SkeletonStyles />
          <div style={{ display: 'grid', gap: 16 }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} style={{
                background: palette.surface, border: `1px solid ${palette.borderSoft}`,
                borderRadius: 14, padding: 24,
              }}>
                <Skeleton palette={palette} width="22%" height={14} style={{ marginBottom: 12 }} />
                <Skeleton palette={palette} width="55%" height={20} style={{ marginBottom: 12 }} />
                <Skeleton palette={palette} width="92%" height={12} style={{ marginBottom: 6 }} />
                <Skeleton palette={palette} width="80%" height={12} />
              </div>
            ))}
          </div>
        </>
      )}

      {!loading && list.length === 0 && (
        <EmptyTile palette={palette} icon="📭"
          title={isAdmin ? 'Sin anuncios todavía' : 'Aún no hay anuncios publicados'}
          description={isAdmin
            ? 'Crea el primer anuncio para que la comunidad vea las novedades.'
            : 'El equipo publicará novedades aquí. Vuelve más tarde.'}
          action={isAdmin && (
            <button onClick={openCreate} style={btnPrimary(palette)}>
              <Plus size={14} /> Crear anuncio
            </button>
          )}
        />
      )}

      {!loading && list.length > 0 && <><CardHoverStyles /><FadeInStyles /></>}

      <div style={{ display: 'grid', gap: 16 }}>
        {list.map((a, idx) => (
          <article key={a.id} className="mid-card-hover mid-fade-in" style={{
            background: palette.surface,
            border: a.pinned ? `1px solid ${palette.accent}40` : `1px solid ${palette.border}`,
            borderLeft: a.pinned ? `3px solid ${palette.accent}` : `1px solid ${palette.border}`,
            borderRadius: 14, padding: '28px 28px 24px', position: 'relative',
            animationDelay: `${idx * 40}ms`,
          }}>
            {/* Admin actions top-right */}
            {isAdmin && (
              <div style={{
                position: 'absolute', top: 14, right: 14,
                display: 'flex', gap: 6, zIndex: 1,
              }}>
                <button onClick={() => openEdit(a)} title="Editar" style={btnIcon(palette)}>
                  <Edit2 size={14} />
                </button>
                <button onClick={() => remove(a)} title="Borrar" style={btnIcon(palette, true)}>
                  <Trash2 size={14} />
                </button>
              </div>
            )}
            {a.pinned && (
              <span style={{
                position: 'absolute', top: 18, right: isAdmin ? 90 : 18, padding: '4px 10px',
                borderRadius: 6, background: palette.accent,
                color: palette.bg === '#FFFEF7' || palette.bg === '#FAFAFA' ? '#FFFFFF' : palette.bg,
                fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                display: 'inline-flex', alignItems: 'center', gap: 4,
              }}><Pin size={9} /> Fijado</span>
            )}
            {a.category && (
              <div style={{
                display: 'inline-block', padding: '3px 10px', borderRadius: 999,
                background: palette.surfaceHi, color: palette.accent,
                fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '0.06em', marginBottom: 12,
              }}>{a.category}</div>
            )}
            <h2 style={{ margin: '0 0 10px', fontSize: 21, fontWeight: 600, letterSpacing: '-0.015em', maxWidth: '92%' }}>
              {a.title}
            </h2>
            <p style={{
              margin: '0 0 16px', color: palette.textDim, fontSize: 15,
              lineHeight: 1.62, whiteSpace: 'pre-wrap',
            }}>{a.body}</p>
            {a.cta_url && a.cta_label && (
              <a href={a.cta_url} target="_blank" rel="noopener noreferrer" style={{
                display: 'inline-block', marginTop: 4,
                background: `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
                color: '#fff',
                padding: '10px 20px', borderRadius: 8, fontWeight: 600,
                textDecoration: 'none', fontSize: 13.5, letterSpacing: '-0.01em',
                boxShadow: `0 4px 12px ${palette.accent}40`,
              }}>{a.cta_label} →</a>
            )}
            <div style={{ marginTop: 14, color: palette.textMuted, fontSize: 12, fontWeight: 500 }}>
              {new Date(a.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </article>
        ))}
      </div>

      {/* Modal */}
      {modalOpen && (
        <Modal palette={palette} onClose={closeModal} title={editing ? 'Editar anuncio' : 'Nuevo anuncio'}>
          <FormField label="Título *" palette={palette}>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              {...accentFocus(palette)}
              style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
              placeholder="Anuncio importante…" />
          </FormField>
          <FormField label="Contenido *" palette={palette}>
            <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
              {...accentFocus(palette)}
              style={{ ...inputStyle(palette), minHeight: 130, resize: 'vertical', fontFamily: 'inherit', transition: 'border-color .15s, box-shadow .15s' }}
              placeholder="Texto del anuncio. Se preserva el salto de línea." />
          </FormField>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <FormField label="Categoría" palette={palette}>
              <input value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="Aviso, Evento, Recurso…" />
            </FormField>
            <FormField label="Imagen (URL)" palette={palette}>
              <input value={form.cover_url} onChange={e => setForm(f => ({ ...f, cover_url: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="https://…" />
            </FormField>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <FormField label="Botón texto" palette={palette}>
              <input value={form.cta_label} onChange={e => setForm(f => ({ ...f, cta_label: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="Apuntarme" />
            </FormField>
            <FormField label="Botón URL" palette={palette}>
              <input value={form.cta_url} onChange={e => setForm(f => ({ ...f, cta_url: e.target.value }))}
                {...accentFocus(palette)}
                style={{ ...inputStyle(palette), transition: 'border-color .15s, box-shadow .15s' }}
                placeholder="https://…" />
            </FormField>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, cursor: 'pointer', userSelect: 'none', color: palette.text }}>
            <input type="checkbox" checked={form.pinned} onChange={e => setForm(f => ({ ...f, pinned: e.target.checked }))} />
            <span style={{ fontSize: 14 }}>Fijar arriba</span>
          </label>

          {err && (
            <div style={{
              marginTop: 12, padding: '8px 12px', borderRadius: 8,
              background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
              color: palette.error, fontSize: 13,
            }}>{err}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button onClick={closeModal} disabled={saving} style={btnSecondary(palette)}>Cancelar</button>
            <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
              {saving ? 'Guardando…' : (editing ? 'Guardar cambios' : 'Crear anuncio')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// Helpers de UI (Modal, FormField, buttons) viven en ./midUI para reusarlos
// también desde MidFormacion y otras páginas /mid/*.
