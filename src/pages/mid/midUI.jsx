// Helpers de UI compartidos por las páginas /mid/*: Modal, form fields y
// botones consistentes en branding del tenant (via palette).

import { useEffect } from 'react'
import { X } from 'lucide-react'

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
      background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)',
      display: 'grid', placeItems: 'center', padding: 16,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: palette.bg2, borderRadius: 16,
        border: `1px solid ${palette.border}`,
        width: 'min(640px, 100%)', maxHeight: '90vh', overflow: 'auto',
        padding: '24px 28px 22px', color: palette.text,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>{title}</h2>
          <button onClick={onClose} style={{
            background: 'transparent', border: 'none', color: palette.textDim,
            cursor: 'pointer', padding: 4,
          }}><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function FormField({ label, palette, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{
        display: 'block', fontSize: 11, color: palette.textDim,
        textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600,
        marginBottom: 6,
      }}>{label}</label>
      {children}
    </div>
  )
}

export function inputStyle(palette) {
  return {
    width: '100%', boxSizing: 'border-box',
    padding: '10px 12px', borderRadius: 8,
    background: palette.bg, color: palette.text,
    border: `1px solid ${palette.border}`,
    fontSize: 14, outline: 'none',
  }
}

// Resolución del color de texto del botón primario: si el fondo del tenant es
// claro, usamos blanco; si es oscuro, usamos el bg como contraste sobre el acento.
// Estimación de luminancia rápida sobre el hex del bg para soportar paletas
// nuevas sin tener que añadirlas a una whitelist.
function primaryFg(palette) {
  const hex = (palette.bg || '').replace('#', '')
  if (hex.length !== 6) return palette.bg
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '#FFFFFF' : palette.bg
}

export function btnPrimary(palette) {
  return {
    background: palette.accent, color: primaryFg(palette),
    border: 'none', padding: '10px 18px', borderRadius: 8,
    fontSize: 13.5, fontWeight: 600, cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', gap: 6,
  }
}

export function btnSecondary(palette) {
  return {
    background: 'transparent', color: palette.textDim,
    border: `1px solid ${palette.border}`, padding: '10px 16px', borderRadius: 8,
    fontSize: 13.5, fontWeight: 500, cursor: 'pointer',
  }
}

export function btnIcon(palette, danger = false) {
  return {
    background: palette.surfaceHi, color: danger ? palette.error : palette.textDim,
    border: `1px solid ${palette.border}`, padding: '6px 8px', borderRadius: 6,
    cursor: 'pointer', display: 'inline-flex', alignItems: 'center',
  }
}

// Skeleton genérico para loading states. Se anima vía CSS keyframe inyectado
// una sola vez en <SkeletonStyles/> (idempotente). Usa palette.surfaceHi como
// base y un brillo translúcido como pasada.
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
    `}</style>
  )
}

// Helper para card hover lift consistente: añade el className 'mid-card-hover'
// al elemento y mete <CardHoverStyles/> una vez en el árbol del módulo.
export function CardHoverStyles() {
  return (
    <style>{`
      .mid-card-hover { transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
      .mid-card-hover:hover { transform: translateY(-2px); box-shadow: 0 8px 24px rgba(0,0,0,0.18); }
    `}</style>
  )
}

// Fade-in en cascada para items de listas/feeds. Añadir className
// 'mid-fade-in' al item y opcionalmente style={{animationDelay: `${i*40}ms`}}.
export function FadeInStyles() {
  return (
    <style>{`
      @keyframes mid-fade-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
      .mid-fade-in { animation: mid-fade-in .35s ease both; }
    `}</style>
  )
}

// Handlers reutilizables para inputs con focus accent (border + ring).
// Uso: <input {...accentFocus(palette)} ... />
export function accentFocus(palette) {
  return {
    onFocus: (e) => {
      e.target.style.borderColor = palette.accent
      e.target.style.boxShadow = `0 0 0 3px ${palette.accent}22`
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
      padding: '56px 24px', textAlign: 'center',
      color: palette.textMuted, border: `1px dashed ${palette.border}`,
      borderRadius: 14, fontSize: 14, background: palette.surface,
    }}>
      {icon && (
        <div style={{
          fontSize: 30, marginBottom: 14, opacity: 0.7,
          display: 'inline-grid', placeItems: 'center',
          width: 64, height: 64, borderRadius: 16,
          background: `${palette.accent}15`,
        }}>{icon}</div>
      )}
      {title && (
        <div style={{ fontSize: 16, fontWeight: 600, color: palette.text, marginBottom: 6 }}>{title}</div>
      )}
      {description && (
        <div style={{ fontSize: 14, color: palette.textDim, marginBottom: action ? 18 : 0 }}>{description}</div>
      )}
      {action}
    </div>
  )
}
