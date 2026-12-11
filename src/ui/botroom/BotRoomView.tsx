// The live 3D Bot Room: draws the room, gives the bot its little life, and lets you move furniture.
// The bot walks around furniture, hops up onto seats, and does things step by step (grab the remote, click the TV on,
// watch, click it off, hop down). Every frame a target pose is worked out and the joints ease toward it, so it moves smoothly.
// Loaded lazily (three.js is big), only when someone opens a Bot Room.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'
import { buildItem, buildShell, cat, snapWall, roomHour, phaseOf, HALF, DEFAULT_LAYOUT, LAMPS, type Act, type Built, type Phase } from './scene'
import { buildBot, faceTex, setJ, keepLevel, mix, STAND, SIT, LIE, TUCK, CROUCH, JKEYS, HIP, type J, type Prop, type Mood } from './bot'
import { makeGrid, findPath, type Box, type Pt } from './path'

export type Say = Act | 'walk' | 'idle' | 'yawn' | 'nocoffee' | 'go' | 'lights_on' | 'lights_off' | 'feed' | 'tv_on' | 'music_on' | 'stretch'
export type ViewProps = {
  layout: RoomLayout
  botColor: string
  decorating: boolean
  selected: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, z: number) => void
  onBotTap: () => void
  onAct: (act: Say) => void
  bubble: React.RefObject<HTMLDivElement | null>
  talking?: boolean
}

type Spot = { x: number; z: number; yaw: number; face: number; act: Act; item: string; seat: number; lift?: number; lie?: boolean }
type Step = {
  d: number // seconds
  pose?: (u: number, t: number) => Partial<J>
  at?: (u: number, t: number) => void
  start?: () => void
  end?: () => void
  exit?: boolean // part of getting up / putting things back (runs even when you send the bot somewhere else)
  moving?: boolean // the step moves the bot itself (hops)
  mood?: Mood
  props?: Prop[]
  tilt?: (u: number, t: number) => number
}
type B = Built & { item: RoomItem }
const LIGHT: Record<Phase, { hemi: string; hi: number; sun: string; si: number }> = {
  morning: { hemi: '#ffe4c9', hi: 0.95, sun: '#ffc48a', si: 1.3 },
  day: { hemi: '#e6ecff', hi: 1.05, sun: '#fff3e0', si: 1.6 },
  evening: { hemi: '#ffc2a8', hi: 0.75, sun: '#ff8a5c', si: 1.0 },
  night: { hemi: '#9aa3ff', hi: 0.5, sun: '#6f7bff', si: 0.45 },
}
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items || DEFAULT_LAYOUT.items })
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2)
const bell = (u: number) => Math.sin(Math.min(1, Math.max(0, u)) * Math.PI)
const lerp = (a: number, b: number, u: number) => a + (b - a) * u
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a }
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const inRoom = (v: number) => Math.min(HALF - 0.45, Math.max(-HALF + 0.45, v))
/** run fn once when a step gets past u */
const once = (fn: () => void, when = 0.5) => { let done = false; return (u: number) => { if (!done && u >= when) { done = true; fn() } } }
/** reach out during the middle of a step, rest at the ends */
const midway = (p: Partial<J>, a = 0.12, b = 0.78) => (u: number) => (u > a && u < b ? p : {})
const dance = (t: number): Partial<J> => {
  const s = Math.sin(t / 180)
  return { sLz: -1.3 - s * 0.45, sRz: 1.3 - s * 0.45, sLx: -0.3, sRx: -0.3, eL: -0.9, eR: -0.9, bob: -Math.abs(s) * 0.07, spz: Math.sin(t / 360) * 0.14, nz: s * 0.15, kL: 0.2 + Math.max(0, s) * 0.45, kR: 0.2 + Math.max(0, -s) * 0.45, hLx: -Math.max(0, s) * 0.3, hRx: -Math.max(0, -s) * 0.3 }
}
const groove = (t: number): Partial<J> => {
  const s = Math.sin(t / 250)
  return { nx: Math.max(0, s) * 0.25, bob: -Math.abs(s) * 0.05, kL: 0.15 + Math.abs(s) * 0.3, kR: 0.15 + Math.abs(s) * 0.3, hLx: -Math.abs(s) * 0.15, hRx: -Math.abs(s) * 0.15, sLz: -0.35 - Math.abs(s) * 0.2, sRz: 0.35 + Math.abs(s) * 0.2, eL: -1.2, eR: -1.2, sLx: -0.4, sRx: -0.4, spz: Math.sin(t / 500) * 0.08 }
}
const run = (t: number): Partial<J> => {
  const s = Math.sin(t / 75)
  return { hLx: s * 0.8, hRx: -s * 0.8, kL: 0.3 + Math.max(0, -s) * 1.1, kR: 0.3 + Math.max(0, s) * 1.1, sLx: -s * 0.7, sRx: s * 0.7, eL: -1.4, eR: -1.4, bob: Math.abs(s) * 0.05 - 0.03, spx: 0.12 }
}

