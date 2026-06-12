// Lista pública de la comunidad (espacios / grupos)

import { useEffect, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'

export default function MidComunidad() {
  const { clientSlug } = useParams()
  const { palette } = useOutletContext()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/mid/groups?tenantSlug=${clientSlug}`)
      .then(r => r.json())
      .then(j => setList(j?.groups || []))
      .catch(() => setList([]))
      .finally(() => setLoading(false))
  }, [clientSlug])

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.025em' }}>
          Comunidad
        </h1>
        <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
          Espacios donde miembros comparten, preguntan y se conectan.
        </p>
      </div>

      {loading && (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {[1, 2, 3].map(i => (
            <div key={i} style={{
              background: palette.surface, border: `1px solid ${palette.borderSoft}`,
              borderRadius: 14, padding: 22, height: 130,
            }}>
              <div style={{ width: '60%', height: 18, background: palette.surfaceHi, borderRadius: 6, marginBottom: 12 }} />
              <div style={{ width: '90%', height: 12, background: palette.surfaceHi, borderRadius: 6, marginBottom: 6 }} />
              <div style={{ width: '70%', height: 12, background: palette.surfaceHi, borderRadius: 6 }} />
            </div>
          ))}
        </div>
      )}

      {!loading && list.length === 0 && (
        <div style={{
          padding: 56, textAlign: 'center', color: palette.textMuted,
          border: `1px dashed ${palette.border}`, borderRadius: 14,
        }}>
          <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.4 }}>👥</div>
          <p style={{ margin: 0, fontSize: 15 }}>Aún no se han abierto espacios públicos.</p>
        </div>
      )}

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
        {list.map(g => (
          <Link key={g.id} to={`/mid/${clientSlug}/comunidad/${g.id}`} style={{
            background: palette.surface, border: `1px solid ${palette.border}`,
            borderRadius: 14, padding: 22, textDecoration: 'none', color: palette.text,
            display: 'block', transition: 'border-color .15s, transform .15s',
          }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>{g.name}</h3>
            <p style={{ margin: '0 0 14px', color: palette.textDim, fontSize: 14, lineHeight: 1.5 }}>
              {g.description || 'Espacio de la comunidad.'}
            </p>
            <span style={{ fontSize: 12, color: palette.textMuted, fontWeight: 500 }}>
              {g.member_count || 0} miembros
            </span>
          </Link>
        ))}
      </div>
    </div>
  )
}
