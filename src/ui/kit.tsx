import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AvatarDeco } from './AvatarDeco'
import { useBack } from '../lib/back'
import { motion, AnimatePresence } from 'motion/react'
import { createPortal } from 'react-dom'
// the QR maker and reader download only when a QR code is shown or scanned
const loadQR = () => import('qrcode').then((m) => m.default)
const loadJsQR = () => import('jsqr').then((m) => m.default)
import { app } from '../lib/app'
import { settings } from '../lib/settings'
import { currentBackground } from '../lib/theme'
import { ParticleNetwork } from '../fx/ParticleNetwork'
import Counter from '../fx/bits/Counter'
import { frameProps, item, nameProps, type Flair } from '../lib/shop'
import { roles, roleByKey, badgesOf, config, type RoleDef } from '../lib/roles'
import { iconize, Ico } from './icons'
import { X } from 'lucide-react'

/** open someone's profile card from anywhere */
export const openProfile = (uid: string) => window.dispatchEvent(new CustomEvent('zeet:profile', { detail: uid }))

export function Avatar({ emoji, color, size = 44, online, live, url, uid, flair }: { emoji: string; color: string; size?: number; online?: boolean; live?: boolean; url?: string | null; uid?: string; flair?: Flair | null }) {
  const click = uid
    ? (e: React.MouseEvent) => {
        e.stopPropagation()
        openProfile(uid)
      }
    : undefined
  const fr = frameProps(flair)
  const fx = item(flair?.avatar_fx)
  const bw = Math.max(2, Math.round(size / 18))
  return (
    <div
      className={'avatar' + (uid ? ' clickable' : '') + fr.cls + (fx ? ' ' + fx.id.replace('_', '-') : '')}
      onClick={click}
      role={uid ? 'button' : undefined}
      aria-label={uid ? 'View profile' : undefined}
      style={{ width: size, height: size, fontSize: size * 0.52, background: `radial-gradient(circle at 30% 25%, ${color}ee, ${color}88)`, ['--bw' as string]: bw + 'px', ...fr.style }}
    >
      {url ? <img src={url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} /> : emoji}
      {fx?.glyphs && size >= 34 && (
        <span className={'afx afx-' + fx.id} style={{ fontSize: Math.max(10, size * 0.28) }} aria-hidden>
          {fx.glyphs.map((g, i) => (
            <b key={i} style={{ ['--i' as string]: i, ['--n' as string]: fx.glyphs!.length }}>{g}</b>
          ))}
        </span>
      )}
      <AvatarDeco flair={flair} size={size} />
      {(online || live) && <i className={'dot' + (live ? ' live' : '')} />}
    </div>
  )
}

