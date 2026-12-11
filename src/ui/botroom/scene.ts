// The 3D Bot Room, built from code (no model files): a cutaway room like the 3D-PC project's, in ZeeT colors.
// Units are meters. The room is 12 x 12 with the floor at y = 0. Items sit at (x, z) and turn in quarter turns.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'

export const HALF = 6
const H = 4.2 // wall height

export type Catalog = { type: string; name: string; color: string; wall?: boolean; spot?: { dx: number; dz: number; act: Act; face: number } }
export type Act = 'tv' | 'computer' | 'window' | 'sit' | 'plant' | 'read' | 'nap' | 'dance'
// spot = where the bot goes to use it, relative to the item (before turning), and what it does there
export const CATALOG: Catalog[] = [
  { type: 'door', name: 'Door', color: '#7a4b2a', wall: true },
  { type: 'window', name: 'Window', color: '#e9e4f5', wall: true, spot: { dx: 0, dz: 1.1, act: 'window', face: Math.PI } },
  { type: 'desk', name: 'Computer table', color: '#3b2a4f', spot: { dx: 0, dz: 1.05, act: 'computer', face: Math.PI } },
  { type: 'chair', name: 'Gaming chair', color: '#b026ff' },
  { type: 'couch', name: 'Couch', color: '#5b3f9e', spot: { dx: 0, dz: 0.15, act: 'tv', face: 0 } },
  { type: 'coffee_table', name: 'Coffee table', color: '#6b4a2f' },
  { type: 'tv', name: 'TV + stand', color: '#22192e' },
  { type: 'rug', name: 'Rug', color: '#2fd1c5' },
  { type: 'plant', name: 'Plant', color: '#2bb85a', spot: { dx: 0, dz: 0.8, act: 'plant', face: Math.PI } },
  { type: 'lamp', name: 'Lamp', color: '#ffd36e' },
  { type: 'bookshelf', name: 'Bookshelf', color: '#4a3420', spot: { dx: 0, dz: 0.9, act: 'read', face: Math.PI } },
  { type: 'beanbag', name: 'Beanbag', color: '#ff4fa3', spot: { dx: 0, dz: 0, act: 'nap', face: 0 } },
  { type: 'bed', name: 'Bed', color: '#3a6ee8', spot: { dx: 0, dz: 0, act: 'nap', face: 0 } },
  { type: 'poster', name: 'Poster', color: '#ff7a1a', wall: true },
  { type: 'speaker', name: 'Speaker', color: '#18141f', spot: { dx: 0, dz: 1, act: 'dance', face: Math.PI } },
]
export const cat = (t: string) => CATALOG.find((c) => c.type === t)

// The default room: door, window, computer table + computer, couch facing the TV with the coffee table between.
export const DEFAULT_LAYOUT: Required<RoomLayout> = {
  wall: '#3a2f52', floor: '#7a5538', accent: '#b026ff',
  items: [
    { id: 'door', type: 'door', x: 3.5, z: -HALF, rot: 0, color: '#7a4b2a' },
    { id: 'window', type: 'window', x: -HALF, z: -1, rot: 3, color: '#e9e4f5' },
    { id: 'desk', type: 'desk', x: -2.4, z: -5.35, rot: 0, color: '#3b2a4f' },
    { id: 'chair', type: 'chair', x: -2.4, z: -4.2, rot: 0, color: '#b026ff' },
    { id: 'tv', type: 'tv', x: 5.5, z: 1.5, rot: 1, color: '#22192e' },
    { id: 'coffee', type: 'coffee_table', x: 2.6, z: 1.5, rot: 1, color: '#6b4a2f' },
    { id: 'couch', type: 'couch', x: 0, z: 1.5, rot: 3, color: '#5b3f9e' },
    { id: 'rug', type: 'rug', x: 2.6, z: 1.5, rot: 1, color: '#2fd1c5' },
    { id: 'plant', type: 'plant', x: -5.3, z: -5.3, rot: 0, color: '#2bb85a' },
    { id: 'lamp', type: 'lamp', x: -0.2, z: 3.6, rot: 0, color: '#ffd36e' },
  ],
}

