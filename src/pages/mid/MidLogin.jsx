// Login de usuarios Infoproducto. Self-signup público disponible en
// /mid/<slug>/register — cualquiera puede crearse cuenta. Sin suscripción
// queda como member en modo lectura del tablón.

import { useState } from 'react'
import { useOutletContext, useParams, useNavigate, Link } from 'react-router-dom'
import { saveSession } from './midSession'

export default function MidLogin() {
  const { clientSlug } = useParams()
  const { palette, setSession, tenantName, theme } = useOutletContext()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      const res = await fetch(`/api/mid/auth?action=login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantSlug: clientSlug, email, password }),
      })
      const data = await res.json()
      if (!res.ok) {
        setErr(data?.error || 'Credenciales inválidas')
        return
      }
      const sess = { token: data.token, user: data.user }
      saveSession(clientSlug, sess)
      setSession(sess)
      navigate(`/mid/${clientSlug}/formacion`)
    } catch (ex) {
      setErr(ex?.message || 'Error de red')
    } finally { setBusy(false) }
  }

  const inputStyle = {
    width: '100%', padding: '13px 16px',
    background: palette.surface, color: palette.text,
    border: `1px solid ${palette.border}`, borderRadius: 10,
    fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box',
    outline: 'none', transition: 'border-color .15s',
  }

  return (
    <div style={{ maxWidth: 420, margin: '40px auto 0', padding: '0 8px' }}>
      <div style={{ textAlign: 'center', marginBottom: 36 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>
          Acceder
        </h1>
        <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
          Bienvenido a la comunidad de <span style={{ color: palette.text, fontWeight: 600 }}>{tenantName}</span>
        </p>
      </div>

      <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 12, color: palette.textDim, marginBottom: 6, fontWeight: 500, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
            Email
          </label>
          <input type="email" placeholder="tu@email.com" value={email} required autoComplete="email"
                 onChange={e => setEmail(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 12, color: palette.textDim, marginBottom: 6, fontWeight: 500, letterSpacing: '0.02em', textTransform: 'uppercase' }}>
            Contraseña
          </label>
          <input type="password" placeholder="••••••••" value={password} required minLength={1} autoComplete="current-password"
                 onChange={e => setPassword(e.target.value)} style={inputStyle} />
        </div>
        {err && (
          <div style={{
            padding: '10px 14px', borderRadius: 8,
            background: `${palette.error}15`, border: `1px solid ${palette.error}40`,
            color: palette.error, fontSize: 13,
          }}>{err}</div>
        )}
        <button type="submit" disabled={busy} style={{
          background: palette.accent, color: theme === 'light' ? '#FFFFFF' : palette.bg,
          padding: '13px 22px', borderRadius: 10, border: 'none',
          fontWeight: 700, fontSize: 15, cursor: busy ? 'wait' : 'pointer',
          opacity: busy ? 0.6 : 1, marginTop: 4, letterSpacing: '-0.01em',
          transition: 'opacity .15s',
        }}>
          {busy ? 'Accediendo…' : 'Acceder'}
        </button>
      </form>

      <div style={{
        marginTop: 32, padding: 20, borderRadius: 12,
        background: palette.surface, border: `1px solid ${palette.borderSoft}`,
        textAlign: 'center', fontSize: 13.5, color: palette.textDim, lineHeight: 1.55,
      }}>
        <strong style={{ color: palette.text, fontWeight: 600 }}>¿No tienes cuenta?</strong><br/>
        <Link to={`/mid/${clientSlug}/register`} style={{
          color: palette.accent, fontWeight: 600, textDecoration: 'none',
        }}>Regístrate gratis</Link> y únete a la comunidad de {tenantName}.
      </div>

      <div style={{ textAlign: 'center', marginTop: 20 }}>
        <Link to={`/mid/${clientSlug}`} style={{
          color: palette.textMuted, textDecoration: 'none', fontSize: 13,
        }}>← Volver al inicio</Link>
      </div>
    </div>
  )
}