export default function BotRoomView(props: ViewProps) {
  const host = useRef<HTMLDivElement>(null)
  const live = useRef(props)
  live.current = props
  const api = useRef<{ rebuild: (l: RoomLayout) => void; select: (id: string | null) => void } | null>(null)

  useEffect(() => {
    const el = host.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    el.appendChild(renderer.domElement)
    renderer.domElement.setAttribute('aria-label', 'Your bot’s 3D room')
    renderer.domElement.setAttribute('role', 'img')
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    const orbit = { az: Math.PI / 4, pol: 1.0, r: 17, tx: 0, ty: 0.9, tz: 0, follow: false }
    const placeCam = () => {
      camera.position.set(orbit.tx + orbit.r * Math.sin(orbit.pol) * Math.sin(orbit.az), orbit.ty + orbit.r * Math.cos(orbit.pol), orbit.tz + orbit.r * Math.sin(orbit.pol) * Math.cos(orbit.az))
      camera.lookAt(orbit.tx, orbit.ty, orbit.tz)
    }

    // lights follow the time of day
    const hemi = new THREE.HemisphereLight('#d9ccff', '#2b1a3c', 0.9); scene.add(hemi)
    const sun = new THREE.DirectionalLight('#ffe2c2', 1.4)
    let phase: Phase = phaseOf(roomHour())
    const night = () => phase === 'night'
    const applyLight = () => { const L = LIGHT[phase]; hemi.color.set(L.hemi); hemi.intensity = L.hi; sun.color.set(L.sun); sun.intensity = L.si }
    applyLight()
    sun.position.set(-6, 14, 8); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); sun.shadow.bias = -0.0008
    scene.add(sun)

    // ---------- the room
    let room = new THREE.Group(); scene.add(room)
    let shell: ReturnType<typeof buildShell> | null = null
    let built: Record<string, B> = {}
    let spots: Spot[] = []
    let grid = makeGrid([])
    const selBox = new THREE.BoxHelper(new THREE.Object3D(), 0xffffff); selBox.visible = false; scene.add(selBox)
    const wallOf = (it: RoomItem) => (it.z <= -HALF + 0.01 ? 'back' : it.z >= HALF - 0.01 ? 'front' : it.x <= -HALF + 0.01 ? 'left' : it.x >= HALF - 0.01 ? 'right' : null)
    const box3 = new THREE.Box3()
    function rebuild(l: RoomLayout) {
      const L = full(l)
      const old = built
      scene.remove(room); room.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      room = new THREE.Group(); scene.add(room)
      shell = buildShell(L); room.add(shell.group)
      built = {}; spots = []
      const boxes: Box[] = []
      for (const it of L.items) {
        const b = buildItem(it, L.accent, phase)
        // things keep what they were doing (a TV that's on stays on); lamps start on in the evening and at night
        Object.assign(b.state, old[it.id]?.state ?? (LAMPS.includes(it.type) ? { on: phase === 'evening' || phase === 'night' } : {}))
        room.add(b.group); built[it.id] = { ...b, item: it }
        const c = cat(it.type)
        if (c?.spot) {
          const a = -it.rot * (Math.PI / 2)
          const sx = it.x + c.spot.dx * Math.cos(a) + c.spot.dz * Math.sin(a)
          const sz = it.z - c.spot.dx * Math.sin(a) + c.spot.dz * Math.cos(a)
          const nearChair = (c.spot.act === 'computer' || (c.spot.act === 'game' && it.type !== 'arcade')) && L.items.some((o) => (o.type === 'chair' || o.type === 'stool') && Math.hypot(o.x - sx, o.z - sz) < 1.2)
          spots.push({ x: sx, z: sz, yaw: a + c.spot.face, face: c.spot.face, act: c.spot.act, item: it.id, seat: c.spot.seat ?? (nearChair ? 0.7 : 0), lift: c.spot.lift, lie: c.spot.lie })
        }
      }
      // what the bot has to walk around
      room.updateMatrixWorld(true)
      for (const b of Object.values(built)) {
        if (cat(b.item.type)?.wall || b.item.type === 'rug' || b.item.type === 'rug_round') continue
        box3.setFromObject(b.group); boxes.push({ x0: box3.min.x, z0: box3.min.z, x1: box3.max.x, z1: box3.max.z })
      }
      grid = makeGrid(boxes)
      api.current?.select(live.current.selected)
    }
    function select(id: string | null) {
      const b = id ? built[id] : null
      if (b) { selBox.setFromObject(b.group); selBox.visible = true } else selBox.visible = false
    }
    api.current = { rebuild, select }
    rebuild(live.current.layout)

    // ---------- the bot
    const accent = full(live.current.layout).accent
    const rig = buildBot(live.current.botColor, accent)
    scene.add(rig.root)
    const MOODS: Mood[] = ['look', 'blink', 'happy', 'sleep', 'love', 'tired', 'talk', 'wow']
    const faces = Object.fromEntries(MOODS.map((m) => [m, faceTex(m, m === "love" ? "#ff9fd9" : "#9ff7ff")])) as unknown as Record<Mood, THREE.Texture>
    rig.face.map = faces.look
    const heartBase = new THREE.Color(accent)
    const cur: J = { ...STAND }
    const bot = {
      x: 1.5, z: -1, yaw: 0, yawTo: 0, y: 0, yTo: 0, lie: 0, lieTo: 0, v: 0, gait: 0,
      mode: 'idle' as 'idle' | 'walk' | 'act', base: 'stand' as 'stand' | 'sit' | 'lie',
      spot: null as Spot | null, path: [] as Pt[], steps: [] as Step[], si: 0, st: 0, until: 0, next: null as Spot | null,
      mugUntil: 0, coffeeAt: -1e9, askedCoffee: -1e9, yawnAt: 0, yawnUntil: 0, wave: 0, lookAt: 0, look: { x: 0, y: 0 },
    }
    const say = (a: Say) => live.current.onAct(a)
    const nearest = (type: string, p: { x: number; z: number }) => Object.values(built).filter((b) => b.item.type === type).sort((a, b) => Math.hypot(a.item.x - p.x, a.item.z - p.z) - Math.hypot(b.item.x - p.x, b.item.z - p.z))[0]

    /** where to stand before using a spot: in front of a seat, beside a desk chair, behind a treadmill */
    const approach = (sp: Spot): Pt => {
      const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw)
      let p: Pt = { x: sp.x, z: sp.z }
      if (sp.lie || (sp.seat > 0 && sp.face === 0)) p = { x: sp.x + fx * 0.8, z: sp.z + fz * 0.8 }
      else if (sp.seat > 0) p = { x: sp.x + fz * 0.8, z: sp.z - fx * 0.8 }
      else if (sp.lift) p = { x: sp.x - fx * 1.15, z: sp.z - fz * 1.15 }
      return { x: inRoom(p.x), z: inRoom(p.z) }
    }
    const go = (sp: Spot) => {
      bot.spot = sp; bot.path = findPath(grid, { x: bot.x, z: bot.z }, approach(sp))
      bot.mode = 'walk'; bot.base = 'stand'; bot.yTo = 0; bot.lieTo = 0
    }
    const startStep = (now: number) => { bot.st = now; bot.steps[bot.si]?.start?.() }
    const finish = (now: number) => {
      bot.mode = 'idle'; bot.steps = []; bot.spot = null; bot.until = now + rnd(700, 2000)
      if (bot.next) { const n = bot.next; bot.next = null; go(n) }
    }
    /** stop right now (tests, the clock jumping): put everything back the way it was */
    const reset = () => {
      for (let i = bot.si; i < bot.steps.length; i++) if (bot.steps[i].exit) { bot.steps[i].at?.(1, performance.now()); bot.steps[i].end?.() }
      for (const b of Object.values(built)) { b.state.open = false; b.state.taken = false }
      bot.steps = []; bot.si = 0; bot.spot = null; bot.next = null; bot.mode = 'idle'; bot.base = 'stand'
      bot.y = bot.yTo = 0; bot.lie = bot.lieTo = 0; bot.until = 0
    }
    /** go do something else: finish getting up first */
    const interrupt = (sp: Spot, now: number) => {
      if (bot.mode === 'act') {
        const k = bot.steps.findIndex((s, i) => i >= bot.si && s.exit)
        if (k >= 0) { if (k > bot.si) { bot.si = k; startStep(now) } bot.next = sp; return }
        finish(now)
      }
      go(sp)
    }

    // ---------- what it does at each thing, step by step
    function core(S: Step[], sp: Spot, b: B | undefined) {
      const T = b?.item.type || ''
      const long = rnd(8, 16)
      if (!sp.item) {
        // just hanging out in the middle of the room
        const r = Math.random()
        if (sp.act === 'dance') S.push({ d: long, mood: 'happy', pose: (_u, t) => dance(t), at: () => (bot.yawTo += 0.02) })
        else if (r < 0.3) S.push({ d: 2.6, mood: 'happy', start: () => say('stretch'), pose: midway({ sLz: -2.8, sRz: 2.8, sLx: -0.2, sRx: -0.2, eL: -0.1, eR: -0.1, spx: -0.15, nx: -0.25, bob: 0.03 }, 0.1, 0.8) })
        else if (r < 0.55) {
          // turn and wave at you
          S.push({ d: 2.2, mood: 'happy', start: () => (bot.yawTo = Math.atan2(camera.position.x - bot.x, camera.position.z - bot.z)), pose: (_u, t) => ({ sRz: 2.6, sRx: -0.2, eR: -0.5 + Math.sin(t / 90) * 0.5 }) })
        }
        S.push({ d: rnd(3, 6) })
        return
      }
      switch (sp.act) {
        case 'tv': {
          const tv = nearest('tv', sp)
          const click = { sRx: -1.4, eR: -0.1, sRz: 0.08, nx: -0.05 }
          if (tv) S.push({ d: 1.1, props: ['remote'], pose: midway(click), at: once(() => { tv.state.on = true; say('tv_on') }, 0.55) })
          S.push({ d: long, props: tv ? ['remote'] : [], mood: 'happy', pose: (_u, t) => ({ spx: -0.15, sRx: -0.5, eR: -1.0, sRz: -0.1, nz: Math.sin(t / 1800) * 0.06, nx: Math.sin(t / 2600) * 0.05 }) })
          if (tv) S.push({ d: 1.0, exit: true, props: ['remote'], pose: midway(click), at: once(() => (tv.state.on = false), 0.55) })
          break
        }
        case 'computer': case 'game': {
          if (!b) break
          const arcade = T === 'arcade', seated = sp.seat > 0, m0 = b.mouse?.position.clone()
          S.push({ d: 0.8, pose: midway({ sRx: seated ? -1.05 : -1.25, eR: -0.35 }), at: once(() => (b.state.on = true), 0.5) })
          S.push({
            d: long, mood: sp.act === 'game' ? 'happy' : 'look',
            pose: (_u, t) => arcade
              ? { sLx: -1.0, eL: -0.55, sLz: 0.25 + Math.sin(t / 140) * 0.1, sRx: -1.0, eR: -0.55 + Math.sin(t / 60) * 0.14, sRz: -0.2, spx: 0.08, nz: Math.sin(t / 300) * 0.07 }
              : { sLx: -0.75 + Math.sin(t / 70) * 0.05, eL: -1.0, sLz: 0.22, sRx: -0.65, eR: -1.05, sRz: -0.05 + Math.sin(t / 420) * 0.09, spx: 0.06, nx: 0.05, ny: Math.sin(t / 2600) * 0.12, nz: sp.act === 'game' ? Math.sin(t / 300) * 0.06 : 0 },
            at: (_u, t) => { if (b.mouse && m0) b.mouse.position.set(m0.x + Math.sin(t / 420) * 0.04, m0.y, m0.z + Math.cos(t / 610) * 0.03) },
            end: () => { if (b.mouse && m0) b.mouse.position.copy(m0) },
          })
          S.push({ d: 0.7, exit: true, pose: midway({ sRx: -1.05, eR: -0.35 }), at: once(() => (b.state.on = false), 0.5) })
          break
        }
        case 'coffee': {
          S.push({ d: 1.0, pose: midway({ sRx: -1.35, eR: -0.25, sRz: -0.1 }), at: once(() => { if (b) b.state.on = true }, 0.5) })
          S.push({ d: 2.8, pose: (_u, t) => ({ nx: 0.15, ny: Math.sin(t / 700) * 0.25, hLx: -Math.max(0, Math.sin(t / 160)) * 0.15, sLx: 0.25, sRx: 0.25 }) })
          S.push({ d: 0.9, pose: (u) => (u < 0.65 ? { sRx: -1.3, eR: -0.4 } : { sRx: -0.5, eR: -1.3 }), at: once(() => { if (b) b.state.on = false; bot.mugUntil = performance.now() + 90000; bot.coffeeAt = performance.now() }, 0.6) })
          S.push({ d: 1.8, props: ['mug'], mood: 'happy', pose: (u) => (bell(u) > 0.35 ? { sRx: -0.95, eR: -2.1, nx: -0.15 } : { sRx: -0.45, eR: -1.35 }), tilt: (u) => (bell(u) > 0.35 ? -0.5 : 0) })
          break
        }
        case 'lamp': {
          if (!b) break
          const reach = T === 'arc_lamp' ? { sRx: -0.7, eR: -0.2, spx: 0.45, nx: 0.25, kL: 0.6, kR: 0.6, hLx: -0.45, hRx: -0.45, bob: -0.09 }
            : T === 'lamp' ? { sRx: -2.5, eR: -0.2, sRz: -0.1, nx: -0.3 } : { sRx: -1.05, eR: -0.3, spx: 0.3, nx: 0.2 }
          S.push({ d: 1.2, pose: midway(reach), at: once(() => { b.state.on = !b.state.on; say(b.state.on ? 'lights_on' : 'lights_off') }, 0.5) })
          S.push({ d: 0.9, mood: 'happy' })
          break
        }
        case 'fish': {
          S.push({ d: 2.5, mood: 'wow', pose: (_u, t) => ({ spx: 0.22, nx: 0.1, ny: Math.sin(t / 900) * 0.4, sLx: 0.25, sRx: 0.25, sLz: 0.2, sRz: -0.2 }) })
          S.push({ d: 2.4, props: ['food'], start: () => { if (b) b.state.feedUntil = performance.now() + 9000; say('feed') }, pose: (_u, t) => ({ sRx: -2.0, eR: -0.55, wR: Math.sin(t / 70) * 0.5, spx: 0.1, nx: 0.2 }), tilt: (_u, t) => Math.PI * 0.75 + Math.sin(t / 70) * 0.3 })
          S.push({ d: 4.5, mood: 'happy', pose: (_u, t) => ({ spx: 0.25, nx: 0.15, ny: Math.sin(t / 700) * 0.3, sLx: 0.3, sRx: 0.3, sLz: 0.2, sRz: -0.2 }) })
          break
        }
        case 'music': {
          if (!b) break
          const needle = { sRx: -1.1, eR: -0.5, spx: 0.25, nx: 0.3 }
          S.push({ d: 1.2, pose: midway(needle), at: once(() => { b.state.playing = true; say('music_on') }, 0.55) })
          S.push({ d: long, mood: 'happy', pose: (_u, t) => groove(t) })
          S.push({ d: 1.0, exit: true, pose: midway(needle), at: once(() => (b.state.playing = false), 0.55) })
          break
        }
        case 'dance': S.push({ d: long, mood: 'happy', pose: (_u, t) => dance(t), at: () => (bot.yawTo += 0.015) }); break
        case 'guitar': {
          const bend = { sRx: -1.0, sLx: -1.0, spx: 0.45, kL: 0.65, kR: 0.65, hLx: -0.55, hRx: -0.55, bob: -0.1 }
          S.push({ d: 0.9, pose: midway(bend), at: once(() => { if (b) b.state.taken = true }, 0.55) })
          S.push({ d: long, props: ['guitar'], mood: 'happy', pose: (_u, t) => ({ sLx: -1.1, sLz: 0.5, eL: -1.2, sRx: -0.5, eR: -1.2 + Math.sin(t / 85) * 0.35, sRz: -0.2, nx: 0.12 + Math.max(0, Math.sin(t / 320)) * 0.14, nz: 0.15, kL: 0.15 + Math.max(0, Math.sin(t / 320)) * 0.25 }) })
          S.push({ d: 0.9, exit: true, props: ['guitar'], pose: midway(bend), at: once(() => { if (b) b.state.taken = false }, 0.5) })
          break
        }
        case 'read': {
          const shelf = T === 'bookshelf'
          if (shelf) S.push({ d: 0.9, pose: midway({ sRx: -1.8, eR: -0.2 }) })
          S.push({ d: long, props: ['book'], pose: (_u, t) => ({ sLx: -1.0, sRx: -1.0, eL: -1.0, eR: -1.0, sLz: 0.25, sRz: -0.25, nx: 0.3, ny: Math.sin(t / 1500) * 0.15 }) })
          if (shelf) S.push({ d: 0.9, exit: true, pose: midway({ sRx: -1.8, eR: -0.2 }) })
          break
        }
        case 'plant': S.push({ d: 4, props: ['can'], pose: () => ({ sRx: -1.2, eR: -0.3, spx: 0.15, nx: 0.25 }), tilt: (u) => (u > 0.15 && u < 0.85 ? 0.75 : 0) }); S.push({ d: 1.4, mood: 'happy' }); break
        case 'window': S.push({ d: long, pose: (_u, t) => ({ sLx: 0.5, sRx: 0.5, sLz: 0.25, sRz: -0.25, eL: -0.9, eR: -0.9, ny: Math.sin(t / 1500) * 0.4, nx: -0.1 }) }); break
        case 'snack': {
          S.push({ d: 0.9, pose: midway({ sRx: -1.3, eR: -0.2, sRz: 0.3 }), at: once(() => { if (b) b.state.open = true }, 0.5) })
          S.push({ d: 1.4, mood: 'wow', pose: () => ({ spx: 0.45, nx: 0.2, kL: 0.5, kR: 0.5, hLx: -0.4, hRx: -0.4, bob: -0.08, sRx: -1.3, eR: -0.3 }) })
          S.push({ d: 0.8, props: ['snack'], pose: (u) => (u < 0.6 ? { sLx: -1.2, eL: -0.3 } : {}), at: once(() => { if (b) b.state.open = false }, 0.4) })
          S.push({ d: 3, props: ['snack'], mood: 'happy', pose: (_u, t) => ({ sRx: -0.7 - Math.max(0, Math.sin(t / 300)) * 0.5, eR: -1.6, nx: -0.05 }) })
          break
        }
        case 'run': S.push({ d: long, pose: (_u, t) => run(t) }); break
        case 'sit': S.push({ d: long, pose: (_u, t) => ({ kL: SIT.kL + Math.sin(t / 400) * 0.25, kR: SIT.kR - Math.sin(t / 400) * 0.25, ny: Math.sin(t / 2000) * 0.5 }) }); break
        case 'nap': S.push({ d: long, mood: 'sleep', pose: (_u, t) => ({ nx: 0.35, nz: 0.2, spx: -0.1, bob: Math.sin(t / 1200) * 0.01 }) }); break
        case 'sleep': S.push({ d: rnd(35, 60), mood: 'sleep', start: () => say('sleep'), pose: () => (bot.base === 'lie' ? { ny: 0.3, sLz: -0.4, sRz: 0.4 } : { nx: 0.4, nz: 0.25, spx: -0.1 }) }); break
      }
      if (!S.length) S.push({ d: 2 })
    }
    function script(sp: Spot): Step[] {
      const S: Step[] = []
      const b = sp.item ? built[sp.item] : undefined
      const ap = approach(sp)
      const mount = sp.seat > 0 || !!sp.lie || (sp.lift ?? 0) > 0
      const top = sp.lie ? 0.66 : sp.seat > 0 ? sp.seat - HIP + 0.05 : sp.lift ?? 0
      if (mount) {
        // turn around, crouch, hop up
        S.push({ d: 0.4, pose: () => CROUCH, start: () => (bot.yawTo = sp.yaw) })
        S.push({ d: 0.6, moving: true, at: (u) => { const e = ease(u); bot.x = lerp(ap.x, sp.x, e); bot.z = lerp(ap.z, sp.z, e); bot.y = lerp(0, top, e) + bell(u) * 0.35 }, pose: (u) => (u < 0.55 ? TUCK : mix(TUCK, sp.seat > 0 ? SIT : STAND, (u - 0.55) / 0.45)), end: () => { bot.base = sp.seat > 0 ? 'sit' : 'stand'; bot.yTo = top } })
      }
      if (sp.lie) S.push({ d: 1.0, start: () => { bot.lieTo = 1; bot.base = 'lie' }, at: (u) => (bot.yTo = lerp(0.66, sp.lift ?? 0.86, u)) })
      core(S, sp, b)
      if (sp.lie) S.push({ d: 1.0, exit: true, start: () => { bot.lieTo = 0; bot.base = 'stand' }, at: (u) => (bot.yTo = lerp(sp.lift ?? 0.86, 0.66, u)) })
      if (mount) S.push({ d: 0.55, exit: true, moving: true, start: () => { bot.base = 'stand'; bot.yawTo = sp.yaw }, at: (u) => { const e = ease(u); bot.x = lerp(sp.x, ap.x, e); bot.z = lerp(sp.z, ap.z, e); bot.y = lerp(top, 0, e) + bell(u) * 0.25 }, pose: (u) => (u < 0.6 ? TUCK : mix(TUCK, STAND, (u - 0.6) / 0.4)), end: () => { bot.y = 0; bot.yTo = 0 } })
      return S
    }
    const arrive = (now: number) => {
      const sp = bot.spot
      if (!sp) { finish(now); return }
      bot.mode = 'act'; bot.yawTo = sp.yaw; bot.v = 0
      bot.steps = script(sp); bot.si = 0; startStep(now)
      if (!['tv', 'lamp', 'fish', 'music', 'sleep'].includes(sp.act)) say(sp.item || sp.act === 'dance' ? sp.act : 'idle')
    }

    // ---------- deciding what to do next
    const choose = (now: number) => {
      const roll = Math.random()
      const of = (a: Act) => spots.filter((s) => s.act === a)
      const lamps = of('lamp'), lampOn = (s: Spot) => !!built[s.item]?.state.on
      if (phase === 'evening' && roll < 0.6) { const off = lamps.filter((s) => !lampOn(s)); if (off.length) return go(off[0]) }
      if (night()) {
        // lights off, then bed (the bed first, then anything comfy)
        const on = lamps.filter(lampOn); if (on.length && roll < 0.9) return go(on[0])
        const beds = spots.filter((s) => s.lie), comfy = [...of('nap'), ...of('tv'), ...of('read').filter((s) => s.seat > 0)]
        const place = beds[0] || comfy[Math.floor(Math.random() * comfy.length)]
        if (place && roll < 0.85) { go({ ...place, act: 'sleep' }); say('yawn'); return }
      }
      if ((phase === 'day' || phase === 'morning') && roll < 0.4) { const on = lamps.filter(lampOn); if (on.length) return go(on[0]) }
      if (phase === 'morning' && now - bot.coffeeAt > 600000) {
        const cm = of('coffee')
        if (cm.length) { go(cm[0]); say('walk'); return }
        if (!cm.length && now - bot.askedCoffee > 120000) { bot.askedCoffee = now; say('nocoffee') }
      }
      const pool = spots.filter((s) => s.act !== 'lamp' && (night() || s.act !== 'nap' || roll < 0.3))
      if (!pool.length || roll < 0.15) {
        go({ x: rnd(-3.5, 3.5), z: rnd(-3.5, 3.5), yaw: rnd(0, Math.PI * 2), face: 0, act: roll < 0.07 && !night() ? 'dance' : 'sit', item: '', seat: -1 })
      } else go(pool[Math.floor(Math.random() * pool.length)])
      say('walk')
    }

    // ---------- screens: the TV, computers, the arcade
    const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, t, x: c.getContext('2d')!, at: -1 } }
    const tex = { tv: mk(160, 90), pc: mk(160, 90), retro: mk(160, 120), game: mk(160, 120) }
    const draw = (k: keyof typeof tex, t: number) => {
      const T = tex[k]; if (T.at === t) return T.t; T.at = t
      const x = T.x, w = T.c.width, h = T.c.height
      if (k === 'tv') {
        const hue = (t / 40) % 360
        const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, `hsl(${hue},80%,45%)`); g.addColorStop(1, `hsl(${(hue + 80) % 360},80%,30%)`)
        x.fillStyle = g; x.fillRect(0, 0, w, h)
        x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(80 + Math.sin(t / 500) * 50, 50 + Math.cos(t / 300) * 15, 10, 0, Math.PI * 2); x.fill()
        x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 78, w, 12)
      } else if (k === 'pc') {
        x.fillStyle = '#0e0b16'; x.fillRect(0, 0, w, h); x.fillStyle = '#b026ff'; x.fillRect(0, 0, w, 10)
        const lines = Math.floor(t / 180) % 14
        for (let i = 0; i < lines; i++) { x.fillStyle = i % 3 ? '#9ff7ff' : '#ffd36e'; x.fillRect(8 + (i % 4) * 6, 16 + i * 5, 30 + ((i * 37) % 90), 2.5) }
        // the mouse pointer
        x.fillStyle = '#fff'; const px = 110 + Math.sin(t / 420) * 30, py = 50 + Math.cos(t / 610) * 20
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + 7, py + 12); x.lineTo(px + 2, py + 10); x.closePath(); x.fill()
      } else if (k === 'retro') {
        x.fillStyle = '#071408'; x.fillRect(0, 0, w, h); x.fillStyle = '#2bff6b'; x.font = '10px monospace'
        const n = Math.floor(t / 250) % 11
        for (let i = 0; i < n; i++) x.fillText(['C:\\> ZEET.EXE', 'LOADING...', 'HELLO WORLD', '10 PRINT "W"', '20 GOTO 10', 'W W W W W W', 'OK', 'READY.', 'RUN', 'VIBES: 100%', '_'][i], 8, 14 + i * 10)
        if (Math.floor(t / 400) % 2) x.fillRect(8, 14 + n * 10 - 8, 6, 9)
      } else {
        x.fillStyle = '#0b0716'; x.fillRect(0, 0, w, h)
        x.fillStyle = '#2a1f45'; for (let i = 0; i < 6; i++) x.fillRect(((i * 40 - t / 12) % 200 + 200) % 200 - 20, 30 + (i % 3) * 15, 24, 4)
        x.fillStyle = '#ff4fa3'; x.fillRect(0, 96, w, 4)
        const jump = Math.max(0, Math.sin(t / 260)) * 30
        x.fillStyle = '#9ff7ff'; x.fillRect(30, 80 - jump, 14, 16)
        x.fillStyle = '#ffd36e'; for (let i = 0; i < 3; i++) x.fillRect(((i * 70 - t / 6) % 220 + 220) % 220 - 20, 84, 10, 12)
        x.fillStyle = '#fff'; x.font = 'bold 10px monospace'; x.fillText('SCORE ' + Math.floor(t / 50) % 100000, 8, 12)
      }
      T.t.needsUpdate = true; return T.t
    }
    const screens = (t: number) => {
      for (const b of Object.values(built)) for (const s of b.screens) {
        const on = !!b.state.on
        if (on) { s.mat.map = draw(s.kind, t); s.mat.color.set('#ffffff') } else { s.mat.map = s.idle || null; s.mat.color.set(s.idle ? '#ffffff' : s.off) }
        s.mat.needsUpdate = true
      }
    }

    // tests (and the curious) can peek at what the bot is up to
    const typeOf = (sp: Spot | null) => (sp?.item ? built[sp.item]?.item.type ?? null : null)
    const anyOn = (types: string[], k: 'on' | 'playing') => Object.values(built).filter((b) => types.includes(b.item.type) && b.state[k]).length
    const spotOf = (type: string) => spots.find((p) => built[p.item]?.item.type === type)
    const checkPhase = (force = false) => {
      const p = phaseOf(roomHour()); if (p === phase && !force) return
      const was = phase
      phase = p; applyLight()
      if (force && was !== p) for (const b of Object.values(built)) if (LAMPS.includes(b.item.type)) b.state.on = p === 'evening' || p === 'night'
      rebuild(live.current.layout)
      if (force) { reset(); bot.mugUntil = 0 }
    }
    ;(el as unknown as { __bot: unknown }).__bot = {
      state: () => ({
        mode: bot.mode, act: bot.mode === 'act' ? bot.spot?.act ?? null : null, item: bot.mode === 'act' ? typeOf(bot.spot) : null, going: typeOf(bot.spot),
        mug: rig.props.mug.visible, phase, lie: bot.lie > 0.5, seated: bot.base === 'sit', props: (Object.keys(rig.props) as Prop[]).filter((p) => rig.props[p].visible),
        tv: anyOn(['tv'], 'on') > 0, lamps: anyOn(LAMPS, 'on'), music: anyOn(['record_player'], 'playing') > 0,
        fed: Object.values(built).some((b) => (b.state.feedUntil || 0) > performance.now()), screen: anyOn(['desk', 'laptop_desk', 'retro_pc', 'gaming_rig', 'arcade'], 'on') > 0,
        path: bot.path.length, y: +bot.y.toFixed(2),
      }),
      send: (type: string) => { const s = spotOf(type); if (!s) return false; reset(); const ap = approach(s); bot.x = ap.x; bot.z = ap.z + 0.01; go(s); return true },
      pos: () => ({ x: +bot.x.toFixed(2), z: +bot.z.toFixed(2), yaw: +bot.yaw.toFixed(2), v: +bot.v.toFixed(2), path: bot.path.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) }),
      tap: (type: string) => { const s = spotOf(type); if (s) interrupt(s, performance.now()); return !!s },
      hour: (h: number) => { (window as unknown as { __zeetRoomHour?: number }).__zeetRoomHour = h; checkPhase(true) },
      focus: (on: boolean) => { orbit.follow = on; orbit.r = on ? 6.5 : 17; if (on) { orbit.az = bot.yaw; orbit.pol = 1.15 } if (!on) { orbit.tx = 0; orbit.tz = 0 } },
    }
    const phaseTimer = setInterval(() => checkPhase(), 30000)

    // ---------- input: orbit, zoom, tap the bot, tap a thing to send the bot there, drag furniture
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
    const toNdc = (e: PointerEvent | MouseEvent) => { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera) }
    const itemAt = (): string | null => {
      const hits = ray.intersectObjects(Object.values(built).map((b) => b.group).filter((g) => g.visible), true)
      for (const h of hits) { let o: THREE.Object3D | null = h.object; while (o && !o.userData.itemId) o = o.parent; if (o) return o.userData.itemId }
      return null
    }
    const pointers = new Map<number, { x: number; y: number }>()
    let drag: { id: string | null; sx: number; sy: number; moved: boolean; pinch?: number } | null = null
    const down = (e: PointerEvent) => {
      renderer.domElement.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; drag = { id: null, sx: 0, sy: 0, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) }; return }
      toNdc(e)
      const id = live.current.decorating ? itemAt() : null
      drag = { id: id && id === live.current.selected ? id : null, sx: e.clientX, sy: e.clientY, moved: false }
    }
    const move = (e: PointerEvent) => {
      if (!drag || !pointers.has(e.pointerId)) return
      const prev = pointers.get(e.pointerId)!
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (drag.pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y)
        orbit.r = Math.min(24, Math.max(4, orbit.r * (drag.pinch / d))); drag.pinch = d; return
      }
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) drag.moved = true
      if (!drag.moved) return
      if (drag.id) {
        toNdc(e)
        if (ray.ray.intersectPlane(floorPlane, hit)) {
          const b = built[drag.id]
          const it = snapWall({ ...b.item, x: Math.round(hit.x * 10) / 10, z: Math.round(hit.z * 10) / 10 })
          b.group.position.set(it.x, 0, it.z); b.group.rotation.y = -it.rot * (Math.PI / 2); b.item = it
          selBox.setFromObject(b.group)
        }
      } else {
        orbit.az -= (e.clientX - prev.x) * 0.008
        orbit.pol = Math.min(1.35, Math.max(0.35, orbit.pol - (e.clientY - prev.y) * 0.006))
      }
    }
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (!drag) return
      const d = drag
      if (pointers.size === 0) drag = null
      if (d.pinch) return
      if (d.id && d.moved) { const it = built[d.id].item; live.current.onMove(d.id, it.x, it.z); return }
      if (!d.moved) {
        toNdc(e)
        const bh = ray.intersectObject(rig.root, true)
        if (bh.length) { bot.wave = performance.now() + 1600; live.current.onBotTap(); return }
        if (live.current.decorating) live.current.onSelect(itemAt())
        else {
          const id = itemAt()
          const sp = id && (spots.find((p) => p.item === id) || (built[id]?.item.type === 'tv' ? spots.find((p) => p.act === 'tv') : undefined))
          if (sp) { interrupt(night() && (sp.act === 'nap' || sp.lie) ? { ...sp, act: 'sleep' } : sp, performance.now()); say('go') }
        }
      }
    }
    const wheel = (e: WheelEvent) => { e.preventDefault(); orbit.r = Math.min(24, Math.max(4, orbit.r * (1 + Math.sign(e.deltaY) * 0.08))) }
    const cv = renderer.domElement
    cv.style.touchAction = 'none'
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
    cv.addEventListener('wheel', wheel, { passive: false })

    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; if (!orbit.follow) orbit.r = Math.max(orbit.r, w < h ? 19 : 15); camera.updateProjectionMatrix() }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()

    // ---------- the loop
    let raf = 0, last = performance.now()
    const headPos = new THREE.Vector3()
    const ALL_PROPS = Object.keys(rig.props) as Prop[]
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.25, (now - last) / 1000) // slow phones still walk at full speed; last = now
      const t = now
      if (orbit.follow) { orbit.tx += (bot.x - orbit.tx) * 0.08; orbit.tz += (bot.z - orbit.tz) * 0.08 }
      placeCam()
      // cutaway: hide the walls between you and the room (and anything hanging on them)
      if (shell) {
        const hidden = new Set<string>()
        if (camera.position.z > HALF) hidden.add('front'); if (camera.position.z < -HALF) hidden.add('back')
        if (camera.position.x > HALF) hidden.add('right'); if (camera.position.x < -HALF) hidden.add('left')
        for (const w of shell.walls) w.mesh.visible = !hidden.has(w.side)
        for (const b of Object.values(built)) { const w = cat(b.item.type)?.wall ? wallOf(b.item) : null; b.group.visible = !w || !hidden.has(w) }
      }

      // ----- the bot's brain + body
      const tgt: J = { ...(bot.base === 'sit' ? SIT : bot.base === 'lie' ? LIE : STAND) }
      let mood: Mood | undefined, held: Prop[] = [], tilt = 0, fast = false
      if (bot.mode === 'idle') {
        if (now > bot.until) choose(now)
        // standing around: breathe, shift weight, look about (and sometimes at you)
        if (now > bot.lookAt) {
          bot.lookAt = now + rnd(2000, 5000)
          if (Math.random() < 0.3) { const a = wrap(Math.atan2(camera.position.x - bot.x, camera.position.z - bot.z) - bot.yaw); bot.look = { x: -0.1, y: Math.max(-0.9, Math.min(0.9, a)) } }
          else bot.look = { x: rnd(-0.12, 0.2), y: rnd(-0.7, 0.7) }
        }
        Object.assign(tgt, { ny: bot.look.y, nx: bot.look.x + (night() ? 0.2 : 0), spx: night() ? 0.12 : 0, hLz: -0.03 + Math.sin(t / 2100) * 0.04, hRz: 0.03 + Math.sin(t / 2100) * 0.04, spz: Math.sin(t / 2100) * 0.03, sLx: 0.05 + Math.sin(t / 1300) * 0.04, sRx: 0.05 - Math.sin(t / 1300) * 0.04 })
        if (night() && now > bot.yawnAt) { bot.yawnAt = now + 20000; bot.yawnUntil = now + 1500; say('yawn') }
        if (now < bot.yawnUntil) { Object.assign(tgt, { sLz: -2.4, sRz: 2.4, eL: -1.2, eR: -1.2, nx: -0.3 }); mood = 'wow' }
      } else if (bot.mode === 'walk') {
        fast = true
        let wp = bot.path[0]
        while (wp && bot.path.length > 1 && Math.hypot(wp.x - bot.x, wp.z - bot.z) < 0.12) { bot.path.shift(); wp = bot.path[0] }
        if (!wp) arrive(now)
        else {
          const dx = wp.x - bot.x, dz = wp.z - bot.z, d = Math.hypot(dx, dz)
          let rest = d
          for (let i = 1; i < bot.path.length; i++) rest += Math.hypot(bot.path[i].x - bot.path[i - 1].x, bot.path[i].z - bot.path[i - 1].z)
          if (rest < 0.03) { bot.x = wp.x; bot.z = wp.z; bot.path = []; arrive(now) }
          else {
            const diff = wrap(Math.atan2(dx, dz) - bot.yaw)
            const turning = Math.abs(diff) > 1.3 && bot.v < 0.25 // turn on the spot before setting off
            bot.yaw += diff * Math.min(1, dt * (turning ? 5 : 7))
            const vmax = night() ? 0.8 : 1.3
            const vt = turning ? 0 : Math.min(vmax, rest * 1.8 + 0.2) * (Math.abs(diff) > 0.7 ? 0.45 : 1)
            bot.v += (vt - bot.v) * Math.min(1, dt * 5)
            const step = Math.min(d, bot.v * dt); bot.x += (dx / d) * step; bot.z += (dz / d) * step
            bot.gait += step * 6.5 + (turning ? dt * 7 : 0)
            const a = Math.min(1, (bot.v + (turning ? 0.35 : 0)) / 0.7), s = Math.sin(bot.gait)
            Object.assign(tgt, {
              hLx: s * 0.55 * a, hRx: -s * 0.55 * a, kL: 0.08 + Math.max(0, -s) * 0.75 * a, kR: 0.08 + Math.max(0, s) * 0.75 * a,
              sLx: -s * 0.45 * a, sRx: s * 0.45 * a, eL: -0.45, eR: -0.45, bob: -Math.abs(Math.cos(bot.gait)) * 0.03 * a,
              spz: s * 0.04 * a, spx: 0.04 * a + (night() ? 0.1 : 0), nx: night() ? 0.2 : 0.03, ny: -diff * 0.3,
            })
          }
        }
        bot.y += (0 - bot.y) * Math.min(1, dt * 8)
      }
      let step: Step | undefined
      if (bot.mode === 'act') {
        step = bot.steps[bot.si]
        if (!step) finish(now)
        else {
          const u = Math.min(1, (now - bot.st) / (step.d * 1000))
          Object.assign(tgt, step.pose?.(u, t) || {})
          step.at?.(u, t)
          mood = step.mood; held = step.props || []; tilt = step.tilt?.(u, t) ?? 0
          fast = !!step.moving
          if (u >= 1) { step.end?.(); bot.si++; if (bot.si >= bot.steps.length) finish(now); else startStep(now) }
        }
        bot.yaw += wrap(bot.yawTo - bot.yaw) * Math.min(1, dt * 6)
        if (!step?.moving) bot.y += (bot.yTo - bot.y) * Math.min(1, dt * 6)
      }
      bot.lie += (bot.lieTo - bot.lie) * Math.min(1, dt * 3)
      // the morning coffee: carried around and sipped
      if (now < bot.mugUntil && bot.mode !== 'act' && now >= bot.yawnUntil) {
        const sip = now % 7000 < 1200
        held = [...held, 'mug']; tgt.sRx = sip ? -0.95 : -0.45; tgt.eR = sip ? -2.1 : -1.35; tgt.sRz = -0.05; tilt = sip ? -0.5 : 0
        if (sip) tgt.nx = -0.15
      }
      // tapped: wave back
      if (now < bot.wave) { tgt.sRz = 2.7; tgt.sRx = -0.2; tgt.eR = -0.4 + Math.sin(t / 90) * 0.5; mood = 'love' }
      // ease every joint toward where it wants to be
      const k = 1 - Math.exp(-dt * (fast ? 22 : 9))
      for (const key of JKEYS) cur[key] += (tgt[key] - cur[key]) * k
      setJ(rig, cur)
      rig.root.position.set(bot.x, bot.y, bot.z); rig.root.rotation.y = bot.yaw; rig.root.rotation.x = -bot.lie * Math.PI / 2
      for (const p of ALL_PROPS) rig.props[p].visible = held.includes(p)
      rig.root.updateMatrixWorld(true)
      for (const p of rig.upright) if (rig.props[p].visible) keepLevel(rig, p, tilt)
      // face: mood, blinks, tired at night, talking when its bubble is up
      let m: Mood = mood || (night() ? 'tired' : 'look')
      if ((m === 'look' || m === 'tired') && t % 3900 < 140) m = 'blink'
      if (m !== 'sleep' && live.current.talking && Math.floor(t / 130) % 2) m = 'talk'
      if (rig.face.map !== faces[m]) { rig.face.map = faces[m]; rig.face.needsUpdate = true }
      rig.heart.color.copy(heartBase).multiplyScalar(0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t / (m === 'happy' || m === 'love' ? 180 : 450))))
      rig.tip.color.copy(heartBase).multiplyScalar(t % 2400 < 200 ? 1.6 : 0.8)

      // ----- the things in the room
      const playing = Object.values(built).some((b) => b.item.type === 'record_player' && b.state.playing)
      for (const b of Object.values(built)) if (b.item.type === 'speaker') b.state.on = playing
      screens(t)
      const using = bot.mode === 'act' ? bot.spot?.item : null
      for (const [id, b] of Object.entries(built)) b.anim?.(t, using === id)

      // speech bubble follows its head
      const bub = live.current.bubble.current
      if (bub) {
        rig.head.getWorldPosition(headPos); headPos.y += 0.85; headPos.project(camera)
        const r = cv.getBoundingClientRect()
        bub.style.transform = `translate(${((headPos.x + 1) / 2) * r.width}px, ${((1 - headPos.y) / 2) * r.height}px) translate(-50%, -100%)`
      }
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(tick)
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick) } }
    document.addEventListener('visibilitychange', vis)

    return () => {
      cancelAnimationFrame(raf); clearInterval(phaseTimer); ro.disconnect(); document.removeEventListener('visibilitychange', vis)
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel)
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      renderer.dispose(); renderer.forceContextLoss(); cv.remove(); api.current = null
    }
  }, [])

  useEffect(() => { api.current?.rebuild(props.layout) }, [props.layout])
  useEffect(() => { api.current?.select(props.selected) }, [props.selected])
  return <div ref={host} className="botroom-canvas" />
}