/** React Bits "DecryptedText"-style: every few seconds the name scrambles, then resolves letter by letter */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+=?<>'
function Decrypt({ text }: { text: string }) {
  const [shown, setShown] = useState<{ c: string; scr: boolean }[] | null>(null)
  useEffect(() => {
    if (!settings.get().animations || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let tick: ReturnType<typeof setInterval> | undefined
    const run = () => {
      let step = 0
      clearInterval(tick)
      tick = setInterval(() => {
        step++
        const done = Math.floor(step / 2)
        if (done >= text.length) {
          clearInterval(tick)
          setShown(null)
          return
        }
        setShown([...text].map((ch, i) => (i < done || ch === ' ' ? { c: ch, scr: false } : { c: GLYPHS[Math.floor(Math.random() * GLYPHS.length)], scr: true })))
      }, 45)
    }
    const first = setTimeout(run, 400 + Math.random() * 1200)
    const loop = setInterval(run, 6000 + Math.random() * 2000)
    return () => {
      clearTimeout(first)
      clearInterval(loop)
      clearInterval(tick)
    }
  }, [text])
  if (!shown) return <>{text}</>
  return <>{shown.map((x, i) => <span key={i} className={x.scr ? 'scr' : undefined}>{x.c}</span>)}</>
}

/** a display name wearing its owner's name color / name FX */
export function Name({ p, className, style }: { p: { display_name: string; flair?: Flair | null; app_role?: string | null; roles?: string[] }; className?: string; style?: React.CSSProperties }) {
  const n = nameProps(p.flair)
  const nfx = p.flair?.name_fx || ''
  const wave = ['nf_wave', 'nf_split', 'nf_blur', 'nf_type'].includes(nfx)
  roles.use((s) => s.list)
  const role = badgesOf(p.roles?.length ? p.roles : p.app_role ? [p.app_role] : [])[0]
  return (
    <>
    <span className={n.cls + (className ? ' ' + className : '')} style={{ ...n.style, ...style }} data-text={p.display_name}>
      {nfx === 'nf_decrypt'
        ? <Decrypt text={p.display_name} />
        : wave
        ? [...p.display_name].map((ch, i) => (
            <span key={i} style={{ ['--i' as string]: i }}>{ch === ' ' ? ' ' : ch}</span>
          ))
        : p.display_name}
    </span>
    {role && (
      <span className="rolemark" title={role.name} aria-label={role.name} style={{ ['--rc' as string]: role.color }}>
        {role.image_url ? <img src={role.image_url} alt="" /> : role.icon}
      </span>
    )}
    </>
  )
}

/** a role as a coloured pill (icon + name) */
export function RoleBadge({ role }: { role?: string | null }) {
  roles.use((s) => s.list)
  const r = roleByKey(role)
  if (!r) return null
  return (
    <span className={'rolebadge fx-' + r.effect} style={{ ['--rc' as string]: r.color }} title={r.description}>
      {r.icon} {r.name}
    </span>
  )
}

/** a role's badge art (falls back to the pill when it has no picture) */
export function RoleArt({ role, size = 64, newcomer }: { role?: RoleDef; size?: number; newcomer?: boolean }) {
  if (newcomer)
    return (
      <span className="roleart fx-none" style={{ width: size, height: size }} title="Newcomer: joined ZeeT recently">
        <img src="/badges/newcomer.png" alt="Newcomer" />
      </span>
    )
  if (!role) return null
  if (!role.image_url) return <RoleBadge role={role.key} />
  return (
    <span className={'roleart fx-' + role.effect} style={{ width: size, height: size, ['--rc' as string]: role.color }} title={`${role.name}${role.description ? ': ' + role.description : ''}`}>
      <img src={role.image_url} alt={role.name} loading="lazy" />
    </span>
  )
}

/** every badge someone has, highest role first (plus Newcomer for new people) */
export function RoleBadges({ p, size = 64 }: { p: { roles?: string[]; app_role?: string | null; created_at?: string }; size?: number }) {
  roles.use((s) => s.list)
  const cfg = config.use()
  const list = badgesOf(p.roles?.length ? p.roles : p.app_role ? [p.app_role] : [])
  const isNew = cfg.features.newcomer_badge && !!p.created_at && Date.now() - new Date(p.created_at).getTime() < cfg.newcomer_days * 864e5
  if (!list.length && !isNew) return null
  return (
    <div className="rolebadges">
      {list.map((r) => (
        <RoleArt key={r.key} role={r} size={size} />
      ))}
      {isNew && <RoleArt newcomer size={size} />}
    </div>
  )
}

/** Title tag with a moving background for its tier. `burst` plays a quick pop when it first shows
 *  (used on the profile card, like a mini profile effect). */
export function TitleTag({ flair, burst }: { flair?: Flair | null; burst?: boolean }) {
  const t = item(flair?.title)
  if (!t) return null
  return (
    <span className={'titletag tt-anim tier-' + t.tier + (burst ? ' tt-burst' : '')}>
      {burst && (
        <span className="tt-sparks" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: i * 45 + 'deg' }} />)}
        </span>
      )}
      <span className="tt-txt">{t.name}</span>
    </span>
  )
}

/** shrink an image file to a JPEG blob (max side px) */
export async function compressImage(file: File, max = 512, quality = 0.85): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * s)
  c.height = Math.round(bmp.height * s)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read image'))), 'image/jpeg', quality))
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={'toggle' + (on ? ' on' : '')} onClick={() => onChange(!on)} />
}