/** wall things stick to the nearest wall and face into the room */
export function snapWall(it: RoomItem): RoomItem {
  if (!cat(it.type)?.wall) return { ...it, x: clamp(it.x, -HALF + 0.3, HALF - 0.3), z: clamp(it.z, -HALF + 0.3, HALF - 0.3) }
  const d = [HALF + it.z, HALF + it.x, HALF - it.x, HALF - it.z] // back, left, right, front
  const i = d.indexOf(Math.min(...d))
  if (i === 0) return { ...it, z: -HALF, x: clamp(it.x, -HALF + 1, HALF - 1), rot: 0 }
  if (i === 1) return { ...it, x: -HALF, z: clamp(it.z, -HALF + 1, HALF - 1), rot: 3 }
  if (i === 2) return { ...it, x: HALF, z: clamp(it.z, -HALF + 1, HALF - 1), rot: 1 }
  return { ...it, z: HALF, x: clamp(it.x, -HALF + 1, HALF - 1), rot: 2 }
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// ---------------------------------------------------------------- builders
const std = (color: string, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra })
const shade = (hex: string, f: number) => '#' + new THREE.Color(hex).multiplyScalar(f).getHexString()
function rbox(g: THREE.Group, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.05) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m)
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true
  g.add(mesh); return mesh
}
function cyl(g: THREE.Group, r1: number, r2: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m)
  mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh
}
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  draw(cv.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t
}
/** screens get their own material so the bot can turn them on */
export type Built = { group: THREE.Group; screen?: THREE.MeshBasicMaterial; light?: THREE.PointLight }

