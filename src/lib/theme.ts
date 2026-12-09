import { settings } from './settings'

export type Palette = { id: string; name: string; bg: string; bg2: string; card: string; text: string; sub: string; accent: string; accent2: string; light?: boolean; level?: number }

export const PALETTES: Palette[] = [
  { id: 'royal', name: 'ZeeT Royal', bg: '#07030d', bg2: '#120720', card: '#1a0b2e', text: '#fbf5ff', sub: '#b69ad6', accent: '#b026ff', accent2: '#ff2bd6' },
  { id: 'grape', name: 'Midnight Grape', bg: '#120d24', bg2: '#1d1640', card: '#231b4a', text: '#f3f0ff', sub: '#a99fd6', accent: '#8b5cf6', accent2: '#ec4899' },
  { id: 'ocean', name: 'Deep Ocean', bg: '#061a2b', bg2: '#0a2740', card: '#0f3150', text: '#e8f6ff', sub: '#8fb8d6', accent: '#22b8f0', accent2: '#2dd4bf' },
  { id: 'sunset', name: 'Sunset Drive', bg: '#1f0d14', bg2: '#2e1220', card: '#3a1728', text: '#fff1ea', sub: '#e0a8a0', accent: '#fb7185', accent2: '#f59e0b' },
  { id: 'forest', name: 'Night Forest', bg: '#0b1a12', bg2: '#10261a', card: '#163223', text: '#eafff1', sub: '#94c4a5', accent: '#34d399', accent2: '#a3e635' },
  { id: 'candy', name: 'Cotton Candy', bg: '#1c1026', bg2: '#2a1638', card: '#351c47', text: '#fff0fb', sub: '#d9a6d1', accent: '#f472b6', accent2: '#60a5fa' },
  { id: 'neon', name: 'Neon Arcade', bg: '#05050a', bg2: '#0d0d18', card: '#141424', text: '#f0fff4', sub: '#8aa0a0', accent: '#39ff14', accent2: '#ff00e6', level: 3 },
  { id: 'ruby', name: 'Ruby Room', bg: '#170609', bg2: '#260a10', card: '#331018', text: '#fff0f2', sub: '#d79aa4', accent: '#ef4444', accent2: '#f97316', level: 2 },
  { id: 'gold', name: 'Golden Hour', bg: '#16120a', bg2: '#221b0e', card: '#2d2414', text: '#fff8e6', sub: '#cdb88a', accent: '#fbbf24', accent2: '#fb923c', level: 5 },
  { id: 'mono', name: 'Mono Ink', bg: '#0e0e10', bg2: '#17171a', card: '#1f1f23', text: '#f5f5f5', sub: '#9a9aa2', accent: '#e5e5e5', accent2: '#a1a1aa' },
  { id: 'arctic', name: 'Arctic (light)', bg: '#eef4fb', bg2: '#ffffff', card: '#ffffff', text: '#0f1b2d', sub: '#5b6b80', accent: '#2563eb', accent2: '#06b6d4', light: true },
  { id: 'peach', name: 'Peach (light)', bg: '#fff4ee', bg2: '#ffffff', card: '#ffffff', text: '#2b1a14', sub: '#8a6a5d', accent: '#f97316', accent2: '#ec4899', light: true },
  { id: 'galaxy', name: 'Galaxy Brain', bg: '#07061a', bg2: '#100d2e', card: '#17133d', text: '#eef0ff', sub: '#9ea3e0', accent: '#6366f1', accent2: '#22d3ee', level: 8 }
]

export const STYLES = [
  { id: 'rounded', name: 'Rounded', desc: 'Soft and bubbly' },
  { id: 'glass', name: 'Glass', desc: 'Frosted see-through cards' },
  { id: 'neon', name: 'Neon', desc: 'Glowing edges' },
  { id: 'retro', name: 'Retro', desc: 'Chunky pixel borders' },
  { id: 'minimal', name: 'Minimal', desc: 'Flat and clean' }
]