export function Sheet({ open, onClose, children, title, portal }: { open: boolean; onClose: () => void; children: ReactNode; title?: string; portal?: boolean }) {
  useBack(open, onClose)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  // portal: render at the top of the page, so a sheet opened from inside an animated card still covers the screen
  const body = (
    <AnimatePresence>
      {open && (
        <motion.div className={'backdrop' + (portal ? ' top' : '')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className="sheet"
            initial={{ y: 80, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grab" />
            {title && (
              <div className="row between" style={{ marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: '1.2em' }}>{iconize(title)}</h3>
                <button className="iconbtn" onClick={onClose} aria-label="Close"><Ico i={X} /></button>
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return portal ? createPortal(body, document.body) : body
}

export function Toasts() {
  const toasts = app.use((s) => s.toasts)
  return (
    <div className="toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className="toast" initial={{ y: -30, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -20, opacity: 0 }} layout>
            {t.icon && <span className="toast-ic">{iconize(t.icon)}</span>}
            <span className="grow">{iconize(t.text)}</span>
            {t.action && (
              <button
                className="btn primary sm"
                onClick={() => {
                  t.action!.run()
                  app.set((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) }))
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** Opening animation: logo drops in, then a shimmer runs across the crown and
 *  ends with a sparkle on the crown's far-right point. */
export function Splash({ onDone }: { onDone: () => void }) {
  const anim = settings.get().animations
  useEffect(() => {
    const t = setTimeout(onDone, anim ? 2700 : 400)
    return () => clearTimeout(t)
  }, [onDone, anim])
  return (
    <motion.div className="splash" initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.08 }} transition={{ duration: 0.45 }} onClick={onDone}>
      <motion.div
        className="splash-logo"
        initial={{ scale: 0.4, opacity: 0, rotate: -8 }}
        animate={{ scale: 1, opacity: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 160, damping: 13 }}
      >
        <img src="/logo.jpg" alt="ZeeT" draggable={false} />
        {/* shimmer band clipped to the crown */}
        <div className="crown-clip">
          <div className="shimmer" />
        </div>
        {/* sparkle on the far-right crown point */}
        <div className="sparkle">
          <svg viewBox="0 0 40 40" width="100%" height="100%">
            <path d="M20 0 L23 17 L40 20 L23 23 L20 40 L17 23 L0 20 L17 17 Z" fill="#fff" />
          </svg>
        </div>
      </motion.div>
      <motion.div className="sub" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }} style={{ marginTop: 18, letterSpacing: 2, fontWeight: 800 }}>
        HANG OUT WITH YOUR PEOPLE
      </motion.div>
    </motion.div>
  )
}

/** Animated page background (follows the settings + room mode). */
export function Background({ tick }: { tick?: unknown }) {
  const particles = settings.use((s) => s.particles !== false && s.animations !== false)
  return (
    <>
      <BackgroundBase tick={tick} />
      {particles && <ParticleNetwork />}
    </>
  )
}

/** the chosen background; the particle network is drawn over it */
function BackgroundBase({ tick }: { tick?: unknown }) {
  settings.use((s) => s.background + s.palette + s.modeThemes)
  const kind = currentBackground()
  void tick
  if (kind === 'none') return null
  return <BgScene kind={kind} />
}

/** one of the animated scenes; fills the screen, or (inside .hdfx) a profile header */
export function BgScene({ kind }: { kind: string }) {
  const bubbles = useMemo(() => Array.from({ length: 16 }, (_, i) => ({ left: Math.random() * 100, size: 14 + Math.random() * 50, dur: 12 + Math.random() * 18, delay: -Math.random() * 20, i })), [])
  if (kind === 'stars') return <Stars />
  return (
    <div className={'bgfx ' + kind}>
      {kind === 'blobs' && (
        <>
          <div className="blob a" />
          <div className="blob b" />
          <div className="blob c" />
        </>
      )}
      {kind === 'waves' && (
        <>
          <div className="wave" />
          <div className="wave" />
          <div className="wave" />
        </>
      )}
      {kind === 'bubbles' && bubbles.map((b) => <div key={b.i} className="bub" style={{ left: b.left + '%', width: b.size, height: b.size, animationDuration: b.dur + 's', animationDelay: b.delay + 's' }} />)}
      {kind === 'grid' && <div className="blob a" style={{ opacity: 0.2 }} />}
    </div>
  )
}

function Stars() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    let raf = 0
    const stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() * 0.8 + 0.2, tw: Math.random() * 6 }))
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#fff'
    const draw = (t: number) => {
      const w = (c.width = c.clientWidth * devicePixelRatio)
      const h = (c.height = c.clientHeight * devicePixelRatio)
      ctx.clearRect(0, 0, w, h)
      for (const s of stars) {
        s.y += 0.00008 * s.z
        if (s.y > 1) s.y = 0
        const a = 0.4 + 0.6 * Math.abs(Math.sin(t / 900 + s.tw))
        ctx.globalAlpha = a * s.z
        ctx.fillStyle = s.z > 0.85 ? accent : '#fff'
        ctx.beginPath()
        ctx.arc(s.x * w, s.y * h, s.z * 1.6 * devicePixelRatio, 0, 7)
        ctx.fill()
      }
      if (settings.get().animations) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [])
  return (
    <div className="bgfx">
      <canvas ref={ref} />
      <div className="blob a" style={{ opacity: 0.15 }} />
    </div>
  )
}

export function QR({ text, size = 220 }: { text: string; size?: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    void loadQR().then((QRCode) => QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#120d24', light: '#ffffff' } })).then(setSrc)
  }, [text, size])
  return <div className="qrbox pop">{src && <img src={src} alt="QR code" style={{ width: size, height: size }} />}</div>
}

/** Camera QR scanner: native BarcodeDetector when available, jsQR fallback. */
export function Scanner({ onResult }: { onResult: (text: string) => void }) {
  const vid = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  // callers pass a new inline function every render: keep it in a ref so the camera isn't restarted
  const cb = useRef(onResult)
  cb.current = onResult
  useEffect(() => {
    let stream: MediaStream | null = null
    let stop = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const BD = (window as any).BarcodeDetector
    const detector = BD ? new BD({ formats: ['qr_code'] }) : null
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (stop || !vid.current) {
          // closed while the camera was starting: turn it straight back off
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const v = vid.current
        v.srcObject = stream
        await v.play()
        const loop = async () => {
          if (stop) return
          if (v.readyState >= 2) {
            let found: string | null = null
            if (detector) {
              try {
                const r = await detector.detect(v)
                if (r[0]) found = r[0].rawValue
              } catch {
                /* ignore */
              }
            } else {
              canvas.width = v.videoWidth
              canvas.height = v.videoHeight
              ctx.drawImage(v, 0, 0)
              const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
              const r = (await loadJsQR())(img.data, img.width, img.height)
              if (r) found = r.data
            }
            if (found) {
              cb.current(found)
              return
            }
          }
          setTimeout(loop, 200)
        }
        loop()
      } catch {
        setErr('Camera blocked. Allow camera access to scan QR codes.')
      }
    })()
    return () => {
      stop = true
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <div className="scanner">
      {err ? <div className="empty">{err}</div> : <video ref={vid} playsInline muted />}
      <p className="sub small center">Point your camera at a ZeeT QR code</p>
    </div>
  )
}

export type FxStyle = 'confetti' | 'sparkles' | 'coins' | 'hearts' | 'fireworks' | 'streamers'
/** A celebration burst (canvas). Call confetti() anywhere; pick a style for something other than confetti:
 *  sparkles (twinkling stars), coins (aura raining down), hearts (float up), fireworks, streamers. */
export function confetti(opts: { count?: number; emoji?: string; style?: FxStyle } = {}) {
  if (!settings.get().animations) return
  const style: FxStyle = opts.style || 'confetti'
  const c = document.createElement('canvas')
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:300'
  document.body.appendChild(c)
  const ctx = c.getContext('2d')!
  const dpr = devicePixelRatio
  const w = (c.width = innerWidth * dpr)
  const h = (c.height = innerHeight * dpr)
  const cs = getComputedStyle(document.documentElement)
  const colors = [cs.getPropertyValue('--accent'), cs.getPropertyValue('--accent2'), '#fbbf24', '#22c55e', '#60a5fa', '#fff']
  const pick = () => colors[Math.floor(Math.random() * colors.length)]
  const n = opts.count || 140
  type Pt = { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; color: string; life: number; age: number; kind?: number; trail?: [number, number][] }
  const parts: Pt[] = []
  const add = (p: Partial<Pt>) => parts.push({ x: w / 2, y: h / 2, vx: 0, vy: 0, r: 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, color: pick(), life: 150, age: 0, ...p })
  const shells: { x: number; y: number; vy: number; ty: number; color: string; at: number }[] = []
  if (style === 'confetti') for (let i = 0; i < n; i++) add({ x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * 0.55, vx: (Math.random() - 0.5) * 28 * dpr, vy: (-Math.random() * 30 - 12) * dpr, r: Math.random() * 6 + 4, vr: (Math.random() - 0.5) * 0.4 })
  if (style === 'sparkles') for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = (2 + Math.random() * 10) * dpr; add({ x: w / 2, y: h * 0.45, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 3 + Math.random() * 7, life: 70 + Math.random() * 60, color: Math.random() < 0.5 ? '#fff6c8' : pick() }) }
  if (style === 'coins') for (let i = 0; i < n; i++) add({ x: Math.random() * w, y: -Math.random() * h * 0.8, vx: (Math.random() - 0.5) * 2 * dpr, vy: (4 + Math.random() * 5) * dpr, r: 9 + Math.random() * 6, vr: 0.12 + Math.random() * 0.15, life: 200, color: '#fbbf24' })
  if (style === 'hearts') for (let i = 0; i < n; i++) add({ x: w * (0.2 + Math.random() * 0.6), y: h + Math.random() * h * 0.4, vx: (Math.random() - 0.5) * 2 * dpr, vy: -(5 + Math.random() * 6) * dpr, r: 8 + Math.random() * 10, life: 190, color: ['#ff5fa8', '#ff8fd0', '#ff3b6b', '#ffc1e0'][i % 4] })
  if (style === 'streamers') for (let i = 0; i < Math.min(n, 40); i++) { const side = i % 2 ? 1 : -1; add({ x: side > 0 ? 0 : w, y: h * (0.6 + Math.random() * 0.3), vx: side * (10 + Math.random() * 14) * dpr, vy: -(18 + Math.random() * 14) * dpr, r: 4, life: 160, kind: Math.random() * 6, trail: [] }) }
  if (style === 'fireworks') { const k = Math.max(3, Math.round(n / 40)); for (let i = 0; i < k; i++) shells.push({ x: w * (0.2 + Math.random() * 0.6), y: h, vy: -(22 + Math.random() * 8) * dpr, ty: h * (0.18 + Math.random() * 0.25), color: pick(), at: i * 18 }) }
  const star = (r: number) => { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.35 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) } ctx.closePath(); ctx.fill() }
  const heart = (r: number) => { ctx.beginPath(); ctx.moveTo(0, r * 0.9); ctx.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.6, -r * 1.2, 0, -r * 0.45); ctx.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.4, -r * 0.1, 0, r * 0.9); ctx.fill() }
  let frame = 0
  const step = () => {
    frame++
    ctx.clearRect(0, 0, w, h)
    for (let s = shells.length - 1; s >= 0; s--) {
      const sh = shells[s]; if (frame < sh.at) continue
      sh.y += sh.vy; sh.vy *= 0.97
      ctx.fillStyle = sh.color; ctx.fillRect(sh.x - 2 * dpr, sh.y, 4 * dpr, 10 * dpr)
      if (sh.y <= sh.ty || sh.vy > -3 * dpr) {
        for (let i = 0; i < 70; i++) { const a = (i / 70) * Math.PI * 2, sp = (6 + Math.random() * 5) * dpr; add({ x: sh.x, y: sh.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 2.5, life: 70 + Math.random() * 30, color: Math.random() < 0.2 ? '#ffffff' : sh.color }) }
        shells.splice(s, 1)
      }
    }
    for (const p of parts) {
      p.age++
      const fade = Math.max(0, 1 - p.age / p.life)
      if (style === 'confetti') { p.vy += 1.1 * dpr; p.vx *= 0.985 }
      else if (style === 'sparkles' || style === 'fireworks') { p.vx *= 0.94; p.vy = p.vy * 0.94 + 0.25 * dpr }
      else if (style === 'coins') { p.vy += 0.15 * dpr }
      else if (style === 'hearts') { p.vx += Math.sin((p.age + p.rot * 40) / 12) * 0.15 * dpr }
      else if (style === 'streamers') { p.vy += 0.7 * dpr; p.vx *= 0.97; p.trail!.push([p.x, p.y]); if (p.trail!.length > 26) p.trail!.shift() }
      p.x += p.vx; p.y += p.vy; p.rot += p.vr
      ctx.save(); ctx.globalAlpha = style === 'confetti' || style === 'coins' ? 1 : fade
      if (style === 'streamers') {
        ctx.strokeStyle = p.color; ctx.lineWidth = 5 * dpr; ctx.lineCap = 'round'; ctx.beginPath()
        p.trail!.forEach(([tx, ty], i) => { const wob = Math.sin(i * 0.7 + (p.kind || 0) + p.age * 0.3) * 6 * dpr; if (i) ctx.lineTo(tx + wob, ty); else ctx.moveTo(tx + wob, ty) }); ctx.stroke(); ctx.restore(); continue
      }
      ctx.translate(p.x, p.y); ctx.rotate(p.rot)
      if (opts.emoji) { ctx.font = `${p.r * 4 * dpr}px serif`; ctx.fillText(opts.emoji, 0, 0) }
      else if (style === 'sparkles') { ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 12; star(p.r * dpr * (0.6 + 0.4 * Math.sin(p.age / 4))) }
      else if (style === 'fireworks') { ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(0, 0, p.r * dpr, 0, Math.PI * 2); ctx.fill() }
      else if (style === 'coins') { const sq = Math.abs(Math.cos(p.rot * 3)); ctx.scale(Math.max(0.15, sq), 1); ctx.fillStyle = '#f5b301'; ctx.beginPath(); ctx.arc(0, 0, p.r * dpr, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, 0, p.r * 0.68 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#d48a00'; ctx.font = `bold ${p.r * 1.1 * dpr}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('A', 0, 1) }
      else if (style === 'hearts') { ctx.fillStyle = p.color; heart(p.r * dpr) }
      else { ctx.fillStyle = p.color; ctx.fillRect(-p.r * dpr, -p.r * 0.5 * dpr, p.r * 2 * dpr, p.r * dpr) }
      ctx.restore()
    }
    if (frame < (style === 'coins' || style === 'hearts' ? 210 : style === 'fireworks' ? 200 : 150)) requestAnimationFrame(step)
    else c.remove()
  }
  step()
}

/** Animated poll: bars spring to size, numbers pop, the winner gets a crown. */
export function PollView({
  q,
  options,
  counts,
  myChoice,
  closed,
  onVote,
  footer,
  voters,
  reveal
}: {
  q: string
  options: string[]
  counts: number[]
  myChoice: number | null
  closed: boolean
  onVote: (i: number) => void
  footer?: ReactNode
  voters?: string[][]
  reveal?: boolean
}) {
  const total = counts.reduce((a, b) => a + b, 0)
  const max = Math.max(0, ...counts)
  const showResults = myChoice !== null || closed || !!reveal
  return (
    <div>
      <h3 style={{ fontSize: '1.1em' }}><Ico e="📊" /> {q}</h3>
      {options.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0
        const win = closed && counts[i] === max && max > 0
        return (
          <motion.div
            key={i}
            className={'pollopt' + (myChoice === i ? ' mine' : '') + (win ? ' win' : '')}
            onClick={() => !closed && onVote(i)}
            whileTap={closed ? undefined : { scale: 0.96 }}
            whileHover={closed ? undefined : { x: 4 }}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.06, type: 'spring', stiffness: 300, damping: 22 }}
          >
            {showResults && <motion.div className="fill" initial={{ width: 0 }} animate={{ width: pct + '%' }} transition={{ type: 'spring', stiffness: 80, damping: 14 }} />}
            <span>
              {win && (
                <motion.span initial={{ scale: 0, rotate: -40 }} animate={{ scale: [0, 1.4, 1], rotate: 0 }} style={{ display: 'inline-block', marginRight: 6 }}>
                  <Ico e="👑" />
                </motion.span>
              )}
              {o} {myChoice === i && '✓'}
              {voters?.[i]?.length ? <span className="tiny sub"> · {voters[i].join(' ')}</span> : null}
            </span>
            {showResults && (
              <motion.b key={counts[i]} initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }}>
                {pct}%
              </motion.b>
            )}
          </motion.div>
        )
      })}
      <div className="row between tiny sub">
        <span>
          {total} vote{total === 1 ? '' : 's'}
          {closed ? ' · closed' : myChoice === null ? ' · tap to vote' : ' · tap to change'}
        </span>
        {footer}
      </div>
    </div>
  )
}

