// The live 3D Bot Room: draws the room, walks the bot around between things it can use, and lets you move furniture.
// Loaded lazily (three.js is big), only when someone opens their Bot Room.
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { RoomItem, RoomLayout } from '../../lib/brain/client'
import { buildItem, buildShell, buildBot, faceTex, cat, snapWall, HALF, DEFAULT_LAYOUT, type Act, type Built, type BotRig } from './scene'

export type ViewProps = {
  layout: RoomLayout
  botColor: string
  decorating: boolean
  selected: string | null
  onSelect: (id: string | null) => void
  onMove: (id: string, x: number, z: number) => void
  onBotTap: () => void
  onAct: (act: Act | 'walk' | 'idle') => void
  bubble: React.RefObject<HTMLDivElement | null>
}

type Spot = { x: number; z: number; yaw: number; act: Act; item: string; seat: number }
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
    scene.add(new THREE.HemisphereLight('#d9ccff', '#2b1a3c', 0.9))
    const sun = new THREE.DirectionalLight('#ffe2c2', 1.4)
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
    const faces = { happy: faceTex('happy', '#9ff7ff'), blink: faceTex('blink', '#9ff7ff'), sleep: faceTex('sleep', '#9ff7ff'), look: faceTex('look', '#9ff7ff'), love: faceTex('love', '#ff9fd9') }
    rig.face.map = faces.look; rig.face.needsUpdate = true

    const wallOf = (it: RoomItem) => (it.z <= -HALF + 0.01 ? 'back' : it.z >= HALF - 0.01 ? 'front' : it.x <= -HALF + 0.01 ? 'left' : it.x >= HALF - 0.01 ? 'right' : null)
    function rebuild(l: RoomLayout) {
      const L = full(l)
      scene.remove(room); room.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      room = new THREE.Group(); scene.add(room)
      shell = buildShell(L); room.add(shell.group)
      built = {}; spots = []
      for (const it of L.items) {
        const b = buildItem(it, L.accent)
        room.add(b.group); built[it.id] = { ...b, item: it }
        const c = cat(it.type)
        if (c?.spot) {
          const a = -it.rot * (Math.PI / 2)
          const sx = it.x + c.spot.dx * Math.cos(a) + c.spot.dz * Math.sin(a)
          const sz = it.z - c.spot.dx * Math.sin(a) + c.spot.dz * Math.cos(a)
          const nearChair = c.spot.act === 'computer' && L.items.some((o) => o.type === 'chair' && Math.hypot(o.x - sx, o.z - sz) < 1.2)
          const seat = c.spot.act === 'tv' ? 0.42 : c.spot.act === 'nap' ? (it.type === 'bed' ? 0.5 : 0.25) : nearChair ? 0.48 : 0
          spots.push({ x: sx, z: sz, yaw: a + c.spot.face, act: c.spot.act, item: it.id, seat })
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

    // ---------- the bot's little life
    const bot = { x: 1.5, z: -1, yaw: 0, y: 0, mode: 'idle' as 'idle' | 'walk' | 'act', act: null as Spot | null, until: 0, path: null as Spot | null, blinkAt: 0, wave: 0 }
    rig.group.position.set(bot.x, 0, bot.z)
    const choose = (now: number) => {
      const pool = spots.length ? spots : []
      const roll = Math.random()
      if (!pool.length || roll < 0.18) {
        const p = { x: (Math.random() - 0.5) * 7, z: (Math.random() - 0.5) * 7 }
        bot.path = { ...p, yaw: Math.random() * Math.PI * 2, act: roll < 0.08 ? 'dance' : 'sit', item: '', seat: -1 }
      } else bot.path = pool[Math.floor(Math.random() * pool.length)]
      bot.mode = 'walk'; bot.y = 0; live.current.onAct('walk'); bot.until = now + 30000
    }
    let tvTex: THREE.CanvasTexture | null = null
    const tvCanvas = document.createElement('canvas'); tvCanvas.width = 160; tvCanvas.height = 90
    const drawTv = (t: number) => {
      const x = tvCanvas.getContext('2d')!
      const hue = (t / 40) % 360
      const g = x.createLinearGradient(0, 0, 160, 90); g.addColorStop(0, `hsl(${hue},80%,45%)`); g.addColorStop(1, `hsl(${(hue + 80) % 360},80%,30%)`)
      x.fillStyle = g; x.fillRect(0, 0, 160, 90)
      x.fillStyle = 'rgba(255,255,255,.85)'; const bx = 80 + Math.sin(t / 500) * 50; x.beginPath(); x.arc(bx, 50 + Math.cos(t / 300) * 15, 10, 0, Math.PI * 2); x.fill()
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 78, 160, 12)
      if (!tvTex) { tvTex = new THREE.CanvasTexture(tvCanvas); tvTex.colorSpace = THREE.SRGBColorSpace } else tvTex.needsUpdate = true
      return tvTex
    }
    const pcCanvas = document.createElement('canvas'); pcCanvas.width = 160; pcCanvas.height = 90
    let pcTex: THREE.CanvasTexture | null = null
    const drawPc = (t: number) => {
      const x = pcCanvas.getContext('2d')!
      x.fillStyle = '#0e0b16'; x.fillRect(0, 0, 160, 90)
      x.fillStyle = '#b026ff'; x.fillRect(0, 0, 160, 10)
      const lines = Math.floor(t / 180) % 14
      for (let i = 0; i < lines; i++) { x.fillStyle = i % 3 ? '#9ff7ff' : '#ffd36e'; x.fillRect(8 + (i % 4) * 6, 16 + i * 5, 30 + ((i * 37) % 90), 2.5) }
      if (!pcTex) { pcTex = new THREE.CanvasTexture(pcCanvas); pcTex.colorSpace = THREE.SRGBColorSpace } else pcTex.needsUpdate = true
      return pcTex
    }
    const screens = (act: Act | null, t: number) => {
      for (const b of Object.values(built)) {
        if (!b.screen) continue
        const on = act && ((act === 'tv' && b.item.type === 'tv') || (act === 'computer' && b.item.type === 'desk'))
        if (on) { b.screen.map = b.item.type === 'tv' ? drawTv(t) : drawPc(t); b.screen.color.set('#ffffff') } else { b.screen.map = null; b.screen.color.set(b.item.type === 'tv' ? '#0d0a12' : '#1a1424') }
        b.screen.needsUpdate = true
      }
    }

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
      if (bot.mode === 'walk' && bot.path) {
        const dx = bot.path.x - bot.x, dz = bot.path.z - bot.z, d = Math.hypot(dx, dz)
        if (d < 0.05) {
          bot.mode = 'act'; bot.act = bot.path; bot.until = now + 7000 + Math.random() * 8000
          live.current.onAct(bot.path.item ? bot.path.act : bot.path.act === 'dance' ? 'dance' : 'idle')
        } else {
          const want = Math.atan2(dx, dz)
          let diff = want - bot.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2
          bot.yaw += diff * Math.min(1, dt * 8)
          const step = Math.min(d, dt * 1.3); bot.x += (dx / d) * step; bot.z += (dz / d) * step
          const sw = Math.sin(now / 110)
          rig.legL.rotation.x = sw * 0.6; rig.legR.rotation.x = -sw * 0.6; rig.armL.rotation.x = -sw * 0.5; rig.armR.rotation.x = sw * 0.5
          bot.y = Math.abs(Math.sin(now / 110)) * 0.04
        }
      }
      let act: Act | null = null
      if (bot.mode === 'act' && bot.act) {
        act = bot.act.item || bot.act.act === 'dance' ? bot.act.act : null
        let diff = bot.act.yaw - bot.yaw; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2
        bot.yaw += diff * Math.min(1, dt * 6)
        const seat = Math.max(0, bot.act.seat)
        bot.y += (seat - bot.y) * Math.min(1, dt * 6)
        const sitting = seat > 0
        rig.legL.rotation.x = rig.legR.rotation.x = sitting ? -1.4 : 0
        rig.armL.rotation.x = rig.armR.rotation.x = 0; rig.armL.rotation.z = rig.armR.rotation.z = 0
        if (act === 'computer') { rig.armL.rotation.x = rig.armR.rotation.x = -1.1 + Math.sin(now / 70) * 0.08 }
        if (act === 'plant') { rig.armR.rotation.x = -1.3 + Math.sin(now / 300) * 0.2 }
        if (act === 'read') { rig.armL.rotation.x = rig.armR.rotation.x = -1.2; rig.head.rotation.x = 0.25 }
        if (act === 'dance') { rig.armL.rotation.z = -2.4 + Math.sin(now / 150) * 0.4; rig.armR.rotation.z = 2.4 - Math.sin(now / 150) * 0.4; bot.y = Math.abs(Math.sin(now / 150)) * 0.15; bot.yaw += dt * 1.5 }
        if (now > bot.until) { bot.mode = 'idle'; bot.until = now + 800 + Math.random() * 1500; bot.act = null; rig.head.rotation.x = 0; live.current.onAct('idle') }
      }
      if (now < bot.wave) { rig.armR.rotation.z = 2.6 + Math.sin(now / 90) * 0.4 }
      else if (rig.face.map === faces.love) rig.face.map = faces.look
      // face: blink, sleepy on naps, happy on TV / dancing
      const want = act === 'nap' ? faces.sleep : act === 'tv' || act === 'dance' ? faces.happy : now % 4200 < 140 ? faces.blink : rig.face.map === faces.love ? faces.love : faces.look
      if (rig.face.map !== want && rig.face.map !== faces.love) { rig.face.map = want; rig.face.needsUpdate = true }
      rig.head.rotation.y = act === 'window' ? Math.sin(now / 1500) * 0.4 : Math.sin(now / 2300) * 0.15
      rig.antenna.rotation.z = Math.sin(now / 400) * 0.1
      rig.group.position.set(bot.x, bot.y, bot.z); rig.group.rotation.y = bot.yaw
      screens(act, now)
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
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis)
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel)
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      renderer.dispose(); renderer.forceContextLoss(); cv.remove(); api.current = null
    }
  }, [])

  useEffect(() => { api.current?.rebuild(props.layout) }, [props.layout])
  useEffect(() => { api.current?.select(props.selected) }, [props.selected])
  return <div ref={host} className="botroom-canvas" />
}
