import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

export function CookieIcon({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect x="7" y="17" width="50" height="32" rx="9" fill="#3B1E0D" opacity="0.18" />
      <g transform="rotate(-14 32 32)">
        <rect x="8" y="15" width="48" height="30" rx="8" fill="#E8B45E" stroke="#8C4A1E" strokeWidth="2" />
        <path d="M12 15H16V45H12M20 15H24V45H20M28 15H32V45H28M36 15H40V45H36M44 15H48V45H44" stroke="#B87324" strokeWidth="1.3" opacity="0.55" />
        <line x1="12" y1="24" x2="52" y2="24" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        <line x1="12" y1="30" x2="52" y2="30" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        <line x1="12" y1="36" x2="52" y2="36" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
      </g>
    </svg>
  )
}

export function CookiePile({ width = 240, height = 115 }: { width?: number; height?: number }) {
  return (
    <svg width={width} height={height} viewBox="0 0 240 115" fill="none" aria-hidden="true">
      <ellipse cx="120" cy="96" rx="95" ry="14" fill="#1E0E06" opacity="0.45" />
      <g transform="translate(22, 34)">
        <rect x="7" y="17" width="50" height="32" rx="9" fill="#3B1E0D" opacity="0.18" />
        <g transform="rotate(-14 32 32)">
          <rect x="8" y="15" width="48" height="30" rx="8" fill="#E8B45E" stroke="#8C4A1E" strokeWidth="2" />
          <path d="M12 15H16V45H12M20 15H24V45H20M28 15H32V45H28M36 15H40V45H36M44 15H48V45H44" stroke="#B87324" strokeWidth="1.3" opacity="0.55" />
          <line x1="12" y1="24" x2="52" y2="24" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="30" x2="52" y2="30" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="36" x2="52" y2="36" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        </g>
      </g>
      <g transform="translate(142, 34)">
        <rect x="7" y="17" width="50" height="32" rx="9" fill="#3B1E0D" opacity="0.18" />
        <g transform="rotate(-14 32 32)">
          <rect x="8" y="15" width="48" height="30" rx="8" fill="#E8B45E" stroke="#8C4A1E" strokeWidth="2" />
          <path d="M12 15H16V45H12M20 15H24V45H20M28 15H32V45H28M36 15H40V45H36M44 15H48V45H44" stroke="#B87324" strokeWidth="1.3" opacity="0.55" />
          <line x1="12" y1="24" x2="52" y2="24" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="30" x2="52" y2="30" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="36" x2="52" y2="36" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        </g>
      </g>
      <g transform="translate(84, 14) scale(1.12)">
        <rect x="7" y="17" width="50" height="32" rx="9" fill="#3B1E0D" opacity="0.18" />
        <g transform="rotate(-14 32 32)">
          <rect x="8" y="15" width="48" height="30" rx="8" fill="#E8B45E" stroke="#8C4A1E" strokeWidth="2" />
          <path d="M12 15H16V45H12M20 15H24V45H20M28 15H32V45H28M36 15H40V45H36M44 15H48V45H44" stroke="#B87324" strokeWidth="1.3" opacity="0.55" />
          <line x1="12" y1="24" x2="52" y2="24" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="30" x2="52" y2="30" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
          <line x1="12" y1="36" x2="52" y2="36" stroke="#8C4A1E" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
        </g>
      </g>
    </svg>
  )
}

export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.5-1.14 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.54-5.17 3.54-9.77z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.26v3.1C3.23 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.28c-.24-.72-.38-1.49-.38-2.28s.14-1.56.38-2.28V6.62H1.26A11.97 11.97 0 000 12c0 1.94.46 3.77 1.26 5.38l4.02-3.1z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.23 2.7 1.26 6.62l4.02 3.1c.95-2.85 3.6-4.97 6.72-4.97z" />
    </svg>
  )
}

export function ChefBot({ size = 112 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <path d="M36 38C30 32 34 18 46 20C50 10 70 10 74 20C86 18 90 32 84 38Z" fill="#FFFDF9" stroke="#3B1E0D" strokeWidth="2.5" />
      <rect x="40" y="34" width="40" height="10" rx="3" fill="#FFFDF9" stroke="#3B1E0D" strokeWidth="2.5" />
      <rect x="34" y="42" width="52" height="36" rx="14" fill="#FFFDF9" stroke="#3B1E0D" strokeWidth="2.5" />
      <rect x="41" y="49" width="38" height="22" rx="9" fill="#2A150A" />
      <circle cx="51" cy="58" r="3.5" fill="#F2CA7E" />
      <circle cx="69" cy="58" r="3.5" fill="#F2CA7E" />
      <path d="M54 64C57 67 63 67 66 64" stroke="#F2CA7E" strokeWidth="2" strokeLinecap="round" />
      <rect x="40" y="79" width="40" height="32" rx="10" fill="#5C3216" stroke="#3B1E0D" strokeWidth="2.5" />
      <text x="60" y="99" textAnchor="middle" fill="#D4A359" fontFamily="Playfair Display, Georgia, serif" fontWeight="700" fontSize="13">MZ</text>
      <path d="M38 86L24 76" stroke="#3B1E0D" strokeWidth="5" strokeLinecap="round" />
      <path d="M82 86L96 76" stroke="#3B1E0D" strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}

export function AppBar({
  title,
  backTo,
  onBack,
  menuTo,
  right,
  icon,
}: {
  title: string
  backTo?: string
  onBack?: () => void
  menuTo?: string
  right?: ReactNode
  icon?: ReactNode
}) {
  const navigate = useNavigate()
  return (
    <header className="mz-appbar">
      <div className="mz-appbar-left">
        {menuTo && (
          <button
            type="button"
            className="mz-appbar-btn"
            aria-label="Abrir menu"
            onClick={() => navigate(menuTo)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
        )}
        {(backTo || onBack) && (
          <button
            type="button"
            className="mz-appbar-btn"
            aria-label="Voltar"
            onClick={() => {
              if (onBack) onBack()
              else if (backTo) navigate(backTo)
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
          </button>
        )}
        {icon && <span className="mz-appbar-icon" aria-hidden="true">{icon}</span>}
        <h1 className="mz-appbar-title">{title}</h1>
      </div>
      {right && <div className="mz-appbar-right">{right}</div>}
    </header>
  )
}
