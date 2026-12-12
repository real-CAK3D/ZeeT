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

export type Prop = 'mug' | 'remote' | 'guitar' | 'book' | 'can' | 'food' | 'snack' | 'pad'
export type Mood = 'look' | 'blink' | 'happy' | 'sleep' | 'love' | 'tired' | 'talk' | 'wow'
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

/** the 5 looks your bot can have (v0.29) */
export const BOT_STYLES = [
  { id: 'classic', name: 'Classic', about: 'The OG: screen face, round ears, antenna' },
  { id: 'bubble', name: 'Bubble', about: 'Round and squishy with a glass dome' },
  { id: 'blocky', name: 'Blocky', about: 'Sharp corners, bolts and two antennas' },
  { id: 'kitty', name: 'Kitty', about: 'Cat ears and a swishy tail' },
  { id: 'astro', name: 'Astro', about: 'Space helmet, jetpack and a fin' },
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
  const padM = std('#f3f0ff', 0.4)
  rb(pad, 0.26, 0.05, 0.12, padM, 0, 0, 0, 0.025)
  for (const sx of [-1, 1]) { const grip = rb(pad, 0.07, 0.05, 0.12, padM, sx * 0.1, -0.005, 0.06, 0.025); grip.rotation.y = sx * 0.3 }
  for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 10), dark); st.position.set(sx * 0.05, 0.03, 0.02); pad.add(st) }
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.008), glow(accent)); pl.rotation.x = -Math.PI / 2; pl.position.set(0, 0.026, -0.03); pad.add(pl)
  props.pad = pad
  for (const p of Object.values(props)) p.visible = false

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.Mesh).castShadow) (o as THREE.Mesh).castShadow = !((o as THREE.Mesh).material instanceof THREE.MeshBasicMaterial) })
  return { root, hips, torso, head, sL: AL.s, sR: AR.s, eL: AL.e, eR: AR.e, handR: AR.hand, hL: L.h, hR: R.h, kL: L.k, kR: R.k, face, heart, tip, props, upright: ['mug', 'can', 'food'] }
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

/** the face on its screen: glowing eyes and a mouth */
export function faceTex(mood: Mood, color: string) {
  const cv = document.createElement('canvas'); cv.width = 192; cv.height = 120
  const x = cv.getContext('2d')!
  x.fillStyle = color; x.strokeStyle = color; x.lineWidth = 9; x.lineCap = 'round'; x.shadowColor = color; x.shadowBlur = 12
  const eye = (cx: number) => {
    if (mood === 'blink' || mood === 'sleep') { x.beginPath(); x.moveTo(cx - 16, 52); x.lineTo(cx + 16, 52); x.stroke() }
    else if (mood === 'happy') { x.beginPath(); x.arc(cx, 58, 16, Math.PI * 1.1, Math.PI * 1.9); x.stroke() }
    else if (mood === 'love') { x.beginPath(); x.arc(cx - 7, 44, 9, 0, Math.PI * 2); x.arc(cx + 7, 44, 9, 0, Math.PI * 2); x.fill(); x.beginPath(); x.moveTo(cx - 16, 48); x.lineTo(cx, 66); x.lineTo(cx + 16, 48); x.fill() }
    else if (mood === 'tired') { x.beginPath(); x.ellipse(cx, 52, 13, 9, 0, 0, Math.PI); x.fill(); x.fillRect(cx - 17, 47, 34, 5) }
    else if (mood === 'wow') { x.beginPath(); x.arc(cx, 48, 15, 0, Math.PI * 2); x.fill(); x.fillStyle = '#07050c'; x.beginPath(); x.arc(cx + 4, 44, 5, 0, Math.PI * 2); x.fill(); x.fillStyle = color }
    else { x.beginPath(); x.ellipse(cx, 48, 12, 17, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#07050c'; x.beginPath(); x.arc(cx + 4, 42, 4, 0, Math.PI * 2); x.fill(); x.fillStyle = color }
  }
  eye(60); eye(132)
  // mouth
  x.lineWidth = 7
  if (mood === 'happy' || mood === 'love') { x.beginPath(); x.arc(96, 80, 15, 0.1 * Math.PI, 0.9 * Math.PI); x.stroke() }
  else if (mood === 'talk' || mood === 'wow') { x.beginPath(); x.ellipse(96, 92, 10, mood === 'wow' ? 11 : 7, 0, 0, Math.PI * 2); x.fill() }
  else if (mood === 'tired' || mood === 'sleep') { x.beginPath(); x.moveTo(88, 92); x.lineTo(104, 92); x.stroke() }
  else { x.beginPath(); x.arc(96, 82, 10, 0.2 * Math.PI, 0.8 * Math.PI); x.stroke() }
  if (mood === 'sleep') { x.shadowBlur = 0; x.font = 'bold 26px sans-serif'; x.fillText('z', 160, 26); x.font = 'bold 18px sans-serif'; x.fillText('z', 176, 12) }
  // cheeks
  if (mood === 'happy' || mood === 'love' || mood === 'talk') { x.shadowBlur = 0; x.fillStyle = 'rgba(255,120,190,.55)'; for (const cx of [32, 160]) { x.beginPath(); x.ellipse(cx, 78, 13, 7, 0, 0, Math.PI * 2); x.fill() } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t
}
