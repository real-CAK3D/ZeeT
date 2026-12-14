// The Bot Room's pets: fish (tank, reef, bowl), the snake, the chameleon, the bird, the cat and the dog.
// Bodies are smooth swept tubes along a spine (one mesh each, no "string of balls"), painted with vertex colours.
import * as THREE from 'three'
import { std, rbox, cyl, glow, petBowl, canvasTex, type Built, type ItemState } from './scene'

const P = Math.PI
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const C = (h: string) => new THREE.Color(h)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (u: number) => { const k = clamp(u, 0, 1); return k * k * (3 - 2 * k) }
const wrapA = (a: number) => { while (a > P) a -= P * 2; while (a < -P) a += P * 2; return a }
export type PetCtx = { c: string; accent: string; st: ItemState; out: Built; v?: number }
/** colour looks you can pick for each pet (the item's v), shown in Decorate */
export const PET_VARIANTS: Record<string, string[]> = {
  robo_cat: ['Your color tabby', 'Grey tabby', 'Black', 'Calico', 'Snow', 'Siamese'],
  robo_dog: ['Your color', 'Black lab', 'Chocolate', 'Spotted', 'Husky', 'Fox red'],
  snake_tank: ['Ball python', 'Albino', 'Piebald', 'Banana', 'Green tree', 'Your color'],
  chameleon_tank: ['Panther green', 'Veiled teal', 'Ember', 'Blue bar', 'Sunny'],
  bird_cage: ['Your color', 'Green', 'Sky blue', 'Lutino', 'White', 'Violet'],
}

// ---------------------------------------------------------------- shape helpers
/** smooth radius along the control points (Catmull-Rom on the 4th number) */
function radAt(ctrl: number[][], u: number) {
  const f = u * (ctrl.length - 1), i = Math.min(ctrl.length - 2, Math.floor(f)), k = f - i
  const a = ctrl[Math.max(0, i - 1)][3], b = ctrl[i][3], c = ctrl[i + 1][3], d = ctrl[Math.min(ctrl.length - 1, i + 2)][3]
  return Math.max(0.0005, 0.5 * (2 * b + (-a + c) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (-a + 3 * b - 3 * c + d) * k * k * k))
}
type SweepOpt = { n?: number; radial?: number; side?: number; up?: number; ref?: THREE.Vector3 }
/** a smooth closed body along a spine. ctrl = [x, y, z, thickness]. up/side squash the cross-section (up = toward `ref`). */
function sweep(ctrl: number[][], mat: THREE.Material, o: SweepOpt = {}) {
  const n = o.n ?? 30, R = o.radial ?? 16, up = o.up ?? 1, side = o.side ?? 1
  const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => V(p[0], p[1], p[2])), false, 'centripetal')
  const pos: number[] = [], idx: number[] = []
  const T = V(), N = V(), S = V(), Pt = V(), prevN = V()
  for (let i = 0; i <= n; i++) {
    const u = i / n
    curve.getPoint(u, Pt); curve.getTangent(u, T)
    if (i === 0) {
      const ref = o.ref ?? V(0, 1, 0)
      N.copy(ref).addScaledVector(T, -ref.dot(T)); if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T, -T.x)
      N.normalize()
    } else N.copy(prevN).addScaledVector(T, -prevN.dot(T)).normalize()
    prevN.copy(N); S.crossVectors(T, N).normalize()
    const r = radAt(ctrl, u)
    for (let j = 0; j < R; j++) {
      const a = (j / R) * P * 2, cu = Math.cos(a) * r * up, sv = Math.sin(a) * r * side
      pos.push(Pt.x + N.x * cu + S.x * sv, Pt.y + N.y * cu + S.y * sv, Pt.z + N.z * cu + S.z * sv)
      if (i < n) { const k = i * R + j, k1 = i * R + ((j + 1) % R); idx.push(k, k1, k + R, k1, k1 + R, k + R) }
    }
  }
  // caps
  const c0 = pos.length / 3; curve.getPoint(0, Pt); pos.push(Pt.x, Pt.y, Pt.z)
  const c1 = c0 + 1; curve.getPoint(1, Pt); pos.push(Pt.x, Pt.y, Pt.z)
  for (let j = 0; j < R; j++) { const j1 = (j + 1) % R; idx.push(c0, j1, j); idx.push(c1, n * R + j, n * R + j1) }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true
  return mesh
}
/** a tube rebuilt every frame from a line of points (the snake's body, wagging tails). frames are kept for attaching eyes. */
function liveTube(n: number, R: number, rad: (i: number) => number, colour: (i: number, a: number) => THREE.Color, mat?: THREE.MeshStandardMaterial, squash: (i: number) => number = () => 1) {
  const pos = new Float32Array(n * R * 3 + 6), nor = new Float32Array(n * R * 3 + 6), clr = new Float32Array(n * R * 3 + 6)
  const idx: number[] = []
  for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) {
    const c = colour(i, (j / R) * P * 2); clr.set([c.r, c.g, c.b], (i * R + j) * 3)
    // T points toward the head (lower index), so the winding is the other way round from sweep()
    if (i < n - 1) { const k = i * R + j, k1 = i * R + ((j + 1) % R); idx.push(k, k + R, k1, k1, k + R, k1 + R) }
  }
  const c0 = n * R, c1 = c0 + 1
  { const a = colour(0, 0), b = colour(n - 1, 0); clr.set([a.r, a.g, a.b], c0 * 3); clr.set([b.r, b.g, b.b], c1 * 3) }
  for (let j = 0; j < R; j++) { const j1 = (j + 1) % R; idx.push(c0, j, j1); idx.push(c1, (n - 1) * R + j1, (n - 1) * R + j) }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(clr, 3))
  geo.setIndex(idx)
  const mesh = new THREE.Mesh(geo, mat ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }))
  mesh.castShadow = true; mesh.frustumCulled = false
  const Ts = Array.from({ length: n }, () => V()), Ss = Array.from({ length: n }, () => V()), Ns = Array.from({ length: n }, () => V())
  const Y = V(0, 1, 0), o = V(), on = V()
  const update = (p: THREE.Vector3[]) => {
    for (let i = 0; i < n; i++) {
      const T = Ts[i].subVectors(p[Math.max(0, i - 1)], p[Math.min(n - 1, i + 1)]).normalize() // points toward the head end
      const S = Ss[i].crossVectors(T, Y); if (S.lengthSq() < 1e-6) S.set(0, 0, 1); S.normalize()
      const N = Ns[i].crossVectors(S, T).normalize()
      const r = rad(i), q = squash(i)
      for (let j = 0; j < R; j++) {
        const a = (j / R) * P * 2, ca = Math.cos(a), sa = Math.sin(a)
        o.copy(N).multiplyScalar(ca * r * q).addScaledVector(S, sa * r)
        on.copy(N).multiplyScalar(ca / q).addScaledVector(S, sa).normalize()
        const k = (i * R + j) * 3
        pos[k] = p[i].x + o.x; pos[k + 1] = p[i].y + o.y; pos[k + 2] = p[i].z + o.z
        nor[k] = on.x; nor[k + 1] = on.y; nor[k + 2] = on.z
      }
    }
    pos.set([p[0].x, p[0].y, p[0].z], c0 * 3); nor.set([Ts[0].x, Ts[0].y, Ts[0].z], c0 * 3)
    pos.set([p[n - 1].x, p[n - 1].y, p[n - 1].z], c1 * 3); nor.set([-Ts[n - 1].x, -Ts[n - 1].y, -Ts[n - 1].z], c1 * 3)
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true
  }
  return { mesh, update, Ts, Ss, Ns }
}
/** colour every vertex of the meshes under root from its position/normal in root's space */
function paint(root: THREE.Object3D, meshes: THREE.Mesh[], fn: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color) {
  root.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), p = V(), nn = V()
  for (const mesh of meshes) {
    m.multiplyMatrices(inv, mesh.matrixWorld); nm.getNormalMatrix(m)
    const g = mesh.geometry; if (!g.attributes.normal) g.computeVertexNormals()
    const pos = g.attributes.position, nor = g.attributes.normal, arr = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m); nn.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      const c = fn(p, nn); arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  }
}
const vmat = (rough = 0.5, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, ...extra })
/** a tapered stick from a to b */
function stick(g: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, m: THREE.Material, seg = 8) {
  const d = b.clone().sub(a), len = d.length()
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, len, seg), m)
  c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); c.castShadow = true; g.add(c)
  return c
}
function ball(g: THREE.Object3D, r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 24) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, Math.round(seg * 0.75))), m); s.position.set(x, y, z); s.scale.set(sx, sy, sz); s.castShadow = true; g.add(s); return s
}
/** a leaf along +y with its face toward +z, arched back and folded a little along the middle */
/** where a sweep's spine is at u: the point, the direction it runs, how thick it is */
function spineAt(ctrl: number[][], u: number) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => V(p[0], p[1], p[2])), false, 'centripetal')
  return { p: curve.getPoint(u), t: curve.getTangent(u).normalize(), r: radAt(ctrl, u) }
}
/** a real collar: a band with rounded edges that hugs the neck (axis = the neck's direction), plus a hanging charm.
 *  side = how squashed the neck is sideways (same as the body sweep's side). Returns the charm's pivot so it can swing. */
function collarBand(g: THREE.Object3D, at: THREE.Vector3, axis: THREE.Vector3, R: number, side: number, color: string, charm: 'tag' | 'bell', accent: string) {
  const h = 0.013, t = 0.006
  const prof = [V(R - 0.002, -h), V(R + t * 0.7, -h), V(R + t, -h * 0.55), V(R + t, h * 0.55), V(R + t * 0.7, h), V(R - 0.002, h)].map((v) => new THREE.Vector2(v.x, v.y))
  const band = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), std(color, 0.45))
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis.clone().normalize())
  band.scale.set(side, 1, 1); band.quaternion.copy(q); band.position.copy(at); band.castShadow = true; g.add(band)
  // stitched edge lines so it reads as a strap, not a tube
  for (const y of [-h * 0.62, h * 0.62]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + t * 1.02, 0.0012, 4, 48), std(new THREE.Color(color).multiplyScalar(0.6).getStyle(), 0.6))
    ring.rotation.x = P / 2; ring.position.y = y; band.add(ring)
  }
  // the charm hangs from the front-bottom of the band, in the neck's front direction
  const ax = axis.clone().normalize(), front = V(0, -ax.z, ax.y).normalize()
  const pivot = new THREE.Group(); pivot.position.copy(at).addScaledVector(front, R + t); g.add(pivot)
  const gold = std('#e9c46a', 0.25, { metalness: 0.85 })
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0016, 6, 16), gold); loop.position.y = -0.006; pivot.add(loop)
  if (charm === 'bell') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), gold); b.position.y = -0.02; pivot.add(b)
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.002, 0.004), std('#3a2a10', 0.6)); slot.position.set(0, -0.024, 0.012); pivot.add(slot)
  } else {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 28), glow(accent)); disc.rotation.x = P / 2; disc.position.y = -0.026; pivot.add(disc)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0018, 6, 28), gold); rim.position.y = -0.026; pivot.add(rim)
  }
  return pivot
}
function leafGeo(len: number, wid: number, curl = 0.25, heart = false) {
  const s = new THREE.Shape(); s.moveTo(0, 0)
  if (heart) { s.bezierCurveTo(wid * 1.25, -0.08 * len, wid * 1.0, len * 0.65, 0, len); s.bezierCurveTo(-wid * 1.0, len * 0.65, -wid * 1.25, -0.08 * len, 0, 0) }
  else { s.quadraticCurveTo(wid, len * 0.38, 0, len); s.quadraticCurveTo(-wid, len * 0.38, 0, 0) }
  const geo = new THREE.ShapeGeometry(s, 10), p = geo.attributes.position
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i); p.setZ(i, -curl * len * (y / len) ** 2 + Math.abs(x) * 0.35) }
  geo.computeVertexNormals(); return geo
}
/** put a leaf at a point, pointing along dir, its face turned toward the sky */
function placeLeaf(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, at: THREE.Vector3, dir: THREE.Vector3, roll = 0) {
  const y = dir.clone().normalize(), z = V(0, 1, 0).addScaledVector(y, -y.y); if (z.lengthSq() < 1e-4) z.set(0, 0, 1); z.normalize()
  z.applyAxisAngle(y, roll); const x = V().crossVectors(y, z).normalize(); z.crossVectors(x, y)
  const leaf = new THREE.Mesh(geo, m); leaf.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); leaf.position.copy(at); leaf.castShadow = true; g.add(leaf)
  return leaf
}
/** a seeded random so plants and pebbles come out the same every time */
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
/** a gravel/sand bed of little stones, skipping spots where things stand */
function pebbles(g: THREE.Object3D, n: number, x0: number, x1: number, z0: number, z1: number, y: number, cols: string[], size: number, avoid: (x: number, z: number) => boolean = () => false, seed = 3) {
  const r = seeded(seed), geo = new THREE.DodecahedronGeometry(size, 0), mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = V(), p = V()
  let k = 0
  for (let tries = 0; k < n && tries < n * 6; tries++) {
    const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (avoid(x, z)) continue
    const sc = 0.6 + r() * 0.8; s.set(sc * (0.8 + r() * 0.5), sc * (0.5 + r() * 0.4), sc); p.set(x, y + size * sc * 0.3, z); q.setFromEuler(e.set(r() * 3, r() * 3, r() * 3))
    mesh.setMatrixAt(k, m.compose(p, q, s)); mesh.setColorAt(k, C(cols[Math.floor(r() * cols.length)]).multiplyScalar(0.85 + r() * 0.3)); k++
  }
  mesh.count = k; mesh.receiveShadow = true; g.add(mesh); return mesh
}
/** a ribbon of eelgrass that sways (returns its per-frame update) */
function ribbon(g: THREE.Object3D, x: number, z: number, y0: number, h: number, w: number, color: string, ph: number) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 10); geo.translate(0, h / 2, 0)
  const base = (geo.attributes.position.array as Float32Array).slice()
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.6 })); mesh.position.set(x, y0, z); mesh.rotation.y = ph * 2; g.add(mesh)
  const pa = geo.attributes.position
  return (t: number) => {
    for (let i = 0; i < pa.count; i++) { const k = base[i * 3 + 1] / h; pa.setX(i, base[i * 3] + Math.sin(t / 1100 + k * 2.4 + ph) * 0.05 * k * k); pa.setZ(i, Math.sin(t / 1500 + k * 1.7 + ph * 2) * 0.03 * k * k) }
    pa.needsUpdate = true
  }
}

