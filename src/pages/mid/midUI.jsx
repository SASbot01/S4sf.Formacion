// Helpers de UI compartidos por las páginas /mid/*: Modal, form fields y
// botones consistentes en branding del tenant (via palette).
//
// Capa visual elevada: profundidad por sombras suaves en capas, motion fluido
// (cubic-bezier ~150-220ms), focus accent suave (sin outline duro) y respeto
// a prefers-reduced-motion. Las firmas de export, los nombres de clase
// inyectados (.mid-card-hover, .mid-fade-in, keyframe mid-skel) y las keys de
// palette se mantienen intactos — solo cambia el acabado.

import { useEffect } from 'react'
import { X } from 'lucide-react'

const EASE = 'cubic-bezier(0.22, 0.61, 0.36, 1)'

// Sombra translúcida derivada (no depende de keys nuevas en palette).
function shadow(palette) {
  // En light usamos sombras más suaves; en dark, más presencia.
  const dark = isDarkBg(palette)
  return dark
    ? '0 2px 4px rgba(0,0,0,0.28), 0 12px 32px rgba(0,0,0,0.42)'
    : '0 2px 4px rgba(16,16,24,0.06), 0 12px 30px rgba(16,16,24,0.10)'
}

function isDarkBg(palette) {
  const hex = (palette.bg || '').replace('#', '')
  if (hex.length !== 6) return true
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5
}

export function Modal({ children, palette, onClose, title }) {
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', handler)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 200,
      background: 'rgba(6,6,11,0.62)', backdropFilter: 'blur(10px) saturate(120%)',
      WebkitBackdropFilter: 'blur(10px) saturate(120%)',
      display: 'grid', placeItems: 'center', padding: 16,
      animation: `mid-modal-fade .22s ${EASE} both`,
    }}>
      <style>{`
        @keyframes mid-modal-fade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes mid-modal-pop {
          from { opacity: 0; transform: translateY(8px) scale(.97) }
          to { opacity: 1; transform: none }
        }
        @media (prefers-reduced-motion: reduce) {
          [data-mid-modal] { animation: none !important }
        }
      `}</style>
      <div data-mid-modal onClick={e => e.stopPropagation()} style={{
        background: palette.bg2, borderRadius: 18,
        border: `1px solid ${palette.border}`,
        boxShadow: shadow(palette),
        width: 'min(640px, 100%)', maxHeight: '90vh', overflow: 'auto',
        padding: '22px 26px 24px', color: palette.text,
        animation: `mid-modal-pop .24s ${EASE} both`,
      }}>
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 18, paddingBottom: 14,
          borderBottom: `1px solid ${palette.borderSoft}`,
        }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" style={{
            background: palette.surfaceHi, border: `1px solid ${palette.border}`,
            color: palette.textDim, cursor: 'pointer', padding: 6, borderRadius: 9,
            display: 'inline-flex', transition: `color .15s ${EASE}, background .15s ${EASE}`,
          }}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function FormField({ label, palette, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={{
        display: 'block', fontSize: 11, color: palette.textDim,
        textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 600,
        marginBottom: 7,
      }}>{label}</label>
      {children}
    </div>
  )
}

export function inputStyle(palette) {
  return {
    width: '100%', boxSizing: 'border-box',
    padding: '11px 13px', borderRadius: 10,
    background: palette.bg, color: palette.text,
    border: `1px solid ${palette.border}`,
    fontSize: 14, outline: 'none',
    transition: `border-color .15s ${EASE}, box-shadow .15s ${EASE}, background .15s ${EASE}`,
  }
}

// Resolución del color de texto del botón primario: si el fondo del tenant es
// claro, usamos blanco; si es oscuro, usamos el bg como contraste sobre el acento.
function primaryFg(palette) {
  const hex = (palette.bg || '').replace('#', '')
  if (hex.length !== 6) return palette.bg
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '#FFFFFF' : palette.bg
}

// Botón primario premium: acento sólido con highlight superior sutil y sombra
// en capas tintada con el acento. Funciona con cualquier paleta (no requiere
// accent2 distinto). El efecto de profundidad es estático (seguro en style obj).
export function btnPrimary(palette) {
  return {
    background: palette.accent,
    backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0) 46%, rgba(0,0,0,0.07))',
    color: primaryFg(palette),
    border: 'none', padding: '11px 20px', borderRadius: 10,
    fontSize: 13.5, fontWeight: 650, cursor: 'pointer', letterSpacing: '-0.01em',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
    boxShadow: `0 1px 2px rgba(0,0,0,0.16), 0 6px 18px ${palette.accent}38`,
    transition: `transform .14s ${EASE}, box-shadow .16s ${EASE}, filter .14s ${EASE}`,
  }
}

