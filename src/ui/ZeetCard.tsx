// The ZeeT gamer card: our own take on a gamer card, built from what's already on your profile
// (level, title, badges, gaming hours, streak, what you're playing, the platforms you play on and your socials).
// It shows on the back of your profile card, and you can save it as a picture to post anywhere.
import { useEffect, useState } from 'react'
import type { Profile } from '../lib/supabase'
import { levelFor, xpForLevel } from '../lib/theme'
import { BADGES, SOCIALS, TAG_PLATFORMS, iconUrl, titleFor } from '../lib/levels'
import { cardTheme } from '../lib/shop'
import { Ico } from './icons'
import { toast } from '../lib/app'

const hrs = (m: number) => (m >= 600 ? `${Math.round(m / 60)}h` : m >= 60 ? `${Math.round(m / 6) / 10}h` : `${m}m`)

function cardData(p: Profile) {
  const lvl = levelFor(p.xp)
  const lo = xpForLevel(lvl)
  const hi = xpForLevel(lvl + 1)
  const pct = Math.max(0, Math.min(1, (p.xp - lo) / Math.max(1, hi - lo)))
  const theme = cardTheme(p.flair) || [p.color || '#a855f7', '#ec4899']
  const earned = BADGES.filter((b) => b.has(p))
  const shown = (p.showcase || []).map((id) => earned.find((b) => b.id === id)).filter(Boolean) as typeof earned
  const top = (shown.length ? shown : earned.slice(-3).reverse()).slice(0, 3)
  const platforms = Object.entries(p.gamertags || {})
    .filter(([, v]) => v)
    .map(([id]) => TAG_PLATFORMS.find((x) => x.id === id))
    .filter((x): x is (typeof TAG_PLATFORMS)[number] => !!x)
    .slice(0, 6)
  const socials = (p.socials || [])
    .filter((s) => s.handle)
    .map((s) => SOCIALS.find((x) => x.id === s.id))
    .filter((x): x is (typeof SOCIALS)[number] => !!x)
    .slice(0, 5)
  const now = nowLine(p)
  const playing = now ? `${now.head}${now.sub ? ' · ' + now.sub : ''}` : ''
  return { lvl, pct, theme, earned, top, platforms, socials, playing, now, title: titleFor(lvl) }
}