// ---------------------------------------------------------------- fish
type FishLook = { len: number; h: number; w: number; paint: (x: number, y: number) => THREE.Color; fin: string; tail: 'fork' | 'round' | 'veil'; dorsal?: 'tall' | 'low' | 'veil'; finOpacity?: number }
type Fish = { g: THREE.Group; tail: THREE.Object3D; pecs: THREE.Object3D[]; p: THREE.Vector3; v: THREE.Vector3; yaw: number; k: number; len: number }
function finMesh(shape: THREE.Shape, m: THREE.Material) { const geo = new THREE.ShapeGeometry(shape, 8); const f = new THREE.Mesh(geo, m); return f }
function makeFish(o: FishLook, k: number): Fish {
  const { len: L, h, w } = o
  const g = new THREE.Group()
  const body = sweep([[L / 2, 0, 0, 0.002], [L * 0.4, 0.002, 0, h * 0.3], [L * 0.22, 0.003, 0, h * 0.47], [0, 0, 0, h * 0.5], [-L * 0.2, 0, 0, h * 0.4], [-L * 0.36, 0, 0, h * 0.2], [-L / 2, 0, 0, h * 0.11]], vmat(0.3, { metalness: 0.15 }), { side: w / h, n: 22, radial: 14 })
  g.add(body)
  paint(g, [body], (p) => o.paint((p.x + L / 2) / L, p.y / h + 0.5))
  const fm = new THREE.MeshStandardMaterial({ color: o.fin, transparent: true, opacity: o.finOpacity ?? 0.85, side: THREE.DoubleSide, roughness: 0.4 })
  // tail
  const tail = new THREE.Group(); tail.position.x = -L / 2 + 0.002; g.add(tail)
  const ts = new THREE.Shape()
  if (o.tail === 'fork') { ts.moveTo(0, h * 0.06); ts.quadraticCurveTo(-h * 0.25, h * 0.2, -h * 0.5, h * 0.55); ts.quadraticCurveTo(-h * 0.35, h * 0.1, -h * 0.3, 0); ts.quadraticCurveTo(-h * 0.35, -h * 0.1, -h * 0.5, -h * 0.55); ts.quadraticCurveTo(-h * 0.25, -h * 0.2, 0, -h * 0.06) }
  else if (o.tail === 'round') { ts.moveTo(0, h * 0.08); ts.quadraticCurveTo(-h * 0.55, h * 0.62, -h * 0.55, 0); ts.quadraticCurveTo(-h * 0.55, -h * 0.62, 0, -h * 0.08) }
  else { ts.moveTo(0, h * 0.1); ts.bezierCurveTo(-h * 0.6, h * 0.95, -h * 1.5, h * 0.7, -h * 1.35, -h * 0.05); ts.bezierCurveTo(-h * 1.45, -h * 0.85, -h * 0.55, -h * 0.85, 0, -h * 0.1) }
  tail.add(finMesh(ts, fm))
  // dorsal (and a matching fin underneath on tall fish)
  const ds = new THREE.Shape()
  if (o.dorsal === 'tall') { ds.moveTo(L * 0.18, h * 0.38); ds.quadraticCurveTo(L * 0.0, h * 1.1, -L * 0.25, h * 1.25); ds.quadraticCurveTo(-L * 0.18, h * 0.6, -L * 0.3, h * 0.25) }
  else if (o.dorsal === 'veil') { ds.moveTo(L * 0.1, h * 0.45); ds.bezierCurveTo(-L * 0.05, h * 1.0, -L * 0.45, h * 1.05, -L * 0.55, h * 0.5); ds.quadraticCurveTo(-L * 0.4, h * 0.3, -L * 0.3, h * 0.3) }
  else { ds.moveTo(L * 0.12, h * 0.45); ds.quadraticCurveTo(-L * 0.02, h * 0.82, -L * 0.2, h * 0.72); ds.quadraticCurveTo(-L * 0.22, h * 0.5, -L * 0.28, h * 0.35) }
  g.add(finMesh(ds, fm))
  if (o.dorsal === 'tall' || o.dorsal === 'veil') { const an = finMesh(ds, fm); an.scale.y = -0.85; g.add(an) }
  else { const as = new THREE.Shape(); as.moveTo(-L * 0.12, -h * 0.4); as.quadraticCurveTo(-L * 0.22, -h * 0.7, -L * 0.32, -h * 0.55); as.lineTo(-L * 0.3, -h * 0.25); g.add(finMesh(as, fm)) }
  // pectoral fins that paddle
  const pecs = [-1, 1].map((sz) => {
    const pg = new THREE.Group(); pg.position.set(L * 0.18, -h * 0.12, sz * w * 0.45); g.add(pg)
    const ps = new THREE.Shape(); ps.moveTo(0, 0); ps.quadraticCurveTo(-h * 0.2, h * 0.2, -h * 0.42, h * 0.02); ps.quadraticCurveTo(-h * 0.2, -h * 0.12, 0, 0)
    const pf = finMesh(ps, fm); pf.rotation.x = sz * 0.5; pg.add(pf); return pg
  })
  // eyes
  const white = std('#f4f6ff', 0.2), black = std('#06070c', 0.1)
  for (const sz of [-1, 1]) {
    ball(g, h * 0.12, white, L * 0.3, h * 0.07, sz * w * 0.36)
    ball(g, h * 0.075, black, L * 0.31, h * 0.07, sz * (w * 0.36 + h * 0.06))
    ball(g, h * 0.025, glow('#ffffff'), L * 0.32, h * 0.1, sz * (w * 0.36 + h * 0.1), 1, 1, 1, 6)
  }
  g.traverse((x) => { const mm = x as THREE.Mesh; if (mm.isMesh) mm.castShadow = false })
  return { g, tail, pecs, p: V(), v: V(), yaw: 0, k, len: L }
}
const mixc = (a: string, b: string, u: number) => C(a).lerp(C(b), clamp(u, 0, 1))
const FISH = {
  gold: (veil = false): FishLook => ({ len: 0.13, h: 0.075, w: 0.05, fin: '#ff9a3c', tail: veil ? 'veil' : 'fork', dorsal: veil ? 'veil' : 'low', finOpacity: veil ? 0.75 : 0.85, paint: (x, y) => mixc('#ffd28a', '#ee5f0e', smooth((y - 0.25) * 1.6)).lerp(C('#fff2d0'), x > 0.85 ? 0.25 : 0) }),
  neon: (): FishLook => ({ len: 0.075, h: 0.026, w: 0.016, fin: '#cfe6ff', tail: 'fork', finOpacity: 0.4, paint: (x, y) => (y > 0.52 && y < 0.7 && x > 0.15 ? C('#36e6ff') : y <= 0.52 && x < 0.62 ? C('#ff2e4a') : y >= 0.7 ? C('#2a3c7a') : C('#dbe3ee')) }),
  angel: (): FishLook => ({ len: 0.11, h: 0.11, w: 0.022, fin: '#e8edf2', tail: 'fork', dorsal: 'tall', finOpacity: 0.7, paint: (x) => ([[0.74, 0.8], [0.48, 0.55], [0.22, 0.28]].some(([a, b]) => x > a && x < b) ? C('#1a1d24') : C('#e9edf2')) }),
  betta: (col: string): FishLook => ({ len: 0.09, h: 0.04, w: 0.024, fin: col, tail: 'veil', dorsal: 'veil', finOpacity: 0.8, paint: (_x, y) => C(col).multiplyScalar(0.7 + y * 0.4) }),
  clown: (): FishLook => ({ len: 0.09, h: 0.05, w: 0.03, fin: '#ff7a1a', tail: 'round', paint: (x) => { const band = [[0.7, 0.8], [0.42, 0.52], [0.1, 0.16]].find(([a, b]) => x > a - 0.02 && x < b + 0.02); if (!band) return C('#ff6a10'); return x > band[0] && x < band[1] ? C('#ffffff') : C('#141414') } }),
  tang: (): FishLook => ({ len: 0.13, h: 0.085, w: 0.025, fin: '#ffd23c', tail: 'fork', dorsal: 'low', paint: (x, y) => (y > 0.42 && y < 0.72 && x > 0.2 && x < 0.78 && Math.abs(y - 0.57 - (x - 0.5) * 0.3) < 0.12 ? C('#0b1030') : C('#2a62f0')) }),
  ytang: (): FishLook => ({ len: 0.11, h: 0.09, w: 0.022, fin: '#ffd23c', tail: 'fork', dorsal: 'tall', finOpacity: 0.95, paint: () => C('#ffd73a') }),
  chromis: (): FishLook => ({ len: 0.06, h: 0.03, w: 0.016, fin: '#7ff0dc', tail: 'fork', finOpacity: 0.6, paint: (_x, y) => mixc('#bff8ee', '#2fbfb0', y) }),
}
/** fish swim toward a target: smooth turns, they speed up to chase food */
function swim(f: Fish, target: THREE.Vector3, dt: number, t: number, max: number, box: { x: number; y0: number; y1: number; z: number }) {
  const want = target.clone().sub(f.p), d = want.length()
  want.setLength(Math.min(max, d * 1.8))
  f.v.lerp(want, 1 - Math.exp(-dt * 2.2))
  f.p.addScaledVector(f.v, dt)
  f.p.set(clamp(f.p.x, -box.x, box.x), clamp(f.p.y, box.y0, box.y1), clamp(f.p.z, -box.z, box.z))
  const sp = Math.hypot(f.v.x, f.v.z)
  if (sp > 0.004) f.yaw += wrapA(Math.atan2(-f.v.z, f.v.x) - f.yaw) * Math.min(1, dt * 4)
  f.g.position.copy(f.p); f.g.rotation.set(0, f.yaw + Math.sin(t / 160 + f.k) * 0.06, clamp(f.v.y * 4, -0.45, 0.45))
  const s = f.v.length()
  f.tail.rotation.y = Math.sin(t / (110 - Math.min(70, s * 600)) + f.k) * (0.25 + Math.min(0.35, s * 3))
  f.pecs.forEach((pc, i) => (pc.rotation.y = (i ? -1 : 1) * (0.3 + Math.sin(t / 140 + f.k + i) * 0.3)))
}
/** flakes that float on top, then sink; fish chase and eat them */
function flakeFeeder(g: THREE.Object3D, n: number, top: number, spread: (r: () => number) => THREE.Vector3) {
  const m = glow('#ffb347'), m2 = glow('#d9663a')
  const fl = Array.from({ length: n }, (_, i) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.003, 0.012), i % 3 ? m : m2); f.visible = false; g.add(f); return { mesh: f, eaten: true, born: 0, x: 0, z: 0 } })
  let lastUntil = 0
  return {
    update(t: number, until: number, len: number, floor: number) {
      const age = len - (until - t), on = age >= 0 && age < len
      if (until !== lastUntil && on) { lastUntil = until; const r = seeded(Math.floor(t) % 9973 + 1); fl.forEach((f, i) => { const p = spread(r); f.x = p.x; f.z = p.z; f.born = t + i * 90; f.eaten = false }) }
      fl.forEach((f, i) => {
        const a = (t - f.born) / 1000
        f.mesh.visible = on && !f.eaten && a > 0
        if (!f.mesh.visible) return
        const y = a < 1.6 ? top : Math.max(floor, top - (a - 1.6) * 0.035)
        f.mesh.position.set(f.x + Math.sin(a * 1.3 + i) * 0.01, y, f.z + Math.cos(a + i) * 0.01); f.mesh.rotation.set(a + i, a * 0.7, 0)
      })
      return on
    },
    nearest(p: THREE.Vector3) { let best: (typeof fl)[number] | null = null, bd = 9; for (const f of fl) if (f.mesh.visible) { const d = f.mesh.position.distanceTo(p); if (d < bd) { bd = d; best = f } } return best ? { pos: best.mesh.position, eat: () => { best!.eaten = true }, d: bd } : null },
  }
}

