// MidGateModal — modal-formulario "Solicitar acceso".
//
// Mismo modal para 3 disparadores:
//   - source='lesson_locked'  : usuario pulsó una lección con candado.
//   - source='channel_locked' : usuario pulsó un canal de comunidad bloqueado.
//   - source='bonus_form'     : usuario pulsó un bonus marcado como gated
//                               (ej. "Cómo elaborar presupuestos").
//
// Copy neutro a propósito: NO menciona "agendar llamada". Es un formulario
// genérico de solicitud de acceso. El follow-up lo hace el equipo entrando
// por Instagram a la cuenta del lead, por eso el handle es obligatorio.
//
// Campos (los 4 obligatorios):
//   - nombre
//   - email
//   - teléfono con selector de país (prefijo separado del número)
//   - Instagram (handle sin @)
//
// Persiste vía POST /api/mid/gate-submit. No requiere sesión.

import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Modal, FormField, inputStyle, btnPrimary } from './midUI'
import { midFetch } from './midSession'

// Lista corta de prefijos. Incluyo ES por defecto + LATAM más comunes + UK/US
// + CH/DE/FR/IT/PT por el solapamiento BlackWolf↔Suiza. Si en algún momento
// hace falta exhaustivo, swapear por una librería tipo `country-data` —
// pero hoy esto cubre 95%+ del público real del tenant.
const COUNTRIES = [
  { code: 'ES', name: 'España',          dial: '+34' },
  { code: 'AR', name: 'Argentina',       dial: '+54' },
  { code: 'MX', name: 'México',          dial: '+52' },
  { code: 'CO', name: 'Colombia',        dial: '+57' },
  { code: 'CL', name: 'Chile',           dial: '+56' },
  { code: 'PE', name: 'Perú',            dial: '+51' },
  { code: 'UY', name: 'Uruguay',         dial: '+598' },
  { code: 'EC', name: 'Ecuador',         dial: '+593' },
  { code: 'BO', name: 'Bolivia',         dial: '+591' },
  { code: 'PY', name: 'Paraguay',        dial: '+595' },
  { code: 'VE', name: 'Venezuela',       dial: '+58' },
  { code: 'DO', name: 'República Dom.',  dial: '+1' },
  { code: 'PR', name: 'Puerto Rico',     dial: '+1' },
  { code: 'CR', name: 'Costa Rica',      dial: '+506' },
  { code: 'PA', name: 'Panamá',          dial: '+507' },
  { code: 'GT', name: 'Guatemala',       dial: '+502' },
  { code: 'HN', name: 'Honduras',        dial: '+504' },
  { code: 'SV', name: 'El Salvador',     dial: '+503' },
  { code: 'NI', name: 'Nicaragua',       dial: '+505' },
  { code: 'CU', name: 'Cuba',            dial: '+53' },
  { code: 'US', name: 'Estados Unidos',  dial: '+1' },
  { code: 'GB', name: 'Reino Unido',     dial: '+44' },
  { code: 'PT', name: 'Portugal',        dial: '+351' },
  { code: 'FR', name: 'Francia',         dial: '+33' },
  { code: 'IT', name: 'Italia',          dial: '+39' },
  { code: 'DE', name: 'Alemania',        dial: '+49' },
  { code: 'CH', name: 'Suiza',           dial: '+41' },
  { code: 'AT', name: 'Austria',         dial: '+43' },
  { code: 'BE', name: 'Bélgica',         dial: '+32' },
  { code: 'NL', name: 'Países Bajos',    dial: '+31' },
  { code: 'IE', name: 'Irlanda',         dial: '+353' },
  { code: 'CA', name: 'Canadá',          dial: '+1' },
  { code: 'BR', name: 'Brasil',          dial: '+55' },
  { code: 'AU', name: 'Australia',       dial: '+61' },
  { code: 'MA', name: 'Marruecos',       dial: '+212' },
  { code: 'OTHER', name: 'Otro',         dial: '+' },
]

function flagEmoji(iso2) {
  if (!iso2 || iso2.length !== 2) return ''
  const base = 0x1F1E6
  return String.fromCodePoint(...[...iso2.toUpperCase()].map(c => base + c.charCodeAt(0) - 65))
}

