// Scratch-off surface. Scratching technique adapted from Sanforing/Vanilla-js-Scratch-Ticket
// (MIT, see LICENSE-scratch-ticket.md): a canvas you rub away with 'destination-out' circles.
// Here the canvas holds a copy of the card art (or a silver coat), so scratching a spot shows
// the result drawn underneath. Counts how much of the play spots is cleared and reports done.
import { useEffect, useRef } from 'react'
import type { Box } from '../lib/scratch'

type Props = {
  /** art to paint on the coat (same picture as underneath); omit for a plain silver coat */
  image?: string
  /** areas that matter, in pixels of a `base` x `base` picture */
  areas: Box[]
  base?: number
  /** fraction of the areas that must be scratched before it counts as done */
  threshold?: number
  label?: string
  done?: boolean
  onDone: () => void
  onScratch?: () => void
}

export default function Scratch({ image, areas, base = 512, threshold = 0.55, label = 'SCRATCH', done, onDone, onScratch }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const fired = useRef(false)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext('2d', { willReadFrequently: true })!
    let w = 0
    let h = 0
    let ready = false
    let down = false
    let last: { x: number; y: number } | null = null
    let strokes = 0

    const paint = (img?: HTMLImageElement) => {
      const rect = cv.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(1, Math.round(rect.width * dpr))
      h = Math.max(1, Math.round(rect.height * dpr))
      cv.width = w
      cv.height = h
      ctx.globalCompositeOperation = 'source-over'
      if (img) ctx.drawImage(img, 0, 0, w, h)
      else {
        const g = ctx.createLinearGradient(0, 0, w, h)
        g.addColorStop(0, '#c0c0c0')
        g.addColorStop(0.5, '#e8e8e8')
        g.addColorStop(1, '#a8a8a8')
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
        ctx.fillStyle = '#808080'
        ctx.font = `bold ${Math.round(h * 0.38)}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, w / 2, h / 2)
      }
      ready = true
    }
    if (image) {
      const img = new Image()
      img.onload = () => paint(img)
      img.src = image
    } else paint()

    const radius = () => Math.max(10, Math.min(w, h) * (image ? 0.045 : 0.16))
    const pos = (e: PointerEvent) => {
      const rect = cv.getBoundingClientRect()
      return { x: ((e.clientX - rect.left) / rect.width) * w, y: ((e.clientY - rect.top) / rect.height) * h }
    }
    const scratchAt = (p: { x: number; y: number }) => {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.lineCap = 'round'
      ctx.lineWidth = radius() * 2
      ctx.beginPath()
      if (last) {
        ctx.moveTo(last.x, last.y)
        ctx.lineTo(p.x, p.y)
        ctx.stroke()
      } else {
        ctx.arc(p.x, p.y, radius(), 0, Math.PI * 2)
        ctx.fill()
      }
      last = p
    }
    // how much of the play areas is see-through now
    const cleared = () => {
      let tot = 0
      let clear = 0
      const sx = w / base
      const sy = h / base
      for (const a of areas) {
        const x = Math.max(0, Math.floor(a.x * sx))
        const y = Math.max(0, Math.floor(a.y * sy))
        const aw = Math.max(1, Math.min(w - x, Math.floor(a.w * sx)))
        const ah = Math.max(1, Math.min(h - y, Math.floor(a.h * sy)))
        const d = ctx.getImageData(x, y, aw, ah).data
        for (let i = 3; i < d.length; i += 4 * 6) {
          tot++
          if (d[i] < 40) clear++
        }
      }
      return tot ? clear / tot : 0
    }
    const check = () => {
      if (fired.current) return
      if (cleared() >= threshold) {
        fired.current = true
        doneRef.current()
      }
    }

    const onDown = (e: PointerEvent) => {
      if (!ready || fired.current) return
      down = true
      last = null
      cv.setPointerCapture(e.pointerId)
      scratchAt(pos(e))
      onScratch?.()
    }
    const onMove = (e: PointerEvent) => {
      if (!down) return
      scratchAt(pos(e))
      if (++strokes % 12 === 0) check()
    }
    const onUp = () => {
      if (!down) return
      down = false
      last = null
      check()
    }
    cv.addEventListener('pointerdown', onDown)
    cv.addEventListener('pointermove', onMove)
    cv.addEventListener('pointerup', onUp)
    cv.addEventListener('pointercancel', onUp)
    return () => {
      cv.removeEventListener('pointerdown', onDown)
      cv.removeEventListener('pointermove', onMove)
      cv.removeEventListener('pointerup', onUp)
      cv.removeEventListener('pointercancel', onUp)
    }
  }, [image])

  return <canvas ref={ref} className={'scratch-coat' + (done ? ' gone' : '')} aria-label="Scratch here" />
}