// ---------------------------------------------------------------- the fish tank and the reef tank
function aquarium(g: THREE.Group, x: PetCtx, reef: boolean) {
  const { c, accent, st, out } = x
  const W = reef ? 2.1 : 1.25, Hh = reef ? 0.85 : 0.7, D = reef ? 0.6 : 0.5, y0 = 0.8
  const top = y0 + Hh - 0.07, floor = y0 + 0.07
  // a cabinet with two doors
  rbox(g, W + 0.1, y0, D + 0.1, std(c, 0.5), 0, y0 / 2, 0, 0.03)
  for (const sx of [-1, 1]) {
    rbox(g, W / 2 - 0.07, y0 - 0.16, 0.02, std(c, 0.35), sx * (W / 4 + 0.005), y0 / 2, D / 2 + 0.055, 0.015)
    cyl(g, 0.012, 0.012, 0.04, std('#c9c2d8', 0.3, { metalness: 0.8 }), sx * 0.07, y0 / 2 + 0.06, D / 2 + 0.075, 8).rotation.x = P / 2
  }
  // inside: a deep-water backdrop with soft light rays
  const back = canvasTex(256, 128, (k, w, h) => {
    const gr = k.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, reef ? '#2a86c8' : '#2f7f78'); gr.addColorStop(1, reef ? '#06213f' : '#0a2a24'); k.fillStyle = gr; k.fillRect(0, 0, w, h)
    k.globalAlpha = 0.08; k.fillStyle = '#ffffff'; for (let i = 0; i < 7; i++) { const x0 = 20 + i * 36; k.beginPath(); k.moveTo(x0, 0); k.lineTo(x0 + 14, 0); k.lineTo(x0 + 40, h); k.lineTo(x0 + 18, h); k.fill() }
  })
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.02, Hh - 0.02), new THREE.MeshBasicMaterial({ map: back })); bg.position.set(0, y0 + Hh / 2, -D / 2 + 0.006); g.add(bg)
  const water = new THREE.Mesh(new THREE.BoxGeometry(W - 0.03, top - y0, D - 0.03), new THREE.MeshBasicMaterial({ color: reef ? '#58b8ff' : '#5fd6e0', transparent: true, opacity: 0.13, depthWrite: false })); water.position.y = (top + y0) / 2; g.add(water)
  const ripple = canvasTex(128, 128, (k, w, h) => { k.fillStyle = '#000'; k.fillRect(0, 0, w, h); k.strokeStyle = 'rgba(255,255,255,.55)'; k.lineWidth = 1.5; const r = seeded(9); for (let i = 0; i < 26; i++) { k.beginPath(); const cx = r() * w, cy = r() * h; k.ellipse(cx, cy, 6 + r() * 16, 3 + r() * 8, r() * 3, 0, P * 2); k.stroke() } })
  ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.repeat.set(2, 1)
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.03, D - 0.03), new THREE.MeshBasicMaterial({ map: ripple, color: '#bdefff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); surf.rotation.x = -P / 2; surf.position.y = top; g.add(surf)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false })); glass.position.y = y0 + Hh / 2; g.add(glass)
  const sil = std('#141019', 0.4)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.018, Hh, 0.018, sil, sx * (W / 2 - 0.006), y0 + Hh / 2, sz * (D / 2 - 0.006), 0.004)
  rbox(g, W + 0.02, 0.025, D + 0.02, sil, 0, y0 + 0.012, 0, 0.006)
  // a lid with a light strip under it
  rbox(g, W + 0.04, 0.06, D + 0.04, std('#1d1726', 0.4), 0, y0 + Hh + 0.03, 0, 0.012)
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, 0.05), glow(reef ? '#9fc4ff' : '#e6fbff')); strip.rotation.x = P / 2; strip.position.set(0, y0 + Hh - 0.002, 0); g.add(strip)
  const l = new THREE.PointLight(reef ? '#8fbcff' : '#d6f6ff', 2.4, 3.2, 1.6); l.position.set(0, y0 + Hh - 0.08, 0.1); g.add(l)
  rbox(g, W - 0.035, 0.07, D - 0.035, std(reef ? '#efe3c4' : '#b59b72', 1), 0, y0 + 0.035, 0, 0.01)
  const sways: ((t: number) => void)[] = []
  const blocked: [number, number, number][] = [] // x, z, radius of things on the bottom
  const avoid = (px: number, pz: number) => blocked.some(([bx, bz, br]) => Math.hypot(px - bx, pz - bz) < br)
  if (!reef) {
    // driftwood, rocks, eelgrass along the back, a sword plant, moss balls and an air stone
    const wood = std('#5a3d24', 0.9)
    stick(g, V(-0.36, floor + 0.02, -0.12), V(0.06, floor + 0.17, -0.16), 0.035, 0.02, wood)
    stick(g, V(-0.16, floor + 0.09, -0.135), V(-0.27, floor + 0.38, -0.17), 0.017, 0.006, wood)
    stick(g, V(0.0, floor + 0.15, -0.15), V(0.13, floor + 0.33, -0.11), 0.013, 0.005, wood)
    blocked.push([-0.15, -0.14, 0.12])
    const rock = std('#6f6a78', 0.9, { flatShading: true })
    for (const [rr, rx, ry, rz, sx, sy] of [[0.085, 0.38, 0.025, -0.1, 1.25, 0.7], [0.055, 0.27, 0.015, 0.07, 1.2, 0.65]]) { const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 1), rock); rk.position.set(rx, floor + ry, rz); rk.scale.set(sx, sy, 1); rk.castShadow = true; g.add(rk) }
    blocked.push([0.38, -0.1, 0.11], [0.27, 0.07, 0.07])
    const r = seeded(21)
    for (let i = 0; i < 13; i++) sways.push(ribbon(g, -W / 2 + 0.08 + (i / 12) * (W - 0.16) + (r() - 0.5) * 0.04, -D / 2 + 0.05 + r() * 0.05, floor, 0.28 + r() * 0.24, 0.016, ['#3fae4a', '#2f8f3e', '#57c45a'][i % 3], i * 1.3))
    const sword = new THREE.Group(); sword.position.set(-0.42, floor, 0.04); g.add(sword); blocked.push([-0.42, 0.04, 0.08])
    const sg = leafGeo(0.2, 0.035, 0.35), sm = new THREE.MeshStandardMaterial({ color: '#4fbf4a', side: THREE.DoubleSide, roughness: 0.6 })
    for (let i = 0; i < 10; i++) { const a = (i / 10) * P * 2; placeLeaf(sword, sg, sm, V(0, 0.01, 0), V(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45), 0.2) }
    sways.push((t) => { sword.rotation.z = Math.sin(t / 1700) * 0.05; sword.rotation.x = Math.sin(t / 2100) * 0.04 })
    const moss = std('#2d6b2f', 1, { flatShading: true })
    for (const [mx, mz] of [[0.05, 0.12], [0.12, 0.15]]) { const mb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.032, 1), moss); mb.position.set(mx, floor + 0.03, mz); g.add(mb); blocked.push([mx, mz, 0.04]) }
    cyl(g, 0.018, 0.02, 0.02, std('#9a96a6', 1), 0.47, floor + 0.01, -0.16, 10); blocked.push([0.47, -0.16, 0.04])
  } else {
    // live rock, branching coral, brain coral, an anemone for the clownfish, a sea fan, mushrooms and a starfish
    const r = seeded(33)
    for (let i = 0; i < 9; i++) { const rr = 0.07 + r() * 0.07, px = -0.2 + (r() - 0.5) * 1.2, pz = -0.15 + r() * 0.1; const lr = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 1), std(['#8a5a7a', '#9c6b5a', '#6f4a6a'][i % 3], 0.95, { flatShading: true })); lr.position.set(px, floor + rr * 0.5, pz); lr.scale.y = 0.75; lr.castShadow = true; g.add(lr); blocked.push([px, pz, rr]) }
    const coral = (bx: number, bz: number, col: string, seed: number) => {
      const rr = seeded(seed), m = std(col, 0.6, { emissive: C(col), emissiveIntensity: 0.25 })
      const grow = (a: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number) => {
        const b = a.clone().addScaledVector(dir, len); stick(g, a, b, rad, rad * 0.7, m, 6)
        if (depth <= 0) { ball(g, rad * 0.8, glow(col), b.x, b.y, b.z, 1, 1, 1, 6); return }
        for (let k = 0; k < 2 + (depth > 1 ? 1 : 0); k++) { const nd = dir.clone().add(V((rr() - 0.5) * 1.1, 0.25, (rr() - 0.5) * 1.1)).normalize(); grow(b, nd, len * 0.75, rad * 0.75, depth - 1) }
      }
      grow(V(bx, floor + 0.02, bz), V(0, 1, 0), 0.08, 0.016, 3); blocked.push([bx, bz, 0.08])
    }
    coral(-0.75, -0.08, '#c86bff', 5); coral(0.62, -0.12, '#ff7ab8', 8); coral(0.05, -0.17, '#5ff0d0', 13)
    const maze = canvasTex(128, 64, (k, w, h) => { k.fillStyle = '#9c8a3a'; k.fillRect(0, 0, w, h); k.strokeStyle = '#5c7a2a'; k.lineWidth = 3; const rr = seeded(4); for (let i = 0; i < 40; i++) { k.beginPath(); let px = rr() * w, py = rr() * h; k.moveTo(px, py); for (let j = 0; j < 5; j++) { px += (rr() - 0.5) * 20; py += (rr() - 0.5) * 14; k.lineTo(px, py) } k.stroke() } })
    const brain = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), new THREE.MeshStandardMaterial({ map: maze, roughness: 0.8 })); brain.scale.y = 0.65; brain.position.set(-0.45, floor + 0.04, 0.08); brain.castShadow = true; g.add(brain); blocked.push([-0.45, 0.08, 0.12])
    // anemone: a ring of tentacles that sway
    const an = new THREE.Group(); an.position.set(0.32, floor + 0.04, 0.06); g.add(an); blocked.push([0.32, 0.06, 0.1])
    cyl(an, 0.06, 0.07, 0.05, std('#d45a8a', 0.7), 0, 0.02, 0, 16)
    const tm = std('#ff9ad5', 0.5, { emissive: C('#ff5fb0'), emissiveIntensity: 0.3 }), tips = glow('#ffd1f0')
    const tents: THREE.Group[] = []
    for (let i = 0; i < 34; i++) { const a = i * 2.4, rr = 0.012 + (i % 5) * 0.011; const tg = new THREE.Group(); tg.position.set(Math.cos(a) * rr, 0.045, Math.sin(a) * rr); tg.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); an.add(tg); const tc = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.06, 3, 6), tm); tc.position.y = 0.035; tg.add(tc); ball(tg, 0.007, tips, 0, 0.07, 0, 1, 1, 1, 6); tents.push(tg) }
    sways.push((t) => tents.forEach((tg, i) => { tg.rotation.x = Math.sin(i * 2.4) * 0.5 + Math.sin(t / 900 + i) * 0.18; tg.rotation.z = -Math.cos(i * 2.4) * 0.5 + Math.cos(t / 1100 + i) * 0.18 }))
    const fanTex = canvasTex(128, 128, (k, w, h) => { k.clearRect(0, 0, w, h); k.strokeStyle = '#c45cff'; k.lineWidth = 2; for (let i = 0; i < 14; i++) { k.beginPath(); k.moveTo(w / 2, h); k.quadraticCurveTo(w / 2 + (i - 7) * 6, h / 2, w / 2 + (i - 7) * 9, 4); k.stroke() } k.lineWidth = 1; for (let y = 10; y < h; y += 9) { k.beginPath(); k.moveTo(8, y); k.lineTo(w - 8, y); k.stroke() } })
    const fan = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.36), new THREE.MeshStandardMaterial({ map: fanTex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, emissive: C('#7a2aa8'), emissiveIntensity: 0.4 })); fan.position.set(-0.22, floor + 0.18, -0.24); g.add(fan)
    sways.push((t) => { fan.rotation.y = Math.sin(t / 1800) * 0.12 })
    for (let i = 0; i < 3; i++) { const mx = 0.75 + i * 0.07, mz = 0.1 - i * 0.05; cyl(g, 0.008, 0.01, 0.02, std('#2a7a6a', 0.7), mx, floor + 0.01, mz, 6); cyl(g, 0.035, 0.03, 0.01, glow('#3fe0c8'), mx, floor + 0.025, mz, 14) }
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * P * 2 + P / 2, rr = i % 2 ? 0.018 : 0.05; if (i) star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) }
    const sf = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.008, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), std('#ff7a3a', 0.7)); sf.rotation.x = -P / 2; sf.position.set(-0.05, floor + 0.004, 0.18); g.add(sf)
  }
  pebbles(g, reef ? 160 : 130, -W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.04, D / 2 - 0.04, floor - 0.003, reef ? ['#f3ead2', '#e6d6b8', '#ffd9e6'] : ['#5b4a3a', '#3a3530', '#8a7558', '#2a2622'], reef ? 0.008 : 0.012, avoid, reef ? 7 : 11)
  // bubbles from the air stone
  const bub = new THREE.MeshBasicMaterial({ color: '#e8f8ff', transparent: true, opacity: 0.55 })
  const bubbles = Array.from({ length: 12 }, () => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), bub); g.add(b); return b })
  const bx = reef ? W / 2 - 0.08 : 0.47, bz = reef ? -D / 2 + 0.06 : -0.16
  // the fish
  const looks: FishLook[] = reef ? [FISH.clown(), FISH.clown(), FISH.tang(), FISH.ytang(), FISH.chromis(), FISH.chromis(), FISH.chromis(), FISH.chromis()] : [FISH.neon(), FISH.neon(), FISH.neon(), FISH.neon(), FISH.neon(), FISH.neon(), FISH.angel(), FISH.betta(accent)]
  const fish = looks.map((lk, k) => { const f = makeFish(lk, k); f.p.set((Math.random() - 0.5) * W * 0.7, floor + 0.1 + Math.random() * (top - floor - 0.2), (Math.random() - 0.5) * D * 0.6); f.yaw = Math.random() * Math.PI * 2; g.add(f.g); return f })
  const box = { x: W / 2 - 0.08, y0: floor + 0.06, y1: top - 0.035, z: D / 2 - 0.07 }
  const tgt = V()
  // every fish wanders on its own: picks a spot somewhere in the tank, swims there, sometimes hangs a moment,
  // then picks another. Clownfish stay home by their anemone. (They used to share one path and swam in a line.)
  const wander = fish.map((f) => ({ to: V((Math.random() * 2 - 1) * box.x, box.y0 + Math.random() * (box.y1 - box.y0), (Math.random() * 2 - 1) * box.z), until: 0, speed: 0.6 + Math.random() * 0.6 }))
  const home = (f: Fish, t: number) => {
    const k = f.k, s = t / 1000
    if (reef && k < 2) return tgt.set(0.32 + Math.sin(s / 2.2 + k * 3) * 0.08, floor + 0.14 + Math.sin(s / 1.7 + k) * 0.05, 0.06 + Math.cos(s / 2.6 + k * 3) * 0.07)
    const w = wander[k]
    if (f.p.distanceTo(w.to) < 0.06 && !w.until) w.until = t + (Math.random() < 0.35 ? 600 + Math.random() * 1800 : 0)
    if (w.until && t > w.until) {
      // the betta / surface fish like the top; the rest go anywhere
      const topper = !reef && k === fish.length - 1
      w.to.set((Math.random() * 2 - 1) * box.x * 0.95, topper ? box.y1 - 0.05 - Math.random() * 0.08 : box.y0 + Math.random() * (box.y1 - box.y0), (Math.random() * 2 - 1) * box.z * 0.9)
      w.until = 0
      w.speed = 0.6 + Math.random() * 0.6
    }
    tgt.copy(w.to)
    // don't stack on top of each other
    for (const o of fish) if (o !== f) { const dx = f.p.x - o.p.x, dy = f.p.y - o.p.y, dz = f.p.z - o.p.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < 0.01 && d2 > 1e-6) { tgt.x += dx * 2; tgt.y += dy * 2; tgt.z += dz * 2 } }
    return tgt
  }
  const feeder = flakeFeeder(g, 18, top - 0.004, (r) => V((r() - 0.5) * W * 0.5, 0, (r() - 0.5) * D * 0.5))
  let last = 0
  out.anim = (t) => {
    const dt = clamp((t - (last || t)) / 1000, 0, 0.05); last = t
    ripple.offset.set(t / 40000, t / 55000)
    sways.forEach((f) => f(t))
    bubbles.forEach((b, i) => { const u = (t / 3200 + i / bubbles.length) % 1; b.position.set(bx + Math.sin(t / 300 + i * 2) * 0.012 * u, floor + 0.02 + u * (top - floor - 0.02), bz + Math.cos(t / 260 + i) * 0.01 * u); b.scale.setScalar(0.6 + u * 0.9) })
    const feeding = feeder.update(t, st.feedUntil || 0, 9000, floor + 0.01)
    for (const f of fish) {
      const food = feeding ? feeder.nearest(f.p) : null
      if (food) { swim(f, food.pos, dt, t, 0.28, box); if (food.d < 0.03) food.eat() }
      else swim(f, home(f, t), dt, t, (f.len < 0.08 ? 0.16 : 0.11) * (reef && f.k < 2 ? 1 : wander[f.k].speed), box)
    }
  }
}