export function buildItem(it: RoomItem, accent: string): Built {
  const g = new THREE.Group()
  const c = it.color
  const out: Built = { group: g }
  const dark = std('#18141f', 0.5)
  switch (it.type) {
    case 'door': {
      rbox(g, 1.3, 2.6, 0.08, std(c, 0.6), 0, 1.3, 0.05, 0.02)
      rbox(g, 1.5, 2.75, 0.06, std(shade(c, 0.6), 0.6), 0, 1.37, 0.0, 0.02)
      for (const y of [0.75, 1.85]) rbox(g, 0.95, 0.75, 0.03, std(shade(c, 1.15), 0.6), 0, y, 0.1, 0.02)
      cyl(g, 0.05, 0.05, 0.08, std('#d8c27a', 0.3, { metalness: 0.8 }), 0.5, 1.25, 0.14).rotation.x = Math.PI / 2
      break
    }
    case 'window': {
      const frame = std(c, 0.5)
      for (const [w, h, x, y] of [[2.4, 0.12, 0, 2.95], [2.4, 0.12, 0, 1.25], [0.12, 1.8, -1.15, 2.1], [0.12, 1.8, 1.15, 2.1], [0.06, 1.7, 0, 2.1], [2.3, 0.05, 0, 2.1]] as const) rbox(g, w, h, 0.12, frame, x, y, 0.06, 0.02)
      rbox(g, 2.6, 0.08, 0.3, frame, 0, 1.18, 0.15, 0.02)
      // the sky outside (a gradient with a moon and stars)
      const sky = canvasTex(256, 192, (x, w, h) => {
        const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#120a2e'); gr.addColorStop(1, '#5a2a8a'); x.fillStyle = gr; x.fillRect(0, 0, w, h)
        x.fillStyle = '#fff'; for (let i = 0; i < 40; i++) x.fillRect(Math.random() * w, Math.random() * h * 0.7, 1.5, 1.5)
        x.fillStyle = '#ffe9b0'; x.beginPath(); x.arc(w * 0.75, h * 0.28, 16, 0, Math.PI * 2); x.fill()
        x.fillStyle = '#1b1030'; for (let i = 0; i < 9; i++) { const bw = 18 + Math.random() * 20, bh = 25 + Math.random() * 60; x.fillRect(i * 30, h - bh, bw, bh) }
      })
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.7), new THREE.MeshBasicMaterial({ map: sky }))
      glass.position.set(0, 2.1, 0.01); g.add(glass)
      break
    }
    case 'desk': {
      const wood = std(c, 0.55)
      rbox(g, 2.4, 0.08, 1.0, wood, 0, 1.0, 0, 0.02)
      for (const sx of [-1, 1]) rbox(g, 0.08, 1.0, 0.9, wood, sx * 1.12, 0.5, 0, 0.02)
      rbox(g, 0.6, 0.7, 0.85, std(shade(c, 0.8), 0.55), 0.75, 0.55, 0, 0.03)
      // the computer: monitor, keyboard, tower with an accent light
      rbox(g, 1.1, 0.62, 0.05, dark, 0, 1.55, -0.25, 0.02)
      const screen = new THREE.MeshBasicMaterial({ color: '#1a1424' })
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.54), screen); sc.position.set(0, 1.55, -0.22); g.add(sc); out.screen = screen
      rbox(g, 0.08, 0.3, 0.08, dark, 0, 1.18, -0.28, 0.02); rbox(g, 0.35, 0.03, 0.2, dark, 0, 1.05, -0.28, 0.01)
      rbox(g, 0.7, 0.03, 0.22, std('#2a2234', 0.6), -0.05, 1.06, 0.12, 0.01)
      rbox(g, 0.12, 0.03, 0.17, std('#2a2234', 0.6), 0.5, 1.06, 0.12, 0.01)
      rbox(g, 0.25, 0.55, 0.5, dark, -0.8, 1.32, -0.15, 0.03)
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.45), new THREE.MeshBasicMaterial({ color: accent })); glow.position.set(-0.67, 1.32, 0.11); g.add(glow)
      break
    }
    case 'chair': {
      const m = std(c, 0.6)
      rbox(g, 0.65, 0.14, 0.62, m, 0, 0.62, 0, 0.06)
      rbox(g, 0.62, 0.95, 0.12, m, 0, 1.15, 0.3, 0.06).rotation.x = -0.12
      rbox(g, 0.5, 0.2, 0.12, std('#18141f', 0.6), 0, 1.5, 0.36, 0.05)
      cyl(g, 0.04, 0.04, 0.45, dark, 0, 0.35, 0)
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const leg = rbox(g, 0.36, 0.04, 0.06, dark, Math.cos(a) * 0.17, 0.12, Math.sin(a) * 0.17, 0.02); leg.rotation.y = -a }
      break
    }
    case 'couch': {
      const fab = std(c, 1), cush = std(shade(c, 1.15), 1)
      const W = 3.2, D = 1.25
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.05, 0.04, 0.12, std('#2a1a10', 0.5), sx * (W / 2 - 0.15), 0.06, sz * (D / 2 - 0.15), 8)
      rbox(g, W, 0.4, D, fab, 0, 0.32, 0, 0.06)
      rbox(g, W, 0.85, 0.3, fab, 0, 0.78, -D / 2 + 0.15, 0.08)
      for (const sx of [-1, 1]) rbox(g, 0.3, 0.65, D, fab, sx * (W / 2 - 0.15), 0.6, 0, 0.08)
      for (let i = 0; i < 3; i++) {
        const x = -0.87 + i * 0.87
        rbox(g, 0.84, 0.2, D - 0.38, cush, x, 0.6, 0.13, 0.08).rotation.z = (i - 1) * 0.01
        rbox(g, 0.82, 0.58, 0.2, cush, x, 0.95, -D / 2 + 0.38, 0.09).rotation.x = -0.18
      }
      rbox(g, 0.4, 0.4, 0.13, std(accent, 1), -1.05, 0.95, -0.15, 0.08).rotation.set(-0.3, 0.3, 0.15)
      rbox(g, 0.38, 0.38, 0.13, std('#2bb85a', 1), 1.05, 0.93, -0.15, 0.08).rotation.set(-0.3, -0.35, -0.2)
      break
    }
    case 'coffee_table': {
      const wood = std(c, 0.45)
      rbox(g, 1.6, 0.07, 0.8, wood, 0, 0.5, 0, 0.03)
      rbox(g, 1.4, 0.04, 0.65, std(shade(c, 0.8), 0.5), 0, 0.15, 0, 0.02)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(g, 0.07, 0.5, 0.07, wood, sx * 0.72, 0.25, sz * 0.33, 0.02)
      // a mug and a controller on top
      cyl(g, 0.06, 0.05, 0.12, std('#f3f0ff', 0.4), 0.45, 0.6, 0.1, 12)
      rbox(g, 0.22, 0.04, 0.13, std('#18141f', 0.5), -0.3, 0.555, 0.05, 0.03).rotation.y = 0.4
      break
    }
    case 'tv': {
      const wood = std(c, 0.55)
      rbox(g, 2.0, 0.55, 0.55, wood, 0, 0.3, 0, 0.03)
      for (const sx of [-0.5, 0.5]) rbox(g, 0.9, 0.4, 0.02, std(shade(c, 1.4), 0.5), sx, 0.3, 0.28, 0.01)
      rbox(g, 1.9, 1.08, 0.07, dark, 0, 1.25, -0.05, 0.02)
      const screen = new THREE.MeshBasicMaterial({ color: '#0d0a12' })
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.98), screen); sc.position.set(0, 1.25, -0.01); g.add(sc); out.screen = screen
      rbox(g, 0.4, 0.04, 0.25, dark, 0, 0.6, -0.05, 0.01)
      break
    }
    case 'rug': {
      const tex = canvasTex(256, 256, (x, w, h) => {
        x.fillStyle = c; x.fillRect(0, 0, w, h)
        x.strokeStyle = shade(c, 0.7); x.lineWidth = 10; x.strokeRect(14, 14, w - 28, h - 28)
        x.strokeStyle = accent; x.lineWidth = 5; x.strokeRect(34, 34, w - 68, h - 68)
      })
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.0), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }))
      m.rotation.x = -Math.PI / 2; m.position.y = 0.012; m.receiveShadow = true; g.add(m)
      break
    }
    case 'plant': {
      cyl(g, 0.28, 0.22, 0.5, std('#c96f4a', 0.8), 0, 0.25, 0)
      const leaf = std(c, 0.8)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), leaf)
        l.scale.set(0.5, 1.4, 0.25); l.position.set(Math.cos(a) * 0.2, 0.85 + (i % 3) * 0.18, Math.sin(a) * 0.2)
        l.rotation.set(Math.sin(a) * 0.5, -a, Math.cos(a) * 0.5); l.castShadow = true; g.add(l)
      }
      break
    }
    case 'lamp': {
      cyl(g, 0.2, 0.25, 0.05, dark, 0, 0.03, 0)
      cyl(g, 0.025, 0.025, 1.6, dark, 0, 0.82, 0, 8)
      const shadeM = std(c, 0.9, { emissive: new THREE.Color(c), emissiveIntensity: 0.6 })
      cyl(g, 0.2, 0.35, 0.4, shadeM, 0, 1.75, 0, 18)
      const light = new THREE.PointLight(c, 6, 6, 1.6); light.position.set(0, 1.6, 0); g.add(light); out.light = light
      break
    }
    case 'bookshelf': {
      const wood = std(c, 0.6)
      rbox(g, 1.4, 2.2, 0.06, wood, 0, 1.1, -0.22, 0.01)
      for (const sx of [-1, 1]) rbox(g, 0.06, 2.2, 0.5, wood, sx * 0.67, 1.1, 0, 0.01)
      const cols = [accent, '#2fd1c5', '#ff4fa3', '#ffd36e', '#3a6ee8', '#2bb85a']
      for (let s = 0; s < 5; s++) {
        rbox(g, 1.3, 0.05, 0.48, wood, 0, 0.05 + s * 0.52, 0, 0.01)
        if (s === 4) break
        let x = -0.58
        while (x < 0.5) { const bw = 0.06 + Math.random() * 0.06, bh = 0.3 + Math.random() * 0.13; rbox(g, bw, bh, 0.32, std(cols[Math.floor(Math.random() * cols.length)], 0.8), x + bw / 2, 0.08 + s * 0.52 + bh / 2, 0.02, 0.01); x += bw + 0.01 }
      }
      break
    }
    case 'beanbag': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), std(c, 1)); b.scale.set(1, 0.6, 1); b.position.y = 0.36; b.castShadow = true; g.add(b)
      const t = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), std(shade(c, 1.1), 1)); t.scale.set(1, 0.7, 0.6); t.position.set(0, 0.6, -0.3); g.add(t)
      break
    }
    case 'bed': {
      const wood = std('#3b2a20', 0.6)
      rbox(g, 1.6, 0.35, 2.3, wood, 0, 0.2, 0, 0.04)
      rbox(g, 1.6, 1.0, 0.1, wood, 0, 0.5, -1.15, 0.04)
      rbox(g, 1.5, 0.22, 2.1, std('#f1eef8', 1), 0, 0.47, 0.02, 0.08)
      rbox(g, 1.52, 0.12, 1.4, std(c, 1), 0, 0.6, 0.35, 0.06)
      rbox(g, 0.55, 0.15, 0.35, std('#ffffff', 1), -0.35, 0.65, -0.8, 0.07); rbox(g, 0.55, 0.15, 0.35, std('#ffffff', 1), 0.35, 0.65, -0.8, 0.07)
      break
    }
    case 'poster': {
      const tex = canvasTex(160, 220, (x, w, h) => {
        const gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, c); gr.addColorStop(1, accent); x.fillStyle = gr; x.fillRect(0, 0, w, h)
        x.fillStyle = 'rgba(255,255,255,.9)'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText('ZeeT', w / 2, h * 0.62)
        x.beginPath(); x.arc(w / 2, h * 0.3, 28, 0, Math.PI * 2); x.fill()
      })
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.25), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }))
      m.position.set(0, 2.3, 0.02); g.add(m)
      break
    }
    case 'speaker': {
      rbox(g, 0.5, 1.1, 0.45, std(c, 0.5), 0, 0.55, 0, 0.04)
      for (const [y, r] of [[0.8, 0.14], [0.4, 0.2]] as const) { const s = cyl(g, r, r, 0.04, std('#3a3344', 0.4), 0, y, 0.23, 20); s.rotation.x = Math.PI / 2 }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.015, 8, 30), new THREE.MeshBasicMaterial({ color: accent })); ring.position.set(0, 0.4, 0.25); g.add(ring)
      break
    }
  }
  g.position.set(it.x, 0, it.z)
  g.rotation.y = -it.rot * (Math.PI / 2)
  g.userData.itemId = it.id
  return out
}