/** onClick wrapper: ignores taps while the first one is still saving (stops double posts on double-tap). */
export function busyClick(fn: () => Promise<unknown> | unknown) {
  return async (e: { currentTarget: HTMLButtonElement }) => {
    const b = e.currentTarget
    if (b.dataset.busy) return
    b.dataset.busy = '1'
    b.disabled = true
    try {
      await fn()
    } finally {
      delete b.dataset.busy
      b.disabled = false
    }
  }
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

export function timeAgo(ts: number | string) {
  const t = typeof ts === 'string' ? Date.parse(ts) : ts
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return Math.floor(s / 60) + 'm'
  if (s < 86400) return Math.floor(s / 3600) + 'h'
  return Math.floor(s / 86400) + 'd'
}

export const EMOJIS = ['😎', '🦊', '🐼', '🐸', '🦄', '🐙', '👾', '🤖', '🐯', '🐨', '🦖', '🐧', '🍕', '🌮', '🔥', '⚡', '🌈', '🍀', '🎧', '🏀', '🎮', '📚', '💪', '🌙', '⭐', '🍩', '🐶', '🐱', '🦋', '🐝', '👑', '💜', '👽', '🛸', '👻', '💀', '🤡', '🥷', '🧙', '🧛', '🐲', '🦈', '🐺', '🦁', '🐵', '🍄', '🌵', '🪐', '☄️', '💎', '🫠', '🥶', '🤑', '🤠', '🧃', '🛹', '🐟', '🐠', '🐡', '🐬', '🐳', '🦀', '🦑', '🐢', '🐍', '🦉', '🦅', '🦜', '🦩', '🐰', '🐹', '🦝', '🦦', '🦥', '🐷', '🐮', '🐻', '🐞', '🐌', '🍓', '🍉', '🍔', '🍟', '🍦', '🧁', '🍿', '⚽', '🏈', '⚾', '🎨', '🎸', '🎤', '🚀', '🛼', '🎯', '🌸', '🌻', '🌊', '❄️', '😇', '🥳', '🤓', '😈', '🧸', '🫶']
export const COLORS = ['#8b5cf6', '#ec4899', '#d946ef', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#ef4444', '#a3e635', '#64748b']

/** a points balance that rolls its digits when it changes (React Bits Counter) */
export function PointsCounter({ value }: { value: number }) {
  return (
    <span className="pcount" data-value={value} role="text" aria-label={value.toLocaleString()}>
      <span aria-hidden="true"><Counter value={value} fontSize="1em" fontWeight="inherit" textColor="inherit" duration={0.7} bounce={0.2} stagger={0.04} motionBlur tabular /></span>
    </span>
  )
}