// ---------------------------------------------------------------- the fish bowl
function fishBowl(g: THREE.Group, x: PetCtx) {
  const { c, st, out } = x
  const wood = std(c, 0.55)
  cyl(g, 0.3, 0.3, 0.04, wood, 0, 0.7, 0, 32)
  cyl(g, 0.22, 0.22, 0.025, wood, 0, 0.25, 0, 28)
  for (let i = 0; i < 3; i++) { const a = (i / 3) * P * 2; stick(g, V(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24), V(Math.cos(a) * 0.17, 0.69, Math.sin(a) * 0.17), 0.022, 0.02, wood) }
  const by = 0.72
  const prof = [[0.001, 0], [0.12, 0], [0.22, 0.05], [0.28, 0.16], [0.275, 0.28], [0.215, 0.38], [0.17, 0.41], [0.185, 0.425], [0.19, 0.432]].map(([r, y]) => new THREE.Vector2(r, y))
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), new THREE.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: 0.18, roughness: 0.04, side: THREE.DoubleSide, depthWrite: false })); bowl.position.y = by; g.add(bowl)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.188, 0.006, 8, 40), new THREE.MeshStandardMaterial({ color: '#e8f8ff', transparent: true, opacity: 0.5, roughness: 0.05 })); rim.rotation.x = P / 2; rim.position.y = by + 0.432; g.add(rim)
  const wtop = 0.32
  const wprof = [[0.001, 0.008], [0.115, 0.008], [0.214, 0.055], [0.27, 0.16], [0.263, 0.28], [0.238, wtop], [0.001, wtop]].map(([r, y]) => new THREE.Vector2(r, y))
  const water = new THREE.Mesh(new THREE.LatheGeometry(wprof, 40), new THREE.MeshBasicMaterial({ color: '#6fd2ff', transparent: true, opacity: 0.2, depthWrite: false })); water.position.y = by; g.add(water)
  pebbles(g, 70, -0.17, 0.17, -0.17, 0.17, by + 0.012, ['#ff8ab8', '#8ad8ff', '#ffe08a', '#b6ff8a', '#ffffff'], 0.012, (px, pz) => Math.hypot(px, pz) > 0.16 || Math.hypot(px - 0.06, pz + 0.06) < 0.06, 5)
  // a tiny castle and some grass
  const stone = std('#d9cfe8', 0.8)
  cyl(g, 0.04, 0.045, 0.1, stone, 0.06, by + 0.06, -0.06, 12); const roof = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.06, 12), std('#ff6fa8', 0.6)); roof.position.set(0.06, by + 0.14, -0.06); g.add(roof)
  const door = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12, 0, P), std('#3a2a4a', 0.8)); door.position.set(0.06 - 0.03, by + 0.02, -0.06 + 0.03); door.rotation.y = -P / 4; g.add(door)
  const sways: ((t: number) => void)[] = []
  for (let i = 0; i < 5; i++) sways.push(ribbon(g, -0.1 + (i % 3) * 0.02, -0.05 + i * 0.015, by + 0.01, 0.12 + i * 0.025, 0.012, i % 2 ? '#3fae4a' : '#57c45a', i * 2))
  const fish = [FISH.gold(true), { ...FISH.gold(true), paint: (fx: number, fy: number) => mixc('#ffffff', '#ff6a1a', smooth(fy * 1.2 - 0.2 + Math.sin(fx * 9) * 0.2)) }].map((lk, k) => { const f = makeFish(lk, k); f.g.scale.setScalar(0.85); f.p.set(k ? 0.08 : -0.08, by + 0.18, 0); g.add(f.g); return f })
  const box = { x: 0.15, y0: by + 0.08, y1: by + wtop - 0.04, z: 0.15 }
  const feeder = flakeFeeder(g, 10, by + wtop - 0.004, (r) => V((r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2))
  const tgt = V()
  let last = 0
  out.anim = (t) => {
    const dt = clamp((t - (last || t)) / 1000, 0, 0.05); last = t
    sways.forEach((f) => f(t))
    const feeding = feeder.update(t, st.feedUntil || 0, 9000, by + 0.03)
    fish.forEach((f, k) => {
      const food = feeding ? feeder.nearest(f.p) : null
      if (food) { swim(f, food.pos, dt, t, 0.16, box); if (food.d < 0.025) food.eat() }
      else { const a = t / 2600 + k * P; swim(f, tgt.set(Math.cos(a) * 0.12, by + 0.16 + k * 0.05 + Math.sin(t / 1700 + k) * 0.03, Math.sin(a) * 0.12), dt, t, 0.09, box) }
      // keep it inside the round bowl
      const rr = Math.hypot(f.p.x, f.p.z); if (rr > 0.16) { f.p.x *= 0.16 / rr; f.p.z *= 0.16 / rr }
    })
  }
}

// ---------------------------------------------------------------- the snake
function snakeTank(g: THREE.Group, x: PetCtx) {
  const { c, accent, st, out } = x
  const W = 1.3, Hh = 0.55, D = 0.55, y0 = 0.75, sand = y0 + 0.06
  rbox(g, W + 0.1, y0, D + 0.1, std(c, 0.6), 0, y0 / 2, 0, 0.03)
  for (const sx of [-1, 1]) rbox(g, W / 2 - 0.08, y0 - 0.18, 0.02, std(c, 0.45), sx * (W / 4 + 0.01), y0 / 2, D / 2 + 0.055, 0.015)
  const rockWall = canvasTex(256, 112, (k, w, h) => { k.fillStyle = '#6a5a48'; k.fillRect(0, 0, w, h); const r = seeded(12); for (let i = 0; i < 70; i++) { k.fillStyle = `rgba(${r() > 0.5 ? '255,240,210' : '30,20,10'},${0.05 + r() * 0.12})`; k.beginPath(); k.ellipse(r() * w, r() * h, 8 + r() * 26, 5 + r() * 14, r() * 3, 0, P * 2); k.fill() } })
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.02, Hh - 0.02), new THREE.MeshStandardMaterial({ map: rockWall, roughness: 1 })); bg.position.set(0, y0 + Hh / 2, -D / 2 + 0.006); g.add(bg)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false })); glass.position.y = y0 + Hh / 2; g.add(glass)
  const frame = std('#1d1726', 0.4)
  rbox(g, W + 0.04, 0.035, D + 0.04, frame, 0, y0 + Hh, 0, 0.01); rbox(g, W + 0.02, 0.03, D + 0.02, frame, 0, y0 + 0.015, 0, 0.008)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.02, Hh, 0.02, frame, sx * (W / 2 - 0.008), y0 + Hh / 2, sz * (D / 2 - 0.008), 0.005)
  for (let i = 0; i < 14; i++) { const wire = cyl(g, 0.0025, 0.0025, D, std('#3a3348', 0.4, { metalness: 0.6 }), -W / 2 + 0.05 + i * (W - 0.1) / 13, y0 + Hh + 0.02, 0, 4); wire.rotation.x = P / 2; wire.castShadow = false }
  rbox(g, W - 0.035, 0.06, D - 0.035, std('#c9a26a', 1), 0, y0 + 0.03, 0, 0.01)
  // along the back: a rock (left), a log, a little plant, the water dish (right). The snake keeps to the open front.
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.085, 1), std('#8b8a9b', 0.9, { flatShading: true })); rock.position.set(-0.52, sand + 0.03, -0.17); rock.scale.set(1.15, 0.7, 1); rock.castShadow = true; g.add(rock)
  const rock2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 1), std('#77768a', 0.9, { flatShading: true })); rock2.position.set(-0.41, sand + 0.015, -0.2); rock2.scale.y = 0.6; g.add(rock2)
  const bark = std('#6b4a2f', 0.95), endM = std('#b88a5a', 0.9)
  stick(g, V(-0.3, sand + 0.036, -0.19), V(0.2, sand + 0.05, -0.2), 0.04, 0.034, bark, 12)
  stick(g, V(-0.06, sand + 0.07, -0.195), V(0.02, sand + 0.15, -0.225), 0.016, 0.009, bark, 8)
  for (const [ex, ey, ez, er] of [[-0.3, sand + 0.036, -0.19, 0.039], [0.2, sand + 0.05, -0.2, 0.033]]) { const e = new THREE.Mesh(new THREE.CircleGeometry(er, 14), endM); e.position.set(ex + (ex < 0 ? -0.001 : 0.001), ey, ez); e.rotation.y = ex < 0 ? -P / 2 : P / 2; g.add(e) }
  cyl(g, 0.08, 0.068, 0.035, std('#3a6ee8', 0.3), 0.47, sand + 0.018, -0.15, 20)
  cyl(g, 0.068, 0.068, 0.002, new THREE.MeshStandardMaterial({ color: '#8fdcff', roughness: 0.05, transparent: true, opacity: 0.85 }), 0.47, sand + 0.031, -0.15, 20)
  const plant = new THREE.Group(); plant.position.set(0.3, sand, -0.215); g.add(plant)
  const pg = leafGeo(0.12, 0.02, 0.35), pm = new THREE.MeshStandardMaterial({ color: '#4f9a3a', side: THREE.DoubleSide, roughness: 0.7 })
  for (let i = 0; i < 7; i++) { const a = (i / 7) * P * 2; placeLeaf(plant, pg, pm, V(0, 0, 0), V(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35 * 0.5), 0.3) }
  // dry leaves lying on the sand
  const dl = leafGeo(0.05, 0.016, 0.05), r0 = seeded(8)
  for (let i = 0; i < 6; i++) { const lf = new THREE.Mesh(dl, std(['#a0743a', '#8a5a2a', '#c09050'][i % 3], 0.9, { side: THREE.DoubleSide })); lf.rotation.set(-P / 2, 0, r0() * 6); lf.position.set(-0.55 + r0() * 1.1, sand + 0.002, -0.06 + r0() * 0.3); g.add(lf) }
  pebbles(g, 90, -W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.04, D / 2 - 0.04, sand - 0.002, ['#b8955e', '#8f7a5a', '#cdb48a', '#9c8a6a'], 0.01, (px, pz) => Math.hypot(px + 0.52, pz + 0.17) < 0.12 || Math.hypot(px - 0.47, pz + 0.15) < 0.1 || (pz < -0.14 && px > -0.33 && px < 0.23), 4)
  const lamp = new THREE.Group(); lamp.position.set(-0.3, y0 + Hh + 0.04, 0); g.add(lamp)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 18, 10, 0, P * 2, 0, P / 2), std('#2a2234', 0.4, { side: THREE.DoubleSide })); dome.scale.y = 0.8; lamp.add(dome)
  ball(lamp, 0.03, glow('#ffb46a'), 0, 0.01, 0, 1, 1, 1, 10)
  const l = new THREE.PointLight('#ffb070', 1.5, 2.4, 1.6); l.position.set(-0.3, y0 + Hh - 0.1, 0); g.add(l)

  // ---- the snake: one smooth body (head to tail), patterned like a ball python (or your accent colour)
  const N = 50, R = 16, gap = 0.02
  const SNAKES: [string, string, string, string][] = [['#c99a58', '#8a6232', '#33210f', '#efe6c8'], ['#fff6dc', '#ffd36a', '#ffae3a', '#fffaf0'], ['#c99a58', '#8a6232', '#33210f', '#f4f1ea'], ['#f6d79a', '#e8a55a', '#b8742a', '#fff3dc'], ['#3fbf4a', '#2a8a34', '#eef07a', '#f0f070']]
  const sv = x.v ?? (c === '#4a3220' ? 0 : 5)
  const pal = SNAKES[sv]
  const base = pal ? C(pal[0]) : C(accent).lerp(C('#ffffff'), 0.25), mid = pal ? C(pal[1]) : C(accent).multiplyScalar(0.7), blotch = pal ? C(pal[2]) : C(accent).multiplyScalar(0.3), belly = pal ? C(pal[3]) : C('#efe6c8')
  const white = C('#f8f6f0')
  const rad = (i: number) => { const u = i / (N - 1); if (u < 0.018) return 0.011; if (u < 0.04) return 0.011 + ((u - 0.018) / 0.022) * 0.018; if (u < 0.065) return 0.029 - ((u - 0.04) / 0.025) * 0.006; if (u < 0.36) return 0.023 + ((u - 0.065) / 0.295) * 0.019; return 0.042 * Math.pow(1 - (u - 0.36) / 0.64, 0.8) + 0.003 }
  const tube = liveTube(N, 20, rad, (i, a) => {
    const ca = Math.cos(a)
    if (ca < -0.5) return belly
    if (i <= 3) return ca > 0.35 ? blotch : ca > -0.1 ? mid : base
    // piebald: big white patches along the body
    if (sv === 2 && i > 8 && Math.sin(i * 0.28 + Math.cos(a) * 0.6) > 0.15) return white
    const v = Math.sin(i * 0.62) + 0.55 * Math.sin(i * 1.9 + a * 1.4) + 0.3 * Math.cos(a * 2)
    if (sv === 4) return v > 1.25 ? blotch : v > 0.7 ? mid : base
    // soft edges between the colours
    return v > 0.8 ? blotch.clone().lerp(mid, clamp((1.0 - v) * 5, 0, 1)) : v > 0.35 ? mid.clone().lerp(base, clamp((0.5 - v) * 6, 0, 1)) : base
  }, undefined, (i) => (i <= 3 ? 0.72 : 0.86))
  g.add(tube.mesh)
  const pts = Array.from({ length: N }, () => V()), slither = Array.from({ length: N }, () => V()), coil = Array.from({ length: N }, () => V())
  // resting coil: head in the middle, body spiralling out
  { const cx = 0.12, cz = 0.065, r0 = 0.046, k = 0.085 / (P * 2); let th = 0
    for (let i = 0; i < N; i++) { const r = r0 + k * th; coil[i].set(cx + Math.cos(th) * r, 0, cz + Math.sin(th) * r); th += gap / r } }
  // the slither path: a loop around the open front
  const path = (u: number, o: THREE.Vector3) => o.set(Math.sin(u) * 0.45, 0, 0.08 + Math.sin(u * 2) * 0.09 + Math.sin(u * 7) * 0.035)
  const q = V(), q2 = V()
  const trail = (uHead: number) => {
    path(uHead, slither[0]); let u = uHead, k = 1, acc = 0; q.copy(slither[0])
    for (let s = 0; s < 900 && k < N; s++) { u -= 0.01; path(u, q2); acc += q2.distanceTo(q); q.copy(q2); while (acc >= gap && k < N) { slither[k].copy(q2); acc -= gap; k++ } }
    for (; k < N; k++) slither[k].copy(slither[k - 1])
  }
  // eyes and the forked tongue ride on the head
  const eyeM = std(sv === 1 ? '#ff4a5a' : '#e8b830', 0.15), slitM = std('#07050c', 0.2)
  const eyes = [-1, 1].map((sd) => { const e = new THREE.Group(); g.add(e); ball(e, 0.0068, eyeM, 0, 0, 0, 1, 1, 1, 10); const sl = new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.009, 0.002), slitM); sl.position.z = sd * 0.0062; e.add(sl); e.userData.sd = sd; return e })
  const tongue = new THREE.Group(); g.add(tongue)
  const tm = glow('#ff3b6b')
  const t0 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.0025, 0.003), tm); t0.position.x = 0.0175; tongue.add(t0)
  for (const sz of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.0025, 0.0025), tm); f.position.set(0.041, 0, sz * 0.0045); f.rotation.y = -sz * 0.5; tongue.add(f) }
  // the mouse, and the lump after it's swallowed
  const prey = new THREE.Group(); g.add(prey); prey.visible = false
  const furM = std('#c9c4d2', 0.9), pinkM = std('#ffb3c8', 0.6)
  ball(prey, 0.03, furM, 0, 0, 0, 1.5, 0.85, 0.9); ball(prey, 0.02, furM, 0.045, 0.004, 0, 1.2, 0.9, 0.9)
  for (const sz of [-1, 1]) ball(prey, 0.011, pinkM, 0.04, 0.022, sz * 0.013, 0.5, 1, 1)
  stick(prey, V(-0.04, -0.005, 0), V(-0.1, -0.012, 0.02), 0.0028, 0.0015, pinkM, 4)
  const preyAt = V(0.25, sand + 0.024, 0.12)
  const bulge = ball(g, 0.05, new THREE.MeshStandardMaterial({ color: mid, roughness: 0.45 }), 0, 0, 0); bulge.visible = false
  const off = V(), bas = new THREE.Matrix4(), Tn = V(), zAx = V(0, 0, 1)
  let wS = 0, last = 0
  out.anim = (t) => {
    const dt = clamp((t - (last || t)) / 1000, 0, 0.05); last = t
    // feeding: 0-1.2s the mouse drops in, the snake glides over, gulps it at 4.5s, a lump slides down
    const age = 12000 - ((st.feedUntil || 0) - t), feeding = age >= 0 && age < 12000
    prey.visible = feeding && age < 4700
    if (prey.visible) { prey.position.set(preyAt.x, preyAt.y + Math.max(0, 1 - age / 1200) * (Hh - 0.15), preyAt.z); prey.scale.setScalar(age > 4300 ? Math.max(0.01, (4700 - age) / 400) : 1) }
    trail(t / 4600)
    const reach = !feeding ? 0 : age < 1200 ? 0 : age < 4300 ? (age - 1200) / 3100 : age < 8000 ? 1 : Math.max(0, 1 - (age - 8000) / 2500)
    if (reach > 0) { off.subVectors(preyAt, slither[0]).multiplyScalar(reach * reach * (3 - 2 * reach)); off.y = 0; slither.forEach((p, i) => p.addScaledVector(off, Math.max(0, 1 - i / 24))) }
    // every so often it coils up for a rest (never while eating)
    const cyc = t % 42000, want = feeding ? 0 : cyc < 20000 ? 0 : cyc < 24000 ? (cyc - 20000) / 4000 : cyc < 38000 ? 1 : 1 - (cyc - 38000) / 4000
    wS += (want - wS) * Math.min(1, dt * (feeding ? 3 : 1.5))
    for (let i = 0; i < N; i++) {
      const w = smooth(wS * 1.6 - (i / N) * 0.6)
      const p = pts[i].copy(slither[i]).lerp(coil[i], w)
      p.x = clamp(p.x, -W / 2 + 0.06, W / 2 - 0.06); p.z = clamp(p.z, -D / 2 + 0.17, D / 2 - 0.04)
      p.y = sand + rad(i) * 0.86 + (i < 5 ? (1 - i / 5) * (0.012 + w * 0.03) : 0)
    }
    tube.update(pts)
    // eyes on the sides of the head, the tongue out front
    const T = tube.Ts[2], S = tube.Ss[2], Nn = tube.Ns[2], r2 = rad(2)
    for (const e of eyes) {
      const sd = e.userData.sd as number
      e.position.copy(pts[2]).addScaledVector(S, sd * r2 * 0.84).addScaledVector(Nn, r2 * 0.72 * 0.38).addScaledVector(T, 0.002)
      bas.makeBasis(T, Nn, S); e.quaternion.setFromRotationMatrix(bas)
    }
    Tn.copy(tube.Ts[0]); tongue.position.copy(pts[0]).addScaledVector(Tn, 0.008).addScaledVector(tube.Ns[0], -0.002)
    bas.makeBasis(Tn, tube.Ns[0], tube.Ss[0]); tongue.quaternion.setFromRotationMatrix(bas)
    tongue.visible = (t % (wS > 0.5 ? 2600 : 1700)) < 320; tongue.scale.x = 0.5 + Math.abs(Math.sin(t / 25)) * 0.6
    bulge.visible = feeding && age > 4700 && age < 11000
    if (bulge.visible) { const k = Math.min(N - 4, Math.max(4, Math.floor(4 + ((age - 4700) / 6300) * (N - 10)))); bulge.position.copy(pts[k]); const bs = (rad(k) * 1.4) / 0.05; bulge.scale.set(bs, bs * 0.85, bs); bulge.quaternion.setFromUnitVectors(zAx, tube.Ts[k]); bulge.scale.z = bs * 1.5 }
  }
}

