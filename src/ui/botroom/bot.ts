// The bot itself: a little robot with real joints (shoulders, elbows, hips, knees, neck, spine) so it can walk,
// hop up onto seats, reach for things and hold stuff. Poses are plain numbers that get blended every frame.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export const HIP = 0.42 // how high the hips are when standing
export const JKEYS = ['sLx', 'sLz', 'sRx', 'sRz', 'eL', 'eR', 'wR', 'hLx', 'hRx', 'hLz', 'hRz', 'kL', 'kR', 'nx', 'ny', 'nz', 'spx', 'spz', 'bob'] as const
export type JK = (typeof JKEYS)[number]
export type J = Record<JK, number>
// s = shoulder (x: forward/back, z: out to the side), e = elbow, w = right wrist, h = hip, k = knee, n = neck, sp = spine, bob = hips up/down
export const STAND: J = { sLx: 0.05, sLz: -0.1, sRx: 0.05, sRz: 0.1, eL: -0.25, eR: -0.25, wR: 0, hLx: 0, hRx: 0, hLz: -0.03, hRz: 0.03, kL: 0.05, kR: 0.05, nx: 0, ny: 0, nz: 0, spx: 0, spz: 0, bob: 0 }
export const SIT: J = { ...STAND, hLx: -1.5, hRx: -1.5, hLz: -0.1, hRz: 0.1, kL: 1.5, kR: 1.5, sLx: -0.35, sRx: -0.35, sLz: 0.05, sRz: -0.05, eL: -0.75, eR: -0.75 }
export const LIE: J = { ...STAND, sLz: -0.25, sRz: 0.25, eL: -0.15, eR: -0.15, kL: 0, kR: 0 }
export const TUCK: J = { ...STAND, hLx: -1.0, hRx: -1.0, kL: 1.4, kR: 1.4, sLx: -0.8, sRx: -0.8, sLz: -0.5, sRz: 0.5, eL: -0.6, eR: -0.6, spx: 0.15 }
export const CROUCH: J = { ...STAND, hLx: -0.55, hRx: -0.55, kL: 1.0, kR: 1.0, bob: -0.1, sLx: 0.4, sRx: 0.4, spx: 0.2 }
export const mix = (a: J, b: J, u: number): J => { const o = { ...a }; for (const k of JKEYS) o[k] = a[k] + (b[k] - a[k]) * u; return o }

export type Prop = 'mug' | 'remote' | 'guitar' | 'book' | 'can' | 'food' | 'snack' | 'pad' | 'mouse' | 'seeds' | 'catfood' | 'dogfood'
export type Mood = 'look' | 'blink' | 'happy' | 'sleep' | 'love' | 'tired' | 'talk' | 'wow' | 'sad' | 'grumpy'
export type Rig = {
  root: THREE.Group; hips: THREE.Group; torso: THREE.Group; head: THREE.Group
  sL: THREE.Group; sR: THREE.Group; eL: THREE.Group; eR: THREE.Group; handR: THREE.Group
  hL: THREE.Group; hR: THREE.Group; kL: THREE.Group; kR: THREE.Group
  face: THREE.MeshBasicMaterial; heart: THREE.MeshBasicMaterial; tip: THREE.MeshBasicMaterial
  props: Record<Prop, THREE.Object3D>; upright: Prop[]
}

const std = (color: string, rough = 0.5, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra })
const shade = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString()
function rb(p: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.04) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m)
  mesh.position.set(x, y, z); mesh.castShadow = true; p.add(mesh); return mesh
}
function ball(p: THREE.Object3D, r: number, m: THREE.Material, x: number, y: number, z: number) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); s.position.set(x, y, z); s.castShadow = true; p.add(s); return s }
const grp = (p: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g }

/** the looks your bot can have (5 in v0.29, 11 in v0.30) */
export const BOT_STYLES = [
  { id: 'classic', name: 'Classic', about: 'The OG: screen face, round ears, antenna' },
  { id: 'bubble', name: 'Bubble', about: 'Round and squishy with a glass dome' },
  { id: 'blocky', name: 'Blocky', about: 'Sharp corners, bolts and two antennas' },
  { id: 'kitty', name: 'Kitty', about: 'Cat ears and a swishy tail' },
  { id: 'astro', name: 'Astro', about: 'Space helmet, jetpack and a fin' },
  { id: 'pup', name: 'Pup', about: 'Floppy ears, a snoot and a waggy tail' },
  { id: 'retro', name: 'Retro', about: 'Old-school TV head with knobs and bunny ears' },
  { id: 'drone', name: 'Drone', about: 'A spinning rotor on top and side lights' },
  { id: 'bear', name: 'Bear', about: 'Round ears and a big comfy belly' },
  { id: 'knight', name: 'Knight', about: 'Armored helmet with a plume' },
  { id: 'alien', name: 'Alien', about: 'Big egg head and wobbly eye stalks' },
] as const
export type BotStyle = (typeof BOT_STYLES)[number]['id']
/** colors to pick from (or pick your own) */
export const BOT_COLORS = ['#b026ff', '#3a6ee8', '#2fd1c5', '#22c55e', '#ffd36e', '#ff7a1a', '#ff3b3b', '#ff4fa3', '#f3f0ff', '#8b8a9b', '#2a2438', '#8b5a2b']

