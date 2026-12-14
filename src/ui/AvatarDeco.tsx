import type { ReactNode } from 'react'
import { item, type Flair } from '../lib/shop'

// Avatar decorations (swag shop slot "avatar_deco"): a little drawing that sits on and around your picture.
// All drawn here as SVG in a 100x100 box; the picture is the circle in the middle (r ~36).
const G = (id: string) => `ad-${id}`
const DECO: Record<string, ReactNode> = {
  ad_kitty: (
    <g>
      <path d="M22 36 L20 6 L44 22 Z" fill="#f9a8d4" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M26 30 L25 13 L38 22 Z" fill="#ec4899" />
      <path d="M78 36 L80 6 L56 22 Z" fill="#f9a8d4" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M74 30 L75 13 L62 22 Z" fill="#ec4899" />
    </g>
  ),
  ad_bunny: (
    <g className="ad-sway">
      <ellipse cx="36" cy="10" rx="8" ry="20" transform="rotate(-14 36 22)" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
      <ellipse cx="36" cy="11" rx="4" ry="14" transform="rotate(-14 36 22)" fill="#fbcfe8" />
      <ellipse cx="64" cy="10" rx="8" ry="20" transform="rotate(14 64 22)" fill="#fff" stroke="#e2e8f0" strokeWidth="2" />
      <ellipse cx="64" cy="11" rx="4" ry="14" transform="rotate(14 64 22)" fill="#fbcfe8" />
    </g>
  ),
  ad_halo: (
    <g className="ad-bob">
      <defs>
        <radialGradient id={G('halo')}><stop offset="60%" stopColor="#fde68a" /><stop offset="100%" stopColor="#f59e0b" /></radialGradient>
      </defs>
      <ellipse cx="50" cy="8" rx="24" ry="6" fill="none" stroke={`url(#${G('halo')})`} strokeWidth="4.5" style={{ filter: 'drop-shadow(0 0 4px #fde047)' }} />
    </g>
  ),
  ad_horns: (
    <g>
      <path d="M24 30 C14 22 14 8 22 2 C22 12 28 20 36 22 Z" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" strokeLinejoin="round" />
      <path d="M76 30 C86 22 86 8 78 2 C78 12 72 20 64 22 Z" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" strokeLinejoin="round" />
    </g>
  ),
  ad_headset: (
    <g>
      <path d="M16 54 C16 18 84 18 84 54" fill="none" stroke="#1e1b2e" strokeWidth="7" strokeLinecap="round" />
      <path d="M16 54 C16 18 84 18 84 54" fill="none" stroke="#b44dff" strokeWidth="2" strokeLinecap="round" className="ad-rgb" />
      <rect x="6" y="46" width="16" height="24" rx="7" fill="#1e1b2e" stroke="#b44dff" strokeWidth="2.5" className="ad-rgb" />
      <rect x="78" y="46" width="16" height="24" rx="7" fill="#1e1b2e" stroke="#b44dff" strokeWidth="2.5" className="ad-rgb" />
      <path d="M14 68 C14 82 26 88 36 86" fill="none" stroke="#1e1b2e" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="37" cy="86" r="3.5" fill="#31d8ff" />
    </g>
  ),
  ad_flowers: (
    <g>
      {[[18, 30, '#f472b6'], [30, 18, '#fde047'], [44, 12, '#a78bfa'], [56, 12, '#fb7185'], [70, 18, '#34d399'], [82, 30, '#f9a8d4']].map(([x, y, c], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="0" cy="-4.5" rx="3.2" ry="4.6" fill={c as string} transform={`rotate(${a})`} />)}
          <circle r="2.6" fill="#fff7cc" />
        </g>
      ))}
      <path d="M14 34 Q50 0 86 34" fill="none" stroke="#16a34a" strokeWidth="1.5" opacity="0.6" />
    </g>
  ),
  ad_sprout: (
    <g className="ad-sway" style={{ transformOrigin: '50px 16px' }}>
      <path d="M50 16 C50 10 50 6 51 2" stroke="#16a34a" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M51 6 C40 -2 32 4 36 10 C42 12 48 10 51 6 Z" fill="#4ade80" />
      <path d="M51 5 C60 -4 70 2 66 8 C60 10 54 8 51 5 Z" fill="#22c55e" />
    </g>
  ),
  ad_cloud: (
    <g>
      <g className="ad-bob">
        <path d="M30 16 a9 9 0 0 1 14 -8 a12 12 0 0 1 22 2 a8 8 0 0 1 4 15 h-38 a7 7 0 0 1 -2 -9 Z" fill="#94a3b8" stroke="#e2e8f0" strokeWidth="2" />
        <path d="M50 26 L45 34 L51 34 L46 42" fill="none" stroke="#fde047" strokeWidth="2.5" strokeLinejoin="round" className="ad-zap" />
      </g>
      {[36, 60, 66].map((x, i) => <line key={i} x1={x} y1="28" x2={x - 2} y2="34" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" className="ad-rain" style={{ animationDelay: i * 0.3 + 's' }} />)}
    </g>
  ),
  ad_shades: (
    <g>
      <path d="M18 44 H82 V48 H78 V58 H58 V52 H42 V58 H22 V48 H18 Z" fill="#0b0b12" />
      <rect x="26" y="49" width="4" height="4" fill="#fff" />
      <rect x="62" y="49" width="4" height="4" fill="#fff" />
    </g>
  ),
  ad_orbit: (
    <g>
      <ellipse cx="50" cy="50" rx="49" ry="14" fill="none" stroke="#c4b5fd" strokeWidth="2" opacity="0.7" transform="rotate(-18 50 50)" />
      <g transform="rotate(-18 50 50)">
        <circle r="5" fill="#fde047" style={{ filter: 'drop-shadow(0 0 4px #fde047)' }}>
          <animateMotion dur="5s" repeatCount="indefinite" path="M99 50 A49 14 0 1 1 1 50 A49 14 0 1 1 99 50" />
        </circle>
      </g>
    </g>
  ),
  ad_crystal: (
    <g className="ad-spin" style={{ transformOrigin: '50px 50px' }}>
      {[0, 60, 120, 180, 240, 300].map((a, i) => (
        <path key={a} d="M50 -2 L55 6 L50 14 L45 6 Z" fill={i % 2 ? '#a5f3fc' : '#c4b5fd'} stroke="#fff" strokeWidth="1" opacity="0.95" transform={`rotate(${a} 50 50)`} style={{ filter: 'drop-shadow(0 0 3px #a78bfa)' }} />
      ))}
    </g>
  )
}

/** the decoration for an equipped avatar_deco item (drawn over a .avatar, which is position: relative) */
export function AvatarDeco({ flair, size }: { flair?: Flair | null; size: number }) {
  const it = item(flair?.avatar_deco)
  const art = it && DECO[it.id]
  if (!art || size < 28) return null
  return (
    <svg className={'adeco adeco-' + it.id} viewBox="0 0 100 100" aria-hidden>
      {art}
    </svg>
  )
}