// ---------------------------------------------------------------- the chameleon
function chameleonTank(g: THREE.Group, x: PetCtx) {
  const { c, accent, st, out } = x
  const W = 0.75, D = 0.6, Hh = 1.15, y0 = 0.5, F = y0 + 0.06
  rbox(g, W + 0.08, y0, D + 0.08, std(c, 0.5), 0, y0 / 2, 0, 0.03)
  const cork = canvasTex(128, 192, (k, w, h) => { k.fillStyle = '#5a3c24'; k.fillRect(0, 0, w, h); const r = seeded(19); for (let i = 0; i < 120; i++) { k.fillStyle = `rgba(${r() > 0.5 ? '210,160,110' : '25,15,8'},${0.08 + r() * 0.2})`; k.beginPath(); k.ellipse(r() * w, r() * h, 3 + r() * 12, 6 + r() * 20, r() * 0.6, 0, P * 2); k.fill() } })
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.02, Hh - 0.02), new THREE.MeshStandardMaterial({ map: cork, roughness: 1 })); bg.position.set(0, y0 + Hh / 2, -D / 2 + 0.006); g.add(bg)
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D), new THREE.MeshStandardMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false })); glass.position.y = y0 + Hh / 2; g.add(glass)
  const frame = std('#1d1726', 0.4)
  rbox(g, W + 0.04, 0.035, D + 0.04, frame, 0, y0 + Hh, 0, 0.01); rbox(g, W + 0.02, 0.03, D + 0.02, frame, 0, y0 + 0.015, 0, 0.008)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.02, Hh, 0.02, frame, sx * (W / 2 - 0.008), y0 + Hh / 2, sz * (D / 2 - 0.008), 0.005)
  for (let i = 0; i < 9; i++) { const wr = cyl(g, 0.0022, 0.0022, D, std('#3a3348', 0.4, { metalness: 0.6 }), -W / 2 + 0.05 + i * (W - 0.1) / 8, y0 + Hh + 0.02, 0, 4); wr.rotation.x = P / 2; wr.castShadow = false }
  const lamp = new THREE.Group(); lamp.position.set(0.15, y0 + Hh + 0.04, 0.05); g.add(lamp)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.08, 18, 10, 0, P * 2, 0, P / 2), std('#2a2234', 0.4, { side: THREE.DoubleSide })); dome.scale.y = 0.8; lamp.add(dome); ball(lamp, 0.028, glow('#ffd08a'), 0, 0.01, 0, 1, 1, 1, 10)
  const l = new THREE.PointLight('#ffe0b0', 1.4, 2.4, 1.6); l.position.set(0.1, y0 + Hh - 0.12, 0.05); g.add(l)
  rbox(g, W - 0.035, 0.06, D - 0.035, std('#3a2a1c', 1), 0, y0 + 0.03, 0, 0.01)
  const moss = std('#3f7a34', 1, { flatShading: true })
  for (const [mx, mz, ms] of [[0.15, 0.12, 1], [0.24, -0.05, 0.7], [-0.05, 0.18, 0.8]]) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06 * ms, 1), moss); m.scale.y = 0.3; m.position.set(mx, F, mz); g.add(m) }
  pebbles(g, 40, -W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.04, D / 2 - 0.04, F - 0.004, ['#4a3a2a', '#2a2018', '#6a5a48'], 0.01, (px, pz) => Math.hypot(px + 0.22, pz + 0.18) < 0.07, 6)

  // ---- the plant: a trunk, a long perch, and twigs. Every leaf grows out of a twig.
  const barkM = std('#6b4a2f', 0.9), stemM = std('#3f7a2a', 0.7)
  type Seg = { a: THREE.Vector3; b: THREE.Vector3; r1: number; r2: number }
  const seg = (a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number): Seg => { stick(g, a, b, r1, r2, barkM, 10); ball(g, r2 * 1.05, barkM, b.x, b.y, b.z, 1, 1, 1, 8); return { a, b, r1, r2 } }
  const at = (s: Seg, u: number) => s.a.clone().lerp(s.b, u)
  const trunk1 = seg(V(-0.22, F - 0.01, -0.18), V(-0.2, F + 0.62, -0.16), 0.034, 0.024)
  const trunk2 = seg(trunk1.b, V(-0.17, F + 0.98, -0.13), 0.024, 0.012)
  const main = seg(at(trunk1, 0.68), V(0.3, F + 0.72, 0.07), 0.026, 0.016)
  const twigs = [
    seg(at(main, 0.9), V(0.24, F + 0.98, -0.12), 0.011, 0.005),
    seg(at(trunk1, 0.3), V(0.16, F + 0.3, 0.13), 0.015, 0.007),
    seg(at(trunk2, 0.55), V(0.24, F + 0.95, 0.12), 0.012, 0.005),
  ]
  const lgA = leafGeo(0.11, 0.032, 0.3), lgB = leafGeo(0.085, 0.026, 0.25)
  const lm = [new THREE.MeshStandardMaterial({ color: '#3fae4a', side: THREE.DoubleSide, roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: '#2f8f3e', side: THREE.DoubleSide, roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: '#5cc45a', side: THREE.DoubleSide, roughness: 0.6 })]
  const r = seeded(17)
  const leafOn = (s: Seg, u0: number, u1: number, n: number) => {
    const ax = s.b.clone().sub(s.a).normalize()
    for (let i = 0; i < n; i++) {
      const u = u0 + ((u1 - u0) * (i + 0.5)) / n, p = at(s, u), rad = s.r1 + (s.r2 - s.r1) * u
      const perp = V().crossVectors(ax, V(0, 1, 0)); if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0); perp.normalize().applyAxisAngle(ax, i * 2.4 + r() * 0.8)
      const dir = perp.clone().multiplyScalar(0.85).addScaledVector(ax, 0.55).add(V(0, 0.3, 0)).normalize()
      const base = p.clone().addScaledVector(perp, rad * 0.8), tip = base.clone().addScaledVector(dir, 0.022)
      stick(g, base, tip, 0.0025, 0.0018, stemM, 4)
      placeLeaf(g, i % 2 ? lgA : lgB, lm[i % 3], tip, dir, (r() - 0.5) * 0.8)
    }
    for (let k = 0; k < 3; k++) { const dir = ax.clone().add(V((r() - 0.5) * 0.9, 0.3, (r() - 0.5) * 0.9)).normalize(); placeLeaf(g, lgA, lm[k % 3], s.b, dir, r()) }
  }
  leafOn(twigs[0], 0.15, 1, 7); leafOn(twigs[1], 0.3, 1, 6); leafOn(twigs[2], 0.1, 1, 7); leafOn(trunk2, 0.4, 1, 5)
  // a pothos vine hanging from the lid at the back
  const vine = new THREE.CatmullRomCurve3([V(0.3, y0 + Hh - 0.02, -D / 2 + 0.04), V(0.27, y0 + Hh - 0.22, -D / 2 + 0.05), V(0.31, y0 + Hh - 0.46, -D / 2 + 0.07), V(0.25, y0 + Hh - 0.68, -D / 2 + 0.06)])
  g.add(new THREE.Mesh(new THREE.TubeGeometry(vine, 40, 0.004, 5), stemM))
  const heart = leafGeo(0.07, 0.04, 0.2, true), potM = new THREE.MeshStandardMaterial({ color: '#7fcf4a', side: THREE.DoubleSide, roughness: 0.55 })
  for (let k = 1; k <= 9; k++) { const p = vine.getPoint(k / 10); placeLeaf(g, heart, potM, p, V(k % 2 ? 0.6 : -0.6, -0.35, 0.7), 0) }

  // ---- the chameleon on the perch: one body from snout to a tail wrapped round the branch
  const perchU = 0.45, P0 = at(main, perchU), X = main.b.clone().sub(main.a).normalize()
  const Yp = V(0, 1, 0).addScaledVector(X, -X.y).normalize(), Z = V().crossVectors(X, Yp)
  const cham = new THREE.Group(); cham.position.copy(P0); cham.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Yp, Z)); g.add(cham)
  const skin = vmat(0.5)
  const spine: number[][] = [[0.207, 0.083, 0, 0.004], [0.192, 0.088, 0, 0.018], [0.167, 0.098, 0, 0.034], [0.137, 0.108, 0, 0.042], [0.107, 0.112, 0, 0.038], [0.082, 0.104, 0, 0.034], [0.046, 0.106, 0, 0.05], [0.0, 0.112, 0, 0.058], [-0.05, 0.108, 0, 0.055], [-0.095, 0.096, 0, 0.042], [-0.13, 0.08, 0, 0.03], [-0.165, 0.058, 0, 0.022], [-0.19, 0.032, 0.006, 0.017]]
  const RH = 0.039
  for (let th = 0.5; th <= 9.2; th += 0.55) spine.push([-0.2 - (0.022 * th) / P, RH * Math.cos(th), RH * Math.sin(th), 0.016 - (th / 9.2) * 0.012])
  const body = sweep(spine, skin, { side: 0.56, n: 70, radial: 16 }); cham.add(body)
  const parts: THREE.Mesh[] = [body]
  // the casque on its head and the little crest down its back
  const cs = new THREE.Shape(); cs.moveTo(0.17, 0.118); cs.quadraticCurveTo(0.14, 0.165, 0.112, 0.168); cs.quadraticCurveTo(0.08, 0.15, 0.075, 0.13); cs.lineTo(0.1, 0.12)
  const casque = new THREE.Mesh(new THREE.ExtrudeGeometry(cs, { depth: 0.008, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }), skin); casque.position.z = -0.004; cham.add(casque); parts.push(casque)
  for (let i = 0; i < 9; i++) { const px = 0.06 - i * 0.02, top = 0.112 + 0.058 - Math.abs(px + 0.005) * 0.25 - (px < -0.06 ? (-0.06 - px) * 0.9 : 0); const cn = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.016, 5), skin); cn.position.set(px, top + 0.003, 0); cham.add(cn); parts.push(cn) }
  // legs gripping the branch with mitten feet
  for (const sz of [-1, 1]) for (const [lx, back] of [[0.06, 0], [-0.088, 1]] as const) {
    const s0 = V(lx - 0.01, 0.084, sz * 0.02), el = V(lx + (back ? -0.022 : 0.016), 0.05, sz * 0.048), wr = V(lx, 0.024, sz * 0.028)
    parts.push(stick(cham, s0, el, 0.0095, 0.0075, skin, 8), stick(cham, el, wr, 0.0075, 0.006, skin, 8), ball(cham, 0.0078, skin, el.x, el.y, el.z, 1, 1, 1, 8))
    parts.push(stick(cham, wr, V(wr.x + 0.004, 0.0205, sz * 0.006), 0.0055, 0.0045, skin, 6), stick(cham, wr, V(wr.x - 0.002, -0.006, sz * 0.022), 0.0055, 0.0045, skin, 6))
  }
  // turret eyes that swivel on their own
  const pupilM = std('#0a0a0a', 0.2), ringM = std('#e8f27a', 0.4)
  const eyes = [-1, 1].map((sz) => {
    const e = new THREE.Group(); e.position.set(0.152, 0.104, sz * 0.026); cham.add(e)
    parts.push(ball(e, 0.0195, skin, 0, 0, 0, 1, 1, 1, 14))
    const dir = V(0.7, 0.2, sz * 0.7).normalize()
    ball(e, 0.0072, ringM, dir.x * 0.0172, dir.y * 0.0172, dir.z * 0.0172, 1, 1, 1, 10)
    ball(e, 0.0042, pupilM, dir.x * 0.0198, dir.y * 0.0198, dir.z * 0.0198, 1, 1, 1, 8)
    return e
  })
  for (const sz of [-1, 1]) stick(cham, V(0.205, 0.081, sz * 0.004), V(0.15, 0.089, sz * 0.0185), 0.0016, 0.0016, std('#203018', 0.6), 4)
  // pattern: bands, a light stripe down each side, a pale belly. The skin colour itself shifts (green to your accent).
  paint(cham, parts, (p, n) => {
    if (n.y < -0.65 && p.x > -0.15) return C('#f4ffd8')
    if (p.x > -0.13 && p.x < 0.09 && Math.abs(p.y - 0.093) < 0.008 && Math.abs(n.z) > 0.45) return C('#fff3b0').multiplyScalar(1.15)
    if (p.x > -0.14 && p.x < 0.1 && Math.sin(p.x * 95) > 0.72 && n.y > -0.3) return C('#ffffff').multiplyScalar(0.55)
    if (p.x < -0.17 && Math.sin(p.x * 260) > 0.55) return C('#ffffff').multiplyScalar(0.62)
    if (n.y > 0.75) return C('#ffffff').multiplyScalar(0.72)
    return C('#ffffff').multiplyScalar(0.88)
  })
  // its tongue, and a fly buzzing in front of it
  const tongue = cyl(cham, 0.0045, 0.0045, 1, std('#ff6fa8', 0.4), 0, 0, 0, 6); tongue.visible = false
  const tball = ball(cham, 0.011, std('#ff6fa8', 0.3), 0, 0, 0, 1, 1, 1, 10); tball.visible = false
  const fly = new THREE.Group(); cham.add(fly)
  ball(fly, 0.007, std('#1d1726', 0.4), 0, 0, 0, 1.4, 1, 1, 8)
  const fw = [-1, 1].map((sd) => { const w = new THREE.Mesh(new THREE.CircleGeometry(0.009, 10), new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide })); w.scale.y = 0.6; w.position.set(-0.002, 0.005, sd * 0.007); fly.add(w); return w })
  const mouth = V(0.207, 0.082, 0), flyP = V(), dv = V(), green = C((['#4caf50', '#2bb59a', '#ff6a2a', '#3a7aff', '#e8d23a'])[x.v ?? 0] || '#4caf50'), acc = C(accent)
  out.anim = (t) => {
    const fed = (st.feedUntil || 0) > t
    const u = (Math.sin(t / (fed ? 900 : 6000)) + 1) / 2
    skin.color.copy(green).lerp(acc, u * 0.85)
    cham.position.copy(P0).addScaledVector(X, Math.sin(t / 1500) * 0.004)
    body.scale.y = 1 + Math.sin(t / 1600) * 0.02
    fw.forEach((w, k) => (w.rotation.x = (k ? 1 : -1) * (0.6 + Math.sin(t / 15) * 0.6)))
    flyP.set(0.28 + Math.sin(t / 520) * 0.04, 0.2 + Math.sin(t / 390) * 0.05, Math.cos(t / 450) * 0.08)
    fly.position.copy(flyP)
    const cycle = fed ? 1800 : 7000, zap = (t % cycle) / 300
    fly.visible = zap > 1.4
    // one eye on the fly, the other looking around
    eyes.forEach((e, k) => {
      if (k === 1 || zap < 2.5) { dv.copy(flyP).sub(e.position); e.rotation.set(0, Math.atan2(-dv.z, dv.x) * 0.8 - (k ? -0.6 : 0.6) * 0.3, Math.atan2(dv.y, Math.hypot(dv.x, dv.z)) * 0.8) }
      else e.rotation.set(0, Math.sin(t / 900 + k * 2) * 0.9, Math.cos(t / 1100) * 0.4)
    })
    tongue.visible = tball.visible = zap < 1
    if (tongue.visible) {
      dv.copy(flyP).sub(mouth); const full = dv.length(), len = Math.sin(Math.min(1, zap) * P) * full
      dv.normalize(); tongue.quaternion.setFromUnitVectors(V(0, 1, 0), dv); tongue.scale.y = Math.max(0.001, len)
      tongue.position.copy(mouth).addScaledVector(dv, len / 2); tball.position.copy(mouth).addScaledVector(dv, len)
    }
  }
}