/** colour choices for the big "Good evening" card on Home */
export const HERO_STYLES: { id: string; name: string; g: string }[] = [
  { id: 'theme', name: 'My theme', g: 'var(--grad)' },
  { id: 'sunset', name: 'Sunset', g: 'linear-gradient(135deg, #ff7a2f, #ff2b8a 55%, #8b2cff)' },
  { id: 'ocean', name: 'Ocean', g: 'linear-gradient(135deg, #0ea5e9, #2563eb 55%, #312e81)' },
  { id: 'aurora', name: 'Aurora', g: 'linear-gradient(135deg, #22d3ee, #34d399 45%, #a855f7)' },
  { id: 'toxic', name: 'Toxic', g: 'linear-gradient(135deg, #a3e635, #16a34a 55%, #064e3b)' },
  { id: 'gold', name: 'Gold rush', g: 'linear-gradient(135deg, #fde68a, #f59e0b 50%, #b45309)' },
  { id: 'candy', name: 'Cotton candy', g: 'linear-gradient(135deg, #f9a8d4, #c4b5fd 50%, #99f6e4)' },
  { id: 'fire', name: 'Fire', g: 'linear-gradient(135deg, #fde047, #f97316 45%, #dc2626)' },
  { id: 'midnight', name: 'Midnight', g: 'linear-gradient(135deg, #1e1b4b, #4c1d95 55%, #831843)' },
  { id: 'mono', name: 'Blackout', g: 'linear-gradient(135deg, #27272a, #09090b)' }
]
export const PARTICLE_COLORS = ['', 'rainbow', '#ffffff', '#b026ff', '#ff2bd6', '#31d8ff', '#7dff3a', '#ffc531', '#ff4d6d']

export const BACKGROUNDS = [
  { id: 'blobs', name: 'Lava blobs' },
  { id: 'stars', name: 'Starfield' },
  { id: 'waves', name: 'Waves' },
  { id: 'grid', name: 'Synth grid' },
  { id: 'bubbles', name: 'Bubbles' },
  { id: 'none', name: 'Plain' }
]

/** Each hangout mode has its own look when "mode themes" is on. */
export const MODE_THEMES: Record<string, { accent: string; accent2: string; label: string; icon: string; bg?: string }> = {
  chill: { accent: '#f472b6', accent2: '#fb923c', label: 'Chill', icon: '🛋️', bg: 'blobs' },
  study: { accent: '#60a5fa', accent2: '#a78bfa', label: 'Study', icon: '📚', bg: 'stars' },
  workout: { accent: '#f97316', accent2: '#ef4444', label: 'Workout', icon: '💪', bg: 'waves' },
  gaming: { accent: '#22d3ee', accent2: '#a3e635', label: 'Gaming', icon: '🎮', bg: 'grid' }
}

export function levelFor(xp: number) {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 10)) + 1
}
export function xpForLevel(l: number) {
  return (l - 1) * (l - 1) * 10
}

let modeOverride: string | null = null
export function setModeTheme(mode: string | null) {
  modeOverride = mode
  applyTheme()
}

export function currentBackground() {
  const s = settings.get()
  if (modeOverride && s.modeThemes && MODE_THEMES[modeOverride]?.bg && s.background !== 'none') return MODE_THEMES[modeOverride].bg!
  // the particle network used to be a background choice; it's now a layer over every background
  return s.background === 'network' ? 'blobs' : s.background
}

export function applyTheme() {
  const s = settings.get()
  const p = PALETTES.find((x) => x.id === s.palette) || PALETTES[0]
  const r = document.documentElement.style
  let accent = s.accentCustom?.[0] || p.accent
  let accent2 = s.accentCustom?.[1] || p.accent2
  if (modeOverride && s.modeThemes && MODE_THEMES[modeOverride]) {
    accent = MODE_THEMES[modeOverride].accent
    accent2 = MODE_THEMES[modeOverride].accent2
  }
  r.setProperty('--bg', p.bg)
  r.setProperty('--bg2', p.bg2)
  r.setProperty('--card', p.card)
  r.setProperty('--text', p.text)
  r.setProperty('--sub', p.sub)
  r.setProperty('--accent', accent)
  r.setProperty('--accent2', accent2)
  r.setProperty('--scale', String(s.textScale))
  const hero = s.heroStyle === 'custom' ? `linear-gradient(135deg, ${s.heroCustom?.[0] || accent}, ${s.heroCustom?.[1] || accent2})` : (HERO_STYLES.find((h) => h.id === s.heroStyle) || HERO_STYLES[0]).g
  r.setProperty('--hero', hero)
  r.setProperty('--particle', s.particleColor || '')
  document.documentElement.dataset.heroflow = s.heroFlow !== false ? '1' : '0'
  document.documentElement.dataset.style = s.style
  document.documentElement.dataset.light = p.light ? '1' : '0'
  document.documentElement.dataset.anim = s.animations ? '1' : '0'
  document.documentElement.dataset.contrast = s.highContrast ? '1' : '0'
  document.documentElement.dataset.compact = s.compact ? '1' : '0'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', p.bg)
}

settings.subscribe(applyTheme)