// ---------------------------------------------------------------- the bot
export type BotRig = { group: THREE.Group; head: THREE.Group; face: THREE.MeshBasicMaterial; armL: THREE.Group; armR: THREE.Group; legL: THREE.Mesh; legR: THREE.Mesh; antenna: THREE.Mesh }
export function buildBot(color: string, accent: string): BotRig {
  const g = new THREE.Group()
  const body = std(color, 0.4, { metalness: 0.2 })
  const dark = std('#1d1726', 0.4)
  rbox(g, 0.55, 0.55, 0.38, body, 0, 0.62, 0, 0.14)
  const belly = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshBasicMaterial({ color: accent })); belly.position.set(0, 0.62, 0.195); g.add(belly)
  const legL = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.34, 0.16, 2, 0.06), dark); legL.position.set(-0.13, 0.2, 0); legL.castShadow = true; g.add(legL)
  const legR = legL.clone(); legR.position.x = 0.13; g.add(legR)
  const arm = (sx: number) => { const a = new THREE.Group(); a.position.set(sx * 0.33, 0.8, 0); const m = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.36, 0.13, 2, 0.05), body); m.position.y = -0.16; m.castShadow = true; a.add(m); g.add(a); return a }
  const armL = arm(-1), armR = arm(1)
  const head = new THREE.Group(); head.position.y = 1.08; g.add(head)
  rbox(head, 0.62, 0.46, 0.46, body, 0, 0, 0, 0.16)
  rbox(head, 0.5, 0.32, 0.03, dark, 0, 0, 0.225, 0.08)
  const face = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true })
  const fm = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), face); fm.position.set(0, 0, 0.243); head.add(fm)
  const antenna = cyl(head as THREE.Group, 0.015, 0.015, 0.2, dark, 0, 0.33, 0, 6)
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: accent })); tip.position.y = 0.45; head.add(tip)
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true })
  return { group: g, head, face, armL, armR, legL, legR, antenna }
}
/** draw the bot's face (eyes) on its screen */
export function faceTex(mood: 'happy' | 'blink' | 'sleep' | 'look' | 'love', color: string) {
  return canvasTex(128, 80, (x, w, h) => {
    x.clearRect(0, 0, w, h); x.fillStyle = color; x.strokeStyle = color; x.lineWidth = 7; x.lineCap = 'round'
    const eye = (cx: number) => {
      if (mood === 'blink' || mood === 'sleep') { x.beginPath(); x.moveTo(cx - 13, 38); x.lineTo(cx + 13, 38); x.stroke() }
      else if (mood === 'happy') { x.beginPath(); x.arc(cx, 42, 13, Math.PI * 1.1, Math.PI * 1.9); x.stroke() }
      else if (mood === 'love') { x.beginPath(); x.arc(cx - 6, 32, 7, 0, Math.PI * 2); x.arc(cx + 6, 32, 7, 0, Math.PI * 2); x.fill(); x.beginPath(); x.moveTo(cx - 13, 35); x.lineTo(cx, 50); x.lineTo(cx + 13, 35); x.fill() }
      else { x.beginPath(); x.ellipse(cx + 4, 36, 9, 13, 0, 0, Math.PI * 2); x.fill() }
    }
    eye(40); eye(88)
    if (mood === 'sleep') { x.font = 'bold 20px sans-serif'; x.fillText('z', 104, 18) }
    if (mood === 'happy' || mood === 'love') { x.beginPath(); x.arc(64, 54, 10, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke() }
  })
}

// ---------------------------------------------------------------- the shell
export type Shell = { group: THREE.Group; walls: { mesh: THREE.Object3D; side: 'back' | 'front' | 'left' | 'right' }[]; floorMat: THREE.MeshStandardMaterial; wallMat: THREE.MeshStandardMaterial; led: THREE.MeshBasicMaterial; ledLights: THREE.PointLight[] }
export function buildShell(layout: Required<RoomLayout>): Shell {
  const g = new THREE.Group()
  const floorTex = canvasTex(512, 512, (x, w, h) => {
    const planks = 8
    for (let i = 0; i < planks; i++) {
      const v = 0.85 + Math.random() * 0.3
      x.fillStyle = `rgba(255,255,255,${(v - 0.85) * 0.5})`; x.fillRect(0, (i * h) / planks, w, h / planks)
      x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(0, (i * h) / planks, w, 2)
      x.fillRect(Math.random() * w, (i * h) / planks, 2, h / planks)
      for (let k = 0; k < 10; k++) { x.fillStyle = `rgba(0,0,0,${0.015 + Math.random() * 0.035})`; x.fillRect(0, (i * h) / planks + 3 + Math.random() * (h / planks - 6), w, 1 + Math.random() * 2) }
    }
  })
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(2, 2)
  const floorMat = std(layout.floor, 0.8, { map: floorTex })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), floorMat)
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; g.add(floor)
  const wallMat = std(layout.wall, 0.95, { side: THREE.FrontSide })
  const trim = std(shade(layout.wall, 0.7), 0.6)
  const walls: Shell['walls'] = []
  const wall = (side: 'back' | 'front' | 'left' | 'right') => {
    const w = new THREE.Group()
    const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, H), wallMat); m.position.y = H / 2; m.receiveShadow = true; w.add(m)
    const b = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.16, 0.04), trim); b.position.set(0, 0.08, 0.02); w.add(b)
    const rot = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI }[side]
    w.rotation.y = rot
    w.position.set(side === 'left' ? -HALF : side === 'right' ? HALF : 0, 0, side === 'back' ? -HALF : side === 'front' ? HALF : 0)
    g.add(w); walls.push({ mesh: w, side })
  }
  ;(['back', 'front', 'left', 'right'] as const).forEach(wall)
  // LED strips along the top of the walls, like the 3D-PC room
  const led = new THREE.MeshBasicMaterial({ color: layout.accent })
  const ledLights: THREE.PointLight[] = []
  for (const s of walls) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 - 0.1, 0.05, 0.05), led); strip.position.set(0, H - 0.1, 0.05); s.mesh.add(strip)
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 - 0.1, 0.9), new THREE.MeshBasicMaterial({ map: glowTex(), color: layout.accent, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.position.set(0, H - 0.55, 0.01); s.mesh.add(glow)
    const l = new THREE.PointLight(layout.accent, 5, 8, 1.6); l.position.set(0, H - 0.4, 0.6); s.mesh.add(l); ledLights.push(l)
  }
  return { group: g, walls, floorMat, wallMat, led, ledLights }
}
let glowCache: THREE.Texture | null = null
function glowTex() {
  return (glowCache ||= canvasTex(8, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = gr; x.fillRect(0, 0, w, h)
  }))
}