// ---------------------------------------------------------------- the cat (a loaf in its bed)
type CatLook = { base: string | null; pat: 'tabby' | 'solid' | 'calico' | 'point'; eye: string }
const CAT_LOOKS: CatLook[] = [
  { base: null, pat: 'tabby', eye: '#b8d84a' },
  { base: '#8d8c96', pat: 'tabby', eye: '#d8c03a' },
  { base: '#1d1b22', pat: 'solid', eye: '#e8c23a' },
  { base: '#f4ede2', pat: 'calico', eye: '#c8a83a' },
  { base: '#f3f1ee', pat: 'solid', eye: '#7ec8ff' },
  { base: '#efe2c8', pat: 'point', eye: '#6ab0ff' },
]
const blend = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, clamp(t, 0, 1))
function catBed(g: THREE.Group, x: PetCtx) {
  const { c, st, out } = x
  const look = CAT_LOOKS[x.v ?? 0] || CAT_LOOKS[0]
  const furHex = look.base ?? c
  const bowl = petBowl(g, 0.62, 0.15, '#ff8ad8', '#c98a4a')
  const bed = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 20, 48), std('#5b3f9e', 1)); bed.rotation.x = P / 2; bed.position.y = 0.1; bed.castShadow = true; g.add(bed)
  cyl(g, 0.34, 0.34, 0.06, std('#7a5fbe', 1), 0, 0.05, 0, 48)
  const cushion = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 12, 0, P * 2, 0, P / 2), std('#9b84d6', 1)); cushion.scale.y = 0.18; cushion.position.y = 0.075; g.add(cushion)
  const cat = new THREE.Group(); cat.position.y = 0.1; g.add(cat)
  const fur = vmat(0.78)
  const fm: THREE.Mesh[] = []
  const body = sweep([[0, 0.1, -0.21, 0.05], [0, 0.125, -0.16, 0.1], [0, 0.135, -0.06, 0.122], [0, 0.135, 0.04, 0.12], [0, 0.145, 0.12, 0.105], [0, 0.165, 0.18, 0.075]], fur, { side: 1.12, up: 0.85, n: 44, radial: 36 })
  cat.add(body); fm.push(body)
  for (const sx of [-1, 1]) {
    fm.push(ball(cat, 0.072, fur, sx * 0.088, 0.085, -0.1, 0.75, 0.85, 1.15, 32))
    fm.push(ball(cat, 0.034, fur, sx * 0.052, 0.03, 0.2, 1, 0.6, 1.5, 24))
  }
  const head = new THREE.Group(); head.position.set(0, 0.255, 0.19); cat.add(head)
  fm.push(ball(head, 0.1, fur, 0, 0, 0, 1.1, 0.93, 0.98, 40))
  for (const sx of [-1, 1]) { fm.push(ball(head, 0.055, fur, sx * 0.05, -0.035, 0.035, 1, 0.82, 0.9, 28)); fm.push(ball(head, 0.027, fur, sx * 0.019, -0.048, 0.088, 1, 0.85, 0.9, 20)) }
  fm.push(ball(head, 0.021, fur, 0, -0.068, 0.072, 1.1, 0.8, 1, 18))
  ball(head, 0.012, std(look.pat === 'solid' && look.base === '#1d1b22' ? '#3a2a30' : '#e88aa0', 0.5), 0, -0.027, 0.103, 1.35, 0.75, 0.8, 16)
  const ears = [-1, 1].map((sx) => {
    const ep = new THREE.Group(); ep.position.set(sx * 0.062, 0.07, -0.01); ep.rotation.set(-0.15, 0, -sx * 0.32); head.add(ep)
    const back = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.085, 28), fur); back.scale.z = 0.5; back.position.set(0, 0.035, -0.002); back.castShadow = true; ep.add(back); fm.push(back)
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.062, 20), std('#f2a3b8', 0.7)); inner.scale.z = 0.3; inner.position.set(0, 0.028, 0.012); ep.add(inner)
    return ep
  })
  const iris = new THREE.MeshStandardMaterial({ color: look.eye, emissive: C(look.eye).multiplyScalar(0.3), emissiveIntensity: 0.6, roughness: 0.15 })
  const lidM = std(furHex, 0.7)
  const eyes = [-1, 1].map((sx) => {
    const e = new THREE.Group(); e.position.set(sx * 0.042, 0.01, 0.08); e.rotation.set(0, sx * 0.3, sx * 0.12); head.add(e)
    ball(e, 0.022, iris, 0, 0, 0, 1.15, 0.78, 0.55, 24)
    const pu = new THREE.Mesh(new THREE.CapsuleGeometry(0.0035, 0.018, 4, 10), std('#05040a', 0.2)); pu.position.z = 0.011; pu.scale.z = 0.4; e.add(pu)
    ball(e, 0.004, glow('#ffffff'), 0.006, 0.006, 0.012, 1, 1, 1, 8)
    const lid = ball(e, 0.0235, lidM, 0, 0, 0.001, 1.18, 0.82, 0.6, 24); lid.scale.y = 0.01; lid.visible = false
    return { e, lid, pu }
  })
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const w = stick(head, V(sx * 0.03, -0.05 + k * 0.007, 0.095), V(sx * 0.12, -0.045 + (k - 1) * 0.018, 0.1 - k * 0.01), 0.0014, 0.0006, std('#fbf8ff', 0.4), 3); w.castShadow = false
  }
  const TN = 22
  const tail = liveTube(TN, 16, (i) => 0.03 - (i / (TN - 1)) * 0.016, () => C('#ffffff'), fur)
  cat.add(tail.mesh)
  const tailCurve = new THREE.CatmullRomCurve3([V(0.0, 0.085, -0.2), V(0.1, 0.05, -0.2), V(0.19, 0.04, -0.09), V(0.2, 0.038, 0.04), V(0.15, 0.04, 0.15), V(0.08, 0.045, 0.22)])
  const base: THREE.Vector3[] = Array.from({ length: TN }, (_, i) => tailCurve.getPoint(i / (TN - 1)))
  const tp = base.map((p) => p.clone())
  tail.update(tp)
  // coat: soft-edged stripes / patches / points, a cream chest and muzzle on tabbies
  const B = C(furHex), dark = C(furHex).multiplyScalar(look.base === '#1d1b22' ? 1.6 : 0.55), cream = C('#f6ead8')
  const orange = C('#e8862e'), black = C('#26222a'), point = C('#4a3426')
  paint(cat, fm.concat([tail.mesh]), (p, n) => {
    if (look.pat === 'solid') return n.y < -0.55 ? B.clone().multiplyScalar(0.92) : B
    if (look.pat === 'calico') { const k = Math.sin(p.x * 23 + p.z * 17) + Math.sin(p.z * 31 - p.y * 13); return k > 0.7 ? blend(B, orange, (k - 0.7) * 4) : k < -0.8 ? blend(B, black, (-0.8 - k) * 4) : B }
    if (look.pat === 'point') {
      let t = 0
      if (p.y > 0.3) t = (p.y - 0.3) * 30
      if (p.z > 0.26 && p.y > 0.18 && p.y < 0.28) t = Math.max(t, (p.z - 0.26) * 40)
      if (p.y < 0.06 && p.z > 0.16) t = 1
      if (Math.abs(p.x) > 0.1 && p.y < 0.1) t = Math.max(t, (p.z + 0.1) * 3)
      return blend(B, point, t)
    }
    let out3 = B
    if (n.y > -0.1) { const band = Math.sin(p.z * 70 + Math.abs(p.x) * 30) + Math.sin(p.x * 50) * 0.25; out3 = blend(B, dark, (band - 0.35) * 2.2) }
    if (p.y > 0.3 && Math.abs(p.x) < 0.035) out3 = blend(out3, dark, Math.sin(p.z * 160) * 2)
    let cr = 0
    if (p.z > 0.12 && p.y < 0.2 && n.z > 0.2) cr = (n.z - 0.2) * 4
    if (n.y < -0.55) cr = Math.max(cr, (-0.55 - n.y) * 5)
    if (p.y > 0.2 && p.y < 0.25 && p.z > 0.25) cr = Math.max(cr, (p.z - 0.25) * 40)
    return blend(out3, cream, cr)
  })
  const bell = collarBand(cat, V(0, 0.19, 0.172), V(0, 0.82, 0.57), 0.074, 1.1, '#ff4fa3', 'bell', x.accent)
  out.anim = (t) => {
    const pet = !!st.on, eat = bowl.anim(t, st.feedUntil || 0, 9000)
    const flick = pet ? Math.sin(t / 130) : eat ? Math.sin(t / 200) : Math.sin(t / 700) * (Math.sin(t / 3700) > 0.3 ? 1 : 0.3)
    for (let i = 0; i < TN; i++) { const k = Math.max(0, (i - 11) / (TN - 12)); tp[i].copy(base[i]); tp[i].y += k * k * (0.05 + (pet ? 0.03 : 0)) + k * k * Math.abs(flick) * 0.02; tp[i].x += k * k * flick * 0.05 }
    tail.update(tp)
    bell.rotation.z = Math.sin(t / (pet ? 90 : 700)) * (pet ? 0.35 : 0.08)
    head.rotation.z = pet ? Math.sin(t / 400) * 0.15 : 0
    head.rotation.x = eat ? 0.5 + Math.max(0, Math.sin(t / 140)) * 0.2 : pet ? -0.28 + Math.sin(t / 150) * 0.04 : Math.sin(t / 2200) * 0.08
    head.rotation.y = eat ? 0.9 : pet ? 0 : Math.sin(t / 3100) * 0.5
    ears.forEach((ep, k) => (ep.rotation.z = (k ? -1 : 1) * (0.32 + (pet ? 0.12 : Math.sin(t / 2900 + k) > 0.96 ? 0.2 : 0))))
    const blink = Math.sin(t / 2700) > 0.97
    // pupils go wide when it's playful, thin in bright light
    eyes.forEach(({ lid, pu }) => { lid.scale.y = pet ? 0.74 : blink ? 0.8 : 0.01; lid.visible = pet || blink; pu.scale.x = eat ? 2.2 : 1 })
    body.scale.set(1, 1 + (pet ? Math.sin(t / 90) * 0.012 : Math.sin(t / 900) * 0.02), 1)
  }
}

