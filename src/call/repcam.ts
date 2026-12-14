// Counts reps from your own camera, on your device (nothing is sent anywhere).
// Every frame is shrunk to 40x30 grey pixels; we follow the height of "where things moved"
// (the centre of the changed pixels) and count one rep for each full down-and-up swing.
// Good for squats, push-ups facing the camera, jumping jacks, curls. Not magic: a person waving
// their arm can still fool it, which is why the board says "camera" and not "proof".
export function startRepCam(stream: MediaStream, onRep: () => void, onLevel?: (y: number, moving: boolean) => void) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.srcObject = stream
  void v.play().catch(() => {})
  const W = 40, H = 30
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d', { willReadFrequently: true })!
  let prev: Uint8ClampedArray | null = null
  let ySmooth = 0.5
  let lo = 1, hi = 0
  let phase: 'down' | 'up' | null = null
  let lastRep = 0
  let still = 0
  let raf = 0
  let lastT = 0
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick)
    if (t - lastT < 66 || v.readyState < 2) return // ~15 fps is plenty
    lastT = t
    g.drawImage(v, 0, 0, W, H)
    const d = g.getImageData(0, 0, W, H).data
    const grey = new Uint8ClampedArray(W * H)
    for (let i = 0; i < W * H; i++) grey[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10
    if (!prev) { prev = grey; return }
    let n = 0, sy = 0
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x
      if (Math.abs(grey[i] - prev[i]) > 22) { n++; sy += y }
    }
    prev = grey
    const moving = n > W * H * 0.02
    if (!moving) {
      if (++still > 30) { lo = 1; hi = 0; phase = null } // stood still ~2s: start fresh
      onLevel?.(ySmooth, false)
      return
    }
    still = 0
    const y = sy / n / H // 0 top .. 1 bottom
    ySmooth += (y - ySmooth) * 0.35
    lo = Math.min(lo * 0.995 + ySmooth * 0.005, ySmooth)
    hi = Math.max(hi * 0.995 + ySmooth * 0.005, ySmooth)
    const span = hi - lo
    onLevel?.(ySmooth, true)
    if (span < 0.12) return // too small a move to be a rep
    const k = (ySmooth - lo) / span
    if (k > 0.72 && phase !== 'down') phase = 'down'
    else if (k < 0.28 && phase === 'down') {
      phase = 'up'
      if (t - lastRep > 450) { lastRep = t; onRep() } // nobody does 2+ reps a second
    }
  }
  raf = requestAnimationFrame(tick)
  return () => {
    cancelAnimationFrame(raf)
    v.srcObject = null
  }
}
