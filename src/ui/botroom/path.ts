// Walking around furniture: A* on a 25 cm grid over the 12 x 12 floor, then the path is smoothed into straight runs.
export type Box = { x0: number; z0: number; x1: number; z1: number }
export type Pt = { x: number; z: number }
const N = 48, C = 12 / N, R = 0.28 // grid size, cell size, how far the bot keeps from things

const cellOf = (v: number) => Math.min(N - 1, Math.max(0, Math.floor((v + 6) / C)))
const mid = (i: number) => -6 + (i + 0.5) * C

export function makeGrid(boxes: Box[]) {
  const g = new Uint8Array(N * N)
  for (let i = 0; i < N; i++) { g[i] = g[(N - 1) * N + i] = g[i * N] = g[i * N + N - 1] = 1 }
  for (const b of boxes) for (let i = cellOf(b.x0 - R); i <= cellOf(b.x1 + R); i++) for (let j = cellOf(b.z0 - R); j <= cellOf(b.z1 + R); j++) g[j * N + i] = 1
  return g
}

export function findPath(grid: Uint8Array, from: Pt, to: Pt): Pt[] {
  const g = grid.slice()
  // you can always leave where you are and reach where you're going
  for (const p of [from, to]) for (let i = cellOf(p.x - 0.7); i <= cellOf(p.x + 0.7); i++) for (let j = cellOf(p.z - 0.7); j <= cellOf(p.z + 0.7); j++)
    if (Math.hypot(mid(i) - p.x, mid(j) - p.z) < 0.7) g[j * N + i] = 0
  const s = cellOf(from.z) * N + cellOf(from.x), e = cellOf(to.z) * N + cellOf(to.x)
  const gs = new Float32Array(N * N).fill(Infinity), came = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N)
  const h = (k: number) => Math.hypot((k % N) - (e % N), Math.floor(k / N) - Math.floor(e / N))
  // a tiny binary heap of [f, cell]
  const heap: [number, number][] = []
  const push = (f: number, k: number) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
  gs[s] = 0; push(h(s), s)
  let found = false
  while (heap.length) {
    const [, k] = pop()
    if (closed[k]) continue
    closed[k] = 1
    if (k === e) { found = true; break }
    const x = k % N, z = Math.floor(k / N)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue
      const nx = x + dx, nz = z + dz
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue
      const n = nz * N + nx
      if (g[n] || closed[n]) continue
      if (dx && dz && (g[z * N + nx] || g[nz * N + x])) continue // no cutting corners
      const c = gs[k] + (dx && dz ? 1.414 : 1)
      if (c < gs[n]) { gs[n] = c; came[n] = k; push(c + h(n), n) }
    }
  }
  if (!found) return [to]
  const cells: number[] = []
  for (let k = e; k !== -1; k = came[k]) cells.push(k)
  cells.reverse()
  const pts: Pt[] = cells.map((k) => ({ x: mid(k % N), z: mid(Math.floor(k / N)) }))
  pts[0] = from; pts[pts.length - 1] = to
  // smooth: skip any point you can walk straight past
  const clear = (a: Pt, b: Pt) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.08); for (let i = 1; i < n; i++) { const u = i / n; if (g[cellOf(a.z + (b.z - a.z) * u) * N + cellOf(a.x + (b.x - a.x) * u)]) return false } return true }
  const out: Pt[] = [pts[0]]
  let i = 0
  while (i < pts.length - 1) { let j = pts.length - 1; while (j > i + 1 && !clear(pts[i], pts[j])) j--; out.push(pts[j]); i = j }
  return out.slice(1)
}
