import { useEffect, useRef, useState } from 'react'
import ClickSpark, { type ClickSparkHandle } from './bits/ClickSpark'
import { settings } from '../lib/settings'

// React Bits ClickSpark (MIT + Commons Clause, (c) David Haz) on every tap, in the theme's colours.
// One full-screen layer above everything, fired through ClickSpark's own spark() so it never
// changes the app's layout or ends up behind sheets. It fires when the finger lifts, and only if it
// barely moved, so swipes, drags and scrolls don't set it off.
const accent = () => {
  const cs = getComputedStyle(document.documentElement)
  return [cs.getPropertyValue('--accent').trim() || '#ffffff', cs.getPropertyValue('--accent2').trim() || '#ffffff', '#ffffff']
}
type Look = { shape: 'line' | 'streak' | 'dot' | 'star'; count: number; radius: number; size: number; ring?: boolean; glow?: number; gravity?: number }
export const TAP_LOOKS: Record<'sparks' | 'stars' | 'ring' | 'pop' | 'comet', { name: string; look: Look }> = {
  sparks: { name: 'Sparks', look: { shape: 'line', count: 8, radius: 30, size: 14 } },
  stars: { name: 'Stars', look: { shape: 'star', count: 6, radius: 34, size: 9, glow: 0.6 } },
  ring: { name: 'Ring', look: { shape: 'dot', count: 12, radius: 26, size: 4, ring: true } },
  pop: { name: 'Pop', look: { shape: 'dot', count: 10, radius: 38, size: 6, gravity: 0.6 } },
  comet: { name: 'Comets', look: { shape: 'streak', count: 6, radius: 40, size: 16, glow: 0.4 } },
}
const KEYS = Object.keys(TAP_LOOKS) as (keyof typeof TAP_LOOKS)[]

export function Sparks() {
  const ref = useRef<ClickSparkHandle>(null)
  const on = settings.use((s) => s.animations && s.clickSparks !== false)
  const style = settings.use((s) => s.tapStyle || 'mix')
  const palette = settings.use((s) => s.palette)
  const [colors, setColors] = useState<string[]>(['#ffffff'])
  useEffect(() => {
    const t = setTimeout(() => setColors(accent()), 50)
    return () => clearTimeout(t)
  }, [palette])
  useEffect(() => {
    if (!on || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let start: { x: number; y: number; t: number; id: number } | null = null
    let last = -1
    const down = (e: PointerEvent) => { if (e.button === 0) start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } }
    const move = (e: PointerEvent) => { if (start && e.pointerId === start.id && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) start = null }
    const up = (e: PointerEvent) => {
      const s0 = start; start = null
      if (!s0 || e.pointerId !== s0.id || performance.now() - s0.t > 600) return
      if (Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 10) return
      let k = style === 'mix' ? KEYS[Math.floor(Math.random() * KEYS.length)] : style
      if (style === 'mix' && KEYS.indexOf(k) === last) k = KEYS[(last + 1) % KEYS.length]
      last = KEYS.indexOf(k)
      ref.current?.spark(e.clientX, e.clientY, TAP_LOOKS[k].look)
    }
    const cancel = () => { start = null }
    window.addEventListener('pointerdown', down, { passive: true })
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerup', up, { passive: true })
    window.addEventListener('pointercancel', cancel, { passive: true })
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel) }
  }, [on, style])
  if (!on) return null
  return (
    <ClickSpark
      ref={ref}
      sparkColor={colors}
      shape="line"
      easing="ease-out"
      sparkCount={8}
      sparkSize={14}
      sparkWidth={2}
      sparkRadius={30}
      duration={500}
      randomness={0.2}
      layer="front"
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 2147483000 }}
    />
  )
}
