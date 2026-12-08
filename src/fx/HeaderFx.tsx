import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react'
import { item } from '../lib/shop'
import { settings } from '../lib/settings'

// Animated headers adapted from React Bits (https://reactbits.dev, MIT + Commons Clause, © David Haz).
// Each one is its own chunk, so nobody downloads an animation they never see.
type Fx = { load: () => Promise<{ default: ComponentType<any> }>; props?: Record<string, unknown> }
const FX: Record<string, Fx> = {
  hd_waves: { load: () => import('./bits/GradientWaves'), props: { mouseInteraction: false } },
  hd_topo: { load: () => import('./bits/Topography'), props: { mouseInteraction: false } },
  hd_scanner: { load: () => import('./bits/Scanner'), props: { mouseInteraction: false } },
  hd_sliced: { load: () => import('./bits/SlicedWaves'), props: { mouseInteraction: false } },
  hd_plasma: { load: () => import('./bits/PlasmaWave'), props: { mouseInteraction: false } },
  hd_threads: { load: () => import('./bits/WebThreads'), props: { mouseInteraction: false } },
  hd_ghost: { load: () => import('./bits/GhostFibers'), props: {} },
  hd_molten: { load: () => import('./bits/MoltenMetal'), props: { mouseInteraction: false } },
  hd_ferro: { load: () => import('./bits/Ferrofluid'), props: { mouseInteraction: false } },
  hd_aero: { load: () => import('./bits/AeroShards'), props: { mouseInteraction: false } }
}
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
  if (!it || it.slot !== 'header_fx' || !FX[it.id]) return null
  const flat = <div className="hdfx-still" style={{ background: it.v }} />
  if (still()) return <div className="hdfx" aria-hidden>{flat}</div>
  const C = lazyFor(it.id)
  return (
    <div className="hdfx" aria-hidden>
      {flat}
      <Catch fallback={null}>
        <Suspense fallback={null}>
          <C {...FX[it.id].props} />
        </Suspense>
      </Catch>
    </div>
  )
}