// ---------------------------------------------------------------- the dog
type DogLook = { base: string | null; ear: string | null; pat: 'chest' | 'solid' | 'spots' | 'husky'; eye: string }
const DOG_LOOKS: DogLook[] = [
  { base: null, ear: null, pat: 'chest', eye: '#2a1608' },
  { base: '#1e1c20', ear: '#141216', pat: 'solid', eye: '#3a2210' },
  { base: '#5a3524', ear: '#40241a', pat: 'solid', eye: '#2a1608' },
  { base: '#f7f4ee', ear: '#1e1c22', pat: 'spots', eye: '#2a1608' },
  { base: '#6e7280', ear: '#4a4e5a', pat: 'husky', eye: '#5ab0ff' },
  { base: '#d98a3a', ear: '#b86e2a', pat: 'chest', eye: '#2a1608' },
]
function dogPet(g: THREE.Group, x: PetCtx) {
  const { c, accent, st, out } = x
  const look = DOG_LOOKS[x.v ?? 0] || DOG_LOOKS[0]
  const furHex = look.base ?? c
  const bowl = petBowl(g, 0.5, 0.35, '#3a6ee8', '#8b5a2b')
  const dog = new THREE.Group(); g.add(dog)
  const fur = vmat(0.72)
  const fm: THREE.Mesh[] = []
  // body: deep chest, tucked waist, a neck that rises into the head
  const spine = [[0, 0.355, -0.245, 0.045], [0, 0.365, -0.205, 0.088], [0, 0.37, -0.11, 0.094], [0, 0.365, -0.01, 0.092], [0, 0.37, 0.09, 0.108], [0, 0.385, 0.165, 0.106], [0, 0.43, 0.215, 0.082], [0, 0.49, 0.245, 0.066], [0, 0.535, 0.262, 0.058]]
  const body = sweep(spine, fur, { side: 0.78, up: 1.04, n: 56, radial: 40 })
  dog.add(body); fm.push(body)
  // legs: a shoulder or a thick thigh that grows out of the body, the right bends, and a rounded paw
  const FRONT = [[0, 0.05, -0.012, 0.014], [0, 0.03, -0.004, 0.05], [0, -0.03, 0.006, 0.046], [0, -0.1, 0.004, 0.034], [0, -0.19, 0.004, 0.027], [0, -0.27, 0.01, 0.024], [0, -0.3, 0.02, 0.023], [0, -0.318, 0.03, 0.021]]
  const REAR = [[0, 0.05, -0.01, 0.016], [0, 0.02, 0.0, 0.066], [0, -0.05, 0.03, 0.058], [0, -0.12, 0.034, 0.04], [0, -0.18, 0.0, 0.031], [0, -0.235, -0.03, 0.026], [0, -0.28, -0.02, 0.024], [0, -0.318, 0.004, 0.021]]
  const PAW = (z0: number) => [[0, -0.318, z0 - 0.02, 0.014], [0, -0.322, z0 + 0.0, 0.028], [0, -0.323, z0 + 0.03, 0.031], [0, -0.322, z0 + 0.055, 0.024], [0, -0.32, z0 + 0.066, 0.008]]
  const nail = std('#2a2026', 0.4)
  const legs = ([[-1, 1], [1, 1], [-1, -1], [1, -1]] as const).map(([sx, sz]) => {
    const front = sz > 0, lg = new THREE.Group(); lg.position.set(sx * (front ? 0.048 : 0.052), 0.34, front ? 0.13 : -0.155); dog.add(lg)
    const leg = sweep(front ? FRONT : REAR, fur, { n: 36, radial: 28, side: front ? 0.86 : 0.74, ref: V(0, 0, 1) }); lg.add(leg); fm.push(leg)
    const z0 = front ? 0.018 : -0.012
    const paw = sweep(PAW(z0), fur, { n: 20, radial: 24, up: 0.55, side: 1.08 }); lg.add(paw); fm.push(paw)
    for (const tx of [-0.016, -0.0055, 0.0055, 0.016]) { const n = ball(lg, 0.0045, nail, tx, -0.33, z0 + 0.06 - Math.abs(tx) * 0.5, 1, 0.7, 1.4, 8); n.castShadow = false }
    return lg
  })
  // head: skull, a long muzzle, a lower jaw that opens when it pants (the tongue lives on the jaw)
  const head = new THREE.Group(); head.position.set(0, 0.565, 0.29); dog.add(head)
  fm.push(ball(head, 0.08, fur, 0, 0, 0, 1.02, 0.95, 1.05, 40))
  const muzzle = sweep([[0, -0.006, 0.03, 0.052], [0, -0.016, 0.085, 0.041], [0, -0.02, 0.128, 0.033], [0, -0.02, 0.148, 0.012]], fur, { side: 1.08, up: 0.78, n: 24, radial: 32 }); head.add(muzzle); fm.push(muzzle)
  for (const sx of [-1, 1]) fm.push(ball(head, 0.024, fur, sx * 0.024, -0.036, 0.1, 1, 0.7, 1.4, 22)) // jowls
  ball(head, 0.017, std('#1a1418', 0.22), 0, -0.012, 0.148, 1.3, 0.85, 0.9, 20)
  for (const sx of [-1, 1]) ball(head, 0.004, std('#05040a', 0.5), sx * 0.007, -0.014, 0.163, 1, 0.7, 0.6, 8) // nostrils
  const jaw = new THREE.Group(); jaw.position.set(0, -0.046, 0.04); head.add(jaw)
  const jawM = sweep([[0, 0.002, -0.01, 0.026], [0, -0.004, 0.035, 0.026], [0, -0.006, 0.075, 0.019], [0, -0.004, 0.096, 0.007]], fur, { side: 1.12, up: 0.5, n: 20, radial: 24 }); jaw.add(jawM); fm.push(jawM)
  const mouthIn = ball(jaw, 0.024, std('#4a1626', 0.8), 0, 0.012, 0.055, 1.05, 0.45, 1.5, 20)
  const tongueM = std('#f2709a', 0.45)
  const tongue = sweep([[0, 0.012, 0.02, 0.011], [0, 0.014, 0.06, 0.015], [0, 0.012, 0.092, 0.016], [0, -0.006, 0.106, 0.016], [0, -0.024, 0.108, 0.014], [0, -0.034, 0.104, 0.008]], tongueM, { side: 1.0, up: 0.32, n: 26, radial: 20 })
  jaw.add(tongue)
  const groove = sweep([[0, 0.0142, 0.05, 0.0016], [0, 0.0132, 0.09, 0.0018], [0, -0.006, 0.109, 0.0018], [0, -0.024, 0.111, 0.0014]], std('#c84a74', 0.5), { n: 16, radial: 6 }); jaw.add(groove)
  const eyes = [-1, 1].map((sx) => {
    const e = new THREE.Group(); e.position.set(sx * 0.036, 0.018, 0.07); head.add(e)
    ball(e, 0.016, std(look.eye, 0.15), 0, 0, 0, 1, 1, 0.7, 20)
    ball(e, 0.008, std('#07050a', 0.1), 0, 0, 0.007, 1, 1, 0.6, 12)
    ball(e, 0.0045, glow('#ffffff'), 0.005, 0.005, 0.011, 1, 1, 1, 8)
    return e
  })
  for (const sx of [-1, 1]) fm.push(ball(head, 0.012, fur, sx * 0.034, 0.037, 0.066, 1.4, 0.45, 0.7, 16))
  // floppy ears: thin, rounded leaves that hang from the top of the head
  const earM = vmat(0.8)
  const earC = C(look.ear ?? new THREE.Color(c).multiplyScalar(0.62).getStyle())
  const ears = [-1, 1].map((sx) => {
    const ep = new THREE.Group(); ep.position.set(sx * 0.07, 0.055, -0.01); ep.rotation.z = sx * 0.3; head.add(ep)
    const e = sweep([[0, 0.006, 0, 0.018], [sx * 0.016, -0.018, 0.004, 0.036], [sx * 0.022, -0.055, 0.006, 0.04], [sx * 0.02, -0.092, 0.002, 0.03], [sx * 0.016, -0.108, 0, 0.01]], earM, { side: 0.3, n: 24, radial: 22, ref: V(0, 0, 1) })
    ep.add(e)
    const cols = new Float32Array(e.geometry.attributes.position.count * 3); for (let i = 0; i < cols.length; i += 3) cols.set([earC.r, earC.g, earC.b], i)
    e.geometry.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    return ep
  })
  const TN = 18
  const tail = liveTube(TN, 16, (i) => 0.024 - (i / (TN - 1)) * 0.016, () => C('#ffffff'), fur)
  dog.add(tail.mesh); fm.push(tail.mesh)
  const tp = Array.from({ length: TN }, () => V())
  const setTail = (wag: number, up: number) => {
    for (let i = 0; i < TN; i++) { const u = i / (TN - 1); tp[i].set(Math.sin(wag) * u * u * 0.12, 0.39 + u * 0.13 * up + u * u * 0.03, -0.235 - u * 0.1 + u * u * 0.04) }
    tail.update(tp)
  }
  setTail(0, 1)
  const B = C(furHex), white = C('#fbf6ec'), saddle = C(furHex).multiplyScalar(0.72), spot = C('#1e1c22')
  paint(dog, fm, (p, n) => {
    if (look.pat === 'spots') { const k = Math.sin(p.x * 61 + p.z * 23) * Math.sin(p.z * 47 - p.y * 37) + Math.sin(p.y * 29 + p.x * 41) * 0.4; return blend(B, spot, (k - 0.55) * 6) }
    let w = 0
    if (look.pat !== 'solid') {
      if (p.z > 0.15 && p.y < 0.47 && p.y > 0.3 && Math.abs(p.x) < 0.07) w = Math.max(w, (n.z + 0.2) * 2)
      if (p.y < 0.1) w = Math.max(w, smooth((0.1 - p.y) / 0.06))
      if (p.z > 0.36 && p.y < 0.55) w = Math.max(w, (0.55 - p.y) * 50)
    }
    if (look.pat === 'husky') {
      if (n.y < -0.2) w = Math.max(w, (-0.2 - n.y) * 4)
      if (p.y < 0.2) w = Math.max(w, (0.2 - p.y) * 12)
      if (p.z > 0.3 && p.y > 0.5 && p.y < 0.6 && n.z > 0.3) w = 1
    }
    let col = B
    if (look.pat === 'chest' && p.y > 0.42 && p.z < 0.15 && p.z > -0.18) col = blend(B, saddle, (n.y - 0.45) * 4)
    return blend(col, white, w)
  })
  // the collar sits round the base of the neck, the tag hangs off the front
  const nk = spineAt(spine, 0.77)
  const tag = collarBand(dog, nk.p, nk.t, radAt(spine, 0.77) * 1.02, 0.78, '#e8457f', 'tag', accent)
  out.anim = (t) => {
    const pet = !!st.on, eat = bowl.anim(t, st.feedUntil || 0, 9000)
    setTail(Math.sin(t / (pet || eat ? 70 : 240)) * (pet || eat ? 1 : 0.5), pet ? 1.2 : 1)
    head.rotation.z = pet ? Math.sin(t / 300) * 0.22 : 0
    head.rotation.y = pet || eat ? 0 : Math.sin(t / 2600) * 0.6
    head.rotation.x = eat ? 0.8 + Math.max(0, Math.sin(t / 120)) * 0.15 : pet ? -0.25 : Math.sin(t / 1900) * 0.08
    dog.position.y = pet ? Math.abs(Math.sin(t / 160)) * 0.035 : 0
    ears.forEach((e, k) => (e.rotation.z = (k ? -1 : 1) * (pet ? 0.32 + Math.sin(t / 120) * 0.16 : 0.18 + Math.sin(t / 1300 + k) * 0.04)))
    // panting: the jaw drops, the tongue rides out with it; mouth shut otherwise
    const pant = pet || Math.sin(t / 5000) > 0.4
    const open = eat ? 0.22 + Math.max(0, Math.sin(t / 140)) * 0.18 : pant ? 0.26 + Math.sin(t / 105) * 0.05 : 0.02
    jaw.rotation.x += (open - jaw.rotation.x) * 0.2
    tongue.visible = pant && !eat; groove.visible = tongue.visible; mouthIn.visible = jaw.rotation.x > 0.08
    tongue.scale.set(1, 1, 1 + (pant ? Math.sin(t / 105) * 0.05 : 0))
    body.scale.y = 1 + (pant ? Math.sin(t / 105) * 0.015 : Math.sin(t / 1100) * 0.01)
    tag.rotation.x = Math.sin(t / (pet ? 100 : 900)) * (pet ? 0.45 : 0.08) + (eat ? 0.6 : 0)
    legs.forEach((lg, k) => (lg.rotation.x = pet ? Math.sin(t / 160 + k * P) * 0.08 : 0))
    eyes.forEach((e) => e.scale.set(1, Math.sin(t / 3100) > 0.97 ? 0.12 : pet ? 0.45 : 1, 1))
  }
}

