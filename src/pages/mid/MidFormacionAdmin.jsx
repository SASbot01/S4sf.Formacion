// /mid/<slug>/formacion/admin — árbol-editor completo (solo admins).
//
// Vista heredada de cuando /formacion mostraba el árbol completo para todos.
// Ahora /formacion es la vista Skool (cards de cursos), y este editor se
// monta bajo /formacion/admin. Permite crear / editar / borrar routes,
// formations, modules y lessons. Si entra un member, redirige a /formacion.

import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useOutletContext, useParams } from 'react-router-dom'
import { Plus, Edit2, Trash2 } from 'lucide-react'
import { midFetch } from './midSession'
import { Modal, FormField, inputStyle, btnPrimary, btnSecondary, btnIcon } from './midUI'

// Forma del form para cada tipo de nodo del árbol.
//
// Para `route` añadimos los campos de gating de pago (migration 082):
//   - access_type: free | paid
//   - price_cents / price_currency: solo visible si paid
//   - payment_url: link externo (Stripe Checkout, Hotmart, etc.)
const FORM_FIELDS = {
  route: [
    ['name', 'Nombre *', 'text', 'Ej: Programa Base'],
    ['description', 'Descripción', 'textarea', 'Texto opcional…'],
    ['image_url', 'Imagen banner (URL)', 'text', 'https://…'],
    ['access_type', 'Acceso', 'select', '', [
      { value: 'free', label: 'Gratis (cualquier registrado se inscribe)' },
      { value: 'paid', label: 'De pago (link externo + admin grant)' },
    ]],
    ['price_cents', 'Precio en céntimos (solo si paid)', 'number', 'Ej: 9700 = 97,00 €'],
    ['price_currency', 'Moneda', 'text', 'EUR'],
    ['payment_url', 'URL de pago (solo si paid)', 'text', 'https://buy.stripe.com/…'],
    ['position', 'Orden', 'number', '0'],
  ],
  formation: [
    ['name', 'Nombre *', 'text', 'Ej: Fundamentos'],
    ['description', 'Descripción', 'textarea', ''],
    ['image_url', 'Imagen (URL)', 'text', 'https://…'],
    ['level', 'Nivel', 'text', 'Inicial / Intermedio / Avanzado'],
    ['estimated_hours', 'Horas estimadas', 'number', '0'],
    ['position', 'Orden', 'number', '0'],
  ],
  module: [
    ['name', 'Nombre del módulo *', 'text', 'Ej: Semana 1'],
    ['description', 'Descripción', 'textarea', ''],
    ['image_url', 'Imagen (URL)', 'text', ''],
    ['position', 'Orden', 'number', '0'],
  ],
  lesson: [
    ['title', 'Título *', 'text', 'Ej: Introducción a la cámara'],
    ['description', 'Descripción', 'textarea', ''],
    ['video_url', 'Vídeo (URL Vimeo / YouTube / CDN)', 'text', 'https://…'],
    ['duration', 'Duración', 'text', 'Ej: 12:30'],
    ['position', 'Orden', 'number', '0'],
  ],
}

const TYPE_LABEL = {
  route: 'Ruta',
  formation: 'Formación',
  module: 'Módulo',
  lesson: 'Lección',
}

function emptyForm(type) {
  const out = {}
  for (const [field] of FORM_FIELDS[type]) out[field] = ''
  return out
}

