// The live 3D Bot Room: draws the room, walks the bot around between things it can use, and lets you move furniture.
// Loaded lazily (three.js is big), only when someone opens their Bot Room.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'
import { buildItem, buildShell, buildBot, faceTex, cat, snapWall, roomHour, phaseOf, HALF, DEFAULT_LAYOUT, type Act, type Built, type BotRig, type Phase } from './scene'

export type Say = Act | 'walk' | 'idle' | 'yawn' | 'nocoffee' | 'go'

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
}

type Spot = { x: number; z: number; yaw: number; act: Act; item: string; seat: number; lift?: number; lie?: boolean }
const LIGHT: Record<Phase, { hemi: string; hi: number; sun: string; si: number; lamp: number }> = {
  morning: { hemi: '#ffe4c9', hi: 0.95, sun: '#ffc48a', si: 1.3, lamp: 4 },
  day: { hemi: '#e6ecff', hi: 1.05, sun: '#fff3e0', si: 1.6, lamp: 3 },
  evening: { hemi: '#ffc2a8', hi: 0.75, sun: '#ff8a5c', si: 1.0, lamp: 7 },
  night: { hemi: '#9aa3ff', hi: 0.5, sun: '#6f7bff', si: 0.45, lamp: 9 },
}
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items || DEFAULT_LAYOUT.items })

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
    const orbit = { az: Math.PI / 4, pol: 1.0, r: 17, tx: 0, ty: 0.9, tz: 0 }
    const placeCam = () => {
      camera.position.set(orbit.tx + orbit.r * Math.sin(orbit.pol) * Math.sin(orbit.az), orbit.ty + orbit.r * Math.cos(orbit.pol), orbit.tz + orbit.r * Math.sin(orbit.pol) * Math.cos(orbit.az))
      camera.lookAt(orbit.tx, orbit.ty, orbit.tz)
    }

    // lights
    const hemi = new THREE.HemisphereLight('#d9ccff', '#2b1a3c', 0.9); scene.add(hemi)
    const sun = new THREE.DirectionalLight('#ffe2c2', 1.4)
    let phase: Phase = phaseOf(roomHour())
    const applyLight = () => { const L = LIGHT[phase]; hemi.color.set(L.hemi); hemi.intensity = L.hi; sun.color.set(L.sun); sun.intensity = L.si }
    applyLight()
    sun.position.set(-6, 14, 8); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); sun.shadow.bias = -0.0008
    scene.add(sun)

    let room = new THREE.Group(); scene.add(room)
    let shell: ReturnType<typeof buildShell> | null = null
    let built: Record<string, Built & { item: RoomItem }> = {}
    let spots: Spot[] = []
    const selBox = new THREE.BoxHelper(new THREE.Object3D(), 0xffffff); selBox.visible = false; scene.add(selBox)

    const rig: BotRig = buildBot(live.current.botColor, full(live.current.layout).accent)
    scene.add(rig.group)
    const faces = { happy: faceTex('happy', '#9ff7ff'), blink: faceTex('blink', '#9ff7ff'), sleep: faceTex('sleep', '#9ff7ff'), look: faceTex('look', '#9ff7ff'), love: faceTex('love', '#ff9fd9'), tired: faceTex('tired', '#9ff7ff') }
    rig.group.rotation.order = 'YXZ'
    rig.face.map = faces.look; rig.face.needsUpdate = true

    const wallOf = (it: RoomItem) => (it.z <= -HALF + 0.01 ? 'back' : it.z >= HALF - 0.01 ? 'front' : it.x <= -HALF + 0.01 ? 'left' : it.x >= HALF - 0.01 ? 'right' : null)
    function rebuild(l: RoomLayout) {
      const L = full(l)
      scene.remove(room); room.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      room = new THREE.Group(); scene.add(room)
      shell = buildShell(L); room.add(shell.group)
      built = {}; spots = []
      for (const it of L.items) {
        const b = buildItem(it, L.accent, phase)
        if (b.light) b.light.intensity = LIGHT[phase].lamp
        room.add(b.group); built[it.id] = { ...b, item: it }
        const c = cat(it.type)
        if (c?.spot) {
          const a = -it.rot * (Math.PI / 2)
          const sx = it.x + c.spot.dx * Math.cos(a) + c.spot.dz * Math.sin(a)
          const sz = it.z - c.spot.dx * Math.sin(a) + c.spot.dz * Math.cos(a)
          const nearChair = (c.spot.act === 'computer' || (c.spot.act === 'game' && it.type !== 'arcade')) && L.items.some((o) => (o.type === 'chair' || o.type === 'stool') && Math.hypot(o.x - sx, o.z - sz) < 1.2)
          const seat = c.spot.seat ?? (nearChair ? 0.48 : 0)
          spots.push({ x: sx, z: sz, yaw: a + c.spot.face, act: c.spot.act, item: it.id, seat, lift: c.spot.lift, lie: c.spot.lie })
        }
      }
      api.current?.select(live.current.selected)
    }
    function select(id: string | null) {
      const b = id ? built[id] : null
      if (b) { selBox.setFromObject(b.group); selBox.visible = true } else selBox.visible = false
    }
    api.current = { rebuild, select }
    rebuild(live.current.layout)

    // ---------- the bot's little life: coffee in the morning, sleepy at night, and it uses whatever is in the room
    const bot = { x: 1.5, z: -1, yaw: 0, y: 0, lie: 0, mode: 'idle' as 'idle' | 'walk' | 'act', act: null as Spot | null, until: 0, path: null as Spot | null, wave: 0, mugUntil: 0, coffeeAt: -1e9, askedCoffee: -1e9, yawnAt: 0 }
    rig.group.position.set(bot.x, 0, bot.z)
    const night = () => phase === 'night'
    const go = (s: Spot, now: number) => { bot.path = s; bot.mode = 'walk'; bot.y = 0; bot.until = now + 30000 }
    const choose = (now: number) => {
      const roll = Math.random()
      const of = (a: Act) => spots.filter((s) => s.act === a)
      if (night()) {
        // bedtime: the bed first, then anything comfy
        const beds = spots.filter((s) => s.lie), comfy = [...of('nap'), ...of('tv'), ...of('read').filter((s) => s.seat > 0)]
        const place = beds[0] || comfy[Math.floor(Math.random() * comfy.length)]
        if (place && roll < 0.8) { go({ ...place, act: 'sleep' }, now); live.current.onAct('yawn'); return }
      }
      if (phase === 'morning' && now - bot.coffeeAt > 600000) {
        const cm = of('coffee')
        if (cm.length && roll < 0.85) { go(cm[0], now); live.current.onAct('walk'); return }
        if (!cm.length && now - bot.askedCoffee > 120000) { bot.askedCoffee = now; live.current.onAct('nocoffee') }
      }
      const pool = spots.filter((s) => (night() ? true : s.act !== 'nap' || roll < 0.3))
      if (!pool.length || roll < 0.15) {
        const p = { x: (Math.random() - 0.5) * 7, z: (Math.random() - 0.5) * 7 }
        go({ ...p, yaw: Math.random() * Math.PI * 2, act: roll < 0.07 && !night() ? 'dance' : 'sit', item: '', seat: -1 }, now)
      } else go(pool[Math.floor(Math.random() * pool.length)], now)
      live.current.onAct('walk')
    }
    // screens: the TV, computers, the arcade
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
      } else if (k === 'retro') {
        x.fillStyle = '#071408'; x.fillRect(0, 0, w, h); x.fillStyle = '#2bff6b'; x.font = '10px monospace'
        const n = Math.floor(t / 250) % 11
        for (let i = 0; i < n; i++) x.fillText(['C:\\> ZEET.EXE', 'LOADING...', 'HELLO WORLD', '10 PRINT "W"', '20 GOTO 10', 'W W W W W W', 'OK', 'READY.', 'RUN', 'VIBES: 100%', '_'][i], 8, 14 + i * 10)
        if (Math.floor(t / 400) % 2) x.fillRect(8, 14 + n * 10 - 8, 6, 9)
      } else {
        // a little runner game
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
    const screens = (act: Act | null, item: string | null, t: number) => {
      for (const b of Object.values(built)) for (const s of b.screens) {
        const on = (s.kind === 'tv' && act === 'tv') || (b.item.id === item && (act === 'computer' || act === 'game'))
        if (on) { s.mat.map = draw(s.kind, t); s.mat.color.set('#ffffff') } else { s.mat.map = s.idle || null; s.mat.color.set(s.idle ? '#ffffff' : s.off) }
        s.mat.needsUpdate = true
      }
    }
    // tests (and the curious) can peek at what the bot is up to
    ;(el as unknown as { __bot: unknown }).__bot = {
      state: () => ({ mode: bot.mode, act: bot.act?.act || null, item: bot.act?.item ? built[bot.act.item]?.item.type : null, going: bot.path?.item ? built[bot.path.item]?.item.type : null, mug: rig.mug.visible, phase, lie: bot.lie > 0.5 }),
      send: (type: string) => { const s = spots.find((p) => built[p.item]?.item.type === type); if (s) { bot.x = s.x; bot.z = s.z + 0.01; go(s, performance.now()) } return !!s },
      hour: (h: number) => { (window as unknown as { __zeetRoomHour?: number }).__zeetRoomHour = h; checkPhase(true) },
    }
    const checkPhase = (force = false) => {
      const p = phaseOf(roomHour()); if (p === phase && !force) return
      phase = p; applyLight(); rebuild(live.current.layout)
      bot.mode = 'idle'; bot.until = 0; bot.act = null; bot.path = null
    }
    const phaseTimer = setInterval(() => checkPhase(), 30000)

    // ---------- input: orbit, zoom, tap, drag furniture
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
        orbit.r = Math.min(24, Math.max(8, orbit.r * (drag.pinch / d))); drag.pinch = d; return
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
        const bh = ray.intersectObject(rig.group, true)
        if (bh.length) { bot.wave = performance.now() + 1500; rig.face.map = faces.love; live.current.onBotTap(); return }
        if (live.current.decorating) live.current.onSelect(itemAt())
        else { const id = itemAt(); const sp = id && spots.find((p) => p.item === id); if (sp) { go(night() && sp.act === 'nap' ? { ...sp, act: 'sleep' } : sp, performance.now()); live.current.onAct('go') } }
      }
    }
    const wheel = (e: WheelEvent) => { e.preventDefault(); orbit.r = Math.min(24, Math.max(8, orbit.r * (1 + Math.sign(e.deltaY) * 0.08))) }
    const cv = renderer.domElement
    cv.style.touchAction = 'none'
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up)
    cv.addEventListener('wheel', wheel, { passive: false })

    const resize = () => { const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; orbit.r = Math.max(orbit.r, w < h ? 19 : 15); camera.updateProjectionMatrix() }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()

    // ---------- the loop
    let raf = 0, last = performance.now()
    const head = new THREE.Vector3()
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      placeCam()
      // cutaway: hide the walls between you and the room (and anything hanging on them)
      if (shell) {
        const hidden = new Set<string>()
        if (camera.position.z > HALF) hidden.add('front'); if (camera.position.z < -HALF) hidden.add('back')
        if (camera.position.x > HALF) hidden.add('right'); if (camera.position.x < -HALF) hidden.add('left')
        for (const w of shell.walls) w.mesh.visible = !hidden.has(w.side)
        for (const b of Object.values(built)) { const w = cat(b.item.type)?.wall ? wallOf(b.item) : null; b.group.visible = !w || !hidden.has(w) }
      }
      // the bot
      if (bot.mode === 'idle' && now > bot.until) choose(now)
      const sleepy = night()
      if (bot.mode === 'walk' && bot.path) {
        const dx = bot.path.x - bot.x, dz = bot.path.z - bot.z, d = Math.hypot(dx, dz)
        if (d < 0.05) {
          const a = bot.path.act
          bot.mode = 'act'; bot.act = bot.path
          bot.until = now + (a === 'sleep' ? 35000 + Math.random() * 25000 : a === 'coffee' ? 6500 : a === 'snack' ? 5000 : 8000 + Math.random() * 8000)
          live.current.onAct(bot.path.item || a === 'dance' ? a : 'idle')
        } else {
          const want = Math.atan2(dx, dz)
          let diff = want - bot.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2
          bot.yaw += diff * Math.min(1, dt * 8)
          const sp = sleepy ? 0.8 : 1.3, beat = sleepy ? 160 : 110
          const step = Math.min(d, dt * sp); bot.x += (dx / d) * step; bot.z += (dz / d) * step
          const sw = Math.sin(now / beat)
          rig.legL.rotation.x = sw * 0.6; rig.legR.rotation.x = -sw * 0.6; rig.armL.rotation.x = -sw * 0.5; rig.armR.rotation.x = sw * 0.5
          rig.armL.rotation.z = rig.armR.rotation.z = 0
          bot.y = Math.abs(Math.sin(now / beat)) * 0.04; bot.lie += (0 - bot.lie) * Math.min(1, dt * 6)
          rig.head.rotation.x = sleepy ? 0.18 : 0
          if (sleepy && now > bot.yawnAt) { bot.yawnAt = now + 25000; live.current.onAct('yawn') }
        }
      }
      let act: Act | null = null
      let using: string | null = null
      rig.guitar.visible = false; rig.book.visible = false
      if (bot.mode === 'act' && bot.act) {
        const A = bot.act
        act = A.item || A.act === 'dance' ? A.act : null
        using = A.item || null
        const left = bot.until - now
        let diff = A.yaw - bot.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2
        bot.yaw += diff * Math.min(1, dt * 6)
        const seat = Math.max(0, A.seat), lieTo = act === 'sleep' && A.lie ? 1 : 0
        const yTo = lieTo ? A.lift || 0.8 : seat > 0 ? seat : A.lift || 0
        bot.y += (yTo - bot.y) * Math.min(1, dt * 6); bot.lie += (lieTo - bot.lie) * Math.min(1, dt * 4)
        const sitting = seat > 0 && !lieTo
        rig.legL.rotation.x = rig.legR.rotation.x = sitting ? -1.4 : 0
        rig.armL.rotation.x = rig.armR.rotation.x = 0; rig.armL.rotation.z = rig.armR.rotation.z = 0; rig.head.rotation.x = 0
        if (act === 'computer') { rig.armL.rotation.x = rig.armR.rotation.x = -1.1 + Math.sin(now / 70) * 0.08 }
        if (act === 'game') { rig.armL.rotation.x = -1.15 + Math.sin(now / 45) * 0.12; rig.armR.rotation.x = -1.15 + Math.cos(now / 38) * 0.12; rig.head.rotation.z = Math.sin(now / 300) * 0.08 }
        if (act === 'plant') { rig.armR.rotation.x = -1.3 + Math.sin(now / 300) * 0.2 }
        if (act === 'read') { rig.armL.rotation.x = rig.armR.rotation.x = -1.2; rig.head.rotation.x = 0.25; rig.book.visible = true }
        if (act === 'dance') { rig.armL.rotation.z = -2.4 + Math.sin(now / 150) * 0.4; rig.armR.rotation.z = 2.4 - Math.sin(now / 150) * 0.4; bot.y = Math.abs(Math.sin(now / 150)) * 0.15; bot.yaw += dt * 1.5 }
        if (act === 'music') { rig.armL.rotation.z = -0.5 + Math.sin(now / 250) * 0.3; rig.armR.rotation.z = 0.5 + Math.sin(now / 250) * 0.3; rig.head.rotation.x = Math.max(0, Math.sin(now / 250)) * 0.25; bot.y = Math.abs(Math.sin(now / 250)) * 0.05 }
        if (act === 'coffee') { const pour = left > 3000; rig.armR.rotation.x = pour ? -1.25 : -1.0; if (!pour) bot.mugUntil = now + 90000 }
        if (act === 'snack') { rig.armR.rotation.x = -1.4 + Math.sin(now / 400) * 0.1; rig.head.rotation.x = 0.2 }
        if (act === 'guitar') { rig.guitar.visible = true; rig.armL.rotation.x = -1.0; rig.armL.rotation.z = -0.6; rig.armR.rotation.x = -0.55 + Math.sin(now / 85) * 0.3; rig.head.rotation.x = Math.max(0, Math.sin(now / 300)) * 0.2 }
        if (act === 'fish') { rig.head.rotation.x = 0.12; rig.armR.rotation.x = Math.sin(now / 900) > 0.6 ? -1.3 : 0 }
        if (act === 'run') { const sw = Math.sin(now / 70); rig.legL.rotation.x = sw * 0.9; rig.legR.rotation.x = -sw * 0.9; rig.armL.rotation.x = -sw * 0.8; rig.armR.rotation.x = sw * 0.8; bot.y = (A.lift || 0) + Math.abs(sw) * 0.06 }
        if (act === 'sleep') { rig.head.rotation.x = lieTo ? 0 : 0.35 }
        if (now > bot.until) {
          if (act === 'coffee') { bot.coffeeAt = now; bot.mugUntil = now + 90000 }
          bot.mode = 'idle'; bot.until = now + 800 + Math.random() * 1500; bot.act = null; rig.head.rotation.x = 0; rig.head.rotation.z = 0; live.current.onAct('idle')
        }
      }
      rig.group.rotation.x = -bot.lie * Math.PI / 2
      // the morning coffee: carried around and sipped
      const mugOn = now < bot.mugUntil && act !== 'sleep' && act !== 'guitar' && act !== 'game' && act !== 'computer' && act !== 'run'
      rig.mug.visible = mugOn
      if (mugOn && act !== 'coffee') { const sip = now % 7000 < 1100; rig.armR.rotation.x = sip ? -2.3 : -0.9; rig.armR.rotation.z = 0 }
      rig.mug.rotation.x = -rig.armR.rotation.x + (now % 7000 < 1100 && mugOn ? -0.5 : 0)
      if (now < bot.wave) { rig.armR.rotation.z = 2.6 + Math.sin(now / 90) * 0.4 }
      else if (rig.face.map === faces.love) rig.face.map = faces.look
      // face: blink, asleep at night, tired eyes when it's late, happy on TV / games / music
      const want = act === 'sleep' || act === 'nap' ? faces.sleep : act === 'tv' || act === 'dance' || act === 'game' || act === 'music' || act === 'guitar' ? faces.happy
        : now % 4200 < 140 ? faces.blink : rig.face.map === faces.love ? faces.love : sleepy ? faces.tired : faces.look
      if (rig.face.map !== want && rig.face.map !== faces.love) { rig.face.map = want; rig.face.needsUpdate = true }
      rig.head.rotation.y = act === 'window' ? Math.sin(now / 1500) * 0.4 : act === 'fish' ? Math.sin(now / 1100) * 0.35 : Math.sin(now / 2300) * 0.15
      rig.antenna.rotation.z = Math.sin(now / 400) * 0.1
      rig.group.position.set(bot.x, bot.y, bot.z); rig.group.rotation.y = bot.yaw
      screens(act, using, now)
      for (const [id, b] of Object.entries(built)) b.anim?.(now, using === id && bot.mode === 'act')
      // speech bubble follows the bot's head
      const bub = live.current.bubble.current
      if (bub) {
        rig.head.getWorldPosition(head); head.y += 0.55; head.project(camera)
        const r = cv.getBoundingClientRect()
        bub.style.transform = `translate(${((head.x + 1) / 2) * r.width}px, ${((1 - head.y) / 2) * r.height}px) translate(-50%, -100%)`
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
