// /mid/<slug>/register — self-signup público.
//
// Tras crear cuenta queda como member sin suscripciones — solo puede ver el
// tablón (no postear, no entrar a comunidades / formaciones de contenido).
// Para desbloquear interacción tiene que inscribirse a una formación gratis
// o pagar una de las de pago.

import { useState } from 'react'
import { useOutletContext, useParams, useNavigate, Link } from 'react-router-dom'
import { saveSession } from './midSession'

export default function MidRegister() {
  const { clientSlug } = useParams()
  const { palette, setSession, tenantName, theme } = useOutletContext()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      const res = await fetch(`/api/mid/auth?action=register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantSlug: clientSlug, email, password, name }),
      })
      const data = await res.json()
      if (!res.ok) {
        setErr(data?.error || 'No se pudo crear la cuenta')
        return
      }
      const sess = { token: data.token, user: data.user }
      saveSession(clientSlug, sess)
      setSession(sess)
      // Recién registrado va a Formaciones para que vea el catálogo y se
      // inscriba a algo — sin sub no puede hacer nada útil.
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
  const labelStyle = {
    display: 'block', fontSize: 12, color: palette.textDim, marginBottom: 6,
    fontWeight: 500, letterSpacing: '0.02em', textTransform: 'uppercase',
  }

  return (
    <div style={{ maxWidth: 420, margin: '40px auto 0', padding: '0 8px' }}>
      <div style={{ textAlign: 'center', marginBottom: 36 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: '0 0 8px', letterSpacing: '-0.02em' }}>
          Crea tu cuenta
        </h1>
        <p style={{ color: palette.textDim, margin: 0, fontSize: 15 }}>
          Únete a la comunidad de <span style={{ color: palette.text, fontWeight: 600 }}>{tenantName}</span>
        </p>
      </div>

      <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
        <div>
          <label style={labelStyle}>Nombre</label>
          <input type="text" placeholder="Tu nombre" value={name} autoComplete="name"
                 onChange={e => setName(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Email</label>
          <input type="email" placeholder="tu@email.com" value={email} required autoComplete="email"
                 onChange={e => setEmail(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Contraseña</label>
          <input type="password" placeholder="Mínimo 8 caracteres" value={password} required minLength={8} autoComplete="new-password"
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
          {busy ? 'Creando cuenta…' : 'Crear cuenta'}
        </button>
      </form>

      <div style={{
        marginTop: 24, padding: 16, borderRadius: 12,
        background: palette.surface, border: `1px solid ${palette.borderSoft || palette.border}`,
        fontSize: 13, color: palette.textDim, lineHeight: 1.55,
      }}>
        Al registrarte podrás <strong style={{ color: palette.text }}>ver el tablón</strong>. Para postear o
        entrar a las comunidades, inscríbete a una formación gratuita o desbloquea
        una formación de pago.
      </div>

      <div style={{ textAlign: 'center', marginTop: 20, fontSize: 13.5, color: palette.textDim }}>
        ¿Ya tienes cuenta? <Link to={`/mid/${clientSlug}/login`} style={{
          color: palette.accent, textDecoration: 'none', fontWeight: 600,
        }}>Acceder</Link>
      </div>
    </div>
  )
}
