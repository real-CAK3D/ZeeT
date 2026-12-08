import { useEffect, useRef, useState } from 'react'
import ClickSpark, { type ClickSparkHandle } from './bits/ClickSpark'
import { settings } from '../lib/settings'

// React Bits ClickSpark (MIT + Commons Clause, (c) David Haz) on every tap, in the theme's colours.
// One full-screen layer above everything, fired through ClickSpark's own spark() so it never
// changes the app's layout or ends up behind sheets.
const accent = () => {
  const cs = getComputedStyle(document.documentElement)
  return [cs.getPropertyValue('--accent').trim() || '#ffffff', cs.getPropertyValue('--accent2').trim() || '#ffffff', '#ffffff']
}

export function Sparks() {
  const ref = useRef<ClickSparkHandle>(null)
  const on = settings.use((s) => s.animations && s.clickSparks !== false)
  const palette = settings.use((s) => s.palette)
  const [colors, setColors] = useState<string[]>(['#ffffff'])
  useEffect(() => {
    const t = setTimeout(() => setColors(accent()), 50)
    return () => clearTimeout(t)
  }, [palette])
  useEffect(() => {
    if (!on || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      ref.current?.spark(e.clientX, e.clientY)
    }
    window.addEventListener('pointerdown', down, { passive: true })
    return () => window.removeEventListener('pointerdown', down)
  }, [on])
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