export default function MidFormacionAdmin() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const [tree, setTree] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  // Modal state. type ∈ FORM_FIELDS, mode ∈ 'create'|'edit'
  const [modal, setModal] = useState(null) // { type, mode, parent_id?, node? }
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [modalErr, setModalErr] = useState('')

  const isAdmin = session?.user?.role === 'admin'

  const load = useCallback(() => {
    if (!session) return
    setLoading(true)
    midFetch(clientSlug, `/api/mid/lessons?tenantSlug=${clientSlug}`)
      .then(async r => {
        const j = await r.json()
        if (!r.ok) throw new Error(j?.error || 'Error')
        setTree(j?.routes || [])
        setErr('')
      })
      .catch(e => setErr(e?.message || 'Error'))
      .finally(() => setLoading(false))
  }, [clientSlug, session])

  useEffect(() => { load() }, [load])

  if (!session) return <Navigate to={`/mid/${clientSlug}/login`} replace />
  if (!isAdmin) return <Navigate to={`/mid/${clientSlug}/formacion`} replace />

  function openCreate(type, parentField, parentId) {
    setModal({ type, mode: 'create', parentField, parentId })
    setForm(emptyForm(type))
    setModalErr('')
  }
  function openEdit(type, node) {
    setModal({ type, mode: 'edit', node })
    const initial = {}
    for (const [field] of FORM_FIELDS[type]) initial[field] = node[field] ?? ''
    setForm(initial)
    setModalErr('')
  }
  function closeModal() {
    setModal(null)
    setModalErr('')
  }

  async function save() {
    if (!modal) return
    const requiredField = modal.type === 'lesson' ? 'title' : 'name'
    if (!String(form[requiredField] || '').trim()) {
      setModalErr(`${requiredField === 'title' ? 'Título' : 'Nombre'} obligatorio`)
      return
    }
    setSaving(true)
    setModalErr('')
    try {
      // Coerción de tipos: position y estimated_hours → number si tienen valor.
      const payload = { ...form }
      for (const [field, , type] of FORM_FIELDS[modal.type]) {
        if (type === 'number' && payload[field] !== '') {
          const n = Number(payload[field])
          payload[field] = Number.isFinite(n) ? n : 0
        }
        if (payload[field] === '') payload[field] = null
      }
      const body = {
        tenantSlug: clientSlug,
        type: modal.type,
        ...payload,
      }
      if (modal.mode === 'create' && modal.parentField) {
        body[modal.parentField] = modal.parentId
      }
      if (modal.mode === 'edit') body.id = modal.node.id

      const r = await midFetch(clientSlug, '/api/mid/lessons', {
        method: modal.mode === 'create' ? 'POST' : 'PUT',
        body: JSON.stringify(body),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      closeModal()
      load()
    } catch (e) {
      setModalErr(e?.message || 'Error guardando')
    } finally {
      setSaving(false)
    }
  }

  async function remove(type, node) {
    const label = type === 'lesson' ? node.title : node.name
    if (!confirm(`¿Borrar ${TYPE_LABEL[type].toLowerCase()} "${label}"?`)) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/lessons?type=${type}&id=${node.id}&tenantSlug=${clientSlug}`, {
        method: 'DELETE',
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 36, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.025em' }}>
            Formación
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
            Tu programa personalizado.
          </p>
        </div>
        {isAdmin && (
          <button onClick={() => openCreate('route')} style={btnPrimary(palette)}>
            <Plus size={16} /> Nueva ruta
          </button>
        )}
      </div>

      {loading && <p style={{ color: palette.textDim }}>Cargando…</p>}
      {err && (
        <div style={{
          padding: '12px 16px', borderRadius: 10,
          background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
          color: palette.error, fontSize: 14,
        }}>{err}</div>
      )}
      {tree && tree.length === 0 && (
        <div style={{
          padding: 56, textAlign: 'center', color: palette.textMuted,
          border: `1px dashed ${palette.border}`, borderRadius: 14,
        }}>
          <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.4 }}>📚</div>
          <p style={{ margin: 0, fontSize: 15 }}>
            {isAdmin
              ? 'Aún no hay rutas creadas. Crea la primera con "Nueva ruta".'
              : 'La formación se está preparando. Te avisaremos cuando esté disponible.'}
          </p>
        </div>
      )}

      {tree && tree.map(route => (
        <section key={route.id} style={{ marginBottom: 44, opacity: route.active === false ? 0.55 : 1 }}>
          <NodeHeader
            palette={palette} level={2} title={route.name} desc={route.description}
            inactive={route.active === false}
            actions={isAdmin && (
              <NodeActions
                palette={palette}
                onAdd={() => openCreate('formation', 'route_id', route.id)}
                addLabel="Formación"
                onEdit={() => openEdit('route', route)}
                onDelete={() => remove('route', route)}
              />
            )}
          />
          {(route.formations || []).map(formation => (
            <div key={formation.id} style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 14, padding: '24px 28px', marginBottom: 16,
              opacity: formation.active === false ? 0.55 : 1,
            }}>
              <NodeHeader
                palette={palette} level={3} title={formation.name} desc={formation.description}
                inactive={formation.active === false}
                actions={isAdmin && (
                  <NodeActions
                    palette={palette}
                    onAdd={() => openCreate('module', 'formation_id', formation.id)}
                    addLabel="Módulo"
                    onEdit={() => openEdit('formation', formation)}
                    onDelete={() => remove('formation', formation)}
                  />
                )}
              />
              {(formation.modules || []).map(mod => (
                <div key={mod.id} style={{ marginTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{
                      fontSize: 12, fontWeight: 700, color: palette.textMuted,
                      textTransform: 'uppercase', letterSpacing: '0.06em',
                    }}>{mod.name || 'Módulo'}</div>
                    {isAdmin && (
                      <NodeActions
                        palette={palette}
                        onAdd={() => openCreate('lesson', 'module_id', mod.id)}
                        addLabel="Lección"
                        onEdit={() => openEdit('module', mod)}
                        onDelete={() => remove('module', mod)}
                        compact
                      />
                    )}
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 4 }}>
                    {(mod.lessons || []).map((l, idx) => (
                      <li key={l.id} style={{ display: 'flex', alignItems: 'stretch', gap: 6 }}>
                        <Link to={`/mid/${clientSlug}/formacion/${l.id}`} style={{
                          flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          padding: '12px 14px', borderRadius: 10,
                          background: palette.surfaceHi, color: palette.text,
                          textDecoration: 'none', fontSize: 14,
                        }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <span style={{
                              width: 22, height: 22, borderRadius: '50%',
                              background: palette.surface, color: palette.textDim,
                              display: 'grid', placeItems: 'center',
                              fontSize: 11, fontWeight: 600,
                              border: `1px solid ${palette.border}`,
                            }}>{idx + 1}</span>
                            <span>{l.title}</span>
                          </span>
                          {l.duration && (
                            <span style={{ color: palette.textMuted, fontSize: 12 }}>{l.duration}</span>
                          )}
                        </Link>
                        {isAdmin && (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button onClick={() => openEdit('lesson', l)} title="Editar" style={btnIcon(palette)}>
                              <Edit2 size={13} />
                            </button>
                            <button onClick={() => remove('lesson', l)} title="Borrar" style={btnIcon(palette, true)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}

      {/* Modal CRUD */}
      {modal && (
        <Modal
          palette={palette}
          onClose={closeModal}
          title={`${modal.mode === 'create' ? 'Crear' : 'Editar'} ${TYPE_LABEL[modal.type].toLowerCase()}`}
        >
          {FORM_FIELDS[modal.type].map(([field, label, type, placeholder, opts]) => (
            <FormField key={field} label={label} palette={palette}>
              {type === 'textarea' ? (
                <textarea
                  value={form[field] ?? ''}
                  onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                  style={{ ...inputStyle(palette), minHeight: 90, resize: 'vertical', fontFamily: 'inherit' }}
                  placeholder={placeholder}
                />
              ) : type === 'select' ? (
                <select
                  value={form[field] ?? (opts?.[0]?.value || '')}
                  onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                  style={inputStyle(palette)}>
                  {(opts || []).map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={type}
                  value={form[field] ?? ''}
                  onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))}
                  style={inputStyle(palette)}
                  placeholder={placeholder}
                />
              )}
            </FormField>
          ))}
          {modalErr && (
            <div style={{
              marginTop: 12, padding: '8px 12px', borderRadius: 8,
              background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
              color: palette.error, fontSize: 13,
            }}>{modalErr}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button onClick={closeModal} disabled={saving} style={btnSecondary(palette)}>Cancelar</button>
            <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
              {saving ? 'Guardando…' : (modal.mode === 'create' ? 'Crear' : 'Guardar')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function NodeHeader({ palette, level, title, desc, inactive, actions }) {
  const HTag = level === 2 ? 'h2' : 'h3'
  const size = level === 2 ? 22 : 17
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6, flexWrap: 'wrap' }}>
      <div style={{ flex: 1 }}>
        <HTag style={{ fontSize: size, fontWeight: 600, margin: '0 0 6px', letterSpacing: '-0.02em' }}>
          {title}
          {inactive && <span style={{ marginLeft: 8, fontSize: 11, color: palette.textMuted, fontWeight: 500 }}>(inactivo)</span>}
        </HTag>
        {desc && (
          <p style={{ color: palette.textDim, margin: 0, fontSize: 14, lineHeight: 1.55 }}>{desc}</p>
        )}
      </div>
      {actions}
    </div>
  )
}

function NodeActions({ palette, onAdd, addLabel, onEdit, onDelete, compact }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      {onAdd && (
        <button onClick={onAdd} style={{
          ...btnSecondary(palette),
          padding: compact ? '4px 10px' : '6px 12px',
          fontSize: compact ? 12 : 13,
          display: 'inline-flex', alignItems: 'center', gap: 4,
        }}>
          <Plus size={compact ? 11 : 13} /> {addLabel}
        </button>
      )}
      <button onClick={onEdit} title="Editar" style={btnIcon(palette)}>
        <Edit2 size={compact ? 12 : 13} />
      </button>
      <button onClick={onDelete} title="Borrar" style={btnIcon(palette, true)}>
        <Trash2 size={compact ? 12 : 13} />
      </button>
    </div>
  )
}