export default function MidGateModal({
  open,
  onClose,
  palette,
  clientSlug,
  source,           // 'lesson_locked' | 'channel_locked' | 'bonus_form'
  referenceId,      // lesson.id | channel.id | null
  referenceLabel,   // título humano para el mensaje
  prefillName = '',
  prefillEmail = '',
}) {
  const [country, setCountry] = useState('ES')
  const [name, setName] = useState(prefillName)
  const [email, setEmail] = useState(prefillEmail)
  const [phone, setPhone] = useState('')
  const [instagram, setInstagram] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  const dial = useMemo(
    () => COUNTRIES.find(c => c.code === country)?.dial || '+34',
    [country]
  )

  if (!open) return null

  const title = done
    ? '¡Recibido!'
    : source === 'bonus_form'
      ? `Solicitar acceso${referenceLabel ? ` — ${referenceLabel}` : ''}`
      : 'Solicitar acceso'

  const submit = async () => {
    if (submitting) return
    setErr('')
    // Validaciones cliente — mismo conjunto que el endpoint.
    if (!name.trim())     return setErr('Tu nombre')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Email no válido')
    if (phone.replace(/\D/g, '').length < 5) return setErr('Teléfono no válido')
    const igClean = instagram.trim().replace(/^@+/, '').toLowerCase()
    if (!/^[a-z0-9._]{1,30}$/.test(igClean)) return setErr('Instagram no válido (sin @ ni espacios)')

    setSubmitting(true)
    try {
      const r = await midFetch(clientSlug, '/api/mid/gate-submit', {
        method: 'POST',
        body: JSON.stringify({
          tenantSlug: clientSlug,
          source,
          referenceId,
          referenceLabel,
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phoneCountry: dial,
          phone: phone.trim(),
          instagram: igClean,
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'No se pudo enviar')
      setDone(true)
    } catch (e) {
      setErr(e?.message || 'Error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal palette={palette} onClose={onClose} title={title}>
      {done ? (
        <div style={{ padding: '8px 0 4px' }}>
          <p style={{ margin: '0 0 10px', fontSize: 14.5, lineHeight: 1.55, color: palette.text }}>
            Hemos guardado tu solicitud. <strong>Te escribiremos por Instagram</strong> al
            handle <code style={{
              padding: '1px 6px', borderRadius: 6, fontSize: 13,
              background: palette.surfaceHi, color: palette.accent,
            }}>@{instagram.trim().replace(/^@+/, '').toLowerCase()}</code> para
            confirmar tu acceso.
          </p>
          <p style={{ margin: '0 0 18px', fontSize: 13, color: palette.textDim }}>
            Mientras tanto puedes seguir explorando la formación abierta y el canal general
            de la comunidad.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button onClick={onClose} style={btnPrimary(palette)}>Cerrar</button>
          </div>
        </div>
      ) : (
        <>
          <p style={{
            margin: '0 0 14px', fontSize: 13.5, lineHeight: 1.5, color: palette.textDim,
          }}>
            Déjanos tus datos y revisamos si podemos darte acceso. Te contactamos
            por Instagram en cuanto lo veamos.
          </p>

          <FormField label="Nombre" palette={palette}>
            <input
              type="text" value={name} onChange={e => setName(e.target.value)}
              autoFocus placeholder="Tu nombre completo"
              style={inputStyle(palette)}
            />
          </FormField>

          <FormField label="Email" palette={palette}>
            <input
              type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="tu@email.com" inputMode="email"
              style={inputStyle(palette)}
            />
          </FormField>

          <FormField label="Teléfono" palette={palette}>
            <div style={{ display: 'flex', gap: 8 }}>
              <CountrySelect
                palette={palette}
                value={country}
                onChange={setCountry}
              />
              <input
                type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                placeholder="600 123 456" inputMode="tel"
                style={{ ...inputStyle(palette), flex: 1 }}
              />
            </div>
            <div style={{ fontSize: 11, color: palette.textMuted, marginTop: 6 }}>
              Prefijo seleccionado: <strong style={{ color: palette.text }}>{dial}</strong>
            </div>
          </FormField>

          <FormField label="Instagram" palette={palette}>
            <div style={{ display: 'flex', alignItems: 'stretch' }}>
              <span style={{
                display: 'inline-flex', alignItems: 'center', padding: '0 12px',
                background: palette.surfaceHi, color: palette.textDim,
                border: `1px solid ${palette.border}`, borderRight: 'none',
                borderRadius: '8px 0 0 8px', fontSize: 14,
              }}>@</span>
              <input
                type="text" value={instagram}
                onChange={e => setInstagram(e.target.value)}
                placeholder="tuhandle"
                autoCapitalize="none" autoCorrect="off" spellCheck="false"
                style={{
                  ...inputStyle(palette), flex: 1,
                  borderRadius: '0 8px 8px 0',
                }}
              />
            </div>
            <div style={{ fontSize: 11, color: palette.textMuted, marginTop: 6 }}>
              Te escribimos al DM aquí cuando aceptemos la solicitud.
            </div>
          </FormField>

          {err && (
            <div style={{
              padding: '10px 12px', borderRadius: 8,
              background: `${palette.error}18`, color: palette.error,
              border: `1px solid ${palette.error}55`,
              fontSize: 13, marginTop: 4, marginBottom: 14,
            }}>{err}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <button
              onClick={submit} disabled={submitting}
              style={{ ...btnPrimary(palette), opacity: submitting ? 0.7 : 1 }}
            >
              {submitting ? 'Enviando…' : 'Solicitar acceso'}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

function CountrySelect({ palette, value, onChange }) {
  const current = COUNTRIES.find(c => c.code === value) || COUNTRIES[0]
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6,
        padding: '10px 28px 10px 12px',
        background: palette.bg, color: palette.text,
        border: `1px solid ${palette.border}`,
        borderRadius: 8, fontSize: 14, minWidth: 110,
        cursor: 'pointer',
      }}>
        <span style={{ fontSize: 16, lineHeight: 1 }}>{flagEmoji(current.code === 'OTHER' ? '' : current.code)}</span>
        <span style={{ fontWeight: 600 }}>{current.dial}</span>
      </div>
      <ChevronDown size={14} style={{
        position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
        color: palette.textDim, pointerEvents: 'none',
      }} />
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{
          position: 'absolute', inset: 0, opacity: 0,
          cursor: 'pointer', width: '100%', height: '100%',
        }}
      >
        {COUNTRIES.map(c => (
          <option key={c.code} value={c.code}>
            {c.code !== 'OTHER' ? `${flagEmoji(c.code)} ` : ''}{c.name} ({c.dial})
          </option>
        ))}
      </select>
    </div>
  )
}
