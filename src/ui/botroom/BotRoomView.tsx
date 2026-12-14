// The live 3D Bot Room: draws the room, gives the bot its little life, and lets you move furniture.
// The bot walks around furniture, hops up onto seats, and does things step by step (grab the remote, click the TV on,
// watch, click it off, hop down). Every frame a target pose is worked out and the joints ease toward it, so it moves smoothly.
// Loaded lazily (three.js is big), only when someone opens a Bot Room.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'
import { buildItem, buildShell, cat, snapWall, roomHour, phaseOf, HALF, DEFAULT_LAYOUT, LAMPS, TABLE_TOP, type Act, type Built, type Phase, type Screen } from './scene'
import { drawConsole, drawSky, drawWeather } from './screens'
import type { Weather } from '../../lib/weather'
import { SOCIALS } from '../../lib/levels'
import { buildBot, LiveFace, setJ, keepLevel, mix, STAND, SIT, LIE, TUCK, CROUCH, JKEYS, HIP, type J, type Prop, type Mood } from './bot'
import { makeGrid, findPath, type Box, type Pt } from './path'

export type Say = Act | 'walk' | 'idle' | 'yawn' | 'nocoffee' | 'go' | 'lights_on' | 'lights_off' | 'feed' | 'tv_on' | 'music_on' | 'stretch' | 'console_on' | 'pet_dog' | 'feed_snake' | 'feed_chameleon' | 'feed_bird' | 'feed_cat' | 'feed_dog' | 'oil' | 'creaky' | `item:${string}` | `social:${string}`
/** a gang member's bot hanging out in the room */
export type Guest = { id: string; color: string; style?: string; talking: boolean }
export type TvMode = 'off' | 'video' | 'weather' | 'console'
export type ViewProps = {
  layout: RoomLayout
  botColor: string
  /** one of BOT_STYLES */
  botStyle?: string
  /** how your bot feels (changes its face): from BotCare */
  botMood?: 'happy' | 'meh' | 'sad' | 'grumpy' | 'creaky'
  /** 0 oiled, 1 needs oil today, 2 overdue: slower, stiffer, stops now and then */
  creaky?: number
  /** the owner's socials (from their profile): the bot sometimes pulls one up on its computer */
  socials?: { id: string; handle: string }[]
  decorating: boolean
  selected: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, z: number) => void
  onBotTap: () => void
  /** byYou: the bot is doing what you asked (tapped a thing / the pet menu) in the last minute */
  onAct: (act: Say, byYou?: boolean) => void
  bubble: React.RefObject<HTMLDivElement | null>
  talking?: boolean
  /** live voice levels (0..1) by user id, when the gang is talking out loud */
  voice?: React.RefObject<Record<string, number>>
  /** 0..1: how grown the plants are (they grow a bit every day) */
  grow?: number
  /** the TV as you set it with the remote: which channel, and whether you turned it on yourself */
  tv?: { channel: number; power: boolean; weather: Weather | null }
  /** the video player sits under the canvas; the room cuts a hole where the TV screen is */
  tvEl?: React.RefObject<HTMLDivElement | null>
  onTv?: (mode: TvMode) => void
  guests?: Guest[]
  guestEls?: React.RefObject<Record<string, HTMLDivElement | null>>
  onDoor?: () => void
  /** tapping the robo cat or dog asks first: pet it or feed it (x, y = where you tapped, on screen) */
  onPetTap?: (id: string, type: string, x: number, y: number) => void
  /** BotRoom calls this to send the bot to an item to do something there (feed a pet) */
  doRef?: React.MutableRefObject<((id: string, act: 'pet' | 'feed') => void) | null>
  /** who's watching (you) and whose room it is: in your own room the main bot is yours, in a friend's it's your guest bot */
  meId?: string
  hostId?: string
  /** first person: the camera sits in your bot's head and your phone (or a drag) turns it */
  fpv?: boolean
  /** the phone's raw orientation (deviceorientation alpha/beta/gamma + screen angle), null = no sensor */
  fpvOri?: React.MutableRefObject<{ a: number; b: number; g: number; o: number } | null>
  /** where everybody else's bot is and where it's looking (from the room channel) */
  poses?: React.MutableRefObject<Record<string, Pose>>
  /** where your bot is and looks, ~6 times a second, for the gang */
  onPose?: (p: Pose) => void
  /** BotRoom calls this to point first person straight ahead again */
  recenterRef?: React.MutableRefObject<(() => void) | null>
  /** emotes by bot id (yours and the gang's), from the emote wheel */
  emotes?: React.MutableRefObject<Record<string, EmoteAt>>
  /** first-person D-pad: f = forward (+1) / back (-1), r = turn right (+1) / left (-1) */
  dpad?: React.MutableRefObject<{ f: number; r: number }>
  /** first-person zoom, 1 = normal; pinch / wheel in first person change it through onZoom */
  zoom?: React.MutableRefObject<number>
  onZoom?: (z: number) => void
}
export type Pose = { id: string; x: number; z: number; yaw: number; pitch: number; at?: number }
/** emotes from the emote wheel: how long each one lasts (ms) */
export const EMOTES = { wave: 2200, dance: 4200, jump: 1900, spin: 1800, heart: 2800, laugh: 2600, flex: 2400, bow: 2200 } as const
export type Emote = keyof typeof EMOTES
export type EmoteAt = { k: Emote; at: number }
/** an emote's body pose at u (0..1 through it); returns the face, a hop up and an extra turn */
function emotePose(k: Emote, u: number, t: number, tgt: J): { mood: Mood; dy: number; yaw: number } {
  const s = Math.sin
  switch (k) {
    case 'wave': Object.assign(tgt, { sRz: 2.7, sRx: -0.2, eR: -0.4 + s(t / 90) * 0.5, ny: 0.15 }); return { mood: 'happy', dy: 0, yaw: 0 }
    case 'dance': {
      const b = s(t / 170)
      Object.assign(tgt, { sLz: -(1.5 + b), sRz: 1.5 - b, eL: -0.9, eR: -0.9, spz: b * 0.14, ny: b * 0.3, kL: 0.25 + Math.max(0, b) * 0.4, kR: 0.25 + Math.max(0, -b) * 0.4, hLx: -Math.max(0, b) * 0.35, hRx: -Math.max(0, -b) * 0.35, bob: -Math.abs(s(t / 170)) * 0.06 })
      return { mood: 'happy', dy: 0, yaw: s(t / 700) * 0.4 }
    }
    case 'jump': {
      if (u < 0.3) { Object.assign(tgt, { kL: 1, kR: 1, hLx: -0.7, hRx: -0.7, bob: -0.14, sLx: 0.7, sRx: 0.7, spx: 0.25 }); return { mood: 'look', dy: 0, yaw: 0 } }
      const a = (u - 0.3) / 0.55
      Object.assign(tgt, a < 1 ? { sLz: -2.7, sRz: 2.7, kL: 0.3, kR: 0.3, hLx: -0.2, hRx: -0.2, nx: -0.2 } : { kL: 0.6, kR: 0.6, hLx: -0.4, hRx: -0.4, bob: -0.06 })
      return { mood: 'wow', dy: a < 1 ? bell(a) * 0.6 : 0, yaw: 0 }
    }
    case 'spin': Object.assign(tgt, { sLz: -1.45, sRz: 1.45, eL: -0.1, eR: -0.1, nx: -0.1 }); return { mood: 'happy', dy: bell(u) * 0.1, yaw: ease(u) * Math.PI * 2 }
    case 'heart': Object.assign(tgt, { sLz: -2.5, sRz: 2.5, sLx: -0.3, sRx: -0.3, eL: -1.7, eR: -1.7, nz: s(t / 320) * 0.12, nx: -0.1 }); return { mood: 'love', dy: 0, yaw: 0 }
    case 'laugh': Object.assign(tgt, { spx: -0.12 + s(t / 65) * 0.07, nx: -0.35, sLx: -0.55, sRx: -0.55, eL: -1.5, eR: -1.5, bob: s(t / 65) * 0.015 }); return { mood: 'happy', dy: 0, yaw: 0 }
    case 'flex': { const p = 0.15 * s(t / 160); Object.assign(tgt, { sLz: -1.55, sRz: 1.55, sLx: -0.1, sRx: -0.1, eL: -2.0 - p, eR: -2.0 - p, spx: -0.08, nx: -0.15, kL: 0.15, kR: 0.15 }); return { mood: 'grumpy', dy: 0, yaw: 0 } }
    case 'bow': { const b = bell(Math.min(1, u * 1.25)); Object.assign(tgt, { spx: 0.75 * b, nx: 0.35 * b, sRx: -1.0 * b, eR: -1.7 * b, sLx: 0.35 * b, hLx: -0.25 * b, hRx: -0.25 * b }); return { mood: 'happy', dy: 0, yaw: 0 } }
  }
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
  const s = Math.sin(t / 280)
  return { sLz: -1.3 - s * 0.45, sRz: 1.3 - s * 0.45, sLx: -0.3, sRx: -0.3, eL: -0.9, eR: -0.9, bob: -Math.abs(s) * 0.07, spz: Math.sin(t / 560) * 0.14, nz: s * 0.15, kL: 0.2 + Math.max(0, s) * 0.45, kR: 0.2 + Math.max(0, -s) * 0.45, hLx: -Math.max(0, s) * 0.3, hRx: -Math.max(0, -s) * 0.3 }
}
const groove = (t: number): Partial<J> => {
  const s = Math.sin(t / 360)
  return { nx: Math.max(0, s) * 0.25, bob: -Math.abs(s) * 0.05, kL: 0.15 + Math.abs(s) * 0.3, kR: 0.15 + Math.abs(s) * 0.3, hLx: -Math.abs(s) * 0.15, hRx: -Math.abs(s) * 0.15, sLz: -0.35 - Math.abs(s) * 0.2, sRz: 0.35 + Math.abs(s) * 0.2, eL: -1.2, eR: -1.2, sLx: -0.4, sRx: -0.4, spz: Math.sin(t / 500) * 0.08 }
}
const run = (t: number): Partial<J> => {
  const s = Math.sin(t / 110)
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
    const orbit = { az: Math.PI / 4, pol: 1.0, r: 17, tx: 0, ty: 0.9, tz: 0, follow: false, azTo: null as number | null }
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
    type Seat = { x: number; z: number; yaw: number; h: number; main: boolean; by: string | null }
    let seats: Seat[] = []
    let grid = makeGrid([])
    // canvases for the TV (weather, console) and the sky outside
    const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, t, x: c.getContext('2d')!, at: -1 } }
    const skyT = mk(256, 192), wxT = mk(320, 180), conT = mk(320, 180)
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
        if (b.grow) b.grow.scale.setScalar(0.35 + 0.65 * Math.min(1, Math.max(0, live.current.grow ?? 1)))
        if (b.sky) { b.sky.map = skyT.t; b.sky.needsUpdate = true }
        if (it.type === 'game_console' && b.pad) {
          // the console stands by the TV; its controller waits on the closest coffee table (if there's one in the room)
          const tb = L.items.filter((o) => TABLE_TOP[o.type]).sort((p, q) => (p.type === 'coffee_table' ? 0 : 1) - (q.type === 'coffee_table' ? 0 : 1) || Math.hypot(p.x - it.x, p.z - it.z) - Math.hypot(q.x - it.x, q.z - it.z))[0]
          if (tb) {
            const pad = b.pad
            b.group.remove(pad); room.add(pad)
            pad.position.set(tb.x + 0.15, TABLE_TOP[tb.type] + 0.025, tb.z + 0.1); pad.rotation.y = -tb.rot * (Math.PI / 2) + 0.35
          }
        }
        if (c?.spot) {
          const a = -it.rot * (Math.PI / 2)
          const sx = it.x + c.spot.dx * Math.cos(a) + c.spot.dz * Math.sin(a)
          const sz = it.z - c.spot.dx * Math.sin(a) + c.spot.dz * Math.cos(a)
          const nearChair = (c.spot.act === 'computer' || (c.spot.act === 'game' && it.type !== 'arcade')) && L.items.some((o) => (o.type === 'chair' || o.type === 'stool') && Math.hypot(o.x - sx, o.z - sz) < 1.2)
          spots.push({ x: sx, z: sz, yaw: a + c.spot.face, face: c.spot.face, act: c.spot.act, item: it.id, seat: c.spot.seat ?? (nearChair ? 0.7 : 0), lift: c.spot.lift, lie: c.spot.lie })
        }
      }
      // the game console: play it from the seats that face the TV
      const con = Object.values(built).find((b) => b.item.type === 'game_console')
      if (con) for (const sp of spots.filter((p) => p.act === 'tv')) spots.push({ ...sp, act: 'console', item: con.item.id })
      // seats for visiting bots: the spots you sit on (a couch has room for three)
      seats = []
      for (const sp of spots) {
        if (!(sp.seat > 0) || sp.act === 'console') continue
        const couch = built[sp.item]?.item.type === 'couch'
        for (const off of couch ? [0, -0.95, 0.95] : [0]) {
          const ox = Math.cos(sp.yaw) * off, oz = -Math.sin(sp.yaw) * off
          seats.push({ x: sp.x + ox, z: sp.z + oz, yaw: sp.yaw, h: sp.seat, main: off === 0, by: null })
        }
      }
      // what the bot has to walk around
      room.updateMatrixWorld(true)
      for (const b of Object.values(built)) {
        if (cat(b.item.type)?.wall || b.item.type === 'rug' || b.item.type === 'rug_round' || b.item.type === 'disco_ball' || (b.item.type === 'game_console' && b.group.position.y > 0)) continue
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
    const rig = buildBot(live.current.botColor, accent, live.current.botStyle)
    scene.add(rig.root)
    const face = new LiveFace('#9ff7ff')
    rig.face.map = face.tex
    const heartBase = new THREE.Color(accent)
    const cur: J = { ...STAND }
    const bot = {
      x: 1.5, z: -1, yaw: 0, yawTo: 0, y: 0, yTo: 0, lie: 0, lieTo: 0, v: 0, gait: 0,
      mode: 'idle' as 'idle' | 'walk' | 'act', base: 'stand' as 'stand' | 'sit' | 'lie',
      spot: null as Spot | null, path: [] as Pt[], steps: [] as Step[], si: 0, st: 0, until: 0, next: null as Spot | null,
      mugUntil: 0, coffeeAt: -1e9, askedCoffee: -1e9, yawnAt: 0, yawnUntil: 0, wave: 0, lookAt: 0, look: { x: 0, y: 0 },
    }
    let askedUntil = 0
    const say = (a: Say) => live.current.onAct(a, performance.now() < askedUntil)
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
      bot.mode = 'idle'; bot.steps = []; bot.spot = null; bot.until = now + rnd(3000, 7000)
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
      if (sp.act === 'look') { S.push({ d: 900 }); return }
      const T = b?.item.type || ''
      const long = rnd(16, 30)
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
        case 'console': {
          if (!b) break
          const tv = nearest('tv', sp)
          const lean = { spx: 0.4, nx: 0.25, sRx: -1.15, eR: -0.3, sLx: -0.6 }
          S.push({ d: 1.1, pose: midway(lean), at: once(() => { b.state.taken = true; b.state.on = true; b.state.game = Math.floor(Math.random() * 3); b.state.since = performance.now(); if (tv) tv.state.on = true; say('console_on') }, 0.5) })
          S.push({ d: long + 8, props: ['pad'], mood: 'happy', pose: (_u, t) => ({ sLx: -0.85, sRx: -0.85, eL: -1.3, eR: -1.3, sLz: 0.32, sRz: -0.32, spx: 0.14 + Math.max(0, Math.sin(t / 2300)) * 0.1, nx: 0.06, nz: Math.sin(t / 320) * 0.07, ny: Math.sin(t / 1900) * 0.08 }) })
          S.push({ d: 1.0, exit: true, props: ['pad'], pose: midway(lean), at: once(() => { b.state.taken = false; b.state.on = false; if (tv) tv.state.on = false }, 0.5) })
          break
        }
        case 'computer': case 'game': {
          if (!b) break
          const arcade = T === 'arcade', seated = sp.seat > 0, m0 = b.mouse?.position.clone()
          // now and then it pulls up one of your socials on the computer
          const soc = live.current.socials?.filter((x) => x.handle.trim() && SOCIALS.some((y) => y.id === x.id)) || []
          const pickSoc = sp.act === 'computer' && soc.length && Math.random() < 0.55 ? soc[Math.floor(Math.random() * soc.length)] : null
          S.push({ d: 0.8, pose: midway({ sRx: seated ? -1.05 : -1.25, eR: -0.35 }), at: once(() => { b.state.on = true; pcSocial = pickSoc; if (pickSoc) say(`social:${pickSoc.id}`) }, 0.5) })
          S.push({
            d: long, mood: sp.act === 'game' ? 'happy' : 'look',
            pose: (_u, t) => arcade
              ? { sLx: -1.0, eL: -0.55, sLz: 0.25 + Math.sin(t / 140) * 0.1, sRx: -1.0, eR: -0.55 + Math.sin(t / 60) * 0.14, sRz: -0.2, spx: 0.08, nz: Math.sin(t / 300) * 0.07 }
              : { sLx: -0.75 + Math.sin(t / 70) * 0.05, eL: -1.0, sLz: 0.22, sRx: -0.65, eR: -1.05, sRz: -0.05 + Math.sin(t / 420) * 0.09, spx: 0.06, nx: 0.05, ny: Math.sin(t / 2600) * 0.12, nz: sp.act === 'game' ? Math.sin(t / 300) * 0.06 : 0 },
            at: (_u, t) => { if (b.mouse && m0) b.mouse.position.set(m0.x + Math.sin(t / 420) * 0.04, m0.y, m0.z + Math.cos(t / 610) * 0.03) },
            end: () => { if (b.mouse && m0) b.mouse.position.copy(m0) },
          })
          S.push({ d: 0.7, exit: true, pose: midway({ sRx: -1.05, eR: -0.35 }), at: once(() => { b.state.on = false; pcSocial = null }, 0.5) })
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
          S.push({ d: 2.4, props: ['food'], start: () => { if (b) b.state.feedUntil = performance.now() + 9000; say(T === 'snake_tank' ? 'feed_snake' : T === 'chameleon_tank' ? 'feed_chameleon' : T === 'bird_cage' ? 'feed_bird' : 'feed') }, pose: (_u, t) => ({ sRx: -2.0, eR: -0.55, wR: Math.sin(t / 70) * 0.5, spx: 0.1, nx: 0.2 }), tilt: (_u, t) => Math.PI * 0.75 + Math.sin(t / 70) * 0.3 })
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
        case 'admire': {
          // look it over, then clap (presents get a little shake, the ghost says boo)
          const on = once(() => { if (b) b.state.on = true; say(`item:${T}`) }, 0.1)
          S.push({ d: 2.6, mood: 'wow', at: on, pose: (_u, t) => (T === 'presents' ? { sLx: -1.1, sRx: -1.1, eL: -0.6, eR: -0.6, sLz: 0.3, sRz: -0.3, spx: 0.25, nx: 0.2 + Math.sin(t / 60) * 0.05 } : { nx: -0.15, ny: Math.sin(t / 1200) * 0.3, sLx: 0.3, sRx: 0.3 }) })
          S.push({ d: rnd(5, 9), mood: 'happy', pose: (_u, t) => { const c = Math.max(0, Math.sin(t / 110)) * 0.25; return { sLx: -0.9, sRx: -0.9, sLz: 0.35 + c, sRz: -0.35 - c, eL: -0.8, eR: -0.8, ny: Math.sin(t / 1600) * 0.2 } } })
          S.push({ d: 0.4, exit: true, at: once(() => { if (b) b.state.on = false }, 0.5) })
          break
        }
        case 'feed': {
          // the right food for each pet: a mouse for the snake, seed for the bird, cat food, dog kibble
          const food: Prop = T === 'snake_tank' ? 'mouse' : T === 'bird_cage' ? 'seeds' : T === 'robo_cat' ? 'catfood' : 'dogfood'
          const line: Say = T === 'snake_tank' ? 'feed_snake' : T === 'bird_cage' ? 'feed_bird' : T === 'robo_cat' ? 'feed_cat' : 'feed_dog'
          const len = T === 'snake_tank' ? 12000 : 9000
          const serve = () => { if (b) b.state.feedUntil = performance.now() + len; say(line) }
          if (T === 'snake_tank' || T === 'bird_cage') {
            // reach up over the tank / to the cage door, let go, then watch it eat
            S.push({ d: 1.1, props: [food], pose: midway({ sRx: -2.3, eR: -0.35, spx: 0.05, nx: -0.15 }) })
            S.push({ d: 0.9, props: [food], pose: () => ({ sRx: -2.3, eR: -0.35, nx: -0.15 }), tilt: (u) => (T === 'bird_cage' ? u * 1.6 : 0), end: serve })
            S.push({ d: T === 'snake_tank' ? 9 : 6, mood: 'wow', pose: (_u, t) => ({ spx: 0.2, nx: 0.12, ny: Math.sin(t / 900) * 0.3, sLx: 0.25, sRx: 0.25, sLz: 0.2, sRz: -0.2 }) })
            S.push({ d: 1.5, mood: 'happy' })
          } else {
            // kneel by the bowl and pour
            const kneel = { spx: 0.45, kL: 0.65, kR: 0.65, hLx: -0.55, hRx: -0.55, bob: -0.1, nx: 0.3 }
            S.push({ d: 1.0, props: [food], pose: midway({ ...kneel, sRx: -1.1, eR: -0.4 }) })
            S.push({ d: 1.6, props: [food], pose: () => ({ ...kneel, sRx: -1.1, eR: -0.4 }), tilt: (u) => bell(u) * 2.0, at: once(serve, 0.4) })
            S.push({ d: 6, mood: 'love', pose: (_u, t) => ({ ...kneel, ny: Math.sin(t / 1100) * 0.2, sLx: -0.2, sRx: -0.2 }) })
            S.push({ d: 0.9, exit: true, pose: midway(kneel) })
          }
          break
        }
        case 'pet': {
          const kneel = { spx: 0.45, kL: 0.65, kR: 0.65, hLx: -0.55, hRx: -0.55, bob: -0.1, nx: 0.3 }
          S.push({ d: 1.0, pose: midway(kneel), at: once(() => { if (b) b.state.on = true; say(T === 'robo_dog' ? 'pet_dog' : 'pet') }, 0.6) })
          S.push({ d: rnd(8, 14), mood: 'love', pose: (_u, t) => ({ ...kneel, sRx: -1.0 + Math.sin(t / 260) * 0.25, eR: -0.25, sRz: Math.sin(t / 260) * 0.15, sLx: -0.3 }) })
          S.push({ d: 0.9, exit: true, pose: midway(kneel), at: once(() => { if (b) b.state.on = false }, 0.5) })
          break
        }
        case 'box': {
          S.push({ d: 0.6, pose: midway({ sLx: -1.2, sRx: -1.2, eL: -1.8, eR: -1.8, spx: 0.1 }), at: once(() => { if (b) b.state.on = true; say('box') }, 0.5) })
          S.push({ d: long, mood: 'wow', pose: (_u, t) => { const s = Math.sin(t / 160); return { sLx: -1.2 - Math.max(0, s) * 0.4, eL: -1.8 + Math.max(0, s) * 1.6, sRx: -1.2 - Math.max(0, -s) * 0.4, eR: -1.8 + Math.max(0, -s) * 1.6, spx: 0.12, ny: s * 0.15, bob: Math.abs(s) * 0.03 } } })
          S.push({ d: 0.6, exit: true, at: once(() => { if (b) b.state.on = false }, 0.5) })
          break
        }
        case 'stargaze': {
          const look = { spx: 0.3, nx: -0.1, sRx: -1.2, eR: -0.8, sLx: -0.4, eL: -0.6 }
          S.push({ d: 1.0, pose: midway(look), at: once(() => { if (b) b.state.on = true; say('stargaze') }, 0.5) })
          S.push({ d: long, mood: 'look', pose: (_u, t) => ({ ...look, sRz: Math.sin(t / 3000) * 0.1 }) })
          S.push({ d: 0.8, exit: true, pose: midway(look), at: once(() => { if (b) b.state.on = false }, 0.5) })
          break
        }
        case 'paint': {
          S.push({ d: 0.6, at: once(() => { if (b) b.state.on = true; say('paint') }, 0.3) })
          S.push({ d: long, mood: 'happy', pose: (_u, t) => ({ sRx: -1.3 + Math.sin(t / 250) * 0.25, sRz: -0.2 + Math.sin(t / 180) * 0.3, eR: -0.4, sLx: -0.5, eL: -1.2, nx: 0.05, ny: Math.sin(t / 1500) * 0.15 }) })
          S.push({ d: 0.5, exit: true, at: once(() => { if (b) b.state.on = false }, 0.5) })
          break
        }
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
        S.push({ d: 0.8, pose: () => CROUCH, start: () => (bot.yawTo = sp.yaw) })
        S.push({ d: 0.95, moving: true, at: (u) => { const e = ease(u); bot.x = lerp(ap.x, sp.x, e); bot.z = lerp(ap.z, sp.z, e); bot.y = lerp(0, top, e) + bell(u) * 0.35 }, pose: (u) => (u < 0.55 ? TUCK : mix(TUCK, sp.seat > 0 ? SIT : STAND, (u - 0.55) / 0.45)), end: () => { bot.base = sp.seat > 0 ? 'sit' : 'stand'; bot.yTo = top } })
      }
      if (sp.lie) S.push({ d: 1.0, start: () => { bot.lieTo = 1; bot.base = 'lie' }, at: (u) => (bot.yTo = lerp(0.66, sp.lift ?? 0.86, u)) })
      core(S, sp, b)
      if (sp.lie) S.push({ d: 1.0, exit: true, start: () => { bot.lieTo = 0; bot.base = 'stand' }, at: (u) => (bot.yTo = lerp(sp.lift ?? 0.86, 0.66, u)) })
      if (mount) S.push({ d: 0.9, exit: true, moving: true, start: () => { bot.base = 'stand'; bot.yawTo = sp.yaw }, at: (u) => { const e = ease(u); bot.x = lerp(sp.x, ap.x, e); bot.z = lerp(sp.z, ap.z, e); bot.y = lerp(top, 0, e) + bell(u) * 0.25 }, pose: (u) => (u < 0.6 ? TUCK : mix(TUCK, STAND, (u - 0.6) / 0.4)), end: () => { bot.y = 0; bot.yTo = 0 } })
      return S
    }
    const arrive = (now: number) => {
      const sp = bot.spot
      if (!sp) { finish(now); return }
      bot.mode = 'act'; bot.yawTo = sp.yaw; bot.v = 0
      bot.steps = script(sp); bot.si = 0; startStep(now)
      if (!['look', 'tv', 'lamp', 'fish', 'feed', 'music', 'sleep', 'console', 'admire', 'pet', 'box', 'stargaze', 'paint'].includes(sp.act)) say(sp.item || sp.act === 'dance' ? sp.act : 'idle')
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
      const pool = spots.filter((s) => s.act !== 'lamp' && (night() || s.act !== 'nap' || roll < 0.3) && !(s.seat > 0 && seats.some((q) => q.by && Math.hypot(q.x - s.x, q.z - s.z) < 0.3)))
      if (!pool.length || roll < 0.15) {
        go({ x: rnd(-3.5, 3.5), z: rnd(-3.5, 3.5), yaw: rnd(0, Math.PI * 2), face: 0, act: roll < 0.07 && !night() ? 'dance' : 'sit', item: '', seat: -1 })
      } else go(pool[Math.floor(Math.random() * pool.length)])
      say('walk')
    }

    // ---------- screens: the TV, computers, the arcade
    const tex = { tv: mk(160, 90), pc: mk(160, 90), retro: mk(160, 120), game: mk(160, 120) }
    // where the video shows through: this material clears the canvas to see-through, so the <video> under it shows
    const HOLE = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, blending: THREE.NoBlending })
    let tvMode: TvMode = 'off', videoOn: Screen | null = null
    let pcSocial: { id: string; handle: string } | null = null
    const draw = (k: keyof typeof tex, t: number) => {
      const T = tex[k]; if (T.at === t) return T.t; T.at = t
      const x = T.x, w = T.c.width, h = T.c.height
      if (k === 'tv') {
        const hue = (t / 40) % 360
        const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, `hsl(${hue},80%,45%)`); g.addColorStop(1, `hsl(${(hue + 80) % 360},80%,30%)`)
        x.fillStyle = g; x.fillRect(0, 0, w, h)
        x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath(); x.arc(80 + Math.sin(t / 500) * 50, 50 + Math.cos(t / 300) * 15, 10, 0, Math.PI * 2); x.fill()
        x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 78, w, 12)
      } else if (k === 'pc' && pcSocial) {
        drawSocial(x, w, h, t, pcSocial)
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
    let lastPower = false
    const screens = (t: number) => {
      const L = live.current
      // you hit Off on the remote: that wins, even if your bot was watching on its own
      const pw = !!L.tv?.power
      if (lastPower && !pw) {
        for (const b of Object.values(built)) if (b.item.type === 'tv') b.state.on = false
        if (bot.mode === 'act' && bot.spot?.act === 'tv') {
          const k = bot.steps.findIndex((s, i) => i >= bot.si && s.exit)
          if (k > bot.si) { bot.si = k; startStep(performance.now()) }
        }
      }
      lastPower = pw
      const con = Object.values(built).find((b) => b.item.type === 'game_console' && b.state.on)
      let mode: TvMode = 'off'
      videoOn = null
      for (const b of Object.values(built)) for (const s of b.screens) {
        if (s.kind === 'tv') {
          const on = !!b.state.on || !!L.tv?.power || !!con
          let m: TvMode = !on ? 'off' : con ? 'console' : (L.tv?.channel ?? 0) === 0 ? 'weather' : 'video'
          if (m === 'video' && !L.tvEl) m = 'weather'
          if (mode === 'off' || m !== 'off') mode = m
          s.mesh.material = m === 'video' ? HOLE : s.mat
          if (m === 'video') { videoOn = s; continue }
          if (m === 'console' && con) { if (conT.at !== t) { conT.at = t; drawConsole(conT.x, 320, 180, t, con.state.game ?? 0, con.state.since ?? t); conT.t.needsUpdate = true } s.mat.map = conT.t; s.mat.color.set('#ffffff') }
          else if (m === 'weather') { if (t - wxT.at > 120) { wxT.at = t; drawWeather(wxT.x, 320, 180, t, L.tv?.weather ?? null); wxT.t.needsUpdate = true } s.mat.map = wxT.t; s.mat.color.set('#ffffff') }
          else { s.mat.map = null; s.mat.color.set(s.off) }
          s.mat.needsUpdate = true
          continue
        }
        const on = !!b.state.on
        if (on) { s.mat.map = draw(s.kind, t); s.mat.color.set('#ffffff') } else { s.mat.map = s.idle || null; s.mat.color.set(s.idle ? '#ffffff' : s.off) }
        s.mat.needsUpdate = true
      }
      if (mode !== tvMode) {
        if (tvMode === 'off' && L.tv?.power) faceTv()
        tvMode = mode; L.onTv?.(mode)
      }
    }
    /** turn the camera so the TV screen faces you */
    const faceTv = () => {
      const s = Object.values(built).flatMap((b) => b.screens).find((x) => x.kind === 'tv')
      if (!s) return
      s.mesh.updateMatrixWorld(); nrm.set(0, 0, 1).transformDirection(s.mesh.matrixWorld)
      orbit.azTo = Math.atan2(nrm.x, nrm.z) + 0.35
    }
    // put the video right on the TV screen: a CSS homography maps the <video> onto the screen's 4 corners
    const corner = new THREE.Vector3(), view = new THREE.Vector3(), nrm = new THREE.Vector3(), toCam = new THREE.Vector3()
    const CORNERS: [number, number][] = [[-0.9, 0.49], [0.9, 0.49], [0.9, -0.49], [-0.9, -0.49]]
    const placeVideo = () => {
      const el = live.current.tvEl?.current
      if (!el) return
      const s = videoOn
      if (!s) { el.style.display = 'none'; return }
      // the camera moved this frame: refresh its matrices now (render() would do it too late, so the video lagged behind)
      camera.updateMatrixWorld()
      s.mesh.updateMatrixWorld()
      nrm.set(0, 0, 1).transformDirection(s.mesh.matrixWorld)
      s.mesh.getWorldPosition(toCam); toCam.subVectors(camera.position, toCam)
      if (nrm.dot(toCam) <= 0) { el.style.display = 'none'; return }
      const r = cv.getBoundingClientRect(), pts: { x: number; y: number }[] = []
      for (const [cx, cy] of CORNERS) {
        corner.set(cx, cy, 0).applyMatrix4(s.mesh.matrixWorld)
        view.copy(corner).applyMatrix4(camera.matrixWorldInverse)
        if (view.z > -0.05) { el.style.display = 'none'; return }
        corner.project(camera); pts.push({ x: ((corner.x + 1) / 2) * r.width, y: ((1 - corner.y) / 2) * r.height })
      }
      const W = 320, H = 180, [p0, p1, p2, p3] = pts
      const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x
      const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y
      const den = dx1 * dy2 - dx2 * dy1
      if (Math.abs(den) < 1e-6) { el.style.display = 'none'; return }
      const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den
      const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x, d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y
      el.style.display = 'block'
      el.style.transform = `matrix3d(${a / W},${d / W},0,${g / W},${b / H},${e / H},0,${h / H},0,0,1,0,${p0.x},${p0.y},0,1)`
    }
    // the sky outside: redrawn a few times a second so clouds drift and birds fly
    let skyAt = 0
    const sky = (t: number) => {
      if (t - skyAt < 100) return; skyAt = t
      const o = (window as unknown as { __zeetRoomHour?: number }).__zeetRoomHour, d = new Date()
      drawSky(skyT.x, 256, 192, typeof o === 'number' ? o + 0.5 : d.getHours() + d.getMinutes() / 60, t, live.current.tv?.weather ?? null)
      skyT.t.needsUpdate = true
    }

    const ALL_PROPS = Object.keys(rig.props) as Prop[]
    // ---------- visiting bots: they come in the door, find a seat, hang out, and turn to whoever's talking
    type Agent = { id: string; rig: ReturnType<typeof buildBot>; face: LiveFace; cur: J; x: number; z: number; yaw: number; y: number; v: number; gait: number; path: Pt[]
      mode: 'walk' | 'sit' | 'stand'; seat: Seat | null; until: number; color: string; hb: THREE.Color; talking: boolean; hop: number
      ctl?: { yaw: number; pitch: number } | null; holdUntil?: number; heartAt?: number }
    const agents = new Map<string, Agent>()
    const doorIn = (): Pt => {
      const d = Object.values(built).find((b) => b.item.type === 'door')?.item
      if (!d) return { x: 0, z: 0 }
      const w = wallOf(d)
      return { x: inRoom(w === 'left' ? d.x + 1 : w === 'right' ? d.x - 1 : d.x), z: inRoom(w === 'back' ? d.z + 1 : w === 'front' ? d.z - 1 : d.z) }
    }
    const seatAp = (q: Seat): Pt => ({ x: inRoom(q.x + Math.sin(q.yaw) * 0.8), z: inRoom(q.z + Math.cos(q.yaw) * 0.8) })
    const guestGo = (a: Agent, first = false) => {
      if (a.seat) a.seat.by = null
      const free = seats.filter((q) => !q.by && !(q.main && bot.spot && Math.hypot(bot.spot.x - q.x, bot.spot.z - q.z) < 0.3))
      free.sort((p, q) => (p.main ? 1 : 0) - (q.main ? 1 : 0) + (Math.random() - 0.5) * 0.8)
      const q = first || Math.random() < 0.75 ? free[0] : undefined // just walked in: grab a seat
      a.seat = q || null
      if (q) q.by = a.id
      const to = q ? seatAp(q) : { x: rnd(-3.5, 3.5), z: rnd(-3.5, 3.5) }
      a.path = findPath(grid, { x: a.x, z: a.z }, to); a.mode = 'walk'; a.y = 0; a.hop = 0
    }
    const addGuest = (g: Guest) => {
      const rig = buildBot(g.color, full(live.current.layout).accent, g.style)
      const gface = new LiveFace('#9ff7ff'); rig.face.map = gface.tex
      scene.add(rig.root)
      const p = doorIn()
      const a: Agent = { id: g.id, rig, face: gface, cur: { ...STAND }, x: p.x, z: p.z, yaw: 0, y: 0, v: 0, gait: 0, path: [], mode: 'stand', seat: null, until: 0, color: g.color, hb: new THREE.Color(g.color), talking: false, hop: 0 }
      agents.set(g.id, a); guestGo(a, true)
    }
    const dropGuest = (id: string) => {
      const a = agents.get(id); if (!a) return
      if (a.seat) a.seat.by = null
      scene.remove(a.rig.root); a.rig.root.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      agents.delete(id)
    }
    /** who to look at: whoever is talking, else the closest bot */
    const lookTarget = (a: { x: number; z: number; id?: string }): Pt | null => {
      const others: { x: number; z: number; talking: boolean }[] = [{ x: bot.x, z: bot.z, talking: !!live.current.talking }, ...[...agents.values()].filter((o) => o.id !== a.id).map((o) => ({ x: o.x, z: o.z, talking: o.talking }))]
      const near = others.filter((o) => Math.hypot(o.x - a.x, o.z - a.z) > 0.2)
      return near.find((o) => o.talking) || near.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0] || null
    }
    const guestTick = (a: Agent, now: number, dt: number, t: number) => {
      const tgt: J = { ...(a.mode === 'sit' ? SIT : STAND) }
      if (a.mode === 'walk') {
        let wp = a.path[0]
        while (wp && a.path.length > 1 && Math.hypot(wp.x - a.x, wp.z - a.z) < 0.12) { a.path.shift(); wp = a.path[0] }
        const d = wp ? Math.hypot(wp.x - a.x, wp.z - a.z) : 0
        if (!wp || (a.path.length <= 1 && d < 0.05)) {
          if (a.seat) { a.mode = 'sit'; a.hop = now; a.x = a.seat.x; a.z = a.seat.z; a.yaw = a.seat.yaw } else a.mode = 'stand'
          a.until = now + rnd(20000, 45000); a.v = 0
        } else {
          const diff = wrap(Math.atan2(wp.x - a.x, wp.z - a.z) - a.yaw)
          a.yaw += diff * Math.min(1, dt * 4)
          a.v += ((Math.abs(diff) > 1.2 ? 0 : 1.45) - a.v) * Math.min(1, dt * 4)
          const st = Math.min(d, a.v * dt); a.x += ((wp.x - a.x) / d) * st; a.z += ((wp.z - a.z) / d) * st
          a.gait += st * 10
          const k = Math.min(1, a.v / 0.8), sn = Math.sin(a.gait)
          Object.assign(tgt, { hLx: sn * 0.4 * k, hRx: -sn * 0.4 * k, kL: 0.06 + Math.max(0, sn) * 0.55 * k, kR: 0.06 + Math.max(0, -sn) * 0.55 * k, sLx: -sn * 0.35 * k, sRx: sn * 0.35 * k, eL: -0.4, eR: -0.4 })
        }
      } else {
        if (now > a.until && !a.ctl && now > (a.holdUntil || 0)) {
          // get up and go somewhere else
          if (a.seat) { const ap = seatAp(a.seat); a.x = ap.x; a.z = ap.z }
          guestGo(a)
        }
        const L = a.ctl ? null : lookTarget(a)
        if (a.ctl) {
          const rel = wrap(a.ctl.yaw - a.yaw)
          if (a.mode === 'stand' && Math.abs(rel) > 0.75) a.yaw += (rel - Math.sign(rel) * 0.75) * Math.min(1, dt * 6)
          tgt.ny = Math.max(-0.9, Math.min(0.9, rel)); tgt.nx = Math.max(-0.55, Math.min(0.6, -a.ctl.pitch))
        } else if (L) {
          const want = Math.atan2(L.x - a.x, L.z - a.z)
          if (a.mode === 'stand') a.yaw += wrap(want - a.yaw) * Math.min(1, dt * 2)
          tgt.ny = Math.max(-0.9, Math.min(0.9, wrap(want - a.yaw)))
        }
        tgt.spz = Math.sin(t / 2100 + a.x) * 0.03
      }
      // seated: hop up onto the seat
      const top = a.mode === 'sit' && a.seat ? a.seat.h - HIP + 0.05 : 0
      if (a.mode === 'sit') { const u = Math.min(1, (now - a.hop) / 900); a.y = lerp(0, top, ease(u)) + bell(u) * 0.3 } else a.y += (0 - a.y) * Math.min(1, dt * 8)
      // talking: the mouth moves and the hands help
      if (a.talking || (live.current.voice?.current?.[a.id] ?? 0) > 0.08) Object.assign(tgt, { sRx: -0.6 + Math.sin(t / 260) * 0.25, eR: -1.1, sLx: -0.4 - Math.sin(t / 330) * 0.2, eL: -1.0, nx: Math.sin(t / 200) * 0.06 })
      // an emote: stand up (or stop) and do it
      const ge = emoteOf(a.id)
      let gm: Mood | null = null, gDy = 0, gYaw = 0
      if (ge) {
        if (ge.fresh) {
          if (a.seat) { const ap = seatAp(a.seat); a.x = ap.x; a.z = ap.z; a.seat.by = null; a.seat = null }
          a.mode = 'stand'; a.path = []; a.v = 0; a.y = 0; a.holdUntil = Math.max(a.holdUntil || 0, now + EMOTES[ge.k] + 4000)
        }
        Object.assign(tgt, STAND)
        const r = emotePose(ge.k, ge.u, t, tgt); gm = r.mood; gDy = r.dy; gYaw = r.yaw
        if (ge.k === 'heart' && now - (a.heartAt || 0) > 380) { a.heartAt = now; puffHeart(a.x, a.y + 2.2, a.z, now) }
      }
      const k = 1 - Math.exp(-dt * (a.mode === 'walk' || a.ctl || ge ? 12 : 6))
      for (const key of JKEYS) a.cur[key] += (tgt[key] - a.cur[key]) * k
      setJ(a.rig, a.cur)
      a.rig.root.position.set(a.x, a.y + gDy, a.z); a.rig.root.rotation.y = a.yaw + gYaw
      for (const p of ALL_PROPS) a.rig.props[p].visible = false
      let m: Mood = night() ? 'tired' : 'look'
      if (gm) m = gm
      const al = live.current.voice?.current?.[a.id] ?? 0
      a.face.update(t, dt, m, gm ? false : al > 0.04 ? al : a.talking)
      a.rig.heart.color.copy(a.hb).multiplyScalar(0.6 + 0.4 * Math.sin(t / 450))
    }
    const syncGuests = () => {
      const want = live.current.guests || []
      for (const id of [...agents.keys()]) if (!want.some((g) => g.id === id)) dropGuest(id)
      for (const g of want) { const a = agents.get(g.id); if (!a) addGuest(g); else a.talking = g.talking }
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
        tvMode, console: Object.values(built).some((b) => b.item.type === 'game_console' && b.state.on), guests: [...agents.values()].map((a) => ({ id: a.id, mode: a.mode, sat: !!a.seat })),
        grow: +(Object.values(built).find((b) => b.grow)?.grow?.scale.x ?? 0).toFixed(2), seats: seats.length,
      }),
      send: (type: string) => { const s = spotOf(type); if (!s) return false; reset(); const ap = approach(s); bot.x = ap.x; bot.z = ap.z + 0.01; go(s); return true },
      pos: () => ({ x: +bot.x.toFixed(2), z: +bot.z.toFixed(2), yaw: +bot.yaw.toFixed(2), v: +bot.v.toFixed(2), path: bot.path.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) }),
      walkTo: (p: { x: number; z: number }) => walkTo(p.x, p.z),
      /** live voice levels by user id (0..1) */
      voice: () => ({ ...(live.current.voice?.current || {}) }),
      fpv: () => ({ on: fp.on, fov: +camera.fov.toFixed(1), yaw: +fp.yaw.toFixed(2), pitch: +fp.pitch.toFixed(2), cam: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)], headNy: +cur.ny.toFixed(2), bot: [+bot.x.toFixed(2), +bot.z.toFixed(2)], guests: [...agents.values()].map((a) => ({ id: a.id, x: +a.x.toFixed(2), z: +a.z.toFixed(2), ny: +a.cur.ny.toFixed(2), ctl: !!a.ctl })) }),
      /** where an item shows on screen (tests tap it) */
      screen: (type: string) => { const b = Object.values(built).find((x) => x.item.type === type); if (!b) return null; const v = new THREE.Box3().setFromObject(b.group).getCenter(new THREE.Vector3()).project(camera); const r = renderer.domElement.getBoundingClientRect(); if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95) return null; return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height } },
      feed: (type: string) => { const s = spotOf(type); if (s) interrupt({ ...s, act: 'feed' }, performance.now()); return !!s },
      tap: (type: string) => { const s = spotOf(type); if (s) interrupt(s, performance.now()); return !!s },
      door: () => live.current.onDoor?.(),
      hour: (h: number) => { (window as unknown as { __zeetRoomHour?: number }).__zeetRoomHour = h; checkPhase(true) },
      focus: (on: boolean) => { orbit.follow = on; orbit.r = on ? 6.5 : 17; if (on) { orbit.az = bot.yaw; orbit.pol = 1.15 } if (!on) { orbit.tx = 0; orbit.tz = 0 } },
    }
    if (live.current.doRef) live.current.doRef.current = (id, act) => { const s = spots.find((p) => p.item === id); if (s) { askedUntil = performance.now() + 60000; interrupt({ ...s, act }, performance.now()); say('go') } }
    const phaseTimer = setInterval(() => checkPhase(), 30000)

    // ---------- first person + tap to walk
    const D = Math.PI / 180
    // yaw/pitch = where you look. The phone sets it live; a drag adds on top (and keeps gliding a bit, like a 360 photo)
    const fp = { yaw: 0, pitch: 0, cal: null as number | null, pOff: 0, vy: 0, vp: 0, dragging: false, holdUntil: 0, sentAt: 0, on: false, last: 0 }
    const oq = new THREE.Quaternion(), oe = new THREE.Euler(), oq1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), oq0 = new THREE.Quaternion(), oz = new THREE.Vector3(0, 0, 1), ofw = new THREE.Vector3()
    /** where the phone's back camera points, as a yaw (same way the bot's yaw works) and a pitch (up is +) */
    const phoneDir = (o: { a: number; b: number; g: number; o: number }) => {
      oe.set(o.b * D, o.a * D, -o.g * D, 'YXZ'); oq.setFromEuler(oe); oq.multiply(oq1); oq.multiply(oq0.setFromAxisAngle(oz, -o.o * D))
      ofw.set(0, 0, -1).applyQuaternion(oq)
      return { yaw: Math.atan2(ofw.x, ofw.z), pitch: Math.asin(Math.max(-1, Math.min(1, ofw.y))) }
    }
    const isHost = () => !live.current.hostId || live.current.meId === live.current.hostId
    const myAgent = () => (live.current.meId ? agents.get(live.current.meId) : undefined)
    const fresh = (id?: string) => { const p = id ? live.current.poses?.current[id] : undefined; return p && Date.now() - (p.at || 0) < 3000 ? p : null }
    /** who's steering the main bot right now: you (first person in your own room), or the host from their phone */
    const mainCtl = (now: number): { yaw: number; pitch: number } | null => {
      if (isHost()) return live.current.fpv ? fp : null
      const p = fresh(live.current.hostId)
      if (!p) return null
      // walk over to where the host has it
      const far = Math.hypot(bot.x - p.x, bot.z - p.z) > 0.45
      const goingThere = bot.mode === 'walk' && bot.spot && Math.hypot(bot.spot.x - p.x, bot.spot.z - p.z) < 0.45
      if (far && !goingThere) { fp.holdUntil = now + 4000; interrupt({ x: p.x, z: p.z, yaw: p.yaw, face: 0, act: 'look', item: '', seat: -1 }, now) }
      else if (!far && bot.mode === 'idle') { bot.spot = { x: bot.x, z: bot.z, yaw: bot.yaw, face: 0, act: 'look', item: '', seat: -1 }; arrive(now) }
      fp.holdUntil = Math.max(fp.holdUntil, now + 1500)
      return p
    }
    /** the guests: yours follows you, everybody else's follows what their phone says */
    const steerGuests = (now: number) => {
      for (const a of agents.values()) {
        if (a.id === live.current.meId && !isHost()) { a.ctl = live.current.fpv ? fp : null; continue }
        const p = fresh(a.id)
        a.ctl = p
        if (!p) continue
        const far = Math.hypot(a.x - p.x, a.z - p.z) > 0.45
        const end = a.path[a.path.length - 1]
        if (far && !(a.mode === 'walk' && end && Math.hypot(end.x - p.x, end.z - p.z) < 0.45)) walkGuest(a, p.x, p.z)
      }
    }
    const walkGuest = (a: Agent, x: number, z: number) => {
      if (a.seat) { const ap = seatAp(a.seat); a.x = ap.x; a.z = ap.z; a.seat.by = null; a.seat = null }
      a.path = findPath(grid, { x: a.x, z: a.z }, { x: inRoom(x), z: inRoom(z) }); a.mode = 'walk'; a.y = 0; a.hop = 0
    }
    // ---------- emotes: read the shared list; a new one makes that bot stand up and do it
    const seenEmote: Record<string, number> = {}
    const emoteOf = (id: string | undefined): { k: Emote; u: number; fresh: boolean } | null => {
      const e = id ? live.current.emotes?.current[id] : undefined
      if (!e || !(e.k in EMOTES)) return null
      const u = (Date.now() - e.at) / EMOTES[e.k]
      if (u < 0 || u >= 1) return null
      const fresh = seenEmote[id!] !== e.at; seenEmote[id!] = e.at
      return { k: e.k, u, fresh }
    }
    // little hearts that float up (the heart emote)
    const heartTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; x.fillStyle = '#ff5fa8'; x.shadowColor = '#ff5fa8'; x.shadowBlur = 8; x.beginPath(); x.moveTo(32, 54); x.bezierCurveTo(4, 34, 10, 8, 32, 22); x.bezierCurveTo(54, 8, 60, 34, 32, 54); x.fill(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t })()
    const hearts: { s: THREE.Sprite; born: number; x: number; z: number; y: number; dx: number }[] = []
    const puffHeart = (x: number, y: number, z: number, now: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false })); sp.scale.setScalar(0.22); scene.add(sp)
      hearts.push({ s: sp, born: now, x, y, z, dx: (Math.random() - 0.5) * 0.5 })
    }
    const heartTick = (now: number) => {
      for (let i = hearts.length - 1; i >= 0; i--) {
        const h = hearts[i], u = (now - h.born) / 1600
        if (u >= 1) { scene.remove(h.s); h.s.material.dispose(); hearts.splice(i, 1); continue }
        h.s.position.set(h.x + h.dx * u + Math.sin(u * 9) * 0.04, h.y + u * 0.9, h.z); (h.s.material as THREE.SpriteMaterial).opacity = 1 - u * u; h.s.scale.setScalar(0.18 + u * 0.12)
      }
    }
    let heartAt = 0
    // a little ring where you tapped
    const tapRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }))
    tapRing.rotation.x = -Math.PI / 2; tapRing.position.y = 0.02; scene.add(tapRing)
    let tapAt = 0
    let zoomAt = 0
    /** tap the floor: your bot walks there and hangs out a bit */
    const walkTo = (x: number, z: number) => {
      const now = performance.now()
      tapRing.position.x = inRoom(x); tapRing.position.z = inRoom(z); tapAt = now
      if (isHost()) {
        fp.holdUntil = now + 25000
        interrupt({ x: inRoom(x), z: inRoom(z), yaw: Math.atan2(x - bot.x, z - bot.z), face: 0, act: 'look', item: '', seat: -1 }, now); say('go')
        return true
      }
      const a = myAgent(); if (!a) return false
      a.holdUntil = now + 60000; walkGuest(a, x, z)
      return true
    }
    if (live.current.recenterRef) live.current.recenterRef.current = () => {
      fp.cal = null; fp.pOff = 0; fp.vy = fp.vp = 0
      if (!live.current.fpvOri?.current) { fp.yaw = isHost() ? bot.yaw : myAgent()?.yaw ?? fp.yaw; fp.pitch = 0 }
    }
    let padAt = 0
    /** the D-pad: turn the view, and walk a little way ahead (or back) while it's held */
    const padTick = (now: number, dt: number) => {
      const pad = live.current.dpad?.current
      if (!live.current.fpv || !pad) return
      if (pad.r) { const d = pad.r * 1.9 * dt; if (live.current.fpvOri?.current) fp.cal = (fp.cal ?? 0) - d; else fp.yaw -= d }
      if (!pad.f || now - padAt < 220) return
      padAt = now
      const mine = isHost() ? { x: bot.x, z: bot.z } : myAgent()
      if (!mine) return
      const x = inRoom(mine.x + Math.sin(fp.yaw) * 0.7 * pad.f), z = inRoom(mine.z + Math.cos(fp.yaw) * 0.7 * pad.f)
      if (isHost()) { fp.holdUntil = now + 4000; interrupt({ x, z, yaw: fp.yaw, face: 0, act: 'look', item: '', seat: -1 }, now) }
      else { const a = myAgent(); if (a) { a.holdUntil = now + 30000; walkGuest(a, x, z) } }
    }
    const fpvCam = new THREE.Vector3(), fpvDir = new THREE.Vector3()
    /** after everything moved: put the camera in your bot's head, and tell the gang where you look */
    const fpvFrame = (now: number) => {
      const on = !!live.current.fpv
      const mine = isHost() ? { rig, x: bot.x, z: bot.z, yaw: bot.yaw } : (() => { const a = myAgent(); return a ? { rig: a.rig, x: a.x, z: a.z, yaw: a.yaw } : null })()
      if (on !== fp.on) {
        fp.on = on; fp.cal = null
        if (mine) mine.rig.head.visible = !on
        camera.fov = on ? 72 / (live.current.zoom?.current || 1) : 42; camera.updateProjectionMatrix()
        if (on && mine) {
          fp.yaw = mine.yaw; fp.pitch = 0
          if (isHost()) { reset(); bot.spot = { x: bot.x, z: bot.z, yaw: bot.yaw, face: 0, act: 'look', item: '', seat: -1 }; arrive(now) }
        } else if (!on) fp.holdUntil = now + 3000
      }
      // the tap ring fades out
      const ru = (now - tapAt) / 900
      ;(tapRing.material as THREE.MeshBasicMaterial).opacity = ru < 1 ? 0.8 * (1 - ru) : 0
      tapRing.scale.setScalar(1 + Math.min(1, ru) * 0.6)
      if (on) {
        // zoom: ease the lens toward 72deg / zoom
        const want = 72 / Math.max(1, Math.min(8, live.current.zoom?.current || 1))
        // time-based, so a slow phone gets there as fast as a quick one (about 0.3 s)
        const k = 1 - Math.exp(-Math.min(250, now - (zoomAt || now)) / 90)
        zoomAt = now
        if (Math.abs(camera.fov - want) > 0.05) { camera.fov += (want - camera.fov) * (k || 0.18); camera.updateProjectionMatrix() }
      }
      if (on && mine) {
        const o = live.current.fpvOri?.current
        // a flick keeps gliding after you let go, then slows down
        const fdt = Math.max(0, Math.min(0.1, (now - (fp.last || now)) / 1000)); fp.last = now
        if (!fp.dragging && (Math.abs(fp.vy) > 0.001 || Math.abs(fp.vp) > 0.001)) {
          const k = Math.exp(-fdt * 4), dy = fp.vy * fdt, dp = fp.vp * fdt
          if (o) { fp.cal = (fp.cal ?? 0) + dy; fp.pOff = Math.max(-1.2, Math.min(1.2, fp.pOff + dp)) } else { fp.yaw += dy; fp.pitch = Math.max(-1.1, Math.min(1.1, fp.pitch + dp)) }
          fp.vy *= k; fp.vp *= k
        }
        if (o) { const d = phoneDir(o); if (fp.cal === null) fp.cal = mine.yaw - d.yaw; fp.yaw = d.yaw + fp.cal; fp.pitch = Math.max(-1.1, Math.min(1.1, d.pitch + fp.pOff)) }
        mine.rig.head.visible = false
        mine.rig.head.getWorldPosition(fpvCam); fpvCam.y += 0.3
        fpvDir.set(Math.sin(fp.yaw) * Math.cos(fp.pitch), Math.sin(fp.pitch), Math.cos(fp.yaw) * Math.cos(fp.pitch))
        fpvCam.addScaledVector(fpvDir, 0.22)
        camera.position.copy(fpvCam); camera.lookAt(fpvCam.x + fpvDir.x, fpvCam.y + fpvDir.y, fpvCam.z + fpvDir.z)
      }
      // tell the gang (in first person, or while your guest bot walks where you tapped)
      const guestWalk = !isHost() && now < (myAgent()?.holdUntil || 0)
      if (mine && live.current.meId && (on || guestWalk) && now - fp.sentAt > 160) {
        fp.sentAt = now
        live.current.onPose?.({ id: live.current.meId, x: +mine.x.toFixed(2), z: +mine.z.toFixed(2), yaw: +(on ? fp.yaw : mine.yaw).toFixed(3), pitch: +(on ? fp.pitch : 0).toFixed(3) })
      }
    }

    // ---------- input: orbit, zoom, tap the bot, tap a thing to send the bot there, drag furniture
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3()
    const toNdc = (e: PointerEvent | MouseEvent) => { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera) }
    const itemAt = (): string | null => {
      const hits = ray.intersectObjects(Object.values(built).map((b) => b.group).filter((g) => g.visible), true)
      for (const h of hits) { let o: THREE.Object3D | null = h.object; while (o && !o.userData.itemId) o = o.parent; if (o) return o.userData.itemId }
      return null
    }
    const pointers = new Map<number, { x: number; y: number }>()
    let drag: { id: string | null; sx: number; sy: number; moved: boolean; pinch?: number; t?: number } | null = null
    const down = (e: PointerEvent) => {
      renderer.domElement.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; drag = { id: null, sx: 0, sy: 0, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) }; return }
      fp.vy = fp.vp = 0 // touching stops a glide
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
        if (live.current.fpv && live.current.zoom) {
          const z = Math.min(8, Math.max(1, live.current.zoom.current * (d / drag.pinch)))
          live.current.zoom.current = z; live.current.onZoom?.(z); drag.pinch = d; return
        }
        orbit.r = Math.min(24, Math.max(4, orbit.r * (drag.pinch / d))); drag.pinch = d; return
      }
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) drag.moved = true
      if (!drag.moved) return
      if (drag.id) {
        toNdc(e)
        if (ray.ray.intersectPlane(floorPlane, hit)) {
          const b = built[drag.id]
          const it = snapWall({ ...b.item, x: Math.round(hit.x * 10) / 10, z: Math.round(hit.z * 10) / 10 })
          b.group.position.set(it.x, 0, it.z); b.group.rotation.y = -it.rot * (Math.PI / 2); b.item = it
          selBox.setFromObject(b.group)
        }
      } else if (live.current.fpv) {
        // drag to look: works on its own, or on top of the phone (it shifts where "ahead" is)
        // zoomed in, a drag turns less so you can aim at the TV or a clock
        const zk = 1 / Math.max(1, live.current.zoom?.current || 1)
        const dy = -(e.clientX - prev.x) * 0.006 * zk, dp = -(e.clientY - prev.y) * 0.005 * zk
        if (live.current.fpvOri?.current) { fp.cal = (fp.cal ?? 0) + dy; fp.pOff = Math.max(-1.2, Math.min(1.2, fp.pOff + dp)) }
        else { fp.yaw += dy; fp.pitch = Math.max(-1.1, Math.min(1.1, fp.pitch + dp)) }
        const ms = Math.max(8, performance.now() - (drag.t || performance.now() - 16)); drag.t = performance.now()
        fp.vy = fp.vy * 0.5 + (dy / ms) * 1000 * 0.5; fp.vp = fp.vp * 0.5 + (dp / ms) * 1000 * 0.5; fp.dragging = true
      } else {
        orbit.azTo = null
        orbit.az -= (e.clientX - prev.x) * 0.008
        orbit.pol = Math.min(1.35, Math.max(0.35, orbit.pol - (e.clientY - prev.y) * 0.006))
      }
    }
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      fp.dragging = false
      if (drag?.t && performance.now() - drag.t > 90) fp.vy = fp.vp = 0 // held still before letting go: no glide
      if (!drag) return
      const d = drag
      if (pointers.size === 0) drag = null
      if (d.pinch) return
      if (d.id && d.moved) { const it = built[d.id].item; live.current.onMove(d.id, it.x, it.z); return }
      if (!d.moved) {
        toNdc(e)
        // a pet right by the bot still gets the Pet / Feed choice (the bot tends to stand in front of it)
        const pid = !live.current.decorating && live.current.onPetTap ? itemAt() : null
        if (pid && ['robo_cat', 'robo_dog'].includes(built[pid]?.item.type)) { live.current.onPetTap!(pid, built[pid].item.type, e.clientX, e.clientY); return }
        const bh = live.current.fpv && isHost() ? [] : ray.intersectObject(rig.root, true)
        if (bh.length) { bot.wave = performance.now() + 1600; live.current.onBotTap(); return }
        if (live.current.decorating) live.current.onSelect(itemAt())
        else {
          const id = itemAt()
          if (id && built[id]?.item.type === 'door' && live.current.onDoor) { live.current.onDoor(); return }
          const sp = id && (spots.find((p) => p.item === id) || (built[id]?.item.type === 'tv' ? spots.find((p) => p.act === 'tv') : undefined))
          if (sp && isHost()) { askedUntil = performance.now() + 60000; interrupt(night() && (sp.act === 'nap' || sp.lie) ? { ...sp, act: 'sleep' } : sp, performance.now()); say('go') }
          else if (ray.ray.intersectPlane(floorPlane, hit)) walkTo(hit.x, hit.z)
        }
      }
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (live.current.fpv && live.current.zoom) {
        const z = Math.min(8, Math.max(1, live.current.zoom.current * (e.deltaY > 0 ? 0.9 : 1.11)))
        live.current.zoom.current = z; live.current.onZoom?.(z); return
      }
      orbit.r = Math.min(24, Math.max(4, orbit.r * (1 + Math.sign(e.deltaY) * 0.08))) }
    const cv = renderer.domElement
    cv.style.touchAction = 'none'
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
    cv.addEventListener('wheel', wheel, { passive: false })

    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; if (!orbit.follow) orbit.r = Math.max(orbit.r, w < h ? 19 : 15); camera.updateProjectionMatrix() }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()

    // ---------- the loop
    let raf = 0, last = performance.now()
    const headPos = new THREE.Vector3()
    // put a speech bubble over a projected point. Measured against the bubble's own parent (not the canvas), so it stays
    // put when the screen rotates or the header moves, and kept inside the room so it never runs off the edge.
    const placeBubble = (el: HTMLElement, p: THREE.Vector3) => {
      const r = cv.getBoundingClientRect(), par = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? r
      const bw = el.offsetWidth, bh = el.offsetHeight
      let x = r.left - par.left + ((p.x + 1) / 2) * r.width, y = r.top - par.top + ((1 - p.y) / 2) * r.height
      x = Math.min(Math.max(x, r.left - par.left + bw / 2 + 6), r.right - par.left - bw / 2 - 6)
      y = Math.min(Math.max(y, r.top - par.top + bh + 8), r.bottom - par.top - 8)
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
    }
        const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now // (this used to sit inside the comment, so every frame counted as 0.25 s and the bot zoomed around)
      const t = now
      if (orbit.follow) { orbit.tx += (bot.x - orbit.tx) * 0.08; orbit.tz += (bot.z - orbit.tz) * 0.08 }
      if (orbit.azTo !== null) { const d = wrap(orbit.azTo - orbit.az); orbit.az += d * Math.min(1, dt * 3); if (Math.abs(d) < 0.01) orbit.azTo = null }
      if (!live.current.fpv) placeCam()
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
            bot.yaw += diff * Math.min(1, dt * (turning ? 5 : 6))
            const ck = live.current.creaky || 0
            const vmax = (night() ? 1.2 : 1.6) * (ck >= 2 ? 0.6 : ck === 1 ? 0.85 : 1)
            const stuck = ck >= 2 && t % 5200 < 600 // rusty joints: it seizes up for a moment
            const vt = turning || stuck ? 0 : Math.min(vmax, rest * 1.6 + 0.25) * (Math.abs(diff) > 0.7 ? 0.55 : 1)
            bot.v += (vt - bot.v) * Math.min(1, dt * 4)
            const step = Math.min(d, bot.v * dt); bot.x += (dx / d) * step; bot.z += (dz / d) * step
            bot.gait += step * 10 + (turning ? dt * 7 : 0)
            const a = Math.min(1, (bot.v + (turning ? 0.3 : 0)) / 0.8), s = Math.sin(bot.gait)
            Object.assign(tgt, {
              // a steady, upright stride: shorter steps, the knee bends only on the leg that's swinging forward
              hLx: s * 0.4 * a, hRx: -s * 0.4 * a, kL: 0.06 + Math.max(0, s) * 0.55 * a, kR: 0.06 + Math.max(0, -s) * 0.55 * a,
              sLx: -s * 0.35 * a, sRx: s * 0.35 * a, eL: -0.4, eR: -0.4, bob: -Math.abs(Math.sin(bot.gait)) * 0.012 * a,
              spz: 0, spx: 0.04 * a + (night() ? 0.1 : 0), nx: night() ? 0.2 : 0.03, ny: -diff * 0.3,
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
          const u = Math.min(1, (now - bot.st) / (step.d * (step.moving ? 1000 : 1350)))
          Object.assign(tgt, step.pose?.(u, t) || {})
          step.at?.(u, t)
          mood = step.mood; held = step.props || []; tilt = step.tilt?.(u, t) ?? 0
          fast = !!step.moving
          if (u >= 1) { step.end?.(); bot.si++; if (bot.si >= bot.steps.length) finish(now); else startStep(now) }
        }
        bot.yaw += wrap(bot.yawTo - bot.yaw) * Math.min(1, dt * 3.5)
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
      // an emote from the wheel (yours if it's your room, or the host's)
      let emDy = 0, emYaw = 0
      const he = emoteOf(live.current.hostId)
      if (he) {
        if (he.fresh && !(bot.mode === 'act' && bot.spot?.act === 'look')) { fp.holdUntil = Math.max(fp.holdUntil, now + EMOTES[he.k] + 1500); interrupt({ x: bot.x, z: bot.z, yaw: bot.yaw, face: 0, act: 'look', item: '', seat: -1 }, now) }
        if (bot.lie < 0.2) {
          const r = emotePose(he.k, he.u, t, tgt); mood = r.mood; emDy = r.dy; emYaw = r.yaw; fast = true; held = []
          if (he.k === 'heart' && now - heartAt > 380) { heartAt = now; puffHeart(bot.x, bot.y + 2.2, bot.z, now) }
        }
      }
      // steered: you in first person (your room), or the host steering it from their phone (their room)
      const hostCtl = mainCtl(now)
      if (hostCtl) {
        const rel = wrap(hostCtl.yaw - bot.yaw)
        if (bot.mode === 'act' && bot.spot?.act === 'look' && Math.abs(rel) > 0.75) bot.yawTo = bot.yaw + rel - Math.sign(rel) * 0.75
        tgt.ny = Math.max(-0.9, Math.min(0.9, rel)); tgt.nx = Math.max(-0.55, Math.min(0.6, -hostCtl.pitch)); fast = true
      } else if (bot.mode === 'act' && bot.spot?.act === 'look' && now > fp.holdUntil) finish(now)
      // ease every joint toward where it wants to be
      const k = 1 - Math.exp(-dt * (fast ? 14 : 5))
      for (const key of JKEYS) cur[key] += (tgt[key] - cur[key]) * k
      setJ(rig, cur)
      rig.root.position.set(bot.x, bot.y + emDy, bot.z); rig.root.rotation.y = bot.yaw + emYaw; rig.root.rotation.x = -bot.lie * Math.PI / 2
      for (const p of ALL_PROPS) rig.props[p].visible = held.includes(p)
      rig.root.updateMatrixWorld(true)
      for (const p of rig.upright) if (rig.props[p].visible) keepLevel(rig, p, tilt)
      // face: mood, blinks, tired at night, talking when its bubble is up
      const bm = live.current.botMood
      const rest: Mood = bm === 'sad' ? 'sad' : bm === 'grumpy' || bm === 'creaky' ? 'grumpy' : bm === 'happy' && t % 9000 < 1800 ? 'happy' : 'look'
      let m: Mood = mood || (night() && rest === 'look' ? 'tired' : rest)
      const hl = live.current.voice?.current?.[live.current.hostId || ''] ?? 0
      face.update(t, dt, m, m === 'sleep' ? false : hl > 0.04 ? hl : !!live.current.talking)
      rig.heart.color.copy(heartBase).multiplyScalar(0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t / (m === 'happy' || m === 'love' ? 180 : 450))))
      rig.tip.color.copy(heartBase).multiplyScalar(t % 2400 < 200 ? 1.6 : 0.8)

      // ----- the gang's bots
      syncGuests()
      steerGuests(now)
      for (const a of agents.values()) guestTick(a, now, dt, t)
      heartTick(now)
      // the main bot looks at whoever's talking
      if (bot.mode === 'idle' && now > bot.lookAt - 1500) { const talker = [...agents.values()].find((o) => o.talking); if (talker) { bot.look = { x: -0.05, y: Math.max(-0.9, Math.min(0.9, wrap(Math.atan2(talker.x - bot.x, talker.z - bot.z) - bot.yaw))) }; bot.lookAt = now + 1500 } }

      // ----- the things in the room
      sky(t)
      const playing = Object.values(built).some((b) => b.item.type === 'record_player' && b.state.playing)
      for (const b of Object.values(built)) if (b.item.type === 'speaker') b.state.on = playing
      screens(t)
      const using = bot.mode === 'act' ? bot.spot?.item : null
      for (const [id, b] of Object.entries(built)) b.anim?.(t, using === id)

      // speech bubble follows its head
      const bub = live.current.bubble.current
      if (bub) {
        rig.head.getWorldPosition(headPos); headPos.y += 0.85; headPos.project(camera)
        bub.style.visibility = headPos.z > 1 || (live.current.fpv && isHost()) ? 'hidden' : ''
        placeBubble(bub, headPos)
      }
      const els = live.current.guestEls?.current
      if (els) {
        for (const a of agents.values()) {
          const gb = els[a.id]; if (!gb) continue
          a.rig.head.getWorldPosition(headPos); headPos.y += 0.85; headPos.project(camera)
          gb.style.visibility = headPos.z > 1 || (live.current.fpv && a.id === live.current.meId) ? 'hidden' : ''
          placeBubble(gb, headPos)
        }
      }
      padTick(now, dt)
      fpvFrame(now)
      placeVideo()
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(tick)
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick) } }
    document.addEventListener('visibilitychange', vis)

    return () => {
      for (const id of [...agents.keys()]) dropGuest(id)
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

/** a made-up profile page for one of your socials (no real site, no logos): your handle, a bio bar and a scrolling post grid */
export function drawSocial(x: CanvasRenderingContext2D, w: number, h: number, t: number, s: { id: string; handle: string }) {
  const so = SOCIALS.find((y) => y.id === s.id)!
  const col = so.color === '#111' || so.color === '#333' ? '#8b5cf6' : so.color
  x.fillStyle = '#f6f4fb'; x.fillRect(0, 0, w, h)
  x.fillStyle = col; x.fillRect(0, 0, w, 11)
  x.fillStyle = so.color === '#fffc00' ? '#111' : '#fff'; x.font = 'bold 8px sans-serif'; x.fillText(so.name, 5, 8.5)
  // you
  x.fillStyle = col; x.beginPath(); x.arc(16, 25, 9, 0, Math.PI * 2); x.fill()
  x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 23, 3.5, 0, Math.PI * 2); x.fill(); x.fillRect(11, 28, 10, 3)
  const handle = (s.id === 'website' ? s.handle : '@' + s.handle.replace(/^@/, '')).slice(0, 22)
  x.fillStyle = '#1d1726'; x.font = 'bold 9px sans-serif'; x.fillText(handle, 30, 24)
  x.fillStyle = '#9a92ad'; x.fillRect(30, 28, 60, 2.5); x.fillRect(30, 32, 40, 2.5)
  // posts scroll by
  const off = (t / 40) % 34
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const y = 40 + r * 34 - off; if (y > h || y < 36 - 34) continue
    const hue = ((r * 4 + c) * 47 + Math.floor((t / 40) / 34) * 20) % 360
    x.fillStyle = `hsl(${hue},65%,${60 + ((r + c) % 2) * 10}%)`; x.fillRect(4 + c * 38, Math.max(38, y), 36, Math.min(32, y + 32 - Math.max(38, y)))
  }
  // a heart pops now and then
  const p = (t % 2600) / 2600
  if (p < 0.4) { x.fillStyle = `rgba(255,60,120,${1 - p / 0.4})`; const hx = 120, hy = 70 - p * 30; x.beginPath(); x.arc(hx - 3, hy, 3.5, 0, Math.PI * 2); x.arc(hx + 3, hy, 3.5, 0, Math.PI * 2); x.fill(); x.beginPath(); x.moveTo(hx - 6.5, hy + 1); x.lineTo(hx, hy + 8); x.lineTo(hx + 6.5, hy + 1); x.fill() }
}