export function buildBot(color: string, accent: string, style: string = 'classic'): Rig {
  const st = (BOT_STYLES.some((x) => x.id === style) ? style : 'classic') as BotStyle
  const root = new THREE.Group(); root.rotation.order = 'YXZ'
  const body = std(color, 0.35, { metalness: 0.25 })
  const light = std(shade(color, 1.35), 0.4, { metalness: 0.15 })
  const dark = std('#1d1726', 0.45)
  const acc = std(accent, 0.35, { metalness: 0.3 })
  const glow = (c: string) => new THREE.MeshBasicMaterial({ color: c })

  const hips = grp(root, 0, HIP, 0)
  rb(hips, 0.44, 0.15, 0.3, dark, 0, 0.02, 0, 0.06)
  // legs: hip -> thigh -> knee -> shin -> foot
  const leg = (sx: number) => {
    const h = grp(hips, sx * 0.12, 0, 0)
    rb(h, 0.13, 0.22, 0.14, body, 0, -0.1, 0, 0.05)
    const k = grp(h, 0, -0.21, 0)
    ball(k, 0.06, dark, 0, 0, 0)
    rb(k, 0.12, 0.15, 0.13, light, 0, -0.08, 0, 0.05)
    rb(k, 0.15, 0.08, 0.25, dark, 0, -0.17, 0.04, 0.035)
    rb(k, 0.155, 0.02, 0.255, acc, 0, -0.205, 0.04, 0.008)
    return { h, k }
  }
  const L = leg(-1), R = leg(1)

  // torso (bends at the spine), with a glowing heart light, belly plate, belt and a little battery pack
  const torso = grp(hips, 0, 0.06, 0)
  if (st === 'bubble') { const tb = ball(torso, 0.3, body, 0, 0.27, 0); tb.scale.set(1, 0.9, 0.72) }
  else rb(torso, 0.56, 0.5, 0.38, body, 0, 0.27, 0, st === 'blocky' ? 0.03 : 0.14)
  rb(torso, 0.34, 0.28, 0.04, light, 0, 0.22, 0.18, 0.06)
  const heart = glow(accent)
  const hm = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), heart); hm.position.set(0, 0.33, 0.203); torso.add(hm)
  rb(torso, 0.58, 0.05, 0.4, acc, 0, 0.05, 0, 0.02)
  if (st === 'astro') {
    // jetpack: two tanks and little flames
    for (const sx of [-1, 1]) { const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.34, 14), std('#d9d6e3', 0.3, { metalness: 0.5 })); tank.position.set(sx * 0.1, 0.3, -0.26); tank.castShadow = true; torso.add(tank)
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 10), glow('#ffb347')); fl.rotation.x = Math.PI; fl.position.set(sx * 0.1, 0.07, -0.26); torso.add(fl) }
  } else rb(torso, 0.3, 0.28, 0.1, dark, 0, 0.3, -0.22, 0.04)
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.025), glow(accent)); strip.position.set(0, 0.36, -0.271); strip.rotation.y = Math.PI; torso.add(strip)

  // head on a neck: screen face, ears that glow, a ridge on top and an antenna
  const head = grp(torso, 0, 0.53, 0)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), dark); neck.position.y = 0.03; head.add(neck)
  const face = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true })
  const tip = glow(accent)
  const screenM = std('#07050c', 0.15, { metalness: 0.4 })
  const ears = (r = 0.1) => { for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.07, 20), acc); ear.rotation.z = Math.PI / 2; ear.position.set(sx * 0.36, 0.29, 0); ear.castShadow = true; head.add(ear)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.6, 0.012, 8, 24), glow(accent)); ring.rotation.y = Math.PI / 2; ring.position.set(sx * 0.4, 0.29, 0); head.add(ring) } }
  const antenna = (x: number, rz: number) => { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.18, 8), dark); a.position.set(x, 0.62, -0.05); a.rotation.z = rz; head.add(a); ball(head, 0.045, tip, x + Math.sin(-rz) * 0.09, 0.71, -0.05) }
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.33), face); fm.position.set(0, 0.29, 0.263); head.add(fm)
  if (st === 'bubble') {
    const hb = ball(head, 0.36, body, 0, 0.3, 0); hb.scale.set(1, 0.82, 0.74)
    const scr = new THREE.Mesh(new THREE.CircleGeometry(0.21, 28), screenM); scr.scale.set(1.25, 0.85, 1); scr.position.set(0, 0.29, 0.262); head.add(scr)
    fm.position.z = 0.268; fm.scale.set(0.9, 0.9, 1)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.45, roughness: 0.05 })); dome.position.set(0, 0.52, 0); head.add(dome)
    ball(head, 0.06, tip, 0, 0.57, 0)
    for (const sx of [-1, 1]) ball(head, 0.07, acc, sx * 0.36, 0.29, 0)
  } else if (st === 'blocky') {
    rb(head, 0.7, 0.52, 0.5, body, 0, 0.3, 0, 0.025)
    rb(head, 0.58, 0.38, 0.04, screenM, 0, 0.29, 0.24, 0.015)
    for (const sx of [-1, 1]) { rb(head, 0.08, 0.16, 0.16, acc, sx * 0.38, 0.29, 0, 0.01); const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 6), std('#d9d6e3', 0.3, { metalness: 0.6 })); bolt.rotation.z = Math.PI / 2; bolt.position.set(sx * 0.44, 0.29, 0); head.add(bolt) }
    antenna(-0.18, 0.2); antenna(0.18, -0.2)
  } else if (st === 'astro') {
    rb(head, 0.68, 0.5, 0.5, body, 0, 0.3, 0, 0.17)
    rb(head, 0.56, 0.37, 0.04, screenM, 0, 0.29, 0.24, 0.1)
    // helmet ring and a fin on top
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 10, 32), std('#d9d6e3', 0.3, { metalness: 0.5 })); ring.position.set(0, 0.29, 0.2); ring.scale.set(1, 0.78, 1); head.add(ring)
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2.2), new THREE.MeshStandardMaterial({ color: '#bfe9ff', transparent: true, opacity: 0.18, roughness: 0.05 })); visor.rotation.x = Math.PI / 2; visor.position.set(0, 0.29, 0.05); visor.scale.set(1, 1, 0.55); head.add(visor)
    rb(head, 0.05, 0.16, 0.3, acc, 0, 0.6, -0.04, 0.02)
    ball(head, 0.035, tip, 0, 0.69, 0.09)
    ears(0.08)
  } else if (st === 'pup') {
    rb(head, 0.66, 0.5, 0.5, body, 0, 0.3, 0, 0.2)
    rb(head, 0.54, 0.36, 0.04, screenM, 0, 0.3, 0.24, 0.12)
    // floppy ears hang down the sides, a little snoot under the screen
    for (const sx of [-1, 1]) { const ear = rb(head, 0.1, 0.3, 0.2, acc, sx * 0.37, 0.28, -0.02, 0.05); ear.rotation.z = sx * 0.25 }
    ball(head, 0.06, dark, 0, 0.1, 0.27)
    ball(head, 0.045, tip, 0, 0.58, 0.02)
  } else if (st === 'retro') {
    rb(head, 0.78, 0.52, 0.48, body, 0, 0.3, 0, 0.06)
    rb(head, 0.52, 0.38, 0.04, screenM, -0.06, 0.29, 0.23, 0.06)
    fm.position.x = -0.06; fm.scale.set(0.95, 1, 1)
    // knobs on the side panel, bunny-ear antennas
    for (const dy of [0.08, -0.06]) { const kb = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 12), acc); kb.rotation.x = Math.PI / 2; kb.position.set(0.3, 0.3 + dy, 0.25); head.add(kb) }
    for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.36, 6), std('#d9d6e3', 0.3, { metalness: 0.6 })); a.position.set(sx * 0.1, 0.7, -0.02); a.rotation.z = sx * -0.5; head.add(a); ball(head, 0.03, tip, sx * 0.19, 0.86, -0.02) }
    rb(head, 0.3, 0.04, 0.2, dark, 0, 0.57, -0.02, 0.02)
  } else if (st === 'drone') {
    rb(head, 0.64, 0.46, 0.5, body, 0, 0.3, 0, 0.22)
    rb(head, 0.54, 0.34, 0.04, screenM, 0, 0.3, 0.24, 0.12)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), dark); mast.position.y = 0.6; head.add(mast)
    const rotor = new THREE.Group(); rotor.position.y = 0.68; head.add(rotor)
    for (const a of [0, Math.PI / 2]) { const bl = rb(rotor, 0.7, 0.02, 0.07, acc, 0, 0, 0, 0.01); bl.rotation.y = a }
    ball(rotor, 0.04, tip, 0, 0.02, 0)
    rotor.children[0].onBeforeRender = () => { rotor.rotation.y += 0.35 }
    for (const sx of [-1, 1]) ball(head, 0.05, glow(sx < 0 ? '#ff3b3b' : '#22c55e'), sx * 0.34, 0.3, 0)
  } else if (st === 'bear') {
    rb(head, 0.68, 0.52, 0.5, body, 0, 0.3, 0, 0.22)
    rb(head, 0.52, 0.34, 0.04, screenM, 0, 0.32, 0.24, 0.12)
    for (const sx of [-1, 1]) { ball(head, 0.12, body, sx * 0.26, 0.58, -0.02); const inr = new THREE.Mesh(new THREE.CircleGeometry(0.06, 16), acc); inr.position.set(sx * 0.26, 0.6, 0.09); head.add(inr) }
    rb(head, 0.2, 0.08, 0.06, light, 0, 0.1, 0.25, 0.03)
    ball(head, 0.03, dark, 0, 0.12, 0.29)
  } else if (st === 'knight') {
    const metal = std('#c9c6d6', 0.25, { metalness: 0.75 })
    rb(head, 0.68, 0.56, 0.52, metal, 0, 0.31, 0, 0.14)
    rb(head, 0.54, 0.34, 0.04, screenM, 0, 0.29, 0.25, 0.08)
    // a ridge down the middle and a plume in your color
    rb(head, 0.06, 0.1, 0.56, metal, 0, 0.6, 0, 0.03)
    for (let i = 0; i < 5; i++) ball(head, 0.07 - i * 0.006, body, 0, 0.68 + Math.sin(i * 0.5) * 0.04, 0.12 - i * 0.09)
    for (const sx of [-1, 1]) rb(head, 0.06, 0.4, 0.3, metal, sx * 0.36, 0.25, 0.06, 0.03)
    for (const sx of [-1, 1]) { const pd = rb(torso, 0.22, 0.08, 0.3, metal, sx * 0.34, 0.5, 0, 0.04); pd.rotation.z = sx * -0.35 }
  } else if (st === 'alien') {
    const eg = ball(head, 0.38, body, 0, 0.36, 0); eg.scale.set(0.95, 1.15, 0.78)
    const scr = new THREE.Mesh(new THREE.CircleGeometry(0.22, 28), screenM); scr.scale.set(1.25, 0.85, 1); scr.position.set(0, 0.29, 0.285); head.add(scr)
    fm.position.z = 0.29; fm.scale.set(0.9, 0.9, 1)
    for (const sx of [-1, 1]) { const st2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.3, 8), body); st2.position.set(sx * 0.15, 0.82, 0); st2.rotation.z = sx * -0.35; head.add(st2)
      const eb = ball(head, 0.06, tip, sx * 0.21, 0.97, 0); eb.onBeforeRender = () => { eb.position.y = 0.97 + Math.sin(performance.now() / 300 + sx) * 0.02 } }
  } else {
    rb(head, 0.68, 0.5, 0.5, body, 0, 0.3, 0, 0.17)
    rb(head, 0.56, 0.37, 0.04, screenM, 0, 0.29, 0.24, 0.1)
    if (st === 'kitty') {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 4), body); ear.position.set(sx * 0.22, 0.62, 0); ear.rotation.set(0, Math.PI / 4, sx * -0.3); ear.castShadow = true; head.add(ear)
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), glow(accent)); inner.position.set(sx * 0.22, 0.6, 0.035); inner.rotation.set(0, Math.PI / 4, sx * -0.3); head.add(inner)
      }
      // whiskers glow on the face screen edges
      for (const sx of [-1, 1]) for (const dy of [-0.03, 0.03]) { const wk = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.01), glow(accent)); wk.position.set(sx * 0.33, 0.24 + dy, 0.26); wk.rotation.z = sx * dy * 3; head.add(wk) }
    } else {
      ears()
      rb(head, 0.12, 0.05, 0.36, acc, 0, 0.56, -0.02, 0.02)
      antenna(0.14, -0.25)
    }
  }
  if (st === 'pup') {
    // a stubby tail that wags
    const tail = grp(hips, 0, 0.08, -0.16)
    const tm = rb(tail, 0.07, 0.2, 0.07, acc, 0, 0.08, -0.04, 0.03); tm.rotation.x = -0.7
    tm.onBeforeRender = () => { tail.rotation.z = Math.sin(performance.now() / 90) * 0.5 }
  }
  if (st === 'bear') { const bl = ball(torso, 0.2, light, 0, 0.2, 0.12); bl.scale.set(1, 0.9, 0.5) }
  if (st === 'kitty') {
    // a curvy tail off the hips
    const tail = grp(hips, 0, 0.02, -0.16)
    const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.05, -0.18), new THREE.Vector3(0.05, 0.25, -0.28), new THREE.Vector3(0.02, 0.42, -0.22)]
    const tm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035, 8), body); tm.castShadow = true; tail.add(tm)
    ball(tail, 0.05, acc, 0.02, 0.42, -0.22)
  }

  // arms: shoulder ball -> upper arm -> elbow -> forearm -> round hand
  const arm = (sx: number) => {
    const s = grp(torso, sx * 0.34, 0.43, 0)
    ball(s, 0.08, acc, 0, 0, 0)
    rb(s, 0.11, 0.19, 0.12, body, 0, -0.1, 0, 0.05)
    const e = grp(s, 0, -0.2, 0)
    ball(e, 0.055, dark, 0, 0, 0)
    rb(e, 0.1, 0.16, 0.11, light, 0, -0.085, 0, 0.045)
    const hand = grp(e, 0, -0.2, 0)
    ball(hand, 0.07, std('#f1eef8', 0.4), 0, 0.03, 0)
    return { s, e, hand }
  }
  const AL = arm(-1), AR = arm(1)

  // things it can hold
  const props = {} as Record<Prop, THREE.Object3D>
  const mug = grp(AR.hand, 0, -0.02, 0.05)
  const mm = std('#f3f0ff', 0.35)
  mug.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.12, 14), mm), { castShadow: true }))
  const hd = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 6, 12), mm); hd.position.x = 0.065; mug.add(hd)
  const cof = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), std('#3b2212', 0.3)); cof.rotation.x = -Math.PI / 2; cof.position.y = 0.055; mug.add(cof)
  props.mug = mug
  const remote = grp(AR.hand, 0, -0.04, 0.03)
  rb(remote, 0.05, 0.17, 0.03, dark, 0, -0.03, 0, 0.012)
  const btn = new THREE.Mesh(new THREE.CircleGeometry(0.012, 10), glow('#ff3b3b')); btn.position.set(0, -0.08, 0.016); remote.add(btn)
  props.remote = remote
  const can = grp(AR.hand, 0, -0.02, 0.06)
  can.add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.15, 14), std('#2fd1c5', 0.4)))
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.2, 8), std('#2fd1c5', 0.4)); spout.position.set(0, 0.03, 0.12); spout.rotation.x = 1.0; can.add(spout)
  props.can = can
  const food = grp(AR.hand, 0, -0.02, 0.04)
  food.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 12), std('#ffd36e', 0.5)))
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 12), std('#ff4fa3', 0.5)); cap.position.y = 0.07; food.add(cap)
  props.food = food
  // pet food: a feeder mouse for the snake (held by the tail), a bag of bird seed, a can of cat food, a bag of dog kibble
  const mouse = grp(AR.hand, 0, -0.07, 0.04)
  const fur = std('#b9b4c4', 0.8)
  const mb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), fur); mb.scale.set(0.8, 1.4, 0.8); mb.position.y = -0.05; mouse.add(mb)
  const mh = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 8), fur); mh.rotation.x = Math.PI; mh.position.y = -0.11; mouse.add(mh)
  for (const sx of [-1, 1]) { const ea = new THREE.Mesh(new THREE.CircleGeometry(0.013, 10), std('#ffb3c8', 0.6, { side: THREE.DoubleSide })); ea.position.set(sx * 0.018, -0.085, 0.012); mouse.add(ea) }
  const mt = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 4), std('#ffb3c8', 0.6)); mt.position.y = 0.0; mouse.add(mt)
  props.mouse = mouse
  const seeds = grp(AR.hand, 0, -0.03, 0.05)
  rb(seeds, 0.1, 0.15, 0.06, std('#d9b45a', 0.9), 0, 0, 0, 0.015)
  const sl = new THREE.Mesh(new THREE.CircleGeometry(0.025, 12), std('#3fae4a', 0.6)); sl.position.set(0, 0.01, 0.031); seeds.add(sl)
  props.seeds = seeds
  const catfood = grp(AR.hand, 0, -0.02, 0.05)
  catfood.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 16), std('#c9c6d6', 0.3, { metalness: 0.6 })))
  const lab = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.051, 0.03, 16, 1, true), std('#ff7a1a', 0.6)); catfood.add(lab)
  props.catfood = catfood
  const dogfood = grp(AR.hand, 0, -0.04, 0.05)
  rb(dogfood, 0.13, 0.18, 0.07, std('#3a6ee8', 0.8), 0, 0, 0, 0.02)
  const bone = rb(dogfood, 0.07, 0.025, 0.01, std('#f3f0ff', 0.6), 0, 0.01, 0.036, 0.01); bone.castShadow = false
  props.dogfood = dogfood
  const snack = grp(AR.hand, 0, -0.05, 0.04)
  rb(snack, 0.12, 0.16, 0.04, std('#ff7a1a', 0.6), 0, 0, 0, 0.02)
  props.snack = snack
  const guitar = grp(torso, 0.02, 0.2, 0.27); guitar.rotation.set(0, 0, 1.0)
  const gw = std('#d9542b', 0.35)
  const gb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), gw); gb.scale.set(1, 1, 0.35); guitar.add(gb)
  const gb2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), gw); gb2.scale.set(1, 1, 0.35); gb2.position.y = 0.22; guitar.add(gb2)
  rb(guitar, 0.05, 0.55, 0.03, std('#3b2212', 0.5), 0, 0.55, 0.02, 0.01)
  props.guitar = guitar
  const book = grp(torso, 0, 0.32, 0.34); book.rotation.x = -0.6
  for (const sx of [-1, 1]) { const pg = rb(book, 0.2, 0.26, 0.02, std(sx < 0 ? accent : '#3a6ee8', 0.7), sx * 0.1, 0, 0, 0.01); pg.rotation.y = sx * -0.3 }
  props.book = book
  // a game controller, held in both hands in front of it
  const pad = grp(torso, 0, 0.05, 0.36); pad.rotation.x = -0.5
  const pm = padModel(accent); pm.scale.setScalar(1.05); pad.add(pm)
  props.pad = pad
  for (const p of Object.values(props)) p.visible = false

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).castShadow) (o as THREE.Mesh).castShadow = !((o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) })
  return { root, hips, torso, head, sL: AL.s, sR: AR.s, eL: AL.e, eR: AR.e, handR: AR.hand, hL: L.h, hR: R.h, kL: L.k, kR: R.k, face, heart, tip, props, upright: ['mug', 'can', 'food'] }
}

