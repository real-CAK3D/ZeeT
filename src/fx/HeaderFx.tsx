import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react'
import { item } from '../lib/shop'
import { settings } from '../lib/settings'
import { BgScene } from '../ui/kit'
// the exact settings React Bits' own demo page uses for each one
import DEMO from './demoProps.json'

// Animated headers adapted from React Bits (https://reactbits.dev, MIT + Commons Clause, © David Haz).
// Each one is its own chunk, so nobody downloads an animation they never see.
type Fx = { load: () => Promise<{ default: ComponentType<any> }> }
const FX: Record<string, Fx> = {
  hd_waves: { load: () => import('./bits/GradientWaves') },
  hd_topo: { load: () => import('./bits/Topography') },
  hd_scanner: { load: () => import('./bits/Scanner') },
  hd_sliced: { load: () => import('./bits/SlicedWaves') },
  hd_plasma: { load: () => import('./bits/PlasmaWave') },
  hd_threads: { load: () => import('./bits/WebThreads') },
  hd_ghost: { load: () => import('./bits/GhostFibers') },
  hd_molten: { load: () => import('./bits/MoltenMetal') },
  hd_ferro: { load: () => import('./bits/Ferrofluid') },
  hd_aero: { load: () => import('./bits/AeroShards') },
  hd_antigrav: { load: () => import('./bits/Antigravity') },
  hd_terminal: { load: () => import('./bits/FaultyTerminal') },
  hd_letters: { load: () => import('./bits/LetterGlitch') }
}
// the app's own animated backgrounds, sold as headers
const SCENES: Record<string, string> = { hd_blobs: 'blobs', hd_stars: 'stars', hd_tide: 'waves', hd_grid: 'grid', hd_bubbles: 'bubbles' }
const cache = new Map<string, ComponentType<any>>()
const lazyFor = (id: string) => {
  if (!cache.has(id)) cache.set(id, lazy(FX[id].load))
  return cache.get(id)!
}

class Catch extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() {
    return { bad: true }
  }
  render() {
    return this.state.bad ? this.props.fallback : this.props.children
  }
}

const still = () =>
  !settings.get().animations || settings.get().dataSaver || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** fills its (positioned) parent with the header animation for `id`; falls back to a still gradient */
export function HeaderFx({ id }: { id?: string | null }) {
  const it = item(id)
  if (!it || it.slot !== 'header_fx' || !(FX[it.id] || SCENES[it.id])) return null
  const flat = <div className="hdfx-still" style={{ background: it.v }} />
  if (still()) return <div className="hdfx" aria-hidden>{flat}</div>
  if (SCENES[it.id])
    return (
      <div className="hdfx live scene" aria-hidden>
        {flat}
        <BgScene kind={SCENES[it.id]} />
      </div>
    )
  const C = lazyFor(it.id)
  return (
    <div className="hdfx live" aria-hidden>
      <Catch fallback={flat}>
        <Suspense fallback={flat}>
          <C {...(DEMO as Record<string, Record<string, unknown>>)[it.id]} />
        </Suspense>
      </Catch>
    </div>
  )
}
