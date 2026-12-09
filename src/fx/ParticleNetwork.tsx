import { useEffect, useRef } from 'react'
import { settings } from '../lib/settings'

// Port of LeonKohli/interactive-particle-network (MIT, (c) 2023 LeonKohli) to a React background.
// Same algorithm (stars on a spatial hash, links drawn near the pointer); ZeeT changes: colours come
// from the theme (--accent / --accent2 / --text), it follows touch as well as the mouse, some stars stay
// linked when nobody is touching (phones have no hover), and it stops when the tab is hidden.
const OPT = {
  maxDistance: 90,
  starSize: { min: 1, max: 5 },
  speedFactor: 0.6,
  mouseRadius: 200,
  lineThickness: 1,
  starShapes: ['circle', 'star'] as const,
  rotationSpeed: { min: 0.001, max: 0.003 },
  percentStarsConnecting: 30,
  density: 0.0001,
  idleRestartTime: 3000
}

type Star = { x: number; y: number; size: number; shape: 'circle' | 'star'; sx: number; sy: number; rot: number; rs: number; connects: boolean; tint: number }

const rgb = (css: string, fallback: [number, number, number]): [number, number, number] => {
  const c = document.createElement('canvas').getContext('2d')
  if (!c) return fallback
  c.fillStyle = '#000'
  c.fillStyle = css || '#000'
  const v = c.fillStyle
  if (!v.startsWith('#') || v.length !== 7) return fallback
  return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) as [number, number, number]
}