/** the ZeeT Station controller: two-tone, curved grips, a touch pad with a light bar, two sticks, a d-pad and 4 buttons.
 *  Lies flat, about 0.27 wide; the bot holds the same model. */
export function padModel(accent: string) {
  const g = new THREE.Group()
  const white = std('#f3f0ff', 0.35), black = std('#15121b', 0.45), grey = std('#2c2834', 0.3)
  const mk = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o }
  // black middle, white wings that sweep back into round grips
  mk(new RoundedBoxGeometry(0.13, 0.035, 0.085, 2, 0.015), black, 0, 0.0, 0.005)
  for (const sx of [-1, 1]) {
    const w = mk(new RoundedBoxGeometry(0.1, 0.04, 0.1, 2, 0.018), white, sx * 0.075, 0.002, -0.005); w.rotation.y = sx * -0.18
    const grip = mk(new THREE.CapsuleGeometry(0.026, 0.035, 4, 10), white, sx * 0.098, -0.008, 0.05); grip.rotation.set(Math.PI / 2 + 0.45, 0, sx * 0.4)
    mk(new RoundedBoxGeometry(0.05, 0.012, 0.02, 2, 0.005), black, sx * 0.085, 0.012, -0.055) // shoulder buttons
  }
  // touch pad with the light bar around it
  mk(new RoundedBoxGeometry(0.075, 0.008, 0.04, 2, 0.003), grey, 0, 0.02, -0.018)
  const bar = new THREE.MeshBasicMaterial({ color: accent })
  for (const sx of [-1, 1]) { const lb = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.04), bar); lb.position.set(sx * 0.04, 0.022, -0.018); g.add(lb) }
  // sticks
  for (const sx of [-1, 1]) { mk(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 8), black, sx * 0.03, 0.025, 0.025); mk(new THREE.CylinderGeometry(0.016, 0.014, 0.008, 14), black, sx * 0.03, 0.037, 0.025) }
  // d-pad and the 4 face buttons (plain shapes in light grey)
  const lt = std('#c9c6d6', 0.3)
  mk(new THREE.BoxGeometry(0.03, 0.006, 0.009), lt, -0.075, 0.025, -0.01); mk(new THREE.BoxGeometry(0.009, 0.006, 0.03), lt, -0.075, 0.025, -0.01)
  for (const [dx, dz] of [[0, -0.013], [0.013, 0], [0, 0.013], [-0.013, 0]]) mk(new THREE.CylinderGeometry(0.0065, 0.0065, 0.008, 10), lt, 0.075 + dx, 0.025, -0.01 + dz)
  return g
}

