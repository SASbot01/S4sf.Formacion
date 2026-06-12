// /mid/<slug>/usuarios — gestión de cuentas del Infoproducto.
// Solo accesible para admins. La nav en MidLayout y el guard de abajo
// redirigen a /comunidad si un member intenta entrar directo via URL.
//
// Self-signup público activado (api/mid/auth?action=register) — el botón
// "Nuevo usuario" desapareció. El admin ahora gestiona:
//   - editar nombre / rol / activo / password
//   - desbloquear formaciones de pago a un user (grant subscription)

import { useCallback, useEffect, useState } from 'react'
import { Navigate, useOutletContext, useParams } from 'react-router-dom'
import { Edit2, Trash2, Shield, ShieldOff, GraduationCap, Check, X, Users as UsersIcon, Lock, Unlock, ChevronDown, ChevronRight } from 'lucide-react'
import { midFetch } from './midSession'
import { Modal, FormField, inputStyle, btnPrimary, btnSecondary, btnIcon, Skeleton, SkeletonStyles, EmptyTile, FadeInStyles } from './midUI'

export default function MidUsers() {
  const { clientSlug } = useParams()
  const { palette, session } = useOutletContext()
  const [users, setUsers] = useState(null)
  const [meId, setMeId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  const [modal, setModal] = useState(null) // null | { mode: 'edit', user } | { mode: 'grant', user }
  const [form, setForm] = useState({ email: '', name: '', role: 'member', password: '' })
  const [saving, setSaving] = useState(false)
  const [modalErr, setModalErr] = useState('')
  const [routes, setRoutes] = useState([])
  const [communities, setCommunities] = useState([])
  // Map user.id → count de suscripciones activas, para mostrar chip en la fila.
  const [subCounts, setSubCounts] = useState({})
  // Set de route_ids del user actualmente abierto en el modal "grant".
  const [grantSubs, setGrantSubs] = useState(null)
  // Set de route_ids con full_access=true (acceso completo a todas las lessons).
  const [grantFullAccess, setGrantFullAccess] = useState(new Set())
  // Set de lesson_ids con grant individual al user actual.
  const [grantLessons, setGrantLessons] = useState(new Set())
  // Set de community_ids con grant directo del user actualmente abierto.
  const [grantCommunities, setGrantCommunities] = useState(null)
  // Set de route_ids/community_ids con acción en vuelo (loading) en el modal.
  const [grantBusy, setGrantBusy] = useState(new Set())
  // Acordeón: route_ids expandidos para mostrar lessons locked editables.
  const [expandedRoutes, setExpandedRoutes] = useState(new Set())

  if (!session) return <Navigate to={`/mid/${clientSlug}/login`} replace />
  if (session.user?.role !== 'admin') return <Navigate to={`/mid/${clientSlug}/comunidad`} replace />

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await midFetch(clientSlug, `/api/mid/users?tenantSlug=${clientSlug}`)
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || 'Error')
      setUsers(j.users || [])
      setMeId(j.me_id)
    } catch (e) {
      setErr(e?.message || 'Error')
      setUsers([])
    } finally { setLoading(false) }
  }, [clientSlug])

  useEffect(() => { load() }, [load])

  // Routes + communities para el modal "Asignar formación / comunidad".
  useEffect(() => {
    midFetch(clientSlug, `/api/mid/lessons?tenantSlug=${clientSlug}`)
      .then(r => r.ok ? r.json() : { routes: [] })
      .then(j => setRoutes(j?.routes || []))
      .catch(() => setRoutes([]))
    midFetch(clientSlug, `/api/mid/communities?tenantSlug=${clientSlug}`)
      .then(r => r.ok ? r.json() : { communities: [] })
      .then(j => setCommunities(j?.communities || []))
      .catch(() => setCommunities([]))
  }, [clientSlug])

  // Conteo de suscripciones por user — una query por user al cargar la lista.
  // Para tenants grandes habría que añadir endpoint bulk, pero con <500 users
  // esto es aceptable (paraleliza las requests).
  useEffect(() => {
    if (!users || users.length === 0) return
    let cancelled = false
    Promise.all(users.map(u =>
      midFetch(clientSlug, `/api/mid/subscriptions?tenantSlug=${clientSlug}&forUserId=${u.id}`)
        .then(r => r.ok ? r.json() : { subscriptions: [] })
        .then(j => [u.id, (j.subscriptions || []).length])
        .catch(() => [u.id, 0])
    )).then(pairs => {
      if (cancelled) return
      const map = {}
      for (const [id, n] of pairs) map[id] = n
      setSubCounts(map)
    })
    return () => { cancelled = true }
  }, [users, clientSlug])

  function openEdit(u) {
    setModal({ mode: 'edit', user: u })
    setForm({
      email: u.email,
      name: u.name || '',
      role: u.role,
      password: '',  // vacío = no cambia
    })
    setModalErr('')
  }
  async function openGrant(u) {
    setModal({ mode: 'grant', user: u })
    setGrantSubs(null)
    setGrantCommunities(null)
    setGrantFullAccess(new Set())
    setGrantLessons(new Set())
    setExpandedRoutes(new Set())
    setGrantBusy(new Set())
    setModalErr('')
    try {
      const [subsRes, grantsRes, lessonGrantsRes] = await Promise.all([
        midFetch(clientSlug, `/api/mid/subscriptions?tenantSlug=${clientSlug}&forUserId=${u.id}`),
        midFetch(clientSlug, `/api/mid/community-members?tenantSlug=${clientSlug}&forUserId=${u.id}`),
        midFetch(clientSlug, `/api/mid/lesson-grants?tenantSlug=${clientSlug}&userId=${u.id}`),
      ])
      const subsJ = await subsRes.json()
      const grantsJ = await grantsRes.json()
      const lessonGrantsJ = await lessonGrantsRes.json()
      if (!subsRes.ok) throw new Error(subsJ?.error || 'Error subs')
      if (!grantsRes.ok) throw new Error(grantsJ?.error || 'Error grants')
      if (!lessonGrantsRes.ok) throw new Error(lessonGrantsJ?.error || 'Error lesson-grants')
      const subs = subsJ.subscriptions || []
      setGrantSubs(new Set(subs.map(s => s.route_id)))
      setGrantFullAccess(new Set(subs.filter(s => s.full_access).map(s => s.route_id)))
      setGrantLessons(new Set((lessonGrantsJ.grants || []).map(g => g.lesson_id)))
      setGrantCommunities(new Set((grantsJ.grants || []).map(g => g.community_id)))
    } catch (e) {
      setModalErr(e?.message || 'Error cargando datos')
      setGrantSubs(new Set())
      setGrantCommunities(new Set())
    }
  }
  function closeModal() {
    setModal(null)
    setModalErr('')
    setGrantSubs(null)
    setGrantCommunities(null)
    setGrantFullAccess(new Set())
    setGrantLessons(new Set())
    setExpandedRoutes(new Set())
    setGrantBusy(new Set())
  }

  // Toggle "Acceso completo a la formación" (mid_route_subscriptions.full_access).
  // Solo aplica si el user YA está suscrito a la ruta (toggleGrant primero).
  async function toggleFullAccess(route) {
    if (!modal || modal.mode !== 'grant') return
    const userId = modal.user.id
    if (!grantSubs?.has(route.id)) {
      setModalErr('Asigna primero la formación antes de marcar acceso completo.')
      return
    }
    const key = `full:${route.id}`
    const currently = grantFullAccess.has(route.id)
    setGrantBusy(prev => { const n = new Set(prev); n.add(key); return n })
    setModalErr('')
    try {
      const r = await midFetch(clientSlug, '/api/mid/subscriptions', {
        method: 'PATCH',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          routeId: route.id,
          userId,
          fullAccess: !currently,
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      setGrantFullAccess(prev => {
        const n = new Set(prev)
        if (currently) n.delete(route.id); else n.add(route.id)
        return n
      })
    } catch (e) {
      setModalErr(e?.message || 'Error')
    } finally {
      setGrantBusy(prev => { const n = new Set(prev); n.delete(key); return n })
    }
  }

  // Toggle grant individual de una lección locked (mid_lesson_grants).
  async function toggleLessonGrant(lesson) {
    if (!modal || modal.mode !== 'grant') return
    const userId = modal.user.id
    const key = `lesson:${lesson.id}`
    const granted = grantLessons.has(lesson.id)
    setGrantBusy(prev => { const n = new Set(prev); n.add(key); return n })
    setModalErr('')
    try {
      let r
      if (granted) {
        r = await midFetch(clientSlug,
          `/api/mid/lesson-grants?tenantSlug=${clientSlug}&userId=${userId}&lessonId=${lesson.id}`,
          { method: 'DELETE' })
      } else {
        r = await midFetch(clientSlug, '/api/mid/lesson-grants', {
          method: 'POST',
          body: JSON.stringify({
            tenantSlug: clientSlug, userId, lessonId: lesson.id,
          }),
        })
      }
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      setGrantLessons(prev => {
        const n = new Set(prev)
        if (granted) n.delete(lesson.id); else n.add(lesson.id)
        return n
      })
    } catch (e) {
      setModalErr(e?.message || 'Error')
    } finally {
      setGrantBusy(prev => { const n = new Set(prev); n.delete(key); return n })
    }
  }

  async function toggleGrant(route) {
    if (!modal || modal.mode !== 'grant' || !grantSubs) return
    const userId = modal.user.id
    const subscribed = grantSubs.has(route.id)
    setGrantBusy(prev => { const n = new Set(prev); n.add(route.id); return n })
    setModalErr('')
    try {
      let r
      if (subscribed) {
        r = await midFetch(clientSlug,
          `/api/mid/subscriptions?tenantSlug=${clientSlug}&routeId=${route.id}&revokeUserId=${userId}`,
          { method: 'DELETE' })
      } else {
        r = await midFetch(clientSlug, '/api/mid/subscriptions', {
          method: 'POST',
          body: JSON.stringify({
            tenantSlug: clientSlug,
            routeId: route.id,
            grantUserId: userId,
          }),
        })
      }
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      setGrantSubs(prev => {
        const n = new Set(prev)
        if (subscribed) n.delete(route.id); else n.add(route.id)
        return n
      })
      setSubCounts(prev => ({
        ...prev,
        [userId]: Math.max(0, (prev[userId] || 0) + (subscribed ? -1 : 1)),
      }))
    } catch (e) {
      setModalErr(e?.message || 'Error')
    } finally {
      setGrantBusy(prev => { const n = new Set(prev); n.delete(route.id); return n })
    }
  }

  async function toggleCommunity(community) {
    if (!modal || modal.mode !== 'grant' || !grantCommunities) return
    const userId = modal.user.id
    const granted = grantCommunities.has(community.id)
    setGrantBusy(prev => { const n = new Set(prev); n.add(community.id); return n })
    setModalErr('')
    try {
      let r
      if (granted) {
        r = await midFetch(clientSlug,
          `/api/mid/community-members?tenantSlug=${clientSlug}&communityId=${community.id}&userId=${userId}`,
          { method: 'DELETE' })
      } else {
        r = await midFetch(clientSlug, '/api/mid/community-members', {
          method: 'POST',
          body: JSON.stringify({
            tenantSlug: clientSlug, communityId: community.id, userId,
          }),
        })
      }
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      setGrantCommunities(prev => {
        const n = new Set(prev)
        if (granted) n.delete(community.id); else n.add(community.id)
        return n
      })
    } catch (e) {
      setModalErr(e?.message || 'Error')
    } finally {
      setGrantBusy(prev => { const n = new Set(prev); n.delete(community.id); return n })
    }
  }

  async function save() {
    if (!modal || modal.mode !== 'edit') return
    setModalErr('')
    if (form.password && form.password.length < 8) { setModalErr('Password mínimo 8 caracteres'); return }
    setSaving(true)
    try {
      const body = {
        tenantSlug: clientSlug,
        id: modal.user.id,
        name: form.name || null,
        role: form.role,
        ...(form.password ? { password: form.password } : {}),
      }
      const r = await midFetch(clientSlug, '/api/mid/users', { method: 'PUT', body: JSON.stringify(body) })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
      closeModal()
      load()
    } catch (e) {
      setModalErr(e?.message || 'Error')
    } finally { setSaving(false) }
  }

  async function toggleActive(u) {
    if (u.id === meId) return
    try {
      const r = await midFetch(clientSlug, '/api/mid/users', {
        method: 'PUT',
        body: JSON.stringify({ tenantSlug: clientSlug, id: u.id, active: !u.active }),
      })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j?.error || 'Error')
      }
      load()
    } catch (e) {
      alert(`Error: ${e.message}`)
    }
  }

  async function remove(u) {
    if (u.id === meId) return
    if (!confirm(`¿Desactivar a "${u.name || u.email}"? Sus mensajes e historial se conservan.`)) return
    try {
      const r = await midFetch(clientSlug, `/api/mid/users?id=${u.id}&tenantSlug=${clientSlug}`, { method: 'DELETE' })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw new Error(j?.error || 'Error')
      }
      load()
    } catch (e) {
      alert(`Error: ${e.message}`)
    }
  }

  return (
    <div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end',
        marginBottom: 24, flexWrap: 'wrap', gap: 12,
      }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
            Usuarios
          </h1>
          <p style={{ color: palette.textDim, margin: 0, fontSize: 14 }}>
            {users?.length ?? 0} cuentas en la comunidad. La gente se registra desde /register;
            tú desbloqueas formaciones de pago tras confirmar el cobro.
          </p>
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
          <div style={{ background: palette.surface, border: `1px solid ${palette.border}`, borderRadius: 14, overflow: 'hidden' }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, padding: '14px 16px', borderBottom: i === 3 ? 'none' : `1px solid ${palette.border}` }}>
                <Skeleton palette={palette} width={40} height={40} radius={20} />
                <div style={{ flex: 1 }}>
                  <Skeleton palette={palette} width="35%" height={14} style={{ marginBottom: 6 }} />
                  <Skeleton palette={palette} width="55%" height={12} />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {!loading && users?.length === 0 && (
        <EmptyTile palette={palette} icon="👥"
          title="Sin cuentas todavía"
          description="Cuando alguien se registre desde /register aparecerá aquí." />
      )}

      {!loading && users && users.length > 0 && <FadeInStyles />}
      {!loading && users && users.length > 0 && (
      <div style={{
        background: palette.surface, border: `1px solid ${palette.border}`,
        borderRadius: 14, overflow: 'hidden',
      }}>
        {users.map((u, idx) => (
          <div key={u.id} className="mid-fade-in" style={{
            display: 'flex', alignItems: 'center', gap: 12,
            padding: '14px 16px',
            borderBottom: idx === users.length - 1 ? 'none' : `1px solid ${palette.border}`,
            opacity: u.active ? 1 : 0.55,
            animationDelay: `${idx * 25}ms`,
            transition: 'background .15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = palette.surfaceHi }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
          >
            <div style={{
              width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
              background: u.role === 'admin'
                ? `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`
                : palette.surfaceHi,
              color: u.role === 'admin' ? '#fff' : palette.textDim,
              display: 'grid', placeItems: 'center',
              fontWeight: 700, fontSize: 15,
              boxShadow: u.role === 'admin' ? `0 3px 8px ${palette.accent}30` : 'none',
            }}>{(u.name || u.email).charAt(0).toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, color: palette.text, fontSize: 14 }}>
                  {u.name || u.email}
                </span>
                {u.role === 'admin' && (
                  <span style={{
                    background: palette.accent, color: palette.bg,
                    fontSize: 9, padding: '1px 6px', borderRadius: 4,
                    fontWeight: 700, letterSpacing: '0.04em',
                  }}>ADMIN</span>
                )}
                {!u.active && (
                  <span style={{
                    background: palette.surfaceHi, color: palette.textMuted,
                    fontSize: 9, padding: '1px 6px', borderRadius: 4, fontWeight: 600,
                  }}>INACTIVO</span>
                )}
                {u.id === meId && (
                  <span style={{ color: palette.textMuted, fontSize: 11, fontStyle: 'italic' }}>(tú)</span>
                )}
              </div>
              <div style={{
                color: palette.textDim, fontSize: 12, marginTop: 2,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>{u.email}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
              <button onClick={() => openGrant(u)} title="Asignar formaciones" style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 10px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                background: subCounts[u.id] > 0 ? `${palette.accent}1A` : palette.surfaceHi,
                color: subCounts[u.id] > 0 ? palette.accent : palette.textDim,
                border: `1px solid ${subCounts[u.id] > 0 ? `${palette.accent}40` : palette.border}`,
                cursor: 'pointer', transition: 'all .15s',
              }}>
                <GraduationCap size={13} />
                <span className="mid-asignar-text">Formación</span>
                {subCounts[u.id] > 0 && (
                  <span style={{
                    background: palette.accent, color: palette.bg,
                    fontSize: 10, fontWeight: 800, padding: '1px 5px',
                    borderRadius: 999, minWidth: 16, textAlign: 'center',
                  }}>{subCounts[u.id]}</span>
                )}
              </button>
              <button onClick={() => openEdit(u)} title="Editar" style={btnIcon(palette)}>
                <Edit2 size={13} />
              </button>
              {u.id !== meId && (
                <>
                  <button onClick={() => toggleActive(u)} title={u.active ? 'Desactivar' : 'Reactivar'} style={btnIcon(palette)}>
                    {u.active ? <ShieldOff size={13} /> : <Shield size={13} />}
                  </button>
                  <button onClick={() => remove(u)} title="Borrar"
                    style={btnIcon(palette, true)} disabled={!u.active}>
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      )}

      {modal?.mode === 'edit' && (
        <Modal palette={palette} onClose={closeModal} title={`Editar: ${modal.user.email}`}>
          <FormField label="Nombre" palette={palette}>
            <input value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              style={inputStyle(palette)} placeholder="Cómo se mostrará en la comunidad" />
          </FormField>
          <FormField label="Rol" palette={palette}>
            <select value={form.role}
              onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
              style={inputStyle(palette)}>
              <option value="member">Member (alumno)</option>
              <option value="admin">Admin (puede gestionar)</option>
            </select>
          </FormField>
          <FormField label="Nueva password (dejar vacío para no cambiar)" palette={palette}>
            <input type="text" value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              style={inputStyle(palette)} placeholder="Mínimo 8 caracteres" />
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
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </Modal>
      )}

      {modal?.mode === 'grant' && (
        <Modal palette={palette} onClose={closeModal}
          title={`Acceso · ${modal.user.name || modal.user.email}`}>
          <p style={{ margin: '0 0 14px', color: palette.textDim, fontSize: 13.5, lineHeight: 1.5 }}>
            Asigna o revoca formaciones y comunidades manualmente. Útil para
            alumnos que vienen de la plataforma antigua, equipo del cliente o
            cuando el pago ya está confirmado fuera (Stripe/Whop/Sequra/Hotmart).
            Los cambios son inmediatos.
          </p>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
            color: palette.text, fontWeight: 700, fontSize: 13,
            textTransform: 'uppercase', letterSpacing: '0.04em',
          }}>
            <GraduationCap size={14} /> Formaciones
          </div>

          {grantSubs === null ? (
            <div style={{ padding: 24, textAlign: 'center', color: palette.textDim, fontSize: 14 }}>
              Cargando suscripciones…
            </div>
          ) : routes.length === 0 ? (
            <EmptyTile palette={palette} icon="🎓"
              title="No hay formaciones creadas"
              description="Crea una ruta en Formación → Admin antes de asignar." />
          ) : (
            <div style={{
              border: `1px solid ${palette.border}`, borderRadius: 10,
              maxHeight: 360, overflowY: 'auto',
            }}>
              {routes.map((route, idx) => {
                const subscribed = grantSubs.has(route.id)
                const busy = grantBusy.has(route.id)
                const isPaid = route.access_type === 'paid'
                const lockedLessons = (route.formations || [])
                  .flatMap(f => (f.modules || []).flatMap(m => (m.lessons || []).map(l => ({ ...l, _moduleName: m.name }))))
                  .filter(l => l.locked)
                const hasLockedLessons = lockedLessons.length > 0
                const expanded = expandedRoutes.has(route.id)
                const fullAccess = grantFullAccess.has(route.id)
                const fullBusy = grantBusy.has(`full:${route.id}`)
                const grantedHere = lockedLessons.filter(l => grantLessons.has(l.id)).length
                return (
                  <div key={route.id} style={{
                    borderBottom: idx === routes.length - 1 ? 'none' : `1px solid ${palette.border}`,
                    background: subscribed ? `${palette.accent}08` : 'transparent',
                  }}>
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 12,
                      padding: '12px 14px',
                    }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                      background: subscribed ? palette.accent : palette.surface,
                      color: subscribed ? palette.bg : palette.textDim,
                      display: 'grid', placeItems: 'center',
                      border: `1px solid ${subscribed ? palette.accent : palette.border}`,
                    }}>
                      {subscribed ? <Check size={16} /> : <GraduationCap size={16} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontWeight: 600, fontSize: 14, color: palette.text,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{route.name}</div>
                      <div style={{ fontSize: 11.5, color: palette.textDim, marginTop: 2 }}>
                        {isPaid ? (
                          <span style={{
                            background: `${palette.accent}1A`, color: palette.accent,
                            padding: '1px 6px', borderRadius: 4, fontWeight: 700,
                            fontSize: 10, letterSpacing: '0.04em',
                          }}>DE PAGO</span>
                        ) : (
                          <span style={{ color: palette.textMuted }}>Gratis</span>
                        )}
                        {subscribed && (
                          <span style={{ marginLeft: 8, color: palette.accent, fontWeight: 600 }}>
                            ✓ Inscrito
                          </span>
                        )}
                        {subscribed && fullAccess && (
                          <span style={{ marginLeft: 8, color: palette.accent, fontWeight: 600 }}>
                            · Acceso completo
                          </span>
                        )}
                        {subscribed && !fullAccess && hasLockedLessons && (
                          <span style={{ marginLeft: 8, color: palette.textMuted }}>
                            · {grantedHere}/{lockedLessons.length} clases desbloqueadas
                          </span>
                        )}
                      </div>
                    </div>
                    <button onClick={() => toggleGrant(route)} disabled={busy} style={{
                      padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                      cursor: busy ? 'wait' : 'pointer', minWidth: 88,
                      background: subscribed ? 'transparent' : palette.accent,
                      color: subscribed ? palette.error : palette.bg,
                      border: subscribed
                        ? `1px solid ${palette.error}40`
                        : `1px solid ${palette.accent}`,
                      opacity: busy ? 0.6 : 1, transition: 'all .15s',
                      display: 'inline-flex', alignItems: 'center', gap: 4, justifyContent: 'center',
                    }}>
                      {busy ? '…' : subscribed ? (<><X size={12} /> Revocar</>) : 'Asignar'}
                    </button>
                    </div>

                    {/* Acordeón "Acceso a clases bloqueadas" — solo si el user
                        está inscrito y la ruta tiene lessons locked. */}
                    {subscribed && hasLockedLessons && (
                      <div style={{
                        padding: '0 14px 12px 14px',
                        marginTop: -2,
                      }}>
                        <button
                          onClick={() => setExpandedRoutes(prev => {
                            const n = new Set(prev)
                            if (n.has(route.id)) n.delete(route.id); else n.add(route.id)
                            return n
                          })}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            background: 'transparent', border: 'none',
                            color: palette.textDim, cursor: 'pointer',
                            fontSize: 12, fontWeight: 600, padding: '4px 0',
                          }}
                        >
                          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {expanded ? 'Ocultar' : 'Configurar acceso a clases bloqueadas'}
                        </button>

                        {expanded && (
                          <div style={{
                            marginTop: 8, padding: 12,
                            background: palette.bg, borderRadius: 8,
                            border: `1px solid ${palette.border}`,
                          }}>
                            {/* Toggle full_access */}
                            <label style={{
                              display: 'flex', alignItems: 'center', gap: 10,
                              padding: '8px 10px', borderRadius: 6,
                              background: fullAccess ? `${palette.accent}12` : palette.surface,
                              border: `1px solid ${fullAccess ? palette.accent : palette.border}`,
                              cursor: fullBusy ? 'wait' : 'pointer',
                              marginBottom: 10,
                            }}>
                              <input
                                type="checkbox" checked={fullAccess} disabled={fullBusy}
                                onChange={() => toggleFullAccess(route)}
                                style={{ width: 16, height: 16, accentColor: palette.accent }}
                              />
                              <div style={{ flex: 1 }}>
                                <div style={{
                                  fontSize: 13, fontWeight: 600,
                                  color: fullAccess ? palette.accent : palette.text,
                                }}>
                                  Acceso completo a toda la formación
                                </div>
                                <div style={{ fontSize: 11.5, color: palette.textMuted, marginTop: 2 }}>
                                  Activa esto para members que ya han pagado. Desbloquea
                                  TODAS las clases sin tener que ir una a una.
                                </div>
                              </div>
                              {fullBusy && <span style={{ fontSize: 11, color: palette.textDim }}>…</span>}
                            </label>

                            {/* Lista de lessons locked individuales */}
                            <div style={{
                              fontSize: 11, fontWeight: 700, color: palette.textMuted,
                              textTransform: 'uppercase', letterSpacing: '0.06em',
                              padding: '6px 4px 4px',
                            }}>O desbloquear clase por clase</div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {lockedLessons.map(lesson => {
                                const granted = grantLessons.has(lesson.id)
                                const lessonBusy = grantBusy.has(`lesson:${lesson.id}`)
                                const effective = fullAccess || granted
                                return (
                                  <label key={lesson.id} style={{
                                    display: 'flex', alignItems: 'center', gap: 10,
                                    padding: '6px 10px', borderRadius: 6,
                                    background: effective ? `${palette.accent}08` : 'transparent',
                                    cursor: fullAccess ? 'not-allowed' : (lessonBusy ? 'wait' : 'pointer'),
                                    opacity: fullAccess ? 0.7 : 1,
                                  }}>
                                    <input
                                      type="checkbox" checked={effective}
                                      disabled={fullAccess || lessonBusy}
                                      onChange={() => toggleLessonGrant(lesson)}
                                      style={{ width: 15, height: 15, accentColor: palette.accent }}
                                    />
                                    {effective
                                      ? <Unlock size={13} style={{ color: palette.accent, flexShrink: 0 }} />
                                      : <Lock size={13} style={{ color: palette.textMuted, flexShrink: 0 }} />}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{
                                        fontSize: 13, color: palette.text,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                      }}>{lesson.title}</div>
                                      <div style={{ fontSize: 11, color: palette.textMuted }}>
                                        {lesson._moduleName}
                                      </div>
                                    </div>
                                    {lessonBusy && <span style={{ fontSize: 11, color: palette.textDim }}>…</span>}
                                  </label>
                                )
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, margin: '18px 0 8px',
            color: palette.text, fontWeight: 700, fontSize: 13,
            textTransform: 'uppercase', letterSpacing: '0.04em',
          }}>
            <UsersIcon size={14} /> Comunidades (sin formación)
          </div>
          <p style={{ margin: '0 0 8px', color: palette.textMuted, fontSize: 12, lineHeight: 1.5 }}>
            Da acceso directo al chat de una comunidad aunque el user no tenga
            la formación asociada. Útil para invitados, beta o team del cliente.
          </p>
          {grantCommunities === null ? (
            <div style={{ padding: 16, textAlign: 'center', color: palette.textDim, fontSize: 13 }}>
              Cargando…
            </div>
          ) : communities.length === 0 ? (
            <div style={{
              padding: 14, textAlign: 'center', color: palette.textMuted,
              fontSize: 13, border: `1px dashed ${palette.border}`, borderRadius: 10,
            }}>
              No hay comunidades creadas todavía.
            </div>
          ) : (
            <div style={{
              border: `1px solid ${palette.border}`, borderRadius: 10,
              maxHeight: 220, overflowY: 'auto',
            }}>
              {communities.map((community, idx) => {
                const granted = grantCommunities.has(community.id)
                const busy = grantBusy.has(community.id)
                return (
                  <div key={community.id} style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '10px 14px',
                    borderBottom: idx === communities.length - 1 ? 'none' : `1px solid ${palette.border}`,
                    background: granted ? `${palette.accent}08` : 'transparent',
                  }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                      background: community.cover_url
                        ? `url(${community.cover_url}) center/cover`
                        : granted ? palette.accent
                          : `linear-gradient(135deg, ${palette.accent}, ${palette.accent2 || palette.accent})`,
                      color: '#fff',
                      display: 'grid', placeItems: 'center',
                      fontWeight: 700, fontSize: 13,
                    }}>{!community.cover_url && (community.name || '?').charAt(0).toUpperCase()}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{
                        fontWeight: 600, fontSize: 13.5, color: palette.text,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>{community.name}</div>
                      {granted && (
                        <div style={{ fontSize: 11.5, color: palette.accent, fontWeight: 600, marginTop: 1 }}>
                          ✓ Con acceso directo
                        </div>
                      )}
                    </div>
                    <button onClick={() => toggleCommunity(community)} disabled={busy} style={{
                      padding: '6px 11px', borderRadius: 8, fontSize: 12, fontWeight: 600,
                      cursor: busy ? 'wait' : 'pointer', minWidth: 80,
                      background: granted ? 'transparent' : palette.accent,
                      color: granted ? palette.error : palette.bg,
                      border: granted
                        ? `1px solid ${palette.error}40`
                        : `1px solid ${palette.accent}`,
                      opacity: busy ? 0.6 : 1, transition: 'all .15s',
                      display: 'inline-flex', alignItems: 'center', gap: 4, justifyContent: 'center',
                    }}>
                      {busy ? '…' : granted ? (<><X size={12} /> Quitar</>) : 'Dar acceso'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}

          {modalErr && (
            <div style={{
              marginTop: 10, padding: '8px 12px', borderRadius: 6, fontSize: 13,
              background: `${palette.error}15`, color: palette.error,
              border: `1px solid ${palette.error}40`,
            }}>{modalErr}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button onClick={closeModal} style={btnPrimary(palette)}>Cerrar</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
