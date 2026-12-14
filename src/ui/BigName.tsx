import { Component, lazy, Suspense, type ReactNode } from 'react'
import { settings } from '../lib/settings'

// The big animated name on a profile card, for the three heavy name effects (React Bits text animations).
// Each loads only when someone opens a card that has it; everywhere else the name gets a light CSS version.
const Pressure = lazy(async () => {
  await import('@fontsource-variable/roboto-flex/full.css')
  return import('../fx/bits/TextPressure')
})
const Particles = lazy(() => import('../fx/bits/ParticleText'))
const Masked = lazy(() => import('../fx/bits/MaskedHeading'))

export const BIG_NAME_FX = new Set(['nf_pressure', 'nf_particles', 'nf_masked'])

class Catch extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  render() {
    return this.state.bad ? this.props.fallback : this.props.children
  }
}

/** a soft gradient picture made on the spot, for Photo fill when there's no profile photo */
let gradUrl = ''
function gradient(color: string) {
  if (gradUrl) return gradUrl
  const c = document.createElement('canvas')
  c.width = 480
  c.height = 160
  const g = c.getContext('2d')!
  const l = g.createLinearGradient(0, 0, 480, 160)
  l.addColorStop(0, '#31d8ff')
  l.addColorStop(0.4, color)
  l.addColorStop(0.7, '#ff4dd8')
  l.addColorStop(1, '#fde047')
  g.fillStyle = l
  g.fillRect(0, 0, 480, 160)
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`
    g.beginPath()
    g.arc(Math.random() * 480, Math.random() * 160, Math.random() * 4 + 1, 0, 7)
    g.fill()
  }
  gradUrl = c.toDataURL('image/jpeg', 0.8)
  return gradUrl
}

export function BigName({ fx, text, photo, color, fallback }: { fx: string; text: string; photo?: string | null; color: string; fallback: ReactNode }) {
  const still = !settings.get().animations || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (still || !BIG_NAME_FX.has(fx)) return <>{fallback}</>
  const name = text.slice(0, 24)
  return (
    <div className="pc-bigname" aria-label={name} role="heading" aria-level={2}>
      <Catch fallback={fallback}>
        <Suspense fallback={fallback}>
          {fx === 'nf_pressure' && (
            <Pressure text={name} fontFamily="Roboto Flex Variable" fontUrl="" textColor="#fff" pressureColor="#ff4dd8" minFontSize={26} idle="wave" />
          )}
          {fx === 'nf_particles' && (
            <Particles text={name} fontSize="36px" particleSize={1.6} density={3} color="#f0abfc" highlightColor="#31d8ff" intro="spiral" scatter={120} repelRadius={70} pointerRepel={18} style={{ minHeight: 0 }} />
          )}
          {fx === 'nf_masked' && (
            <Masked text={name} tag="div" src={photo || gradient(color)} textScale={0.11} reveal="rise" trigger="mount" drift={14} parallax={14} weight={900} spotlight={false} style={{}} />
          )}
        </Suspense>
      </Catch>
    </div>
  )
}