export function btnSecondary(palette) {
  return {
    background: palette.surface, color: palette.text,
    border: `1px solid ${palette.border}`, padding: '11px 18px', borderRadius: 10,
    fontSize: 13.5, fontWeight: 550, cursor: 'pointer', letterSpacing: '-0.01em',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
    transition: `border-color .15s ${EASE}, background .15s ${EASE}, transform .14s ${EASE}`,
  }
}

export function btnIcon(palette, danger = false) {
  return {
    background: palette.surfaceHi, color: danger ? palette.error : palette.textDim,
    border: `1px solid ${palette.border}`, padding: '7px 9px', borderRadius: 9,
    cursor: 'pointer', display: 'inline-flex', alignItems: 'center',
    transition: `color .15s ${EASE}, background .15s ${EASE}, border-color .15s ${EASE}`,
  }
}

// Skeleton genérico para loading states. Se anima vía CSS keyframe inyectado
// una sola vez en <SkeletonStyles/> (idempotente).
export function Skeleton({ palette, width = '100%', height = 14, radius = 6, style }) {
  return (
    <span style={{
      display: 'inline-block', width, height, borderRadius: radius,
      background: `linear-gradient(90deg, ${palette.surfaceHi} 0%, ${palette.surface} 50%, ${palette.surfaceHi} 100%)`,
      backgroundSize: '200% 100%',
      animation: 'mid-skel 1.4s ease-in-out infinite',
      ...style,
    }} />
  )
}

export function SkeletonStyles() {
  return (
    <style>{`
      @keyframes mid-skel { 0% { background-position: 200% 0 } 100% { background-position: -200% 0 } }
      @media (prefers-reduced-motion: reduce) {
        [style*="mid-skel"] { animation: none !important }
      }
    `}</style>
  )
}

// Helper para card hover lift consistente: añade el className 'mid-card-hover'
// al elemento y mete <CardHoverStyles/> una vez en el árbol del módulo.
export function CardHoverStyles() {
  return (
    <style>{`
      .mid-card-hover { transition: transform .2s cubic-bezier(0.22,0.61,0.36,1), box-shadow .2s cubic-bezier(0.22,0.61,0.36,1), border-color .2s ease; will-change: transform; }
      .mid-card-hover:hover { transform: translateY(-3px); box-shadow: 0 6px 16px rgba(0,0,0,0.10), 0 16px 40px rgba(0,0,0,0.16); }
      @media (prefers-reduced-motion: reduce) {
        .mid-card-hover, .mid-card-hover:hover { transform: none; transition: box-shadow .2s ease; }
      }
    `}</style>
  )
}

// Fade-in en cascada para items de listas/feeds. Añadir className
// 'mid-fade-in' al item y opcionalmente style={{animationDelay: `${i*40}ms`}}.
export function FadeInStyles() {
  return (
    <style>{`
      @keyframes mid-fade-in { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
      .mid-fade-in { animation: mid-fade-in .42s cubic-bezier(0.22,0.61,0.36,1) both; }
      @media (prefers-reduced-motion: reduce) {
        .mid-fade-in { animation: none; }
      }
    `}</style>
  )
}

// Handlers reutilizables para inputs con focus accent suave (border + ring).
// Uso: <input {...accentFocus(palette)} ... />
export function accentFocus(palette) {
  return {
    onFocus: (e) => {
      e.target.style.borderColor = palette.accent
      e.target.style.boxShadow = `0 0 0 4px ${palette.accent}26`
    },
    onBlur: (e) => {
      e.target.style.borderColor = palette.border
      e.target.style.boxShadow = 'none'
    },
  }
}

// Tile de icono para empty states (consistente con MidHome.EmptyState).
export function EmptyTile({ palette, icon, title, description, action }) {
  return (
    <div style={{
      padding: '60px 24px', textAlign: 'center',
      color: palette.textMuted, border: `1px dashed ${palette.border}`,
      borderRadius: 16, fontSize: 14, background: palette.surface,
    }}>
      {icon && (
        <div style={{
          fontSize: 30, marginBottom: 16, opacity: 0.9,
          display: 'inline-grid', placeItems: 'center',
          width: 68, height: 68, borderRadius: 18,
          color: palette.accent,
          background: `${palette.accent}14`,
          boxShadow: `inset 0 0 0 1px ${palette.accent}22`,
        }}>{icon}</div>
      )}
      {title && (
        <div style={{ fontSize: 16.5, fontWeight: 650, color: palette.text, marginBottom: 7, letterSpacing: '-0.01em' }}>{title}</div>
      )}
      {description && (
        <div style={{ fontSize: 14, color: palette.textDim, marginBottom: action ? 20 : 0, maxWidth: 360, marginLeft: 'auto', marginRight: 'auto', lineHeight: 1.5 }}>{description}</div>
      )}
      {action}
    </div>
  )
}