const dur = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60000))
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + 'm' : ''}`.trim() : `${Math.floor(m / 1440)}d`
}
/** the live "now playing" line: streaming beats gaming beats music. Live only while they're actually online */
export function nowLine(p: Profile): { live: boolean; kind: 'stream' | 'game' | 'music' | 'last' | 'into'; head: string; sub?: string; url?: string } | null {
  const t = Date.now()
  // on ZeeT in the last 5 min, or ZeeT Bot saw them online on Discord in the last 3
  const online = (!!p.last_seen && t - Date.parse(p.last_seen) < 5 * 60e3) || (!!p.presence_at && t - Date.parse(p.presence_at) < 3 * 60e3)
  const fresh = (at?: number) => !!at && t - at < 6 * 3600e3
  const st = p.show_streaming !== false && p.streaming && fresh(p.streaming.at) ? p.streaming : null
  if (st) return { live: true, kind: 'stream', head: `Live on ${st.platform}`, sub: st.title, url: st.url }
  const g = p.show_game !== false ? p.game : null
  if (g?.title && online && fresh(g.at)) return { live: true, kind: 'game', head: `Playing ${g.title}`, sub: [g.detail, `for ${dur(t - g.at)}`, g.platform].filter(Boolean).join(' · ') }
  const mu = p.show_listening && p.listening && fresh(p.listening.at) && online ? p.listening : null
  if (mu) return { live: true, kind: 'music', head: `Listening to ${mu.track}`, sub: mu.artist, url: mu.url }
  if (g?.title) return { live: false, kind: 'last', head: `Last played ${g.title}`, sub: `${dur(t - g.at)} ago` }
  if (p.playing) return { live: false, kind: 'into', head: `Into ${p.playing}` }
  return null
}

export function ZeetCard({ p, canSave, live }: { p: Profile; canSave?: boolean; live?: boolean }) {
  // tick every 30s so "for 23m" keeps counting while the card is open
  const [, tick] = useState(0)
  useEffect(() => {
    if (!live) return
    const i = setInterval(() => tick((n) => n + 1), 30000)
    return () => clearInterval(i)
  }, [live])
  const d = cardData(p)
  const [busy, setBusy] = useState(false)
  return (
    <div className="zcard-wrap">
      <div className="zcard" style={{ ['--z1' as string]: d.theme[0], ['--z2' as string]: d.theme[1] }} role="img" aria-label={`ZeeT gamer card for ${p.display_name}: level ${d.lvl} ${d.title}, ${hrs(p.mins_gaming)} gaming, ${d.earned.length} badges`}>
        <div className="zcard-shine" aria-hidden />
        <div className="zcard-grid" aria-hidden />
        <div className="zcard-top">
          <div className="zcard-av" style={{ background: p.color }}>
            {p.avatar_url ? <img src={p.avatar_url} alt="" /> : <span>{p.avatar}</span>}
            <svg viewBox="0 0 44 44" className="zcard-ring" aria-hidden>
              <circle cx="22" cy="22" r="20" />
              <circle cx="22" cy="22" r="20" className="on" style={{ strokeDasharray: `${d.pct * 125.7} 125.7` }} />
            </svg>
          </div>
          <div className="zcard-who">
            <b className="ellipsis">{p.display_name}</b>
            <span className="ellipsis">@{p.handle}</span>
          </div>
          <div className="zcard-lvl">
            <small>LVL</small>
            <b>{d.lvl}</b>
          </div>
        </div>
        <div className="zcard-title">
          <span>{d.title}</span>
          {d.top.map((b) => (
            <span key={b.id} className="zcard-badge" title={b.name}>{b.icon}</span>
          ))}
        </div>
        <div className="zcard-stats">
          <div><b>{hrs(p.mins_gaming)}</b><small>gaming</small></div>
          <div><b>{p.best_streak}</b><small>best streak</small></div>
          <div><b>{d.earned.length}</b><small>badges</small></div>
        </div>
        <div className="zcard-foot">
          <div className="zcard-plats">
            {d.platforms.map((pl) => (
              <span key={pl.id} className="zcard-ic" style={{ background: pl.color }} title={pl.name}>
                {pl.slug ? <img src={iconUrl(pl.slug)} alt={pl.name} /> : <span aria-label={pl.name}>{pl.emoji}</span>}
              </span>
            ))}
            {d.platforms.length > 0 && d.socials.length > 0 && <span className="zcard-sep" aria-hidden />}
            {d.socials.map((so) => (
              <span key={so.id} className="zcard-ic" style={{ background: so.color }} title={so.name}>
                {so.slug ? <img src={iconUrl(so.slug)} alt={so.name} /> : <Ico e="🌐" />}
              </span>
            ))}
          </div>
          <span className="zcard-brand">ZeeT</span>
        </div>
        {d.now && (
          <div className={'zcard-now' + (d.now.live ? ' live' : '')}>
            {d.now.live ? <span className="zcard-dot" aria-label="Live now" /> : <Ico e={d.now.kind === 'into' ? '🎮' : '⏱'} />}
            <div className="zcard-nowtxt">
              <b className="ellipsis">{d.now.head}</b>
              {d.now.sub && <span className="ellipsis">{d.now.sub}</span>}
            </div>
          </div>
        )}
      </div>
      {canSave && (
        <button
          className="btn small"
          disabled={busy}
          onClick={async (e) => {
            e.stopPropagation()
            setBusy(true)
            try {
              await saveZeetCard(p)
            } catch {
              toast("We're cooked. Couldn't make the picture", '⚠️')
            }
            setBusy(false)
          }}
        >
          <Ico e="⬇" /> {busy ? 'Cooking…' : 'Save as picture'}
        </button>
      )}
    </div>
  )
}

// ---- the picture version (canvas), so people can post their card anywhere ----
function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const i = new Image()
    i.crossOrigin = 'anonymous'
    i.onload = () => res(i)
    i.onerror = () => res(null)
    i.src = src
    setTimeout(() => res(null), 6000)
  })
}
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

export async function drawZeetCard(p: Profile): Promise<HTMLCanvasElement> {
  const d = cardData(p)
  const W = 1000
  const H = 560
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const c = cv.getContext('2d')!
  const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'
  // background
  rr(c, 0, 0, W, H, 44)
  c.save()
  c.clip()
  const g = c.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, d.theme[0])
  g.addColorStop(1, d.theme[1])
  c.fillStyle = g
  c.fillRect(0, 0, W, H)
  const dark = c.createLinearGradient(0, 0, 0, H)
  dark.addColorStop(0, '#0000')
  dark.addColorStop(1, '#000a')
  c.fillStyle = dark
  c.fillRect(0, 0, W, H)
  c.fillStyle = '#ffffff10'
  for (let x = 0; x < W; x += 28) for (let y = 0; y < H; y += 28) c.fillRect(x, y, 3, 3)
  c.fillStyle = '#ffffff14'
  c.beginPath()
  c.moveTo(W * 0.55, 0)
  c.lineTo(W * 0.75, 0)
  c.lineTo(W * 0.45, H)
  c.lineTo(W * 0.25, H)
  c.fill()
  // avatar + level ring
  const ax = 100
  const ay = 110
  c.fillStyle = p.color || '#333'
  c.beginPath()
  c.arc(ax, ay, 56, 0, Math.PI * 2)
  c.fill()
  const av = p.avatar_url ? await loadImg(p.avatar_url) : null
  c.save()
  c.beginPath()
  c.arc(ax, ay, 56, 0, Math.PI * 2)
  c.clip()
  if (av) c.drawImage(av, ax - 56, ay - 56, 112, 112)
  else {
    c.font = `64px ${font}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(p.avatar || '🙂', ax, ay + 4)
  }
  c.restore()
  c.lineWidth = 8
  c.strokeStyle = '#ffffff33'
  c.beginPath()
  c.arc(ax, ay, 66, 0, Math.PI * 2)
  c.stroke()
  c.strokeStyle = '#fff'
  c.lineCap = 'round'
  c.beginPath()
  c.arc(ax, ay, 66, -Math.PI / 2, -Math.PI / 2 + Math.max(0.05, d.pct) * Math.PI * 2)
  c.stroke()
  // name
  c.textAlign = 'left'
  c.textBaseline = 'alphabetic'
  c.fillStyle = '#fff'
  c.font = `800 52px ${font}`
  const name = p.display_name.length > 18 ? p.display_name.slice(0, 17) + '…' : p.display_name
  c.fillText(name, 196, 104)
  c.font = `500 28px ${font}`
  c.fillStyle = '#ffffffcc'
  c.fillText('@' + p.handle, 198, 146)
  // level box
  rr(c, W - 170, 48, 122, 122, 28)
  c.fillStyle = '#00000055'
  c.fill()
  c.textAlign = 'center'
  c.fillStyle = '#ffffffcc'
  c.font = `700 22px ${font}`
  c.fillText('LVL', W - 109, 90)
  c.fillStyle = '#fff'
  c.font = `900 58px ${font}`
  c.fillText(String(d.lvl), W - 109, 150)
  // title + badges
  c.textAlign = 'left'
  c.font = `700 30px ${font}`
  const tw = c.measureText(d.title).width
  rr(c, 48, 212, tw + 40, 54, 27)
  c.fillStyle = '#00000055'
  c.fill()
  c.fillStyle = '#fff'
  c.fillText(d.title, 68, 250)
  c.font = `38px ${font}`
  d.top.forEach((b, i) => c.fillText(b.icon, 48 + tw + 64 + i * 56, 254))
  // stats
  const stats: [string, string][] = [[hrs(p.mins_gaming), 'gaming'], [String(p.best_streak), 'best streak'], [String(d.earned.length), 'badges']]
  stats.forEach(([v, l], i) => {
    const x = 48 + i * 222
    rr(c, x, 296, 206, 110, 24)
    c.fillStyle = '#00000044'
    c.fill()
    c.fillStyle = '#fff'
    c.font = `900 44px ${font}`
    c.fillText(v, x + 22, 352)
    c.fillStyle = '#ffffffbb'
    c.font = `600 22px ${font}`
    c.fillText(l, x + 22, 388)
  })
  // playing
  if (d.playing) {
    c.fillStyle = '#ffffffdd'
    c.font = `600 26px ${font}`
    const t = d.playing.length > 34 ? d.playing.slice(0, 33) + '…' : d.playing
    c.fillText('▶ ' + t, 720, 340, 250)
  }
  // platform + social icons
  const icons = [...d.platforms.map((x) => ({ color: x.color, slug: x.slug, emoji: x.emoji })), ...d.socials.map((x) => ({ color: x.color, slug: x.slug, emoji: '🌐' }))].slice(0, 10)
  const imgs = await Promise.all(icons.map((x) => (x.slug ? loadImg(iconUrl(x.slug)) : Promise.resolve(null))))
  icons.forEach((x, i) => {
    const cx = 80 + i * 66
    const cy = 480
    c.fillStyle = x.color
    c.beginPath()
    c.arc(cx, cy, 26, 0, Math.PI * 2)
    c.fill()
    const im = imgs[i]
    if (im) c.drawImage(im, cx - 14, cy - 14, 28, 28)
    else if (x.emoji) {
      c.font = `26px ${font}`
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(x.emoji, cx, cy + 2)
      c.textAlign = 'left'
      c.textBaseline = 'alphabetic'
    }
  })
  // brand
  c.textAlign = 'right'
  c.fillStyle = '#fff'
  c.font = `900 46px ${font}`
  c.fillText('ZeeT', W - 48, 494)
  c.fillStyle = '#ffffffaa'
  c.font = `600 18px ${font}`
  c.fillText('GAMER CARD · zeetchat.vercel.app', W - 48, 522)
  c.restore()
  return cv
}

export async function saveZeetCard(p: Profile) {
  const cv = await drawZeetCard(p)
  const blob: Blob | null = await new Promise((r) => cv.toBlob(r, 'image/png'))
  if (!blob) throw new Error('no picture')
  const file = new File([blob], `zeet-card-${p.handle}.png`, { type: 'image/png' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'My ZeeT gamer card' })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  toast('Bet, card saved', '📥')
}
