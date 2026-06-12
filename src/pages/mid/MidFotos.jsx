// Galería pública de fotos

import { useEffect, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'

export default function MidFotos() {
  const { clientSlug } = useParams()
  const { palette } = useOutletContext()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/mid/photos?tenantSlug=${clientSlug}`)
      .then(r => r.json())
      .then(j => setList(j?.photos || []))
      .catch(() => setList([]))
      .finally(() => setLoading(false))
  }, [clientSlug])

  return (
    <div>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.025em' }}>
          Fotos
        </h1>
        <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
          Momentos compartidos por la comunidad.
        </p>
      </div>

      {loading && (
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
          {[1,2,3,4,5,6].map(i => (
            <div key={i} style={{
              aspectRatio: '1 / 1', background: palette.surface,
              border: `1px solid ${palette.borderSoft}`, borderRadius: 10,
            }} />
          ))}
        </div>
      )}

      {!loading && list.length === 0 && (
        <div style={{
          padding: 56, textAlign: 'center', color: palette.textMuted,
          border: `1px dashed ${palette.border}`, borderRadius: 14,
        }}>
          <div style={{ fontSize: 32, marginBottom: 12, opacity: 0.4 }}>📷</div>
          <p style={{ margin: 0, fontSize: 15 }}>Aún no se han subido fotos.</p>
        </div>
      )}

      <div style={{
        display: 'grid', gap: 8,
        gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
      }}>
        {list.map(p => (
          <div key={p.id} style={{
            background: palette.surface, border: `1px solid ${palette.border}`,
            borderRadius: 10, overflow: 'hidden', aspectRatio: '1 / 1',
            position: 'relative',
          }}>
            <img src={p.url} alt={p.caption || ''} loading="lazy" style={{
              width: '100%', height: '100%', objectFit: 'cover', display: 'block',
            }} />
            {p.caption && (
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0,
                padding: '10px 12px', fontSize: 12, color: '#fff',
                background: 'linear-gradient(transparent, rgba(0,0,0,0.7))',
              }}>{p.caption}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