export function ParticleNetwork() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const stars: Star[] = []
    const mouse = { x: null as number | null, y: null as number | null }
    let idle = 0
    let raf = 0
    let colors = { a: [168, 85, 247] as [number, number, number], b: [236, 72, 153] as [number, number, number], t: [255, 255, 255] as [number, number, number] }
    const readColors = () => {
      const cs = getComputedStyle(document.documentElement)
      const pc = cs.getPropertyValue('--particle').trim()
      if (pc === 'rainbow') {
        // slowly cycles through the rainbow
        const h = (Date.now() / 40) % 360
        const hsl = (hh: number): [number, number, number] => {
          const f = (n: number) => { const k = (n + hh / 30) % 12; return Math.round(255 * (0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)))) }
          return [f(0), f(8), f(4)]
        }
        colors = { a: hsl(h), b: hsl((h + 120) % 360), t: hsl((h + 240) % 360) }
      } else if (pc) {
        const c = rgb(pc, colors.a)
        colors = { a: c, b: c, t: c }
      } else colors = { a: rgb(cs.getPropertyValue('--accent').trim(), colors.a), b: rgb(cs.getPropertyValue('--accent2').trim(), colors.b), t: rgb(cs.getPropertyValue('--text').trim(), colors.t) }
    }
    const W = () => canvas.width / dpr
    const H = () => canvas.height / dpr

    const make = (x: number, y: number): Star => {
      const depth = Math.random()
      return {
        x,
        y,
        size: (Math.random() * (OPT.starSize.max - OPT.starSize.min) + OPT.starSize.min) * depth,
        shape: OPT.starShapes[Math.floor(Math.random() * OPT.starShapes.length)],
        sx: (Math.random() - 0.5) * OPT.speedFactor,
        sy: (Math.random() - 0.5) * OPT.speedFactor,
        rot: 0,
        rs: Math.random() * (OPT.rotationSpeed.max - OPT.rotationSpeed.min) + OPT.rotationSpeed.min,
        connects: Math.random() < OPT.percentStarsConnecting / 100,
        tint: Math.random()
      }
    }
    const resize = () => {
      canvas.width = Math.round(window.innerWidth * dpr)
      canvas.height = Math.round(window.innerHeight * dpr)
      stars.length = 0
      const n = Math.min(450, Math.round(OPT.density * window.innerWidth * window.innerHeight * 1.4))
      for (let i = 0; i < n; i++) stars.push(make(Math.random() * W(), Math.random() * H()))
      readColors()
    }
    const colorOf = (s: Star) => (s.tint < 0.55 ? colors.t : s.tint < 0.8 ? colors.a : colors.b)

    const drawStar = (s: Star) => {
      const [r, g, b] = colorOf(s)
      ctx.fillStyle = `rgba(${r},${g},${b},${s.tint < 0.55 ? 0.75 : 0.95})`
      ctx.beginPath()
      if (s.shape === 'circle') ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
      else {
        ctx.save()
        ctx.translate(s.x, s.y)
        ctx.rotate(s.rot)
        ctx.beginPath()
        for (let i = 0; i < 5; i++) {
          ctx.lineTo(0, -s.size / 2)
          ctx.translate(0, -s.size / 2)
          ctx.rotate((Math.PI * 2) / 10)
          ctx.lineTo(0, -s.size / 2)
          ctx.translate(0, -s.size / 2)
          ctx.rotate(-((Math.PI * 6) / 10))
        }
        ctx.lineTo(0, -s.size / 2)
        ctx.restore()
      }
      ctx.closePath()
      ctx.fill()
    }

    let frame = 0
    const step = (moving: boolean) => {
      if (frame++ % 20 === 0) readColors()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W(), H())
      const cells = new Map<string, Star[]>()
      const C = OPT.maxDistance
      const [ar, ag, ab] = colors.a
      ctx.lineWidth = OPT.lineThickness
      for (const s of stars) {
        if (moving) {
          s.x += s.sx
          s.y += s.sy
          if (s.shape === 'star') s.rot += s.rs
          if (s.x > W()) s.x = 0
          if (s.x < 0) s.x = W()
          if (s.y > H()) s.y = 0
          if (s.y < 0) s.y = H()
        }
        drawStar(s)
        const cx = Math.floor(s.x / C)
        const cy = Math.floor(s.y / C)
        const key = cx + ',' + cy
        if (!cells.has(key)) cells.set(key, [])
        cells.get(key)!.push(s)
        const md = mouse.x == null ? Infinity : Math.hypot(s.x - mouse.x, s.y - (mouse.y as number))
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) {
            const list = cells.get(cx + i + ',' + (cy + j))
            if (!list) continue
            for (const o of list) {
              if (o === s) continue
              const d = Math.hypot(s.x - o.x, s.y - o.y)
              if (d < C && (md < OPT.mouseRadius || (s.connects && o.connects))) {
                ctx.strokeStyle = `rgba(${ar},${ag},${ab},${((C - d) / C) * (md < OPT.mouseRadius ? 0.9 : 0.45)})`
                ctx.beginPath()
                ctx.moveTo(s.x, s.y)
                ctx.lineTo(o.x, o.y)
                ctx.stroke()
              }
            }
          }
      }
    }
    const loop = () => {
      raf = 0
      const still = !settings.get().animations || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      step(!still)
      if (!still && !document.hidden) raf = requestAnimationFrame(loop)
    }
    const wake = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(loop)
    }
    const move = (x: number, y: number) => {
      mouse.x = x
      mouse.y = y
      clearTimeout(idle)
      idle = window.setTimeout(() => {
        mouse.x = mouse.y = null
        wake()
      }, OPT.idleRestartTime)
      wake()
    }
    const onPointer = (e: PointerEvent) => move(e.clientX, e.clientY)
    const onTouch = (e: TouchEvent) => e.touches[0] && move(e.touches[0].clientX, e.touches[0].clientY)
    const onResize = () => {
      resize()
      wake()
    }
    resize()
    wake()
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('pointerdown', onPointer, { passive: true })
    window.addEventListener('touchmove', onTouch, { passive: true })
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', wake)
    const unsub = settings.subscribe(() => {
      readColors()
      wake()
    })
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(idle)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('touchmove', onTouch)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', wake)
      unsub()
    }
  }, [])
  return (
    <div className="pnet-layer" aria-hidden="true">
      <canvas ref={ref} className="pnet" />
    </div>
  )
}
