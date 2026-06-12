// /mid/<slug>/calendario — agenda de clases en directo.
//
// Vista: lista cronológica con sección 'Próximas' arriba y 'Anteriores'
// debajo. Cada card muestra fecha+hora, título, descripción, y un CTA
// contextual:
//   - Si es futuro y hay zoom_url → "Unirse" (abre Zoom)
//   - Si es pasado y hay recording_url → "Ver grabación" (abre vídeo)
//   - Si es pasado y NO hay recording → solo info
//
// Admin tiene además botones edit/delete por evento + un modal para
// crear o editar uno. Cuando un evento tiene recording_url, el modal
// le ofrece "Empujar a Formación" para crear/actualizar una lesson en
// el módulo que elija — quedan automáticamente disponibles a los alumnos.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import {
  Calendar, Plus, Edit2, Trash2, Video, PlayCircle,
  ExternalLink, Clock, Send, ChevronLeft, ChevronRight,
} from 'lucide-react'
import { midFetch } from './midSession'
import { Modal, FormField, inputStyle, btnPrimary, btnSecondary, btnIcon, Skeleton, SkeletonStyles, EmptyTile, CardHoverStyles, FadeInStyles, accentFocus } from './midUI'

const EMPTY_FORM = {
  title: '', description: '',
  date: '', start_time: '', duration_min: 90,   // 1h30 — la duración típica de clase
  zoom_url: '', recording_url: '',
  gated_route_id: '',  // '' = público, uuid = solo subscriptores de esa route
}

// Presets de inicio rápido. Click → rellena hora_inicio + duración_min para
// que el admin no tenga que tipear: 'pon 18-20' = '18:00' + 120min, etc.
const TIME_PRESETS = [
  { label: 'Mañana 09–11',  start: '09:00', minutes: 120 },
  { label: 'Mañana 10–12',  start: '10:00', minutes: 120 },
  { label: 'Mediodía 12–14', start: '12:00', minutes: 120 },
  { label: 'Tarde 18–20',   start: '18:00', minutes: 120 },
  { label: 'Tarde 19–21',   start: '19:00', minutes: 120 },
  { label: 'Tarde 19–20:30', start: '19:00', minutes: 90 },
  { label: 'Tarde 20–22',   start: '20:00', minutes: 120 },
]

const DURATION_PRESETS = [
  { label: '30 min', min: 30 },
  { label: '1 h',    min: 60 },
  { label: '1 h 30', min: 90 },
  { label: '2 h',    min: 120 },
  { label: '2 h 30', min: 150 },
  { label: '3 h',    min: 180 },
]

const pad = (n) => String(n).padStart(2, '0')

function todayLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function isoToParts(iso) {
  if (!iso) return { date: '', start_time: '' }
  const d = new Date(iso)
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    start_time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

function partsToIso(date, time) {
  if (!date || !time) return null
  return new Date(`${date}T${time}`).toISOString()
}

function diffMinutes(startIso, endIso) {
  if (!startIso || !endIso) return null
  const ms = new Date(endIso) - new Date(startIso)
  if (!Number.isFinite(ms) || ms <= 0) return null
  return Math.round(ms / 60000)
}

export default function MidCalendario() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const [events, setEvents] = useState(null)
  const [routes, setRoutes] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  const [modal, setModal] = useState(null) // null | 'create' | { mode:'edit', event }
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [modalErr, setModalErr] = useState('')

  // Push-to-formacion sub-state
  const [pushFor, setPushFor] = useState(null)  // event being pushed
  const [tree, setTree] = useState(null)
  const [pushModuleId, setPushModuleId] = useState('')
  const [pushing, setPushing] = useState(false)
  const [pushErr, setPushErr] = useState('')

  const isAdmin = session?.user?.role === 'admin'
  const [view, setView] = useState('month')                  // 'month' | 'list'
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()))

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await midFetch(clientSlug, `/api/mid/events?tenantSlug=${clientSlug}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setEvents(j.events || [])
      setRoutes(j.routes || [])
    } catch (e) {
      setErr(e?.message || 'Error'); setEvents([])
    } finally { setLoading(false) }
  }, [clientSlug])
  useEffect(() => { load() }, [load])

  const { upcoming, past } = useMemo(() => {
    const now = Date.now()
    const list = events || []
    const up = list.filter(e => new Date(e.start_at).getTime() >= now).sort((a, b) => new Date(a.start_at) - new Date(b.start_at))
    const ps = list.filter(e => new Date(e.start_at).getTime() < now).sort((a, b) => new Date(b.start_at) - new Date(a.start_at))
    return { upcoming: up, past: ps }
  }, [events])

  // Eventos agrupados por día (YYYY-MM-DD local) para la vista de calendario.
  const eventsByDay = useMemo(() => {
    const m = {}
    for (const e of (events || [])) {
      const k = ymdLocal(new Date(e.start_at))
      ;(m[k] = m[k] || []).push(e)
    }
    for (const k in m) m[k].sort((a, b) => new Date(a.start_at) - new Date(b.start_at))
    return m
  }, [events])

  // Click en un evento del grid: admin edita; miembro abre el directo/grabación.
  function onEventClick(ev) {
    if (isAdmin) { openEdit(ev); return }
    const url = ev.zoom_url || ev.recording_url
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  function openCreate(dateStr) {
    setModal('create')
    setForm({ ...EMPTY_FORM, date: typeof dateStr === 'string' && dateStr ? dateStr : todayLocal() })
    setModalErr('')
  }
  function openEdit(ev) {
    const { date, start_time } = isoToParts(ev.start_at)
    const dur = diffMinutes(ev.start_at, ev.end_at) || 90
    setModal({ mode: 'edit', event: ev })
    setForm({
      title: ev.title || '',
      description: ev.description || '',
      date,
      start_time,
      duration_min: dur,
      zoom_url: ev.zoom_url || '',
      recording_url: ev.recording_url || '',
      gated_route_id: ev.gated_route_id || '',
    })
    setModalErr('')
  }
  function closeModal() { setModal(null); setModalErr('') }

  async function save() {
    if (!form.title.trim()) { setModalErr('Título obligatorio'); return }
    if (!form.date || !form.start_time) { setModalErr('Fecha y hora de inicio obligatorias'); return }
    const startIso = partsToIso(form.date, form.start_time)
    if (!startIso) { setModalErr('Fecha / hora inválida'); return }
    const dur = Number(form.duration_min) || 0
    const endIso = dur > 0
      ? new Date(new Date(startIso).getTime() + dur * 60000).toISOString()
      : null
    setSaving(true); setModalErr('')
    try {
      const isCreate = modal === 'create'
      const body = {
        tenantSlug: clientSlug,
        title: form.title.trim(),
        description: form.description || null,
        start_at: startIso,
        end_at: endIso,
        zoom_url: form.zoom_url || null,
        recording_url: form.recording_url || null,
        gated_route_id: form.gated_route_id || null,
      }
      if (!isCreate) body.id = modal.event.id
      const r = await midFetch(clientSlug, '/api/mid/events', {
        method: isCreate ? 'POST' : 'PUT',
        body: JSON.stringify(body),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      closeModal(); load()
    } catch (e) { setModalErr(e?.message || 'Error') }
    finally { setSaving(false) }
  }

  async function remove(ev) {
    if (!confirm(`¿Borrar evento "${ev.title}"? Si ya está en Formación, esa lección se mantiene.`)) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/events?id=${ev.id}&tenantSlug=${clientSlug}`, { method: 'DELETE' })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j?.error || 'Error')
      }
      load()
    } catch (e) { alert(`Error: ${e.message}`) }
  }

  // ── Push grabación a Formación ──
  async function openPush(ev) {
    setPushFor(ev); setPushModuleId(''); setPushErr('')
    // Carga árbol formación si no lo tenemos cacheado
    if (!tree) {
      try {
        const r = await midFetch(clientSlug, `/api/mid/lessons?tenantSlug=${clientSlug}`)
        const j = await r.json()
        if (r.ok) setTree(j.routes || [])
      } catch (e) { /* ignore */ }
    }
  }
  async function doPush() {
    if (!pushModuleId) { setPushErr('Elige un módulo'); return }
    setPushing(true); setPushErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/events?action=push-recording', {
        method: 'POST',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          eventId: pushFor.id,
          moduleId: pushModuleId,
        }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setPushFor(null); load()
    } catch (e) { setPushErr(e?.message || 'Error') }
    finally { setPushing(false) }
  }

  // Lista plana [{label,id}] de módulos disponibles para el dropdown push.
  const moduleOptions = useMemo(() => {
    if (!tree) return []
    const out = []
    for (const r of tree) {
      for (const f of (r.formations || [])) {
        for (const m of (f.modules || [])) {
          out.push({ id: m.id, label: `${r.name} › ${f.name} › ${m.name}` })
        }
      }
    }
    return out
  }, [tree])

  return (
    <div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
        marginBottom: 24, flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
            Calendario
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 14 }}>
            Clases en directo y grabaciones.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* Toggle vista calendario / lista */}
          <div style={{ display: 'inline-flex', background: palette.surface, border: `1px solid ${palette.border}`, borderRadius: 999, padding: 3 }}>
            {[{ k: 'month', label: 'Calendario' }, { k: 'list', label: 'Lista' }].map(opt => (
              <button key={opt.k} onClick={() => setView(opt.k)}
                style={{
                  padding: '6px 14px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
                  border: 'none',
                  background: view === opt.k ? palette.accent : 'transparent',
                  color: view === opt.k ? palette.bg : palette.textDim,
                }}>
                {opt.label}
              </button>
            ))}
          </div>
          {isAdmin && (
            <button onClick={() => openCreate()} style={btnPrimary(palette)}>
              <Plus size={15} /> Nuevo evento
            </button>
          )}
        </div>
      </div>

      {err && (
        <div style={{
          padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 13,
          background: `${palette.error}15`, color: palette.error, border: `1px solid ${palette.error}40`,
        }}>{err}</div>
      )}

      {loading && (
        <>
          <SkeletonStyles />
          <div style={{ display: 'grid', gap: 12 }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} palette={palette} width="100%" height={96} radius={14} style={{ display: 'block' }} />
            ))}
          </div>
        </>
      )}

      {!loading && events?.length === 0 && view === 'list' && (
        <EmptyTile palette={palette}
          icon={<Calendar size={28} />}
          title="Sin clases programadas"
          description={isAdmin
            ? 'Crea el primer evento (clase, taller, AMA…) para que la comunidad lo vea.'
            : 'Aún no hay clases programadas. Vuelve más tarde.'}
          action={isAdmin && (
            <button onClick={openCreate} style={btnPrimary(palette)}>
              <Plus size={14} /> Crear evento
            </button>
          )}
        />
      )}

      {!loading && events && view === 'month' && (
        <MonthGrid
          cursor={cursor} setCursor={setCursor}
          eventsByDay={eventsByDay} palette={palette} isAdmin={isAdmin}
          onDayClick={(dateStr) => isAdmin && openCreate(dateStr)}
          onEventClick={onEventClick}
        />
      )}

      {view === 'list' && (upcoming.length > 0 || past.length > 0) && <><CardHoverStyles /><FadeInStyles /></>}

      {view === 'list' && upcoming.length > 0 && (
        <Section title="Próximas" palette={palette}>
          {upcoming.map((ev, i) => (
            <div key={ev.id} className="mid-fade-in" style={{ animationDelay: `${i * 40}ms` }}>
              <EventCard ev={ev} palette={palette} isAdmin={isAdmin} routes={routes}
                onEdit={() => openEdit(ev)} onDelete={() => remove(ev)} onPush={() => openPush(ev)} />
            </div>
          ))}
        </Section>
      )}

      {view === 'list' && past.length > 0 && (
        <Section title="Anteriores" palette={palette} muted>
          {past.map((ev, i) => (
            <div key={ev.id} className="mid-fade-in" style={{ animationDelay: `${i * 30}ms` }}>
              <EventCard ev={ev} palette={palette} isAdmin={isAdmin} routes={routes} past
                onEdit={() => openEdit(ev)} onDelete={() => remove(ev)} onPush={() => openPush(ev)} />
            </div>
          ))}
        </Section>
      )}

      {modal && (
        <Modal palette={palette} onClose={closeModal}
          title={modal === 'create' ? 'Nuevo evento' : 'Editar evento'}>
          <FormField label="Título *" palette={palette}>
            <input value={form.title} autoFocus
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              style={inputStyle(palette)} placeholder="Ej: Clase 1 — Composición" />
          </FormField>
          <FormField label="Descripción" palette={palette}>
            <textarea value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              style={{ ...inputStyle(palette), minHeight: 70, resize: 'vertical', fontFamily: 'inherit' }}
              placeholder="Lo que se va a tratar" />
          </FormField>
          {/* Slot rápido — 1 click rellena hora + duración. Pensado para
              "tarde 19-21 (1h30)" y similares, mucho más rápido que
              tipear dos datetime-local. */}
          <FormField label="Slot rápido (opcional)" palette={palette}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {TIME_PRESETS.map(p => (
                <button key={p.label} type="button"
                  onClick={() => setForm(f => ({ ...f, start_time: p.start, duration_min: p.minutes }))}
                  style={{
                    padding: '5px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 500,
                    background: 'transparent', color: palette.textDim,
                    border: `1px solid ${palette.border}`, cursor: 'pointer',
                  }}>
                  {p.label}
                </button>
              ))}
            </div>
          </FormField>

          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
            <FormField label="Fecha *" palette={palette}>
              <input type="date" value={form.date}
                onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                style={inputStyle(palette)} />
            </FormField>
            <FormField label="Hora inicio *" palette={palette}>
              <input type="time" value={form.start_time}
                onChange={e => setForm(f => ({ ...f, start_time: e.target.value }))}
                style={inputStyle(palette)} />
            </FormField>
          </div>

          <FormField label={`Duración: ${form.duration_min} min (${Math.floor(form.duration_min/60)}h${form.duration_min%60 ? ' ' + (form.duration_min%60) + 'm' : ''})`} palette={palette}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {DURATION_PRESETS.map(p => (
                <button key={p.min} type="button"
                  onClick={() => setForm(f => ({ ...f, duration_min: p.min }))}
                  style={{
                    padding: '5px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 500,
                    background: form.duration_min === p.min ? palette.accent : 'transparent',
                    color: form.duration_min === p.min ? palette.bg : palette.textDim,
                    border: `1px solid ${form.duration_min === p.min ? palette.accent : palette.border}`,
                    cursor: 'pointer',
                  }}>
                  {p.label}
                </button>
              ))}
            </div>
            <input type="number" min="5" max="600" step="5" value={form.duration_min}
              onChange={e => setForm(f => ({ ...f, duration_min: Math.max(5, Number(e.target.value) || 0) }))}
              style={inputStyle(palette)} placeholder="Minutos" />
          </FormField>
          <FormField label="Link directo (Zoom / Meet / …)" palette={palette}>
            <input value={form.zoom_url}
              onChange={e => setForm(f => ({ ...f, zoom_url: e.target.value }))}
              style={inputStyle(palette)} placeholder="https://zoom.us/j/…" />
          </FormField>
          <FormField label="URL de la grabación (cuando termine)" palette={palette}>
            <input value={form.recording_url}
              onChange={e => setForm(f => ({ ...f, recording_url: e.target.value }))}
              style={inputStyle(palette)} placeholder="https://vimeo.com/… o YouTube" />
            <div style={{ fontSize: 11, color: palette.textMuted, marginTop: 4 }}>
              Una vez rellena, podrás empujar la grabación a un módulo de Formación.
            </div>
          </FormField>

          <FormField label="¿Quién puede verlo?" palette={palette}>
            <select value={form.gated_route_id}
              onChange={e => setForm(f => ({ ...f, gated_route_id: e.target.value }))}
              style={inputStyle(palette)}>
              <option value="">Abierto — todos los miembros</option>
              {routes.map(r => (
                <option key={r.id} value={r.id}>
                  Solo · {r.name}{r.access_type === 'paid' ? ' (de pago)' : ''}
                </option>
              ))}
            </select>
            <div style={{ fontSize: 11, color: palette.textMuted, marginTop: 4 }}>
              Si eliges una formación, solo los suscriptores la verán en el calendario.
              Útil para directos exclusivos de cursos de pago.
            </div>
          </FormField>

          {modalErr && (
            <div style={{
              marginTop: 10, padding: '8px 12px', borderRadius: 6, fontSize: 13,
              background: `${palette.error}15`, color: palette.error,
              border: `1px solid ${palette.error}40`,
            }}>{modalErr}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button onClick={closeModal} disabled={saving} style={btnSecondary(palette)}>Cancelar</button>
            <button onClick={save} disabled={saving} style={btnPrimary(palette)}>
              {saving ? 'Guardando…' : (modal === 'create' ? 'Crear evento' : 'Guardar')}
            </button>
          </div>
        </Modal>
      )}

      {pushFor && (
        <Modal palette={palette} onClose={() => setPushFor(null)}
          title={`Empujar "${pushFor.title}" a Formación`}>
          <p style={{ margin: '0 0 14px', color: palette.textDim, fontSize: 13.5, lineHeight: 1.5 }}>
            Elige el módulo donde se añadirá esta grabación como nueva lección.
            Si ya estaba empujada, se actualizará el vídeo y el título.
          </p>
          <FormField label="Módulo de Formación *" palette={palette}>
            <select value={pushModuleId} onChange={e => setPushModuleId(e.target.value)}
              style={inputStyle(palette)}>
              <option value="">— Elige un módulo —</option>
              {moduleOptions.map(opt => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
            {moduleOptions.length === 0 && (
              <div style={{ fontSize: 12, color: palette.textMuted, marginTop: 6 }}>
                No hay módulos creados todavía. Ve a Formación y crea al menos uno.
              </div>
            )}
          </FormField>
          {pushErr && (
            <div style={{
              marginTop: 8, padding: '8px 12px', borderRadius: 6, fontSize: 13,
              background: `${palette.error}15`, color: palette.error,
              border: `1px solid ${palette.error}40`,
            }}>{pushErr}</div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button onClick={() => setPushFor(null)} disabled={pushing} style={btnSecondary(palette)}>Cancelar</button>
            <button onClick={doPush} disabled={pushing || !pushModuleId} style={btnPrimary(palette)}>
              <Send size={13} /> {pushing ? 'Empujando…' : 'Empujar a Formación'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ── Vista calendario (grid mensual) ────────────────────────────────────────
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1) }
function ymdLocal(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
function buildMonthMatrix(cursor) {
  const first = startOfMonth(cursor)
  const offset = (first.getDay() + 6) % 7 // semana empieza en lunes
  const start = new Date(first)
  start.setDate(first.getDate() - offset)
  const weeks = []
  for (let w = 0; w < 6; w++) {
    const row = []
    for (let i = 0; i < 7; i++) {
      const d = new Date(start)
      d.setDate(start.getDate() + w * 7 + i)
      row.push(d)
    }
    weeks.push(row)
  }
  return weeks
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

function MonthGrid({ cursor, setCursor, eventsByDay, palette, isAdmin, onDayClick, onEventClick }) {
  const weeks = buildMonthMatrix(cursor)
  const month = cursor.getMonth()
  const todayKey = ymdLocal(new Date())
  const nowMs = Date.now()

  const shiftMonth = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1))

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, textTransform: 'capitalize' }}>
          {MONTHS_ES[month]} {cursor.getFullYear()}
        </h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => shiftMonth(-1)} style={btnIcon(palette)} title="Mes anterior"><ChevronLeft size={15} /></button>
          <button onClick={() => setCursor(startOfMonth(new Date()))} style={{ ...btnSecondary(palette), padding: '6px 12px', fontSize: 12.5 }}>Hoy</button>
          <button onClick={() => shiftMonth(1)} style={btnIcon(palette)} title="Mes siguiente"><ChevronRight size={15} /></button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 6 }}>
        {WEEKDAYS.map(d => (
          <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, color: palette.textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{d}</div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
        {weeks.flat().map((d, idx) => {
          const key = ymdLocal(d)
          const inMonth = d.getMonth() === month
          const isToday = key === todayKey
          const dayEvents = eventsByDay[key] || []
          return (
            <div key={idx}
              onClick={() => isAdmin && inMonth && onDayClick(key)}
              style={{
                minHeight: 92, borderRadius: 10, padding: 6,
                background: inMonth ? palette.surface : 'transparent',
                border: `1px solid ${isToday ? palette.accent : palette.border}`,
                opacity: inMonth ? 1 : 0.4,
                cursor: isAdmin && inMonth ? 'pointer' : 'default',
                display: 'flex', flexDirection: 'column', gap: 3,
              }}>
              <div style={{
                fontSize: 12, fontWeight: isToday ? 800 : 600, alignSelf: 'flex-end',
                color: isToday ? palette.accent : palette.textDim,
              }}>{d.getDate()}</div>
              {dayEvents.slice(0, 3).map(ev => {
                const past = new Date(ev.start_at).getTime() < nowMs
                const t = new Date(ev.start_at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
                return (
                  <button key={ev.id} onClick={(e) => { e.stopPropagation(); onEventClick(ev) }}
                    title={`${t} · ${ev.title}`}
                    style={{
                      textAlign: 'left', border: 'none', cursor: 'pointer',
                      borderRadius: 5, padding: '2px 5px', fontSize: 10.5, fontWeight: 600,
                      background: past ? `${palette.textMuted}22` : `${palette.accent}22`,
                      color: past ? palette.textDim : palette.accent,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                    {t} {ev.title}
                  </button>
                )
              })}
              {dayEvents.length > 3 && (
                <div style={{ fontSize: 10, color: palette.textMuted, paddingLeft: 4 }}>+{dayEvents.length - 3} más</div>
              )}
            </div>
          )
        })}
      </div>

      {isAdmin && (
        <p style={{ marginTop: 12, fontSize: 12, color: palette.textMuted, textAlign: 'center' }}>
          Haz click en un día para programar un directo.
        </p>
      )}
    </div>
  )
}

function Section({ title, children, palette, muted }) {
  return (
    <div style={{ marginBottom: 26 }}>
      <h2 style={{
        margin: '0 0 12px', fontSize: 16, fontWeight: 700,
        color: muted ? palette.textMuted : palette.text,
        textTransform: 'uppercase', letterSpacing: '0.06em',
      }}>{title}</h2>
      <div style={{ display: 'grid', gap: 10 }}>
        {children}
      </div>
    </div>
  )
}

function EventCard({ ev, palette, isAdmin, routes = [], past, onEdit, onDelete, onPush }) {
  const start = new Date(ev.start_at)
  const dateStr = start.toLocaleDateString('es-ES', { weekday: 'short', day: '2-digit', month: 'long' })
  const timeStr = start.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
  const gatedRoute = ev.gated_route_id ? routes.find(r => r.id === ev.gated_route_id) : null

  return (
    <div className={past ? '' : 'mid-card-hover'} style={{
      background: palette.surface,
      border: past ? `1px solid ${palette.border}` : `1px solid ${palette.accent}30`,
      borderRadius: 12, padding: '14px 16px',
      display: 'flex', gap: 12, alignItems: 'flex-start',
      opacity: past && !ev.recording_url ? 0.7 : 1,
    }}>
      {/* Fecha block */}
      <div style={{
        flexShrink: 0, textAlign: 'center', minWidth: 60,
        padding: '8px 10px', borderRadius: 10,
        background: past
          ? palette.surfaceHi
          : `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
        color: past ? palette.text : '#fff',
        boxShadow: past ? 'none' : `0 4px 10px ${palette.accent}30`,
      }}>
        <div style={{ fontSize: 10, fontWeight: 700, opacity: past ? 0.7 : 0.85, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {start.toLocaleDateString('es-ES', { month: 'short' })}
        </div>
        <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, marginTop: 2 }}>
          {String(start.getDate()).padStart(2, '0')}
        </div>
        <div style={{ fontSize: 11, opacity: past ? 0.7 : 0.9, marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          <Clock size={10} /> {timeStr}
        </div>
      </div>

      {/* Body */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11, color: palette.textMuted, textTransform: 'capitalize' }}>
          {dateStr}
        </div>
        <div style={{
          fontSize: 16, fontWeight: 600, color: palette.text, marginTop: 2,
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        }}>
          <span>{ev.title}</span>
          {gatedRoute && (
            <span style={{
              fontSize: 10, fontWeight: 700, letterSpacing: '0.04em',
              padding: '2px 7px', borderRadius: 999,
              background: `${palette.accent}1A`, color: palette.accent,
              border: `1px solid ${palette.accent}30`,
              display: 'inline-flex', alignItems: 'center', gap: 4,
              textTransform: 'uppercase',
            }}>🔒 {gatedRoute.name}</span>
          )}
        </div>
        {ev.description && (
          <p style={{ margin: '6px 0 0', color: palette.textDim, fontSize: 13.5, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
            {ev.description}
          </p>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10, alignItems: 'center' }}>
          {!past && ev.zoom_url && (
            <a href={ev.zoom_url} target="_blank" rel="noopener noreferrer"
              style={{
                ...btnPrimary(palette), padding: '7px 14px', fontSize: 13,
                textDecoration: 'none',
              }}>
              <Video size={13} /> Unirse
            </a>
          )}
          {past && ev.recording_url && (
            <a href={ev.recording_url} target="_blank" rel="noopener noreferrer"
              style={{
                ...btnPrimary(palette), padding: '7px 14px', fontSize: 13,
                textDecoration: 'none',
              }}>
              <PlayCircle size={13} /> Ver grabación
            </a>
          )}
          {past && !ev.recording_url && (
            <span style={{ color: palette.textMuted, fontSize: 12, fontStyle: 'italic' }}>
              Sin grabación todavía
            </span>
          )}
          {ev.recording_lesson_id && (
            <span style={{
              fontSize: 10, padding: '2px 8px', borderRadius: 4,
              background: `${palette.accent}22`, color: palette.accent,
              fontWeight: 600, letterSpacing: '0.04em',
            }}>EN FORMACIÓN</span>
          )}
        </div>
      </div>

      {/* Admin actions */}
      {isAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
          {ev.recording_url && (
            <button onClick={onPush} title="Empujar a Formación" style={btnIcon(palette)}>
              <Send size={13} />
            </button>
          )}
          <button onClick={onEdit} title="Editar" style={btnIcon(palette)}>
            <Edit2 size={13} />
          </button>
          <button onClick={onDelete} title="Borrar" style={btnIcon(palette, true)}>
            <Trash2 size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
