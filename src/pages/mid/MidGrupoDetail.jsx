// Detalle de un espacio de la comunidad (read-only en MVP).

import { useEffect, useState } from 'react'
import { useOutletContext, useParams, Link } from 'react-router-dom'

export default function MidComunidadDetail() {
  const { clientSlug, groupId } = useParams()
  const { palette, session } = useOutletContext()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/mid/groups?tenantSlug=${clientSlug}&id=${groupId}`, {
      headers: session?.token ? { Authorization: `Bearer ${session.token}` } : {},
    })
      .then(r => r.ok ? r.json() : Promise.reject(r))
      .then(j => setData(j))
      .catch(() => setData(null))
      .finally(() => setLoading(false))
  }, [clientSlug, groupId, session])

  if (loading) return <p style={{ color: palette.textDim }}>Cargando…</p>
  if (!data) return (
    <div>
      <Link to={`/mid/${clientSlug}/comunidad`} style={{ color: palette.textDim, textDecoration: 'none', fontSize: 14 }}>
        ← Volver a la comunidad
      </Link>
      <p style={{ color: palette.error, marginTop: 16 }}>No se pudo cargar este espacio.</p>
    </div>
  )

  const { group, posts = [] } = data

  return (
    <div>
      <Link to={`/mid/${clientSlug}/comunidad`} style={{
        color: palette.textDim, textDecoration: 'none', fontSize: 14,
      }}>← Volver a la comunidad</Link>
      <div style={{ marginTop: 16, marginBottom: 32 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.025em' }}>
          {group.name}
        </h1>
        <p style={{ color: palette.textDim, margin: 0, fontSize: 15, lineHeight: 1.55 }}>
          {group.description || 'Espacio de la comunidad.'}
        </p>
        <div style={{ marginTop: 12, color: palette.textMuted, fontSize: 13, fontWeight: 500 }}>
          {group.member_count || 0} miembros
        </div>
      </div>

      <h2 style={{ fontSize: 13, fontWeight: 700, color: palette.textMuted, margin: '0 0 14px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        Publicaciones recientes
      </h2>
      {posts.length === 0 ? (
        <div style={{
          padding: 40, textAlign: 'center', color: palette.textMuted,
          border: `1px dashed ${palette.border}`, borderRadius: 14, fontSize: 14,
        }}>Aún no hay publicaciones en este espacio.</div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {posts.map(p => (
            <div key={p.id} style={{
              background: palette.surface, border: `1px solid ${palette.border}`,
              borderRadius: 12, padding: 18,
            }}>
              <div style={{ fontSize: 13, color: palette.textMuted, marginBottom: 8, fontWeight: 500 }}>
                {p.author?.name || 'Miembro'} · {new Date(p.created_at).toLocaleDateString('es-ES')}
              </div>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{p.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