// ---------------------------------------------------------------- the bird cage and its budgie
function birdCage(g: THREE.Group, x: PetCtx) {
  const { c, accent, st, out } = x
  const metal = std(c, 0.3, { metalness: 0.7 })
  cyl(g, 0.22, 0.25, 0.04, metal, 0, 0.02, 0, 24)
  cyl(g, 0.02, 0.02, 1.05, metal, 0, 0.55, 0, 10)
  const yb = 1.08, R = 0.28, Hc = 0.5
  cyl(g, R + 0.02, R + 0.02, 0.05, std('#2a2234', 0.5), 0, yb, 0, 32)
  for (let i = 0; i < 24; i++) { const a = (i / 24) * P * 2; const bar = cyl(g, 0.004, 0.004, Hc, metal, Math.cos(a) * R, yb + Hc / 2, Math.sin(a) * R, 4); bar.castShadow = false }
  for (const y of [yb + 0.02, yb + Hc * 0.55, yb + Hc]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.007, 6, 40), metal); ring.rotation.x = P / 2; ring.position.y = y; g.add(ring) }
  for (let i = 0; i < 6; i++) { const arc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.005, 6, 28, P), metal); arc.position.y = yb + Hc; arc.rotation.y = (i / 6) * P; g.add(arc) }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 14), metal); hook.position.y = yb + Hc + R + 0.03; g.add(hook)
  const perches = [[-0.12, yb + 0.18], [0.1, yb + 0.3]] as const
  const wood = std('#8b5a2b', 0.85)
  for (const [px, py] of perches) { const pr = cyl(g, 0.01, 0.01, R * 1.6, wood, px, py, 0, 8); pr.rotation.x = P / 2 }
  cyl(g, R - 0.01, R - 0.01, 0.005, std('#e9dcc0', 1), 0, yb + 0.028, 0, 32)
  const swing = new THREE.Group(); swing.position.set(0, yb + Hc + 0.05, -0.08); g.add(swing)
  for (const sz of [-1, 1]) cyl(swing, 0.002, 0.002, 0.24, metal, 0, -0.12, sz * 0.05, 4)
  const sbar = cyl(swing, 0.007, 0.007, 0.11, std('#ff7a1a', 0.6), 0, -0.24, 0, 8); sbar.rotation.x = P / 2
  const mirror = new THREE.Group(); mirror.position.set(-0.2, yb + 0.33, 0.1); mirror.rotation.y = 0.9; g.add(mirror)
  cyl(mirror, 0.04, 0.04, 0.008, std('#ff4fa3', 0.5), 0, 0, 0, 20).rotation.x = P / 2
  cyl(mirror, 0.033, 0.033, 0.01, std('#cfe8ff', 0.12, { metalness: 0.25, emissive: C('#5a7a9a'), emissiveIntensity: 0.4 }), 0, 0, 0.002, 20).rotation.x = P / 2
  const bellB = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8, 0, P * 2, 0, P * 0.6), std('#ffd36e', 0.2, { metalness: 0.9, side: THREE.DoubleSide })); bellB.position.y = -0.06; mirror.add(bellB)
  cyl(g, 0.035, 0.03, 0.05, std('#7fd4ff', 0.2, { transparent: true, opacity: 0.7 }), R - 0.05, yb + 0.25, -0.08, 14)
  const dish = new THREE.Group(); dish.position.set(0.05, yb + 0.03, 0.12); g.add(dish)
  dish.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.03, 20, 1, true), std('#e9e4f5', 0.4, { side: THREE.DoubleSide })))
  cyl(dish, 0.05, 0.05, 0.005, std('#e9e4f5', 0.4), 0, -0.013, 0, 20)
  const seedPile = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 6, 0, P * 2, 0, P / 2), std('#d9b45a', 1, { flatShading: true })); seedPile.scale.y = 0.35; seedPile.position.y = -0.01; dish.add(seedPile)

  // the budgie: a smooth body, a yellow face with throat spots, barred head, layered wings and a long tail
  const bird = new THREE.Group(); g.add(bird)
  const BIRDS: [string | null, string][] = [[null, '#ffe35a'], ['#5fcf3a', '#ffe35a'], ['#4aa8ff', '#f4f6ff'], ['#ffe35a', '#fff2a0'], ['#f4f6ff', '#ffffff'], ['#8a5ae8', '#f4f6ff']]
  const [bodyHex0, faceHex] = BIRDS[x.v ?? 0] || BIRDS[0]
  const bodyHex = bodyHex0 ?? accent
  const plum = vmat(0.65)
  const body = sweep([[0, 0.03, -0.045, 0.01], [0, 0.045, -0.03, 0.026], [0, 0.065, -0.005, 0.034], [0, 0.088, 0.012, 0.033], [0, 0.11, 0.02, 0.026], [0, 0.125, 0.024, 0.022]], plum, { side: 0.92, n: 32, radial: 28 })
  bird.add(body)
  const hd = new THREE.Group(); hd.position.set(0, 0.14, 0.027); bird.add(hd)
  const skull = ball(hd, 0.027, plum, 0, 0, 0, 0.92, 0.98, 1.05, 32)
  const deep = C(bodyHex).multiplyScalar(0.55), bar = (x.v ?? 0) === 3 ? C('#e8c870') : C('#1a1a24')
  paint(bird, [body, skull], (p, n) => {
    if (p.y > 0.12 && n.z > 0.35) return p.y < 0.135 && Math.abs(p.x) > 0.004 && Math.abs(p.x) < 0.016 && Math.sin(p.x * 400) > 0.3 ? bar : C(faceHex)
    if (p.y > 0.118) return blend(C(faceHex), bar, (Math.sin(p.y * 520) - 0.2) * 2)
    if (n.y < -0.3) return C(bodyHex).lerp(C('#ffffff'), 0.25)
    return C(bodyHex)
  })
  ball(hd, 0.007, std('#4a6aff', 0.5), 0, 0.006, 0.027, 1.3, 0.7, 0.8, 8)
  const beak = sweep([[0, 0.002, 0.024, 0.0095], [0, -0.004, 0.033, 0.008], [0, -0.013, 0.036, 0.005], [0, -0.02, 0.031, 0.0015]], std('#e8c88a', 0.4), { side: 0.85, n: 10, radial: 10 })
  hd.add(beak)
  for (const sx of [-1, 1]) {
    ball(hd, 0.0062, std('#0a0a10', 0.15), sx * 0.019, 0.006, 0.014, 1, 1, 1, 10)
    ball(hd, 0.0075, std('#f4f4f4', 0.5), sx * 0.0175, 0.006, 0.013, 0.6, 1, 1, 10)
    ball(hd, 0.0018, glow('#ffffff'), sx * 0.0235, 0.0085, 0.017, 1, 1, 1, 4)
    ball(hd, 0.0055, std('#5a4ad8', 0.5), sx * 0.02, -0.012, 0.012, 0.5, 1, 1, 8)
  }
  // wings: five overlapping feathers each, folded along the body
  const fShape = leafGeo(1, 0.22, 0.02)
  const featherAt = (parent: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, len: number, m: THREE.Material) => {
    const y = dir.clone().normalize(), z = side.clone().addScaledVector(y, -side.dot(y)).normalize(), xx = V().crossVectors(y, z)
    const f = new THREE.Mesh(fShape, m); f.scale.set(len, len, len); f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, y, z)); f.position.copy(at); f.castShadow = true; parent.add(f); return f
  }
  const wingM = [new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.6, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: deep, roughness: 0.6, side: THREE.DoubleSide }), new THREE.MeshStandardMaterial({ color: '#1e1e28', roughness: 0.6, side: THREE.DoubleSide })]
  const wings = [-1, 1].map((sx) => {
    const w = new THREE.Group(); w.position.set(sx * 0.029, 0.108, 0.01); bird.add(w)
    for (let k = 0; k < 5; k++) featherAt(w, V(sx * 0.002 * k, -0.004 * k, -0.006 * k), V(sx * 0.05, -0.55 - k * 0.05, -1), V(sx, 0.1, 0), 0.075 - k * 0.004, wingM[k === 4 ? 2 : k % 2])
    for (let k = 0; k < 3; k++) featherAt(w, V(sx * 0.003, 0.004 - k * 0.012, 0.004), V(0, -0.8, -0.5), V(sx, 0, 0.1), 0.035, wingM[2 - (k % 2) * 2])
    return w
  })
  for (let k = -1; k <= 1; k++) featherAt(bird, V(k * 0.004, 0.034, -0.045), V(k * 0.12, -0.75, -1), V(0, 1, -0.7), 0.1 - Math.abs(k) * 0.015, wingM[k ? 1 : 0])
  // short legs and toes wrapped round the perch (two forward, two back)
  const legM = std('#d9a0a0', 0.6)
  for (const sx of [-1, 1]) {
    const lx = sx * 0.012
    stick(bird, V(lx, 0.035, 0.0), V(lx, 0.006, 0.002), 0.003, 0.0025, legM, 5)
    for (const [dz, dy] of [[0.014, -0.008], [0.01, -0.012], [-0.013, -0.009], [-0.008, -0.013]] as const) stick(bird, V(lx, 0.006, 0.002), V(lx + (dz > 0 ? sx * 0.003 : 0), 0.006 + dy, 0.002 + dz), 0.0022, 0.0015, legM, 4)
  }
  out.anim = (t) => {
    const age = 9000 - ((st.feedUntil || 0) - t), fed = age >= 0 && age < 9000
    seedPile.visible = fed; if (fed) seedPile.scale.set(1 - age / 12000, 0.35 * (1 - age / 10000), 1 - age / 12000)
    swing.rotation.x = Math.sin(t / 900) * 0.25
    mirror.rotation.z = Math.sin(t / 1300) * 0.08
    bird.rotation.x = 0
    const fold = (open: number) => wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * open; w.rotation.y = (i ? -1 : 1) * open * 0.4 })
    if (fed && age > 1500) {
      bird.position.set(dish.position.x - 0.07, yb + 0.012, dish.position.z - 0.02); bird.rotation.y = 0.9
      const peck = Math.max(0, Math.sin(t / 110))
      bird.rotation.x = peck * 0.5; hd.rotation.x = peck * 0.5; hd.rotation.y = 0
      fold(Math.max(0, Math.sin(t / 300)) * 0.15)
      return
    }
    if (!fed && (t % 26000) > 19000) {
      const a = swing.rotation.x
      bird.position.set(0, swing.position.y - Math.cos(a) * 0.24 + 0.006, swing.position.z + Math.sin(a) * 0.24); bird.rotation.y = 0.2
      hd.rotation.x = Math.sin(t / 700) * 0.2; hd.rotation.y = Math.sin(t / 1100) * 0.6
      fold(Math.sin(t / 2400) > 0.9 ? Math.abs(Math.sin(t / 40)) * 1.1 : 0)
      return
    }
    const cyc = t / (fed ? 1200 : 4000), k = Math.floor(cyc) % 2, u = cyc % 1
    const [x0, y0] = perches[k], [x1, y1] = perches[1 - k]
    const hop = u > 0.85 ? (u - 0.85) / 0.15 : 0
    bird.position.set(x0 + (x1 - x0) * hop, y0 + 0.006 + (y1 - y0) * hop + Math.sin(hop * P) * 0.08, 0)
    bird.rotation.y = (k ? -1 : 1) * 0.5 + Math.sin(t / 1700) * 0.4
    hd.rotation.x = Math.max(0, Math.sin(t / (fed ? 120 : 600))) * 0.3
    hd.rotation.y = Math.sin(t / 900) * 0.5
    hd.rotation.z = Math.sin(t / 2300) > 0.7 ? 0.35 : 0
    fold(hop > 0 || fed ? Math.abs(Math.sin(t / 40)) * 1.2 : 0)
  }
}

/** builds a pet into g. Returns false for types that aren't pets. */
export function buildPet(type: string, g: THREE.Group, x: PetCtx): boolean {
  switch (type) {
    case 'fish_tank': aquarium(g, x, false); return true
    case 'reef_tank': aquarium(g, x, true); return true
    case 'fish_bowl': fishBowl(g, x); return true
    case 'snake_tank': snakeTank(g, x); return true
    case 'chameleon_tank': chameleonTank(g, x); return true
    case 'bird_cage': birdCage(g, x); return true
    case 'robo_cat': catBed(g, x); return true
    case 'robo_dog': dogPet(g, x); return true
  }
  return false
}