export function setJ(r: Rig, j: J) {
  r.sL.rotation.set(j.sLx, 0, j.sLz); r.sR.rotation.set(j.sRx, 0, j.sRz)
  r.eL.rotation.x = j.eL; r.eR.rotation.x = j.eR; r.handR.rotation.x = j.wR
  r.hL.rotation.set(j.hLx, 0, j.hLz); r.hR.rotation.set(j.hRx, 0, j.hRz)
  r.kL.rotation.x = j.kL; r.kR.rotation.x = j.kR
  r.head.rotation.set(j.nx, j.ny, j.nz); r.torso.rotation.set(j.spx, 0, j.spz)
  r.hips.position.y = HIP + j.bob
}

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Euler()
/** keep a cup level in the hand however the arm is turned (tilt = extra pour/sip angle) */
export function keepLevel(r: Rig, p: Prop, tilt = 0) {
  const o = r.props[p]
  o.quaternion.identity()
  o.parent!.getWorldQuaternion(q1)
  up.set(tilt, r.root.rotation.y, 0, 'YXZ'); q2.setFromEuler(up)
  o.quaternion.copy(q1.invert().multiply(q2))
}

/** the face on its screen. Old still pictures, still used where nothing animates (kept for callers that want one). */
export function faceTex(mood: Mood, color: string) {
  const f = new LiveFace(color); for (let k = 0; k < 40; k++) f.update(k * 50, 0.05, mood); return f.tex
}

type FaceP = { open: number; w: number; h: number; r: number; slant: number; smile: number; heart: number; mw: number; mo: number; mc: number; ma: number; sq: number }
const FACE_T: Record<Mood, Partial<FaceP>> = {
  look: {}, blink: {}, talk: {},
  happy: { smile: 1, mc: 0.8, ma: 1, mw: 1 },
  love: { heart: 1, mc: 0.7, ma: 1, mw: 0.8 },
  wow: { w: 1.08, h: 1.12, r: 1, mo: 0.75, mc: 0, ma: 1, mw: 0.45 },
  sad: { slant: -1, h: 0.82, mc: -0.7, ma: 1, mw: 0.7 },
  grumpy: { slant: 1, h: 0.7, mc: -0.25, ma: 1, mw: 0.85 },
  tired: { open: 0.48, mc: 0, ma: 0.6, mw: 0.5 },
  sleep: { open: 0, mc: 0.1, ma: 0.5, mw: 0.35 },
}
const FACE_BASE: FaceP = { open: 1, w: 1, h: 1, r: 0.42, slant: 0, smile: 0, heart: 0, mw: 0.7, mo: 0, mc: 0.15, ma: 0, sq: 0 }
/** a living face: the eyes, the lids, where it looks and the mouth all move on their own, and blend smoothly between moods */
export class LiveFace {
  tex: THREE.CanvasTexture
  private cv: HTMLCanvasElement
  private x: CanvasRenderingContext2D
  private p: FaceP = { ...FACE_BASE }
  private gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 0 }
  private blinkAt = 1500; private blink = 0; private twice = false
  private quirk = { v: 0, t: 0, next: 4000 }
  private last = -1
  constructor(private color: string) {
    this.cv = document.createElement('canvas'); this.cv.width = 384; this.cv.height = 240
    this.x = this.cv.getContext('2d')!
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4
  }
  /** t = ms clock, dt = seconds since last call, talking = the mouth moves with speech, look = where to look (-1..1) */
  update(t: number, dt: number, mood: Mood, talking: boolean | number = false, look?: { x: number; y: number }) {
    dt = Math.max(0, Math.min(0.1, dt || 0)) // a backwards or huge step would throw the easing off
    const rnd = (a: number, b: number) => a + Math.random() * (b - a)
    // a number is a live voice level (0..1) from the mic: the mouth follows the real voice
    const voice = typeof talking === 'number' ? talking : -1
    talking = voice >= 0 ? voice > 0.04 : talking
    if (mood === 'talk') { talking = true; mood = 'look' }
    if (mood === 'blink') { if (this.blink <= 0) this.blinkAt = t; mood = 'look' }
    const tgt: FaceP = { ...FACE_BASE, ...FACE_T[mood] }
    // eyes and mouth ease at their own speeds, so they don't move as one block
    const ke = 1 - Math.exp(-dt * 9), km = 1 - Math.exp(-dt * 14), p = this.p
    for (const k of ['open', 'w', 'h', 'r', 'slant', 'smile', 'heart'] as const) p[k] += (tgt[k] - p[k]) * ke
    for (const k of ['mw', 'mc', 'ma'] as const) p[k] += (tgt[k] - p[k]) * km
    // speech: syllables of different sizes, with tiny pauses
    let mo = tgt.mo
    if (voice >= 0 && mood !== 'sleep') {
      if (voice > 0.04) {
        mo = 0.1 + Math.min(1, voice * 1.4) * 0.8
        p.ma += (1 - p.ma) * km
        p.mw += (0.5 + Math.min(1, voice) * 0.3 - p.mw) * km
      }
    } else if (talking && mood !== 'sleep') {
      const syl = Math.abs(Math.sin(t / 95) * 0.6 + Math.sin(t / 53 + 1.3) * 0.35 + Math.sin(t / 211) * 0.25)
      mo = Math.sin(t / 777) > 0.85 ? 0.05 : 0.15 + syl * 0.7
      p.ma += (1 - p.ma) * km
      p.mw += (0.55 + syl * 0.25 - p.mw) * km
    }
    p.mo += (mo - p.mo) * (1 - Math.exp(-dt * 22))
    // blinks: every few seconds, now and then a double blink
    if (t >= this.blinkAt && this.blink <= 0) { this.blink = 1; this.twice = !this.twice && Math.random() < 0.18 }
    let lid = 1
    if (this.blink > 0) {
      this.blink -= dt / 0.16; const u = 1 - Math.max(0, this.blink); lid = Math.abs(u * 2 - 1)
      if (this.blink <= 0) this.blinkAt = t + (this.twice ? 140 : rnd(2200, 5600))
    }
    // where it looks: quick glances, then it holds still for a bit
    const gz = this.gaze
    if (look) { gz.tx = look.x; gz.ty = look.y } else if (t > gz.next) { gz.tx = Math.random() < 0.45 ? 0 : rnd(-1, 1); gz.ty = rnd(-0.6, 0.5); gz.next = t + rnd(talking ? 500 : 900, talking ? 1600 : 3200) }
    const kg = 1 - Math.exp(-dt * 18); gz.x += (gz.tx - gz.x) * kg; gz.y += (gz.ty - gz.y) * kg
    // small quirks: a one-sided smirk or a squint now and then
    const q = this.quirk
    if (t > q.next) { q.t = Math.random() < 0.5 ? rnd(-1, 1) : 0; q.next = t + rnd(3000, 8000) }
    q.v += (q.t - q.v) * (1 - Math.exp(-dt * 4))
    // only redraw ~30 times a second
    if (t - this.last < 33) return
    this.last = t
    this.draw(t, lid, mood === 'sleep')
  }
  private draw(t: number, lid: number, asleep: boolean) {
    const x = this.x, W = 384, p = this.p, color = p.heart > 0.5 ? '#ff8fd0' : this.color
    x.clearRect(0, 0, W, 240)
    const light = '#' + new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.6).getHexString()
    x.shadowColor = color; x.shadowBlur = 22
    const EX = 104, EY = 102 + this.gaze.y * 10, gx = this.gaze.x * 16
    const open = Math.max(0, p.open * lid)
    for (const side of [-1, 1]) {
      const cx = W / 2 + side * EX + gx
      const ew = 62 * p.w * (1 + this.quirk.v * side * 0.04), eh = Math.max(6, 82 * p.h * open)
      x.save()
      if (p.heart > 0.5) {
        const s = 0.9 + Math.sin(t / 160) * 0.06
        x.beginPath(); x.moveTo(cx, EY + 34 * s)
        x.bezierCurveTo(cx - 50 * s, EY - 2 * s, cx - 28 * s, EY - 44 * s, cx, EY - 18 * s)
        x.bezierCurveTo(cx + 28 * s, EY - 44 * s, cx + 50 * s, EY - 2 * s, cx, EY + 34 * s)
        x.fillStyle = color; x.fill(); x.restore(); continue
      }
      if (asleep || open < 0.12) {
        // closed: a thin soft line, curved down when asleep
        x.beginPath()
        if (asleep) x.arc(cx, EY - 14, 30, Math.PI * 0.2, Math.PI * 0.8); else { x.moveTo(cx - ew / 2, EY + 2); x.lineTo(cx + ew / 2, EY + 2) }
        x.lineWidth = 8; x.lineCap = 'round'; x.strokeStyle = color; x.stroke(); x.restore(); continue
      }
      // the eye: a rounded capsule, lit from the top
      const g = x.createLinearGradient(0, EY - eh / 2, 0, EY + eh / 2); g.addColorStop(0, light); g.addColorStop(1, color)
      x.beginPath(); x.roundRect(cx - ew / 2, EY - eh / 2, ew, eh, Math.min(ew, eh) * p.r)
      x.clip()
      x.fillStyle = g; x.fillRect(cx - ew, EY - eh, ew * 2, eh * 2)
      x.globalCompositeOperation = 'destination-out'; x.shadowBlur = 0
      // happy: the bottom is cut by a curve (cheeks pushing up)
      if (p.smile > 0.05) { x.beginPath(); x.ellipse(cx, EY + eh * 0.95, ew * 0.9, eh * 0.62 * p.smile, 0, 0, Math.PI * 2); x.fill() }
      // sad / grumpy: a slanted lid across the top
      if (Math.abs(p.slant) > 0.05) {
        const yi = EY - eh / 2 + eh * 0.42 * Math.max(0, p.slant) , yo = EY - eh / 2 + eh * 0.42 * Math.max(0, -p.slant)
        const yIn = p.slant > 0 ? yi : EY - eh / 2 + eh * 0.05, yOut = p.slant > 0 ? EY - eh / 2 + eh * 0.05 : yo
        x.beginPath(); x.moveTo(cx - side * ew, EY - eh); x.lineTo(cx + side * ew, EY - eh); x.lineTo(cx + side * ew, side > 0 ? yOut : yIn); x.lineTo(cx - side * ew, side > 0 ? yIn : yOut); x.closePath()
        x.globalAlpha = Math.min(1, Math.abs(p.slant) * 1.5); x.fill(); x.globalAlpha = 1
      }
      // a quirk squint on one side
      if (this.quirk.v * side > 0.4) { x.fillRect(cx - ew, EY + eh / 2 - eh * 0.18 * this.quirk.v * side, ew * 2, eh) }
      x.globalCompositeOperation = 'source-over'
      // a small, sharp highlight that follows the gaze
      x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.roundRect(cx - ew * 0.26 + gx * 0.3, EY - eh * 0.32, ew * 0.16, Math.max(3, eh * 0.18), 4); x.fill()
      x.restore()
    }
    if (asleep) { x.font = '600 26px system-ui, sans-serif'; x.fillStyle = color; const u = (t / 2400) % 1; x.globalAlpha = 1 - u; x.fillText('z', W - 78 + u * 14, 70 - u * 34); x.globalAlpha = 1 }
    // the mouth: a thin line that curves, widens and opens on its own
    if (p.ma > 0.03) {
      const MY = 194, mw = 68 * p.mw, curve = p.mc * 16 + this.quirk.v * 4, op = p.mo * 26
      x.globalAlpha = Math.min(1, p.ma)
      x.shadowBlur = 14; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = color; x.fillStyle = color
      const l = W / 2 - mw / 2 + gx * 0.4, r = W / 2 + mw / 2 + gx * 0.4, tilt = this.quirk.v * 5
      x.beginPath(); x.moveTo(l, MY - curve * 0.35 + tilt); x.quadraticCurveTo(W / 2 + gx * 0.4, MY + curve, r, MY - curve * 0.35 - tilt)
      if (op > 2) { x.quadraticCurveTo(W / 2 + gx * 0.4, MY + curve + op * 1.6, l, MY - curve * 0.35 + tilt); x.globalAlpha *= 0.9; x.fill() }
      x.lineWidth = 7; x.stroke(); x.globalAlpha = 1
    }
    this.tex.needsUpdate = true
  }
}
