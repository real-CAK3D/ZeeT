// Stickers and GIFs.
// Built-in ZeeT stickers are drawn live, not images: a message carries 'zeet:<pack>/<id>' and every phone draws it,
// so they're animated (the bot face blinks) and cost nothing to send.
// GIFs come from KLIPY through our edge function zt-gif (the key never reaches the browser).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Flame, Skull, Crown, Heart, Sparkles, Ghost, PartyPopper, Trophy, Zap, Rocket, Gamepad2, Music, Sun, Moon, Coffee, Eye,
  ThumbsUp, Star, Brain, Snowflake, Search, type LucideIcon,
} from 'lucide-react'
import { sb } from '../lib/supabase'
import { BotFace } from './BotFace'

type Anim = 'bounce' | 'shake' | 'wobble' | 'pulse' | 'float' | 'zoom' | 'spin'
type BotSticker = { id: string; text: string; anim: Anim }
type VibeSticker = { id: string; icon: LucideIcon; text: string; anim: Anim; c1: string; c2: string }
type WordSticker = { id: string; text: string; anim: Anim; c1: string; c2: string }

export const BOT_STICKERS: BotSticker[] = [
  { id: 'wsg', text: 'wsg', anim: 'bounce' },
  { id: 'gg', text: 'GG', anim: 'zoom' },
  { id: 'w', text: 'W', anim: 'bounce' },
  { id: 'l', text: 'L', anim: 'float' },
  { id: 'bet', text: 'bet', anim: 'pulse' },
  { id: 'nocap', text: 'no cap', anim: 'pulse' },
  { id: 'slay', text: 'slay', anim: 'wobble' },
  { id: 'sus', text: 'sus', anim: 'shake' },
  { id: 'bruh', text: 'bruh', anim: 'zoom' },
  { id: 'mad', text: 'mad', anim: 'shake' },
  { id: 'gn', text: 'gn', anim: 'float' },
  { id: 'hype', text: "let's gooo", anim: 'bounce' },
  { id: 'omg', text: 'OMG', anim: 'shake' },
  { id: 'hmm', text: 'hmm', anim: 'wobble' },
  { id: 'ily', text: 'ily', anim: 'pulse' },
  { id: 'lowkey', text: 'lowkey', anim: 'float' },
  { id: 'fr', text: 'fr fr', anim: 'bounce' },
  { id: 'cooked', text: "I'm cooked", anim: 'shake' },
]
export const VIBE_STICKERS: VibeSticker[] = [
  { id: 'lit', icon: Flame, text: 'lit', anim: 'pulse', c1: '#ff9a3c', c2: '#ff2d55' },
  { id: 'dead', icon: Skull, text: "I'm dead", anim: 'shake', c1: '#e5e7eb', c2: '#9ca3af' },
  { id: 'king', icon: Crown, text: 'king', anim: 'bounce', c1: '#fde047', c2: '#f59e0b' },
  { id: 'love', icon: Heart, text: 'love it', anim: 'pulse', c1: '#ff7ab6', c2: '#e11d48' },
  { id: 'slay', icon: Sparkles, text: 'slay', anim: 'spin', c1: '#f0abfc', c2: '#a855f7' },
  { id: 'boo', icon: Ghost, text: 'boo', anim: 'float', c1: '#f8fafc', c2: '#a5b4fc' },
  { id: 'party', icon: PartyPopper, text: 'party', anim: 'wobble', c1: '#fbbf24', c2: '#ec4899' },
  { id: 'winner', icon: Trophy, text: 'winner', anim: 'bounce', c1: '#fde68a', c2: '#d97706' },
  { id: 'zoom', icon: Zap, text: 'zoom', anim: 'shake', c1: '#fef08a', c2: '#eab308' },
  { id: 'moon', icon: Rocket, text: 'to the moon', anim: 'float', c1: '#93c5fd', c2: '#6366f1' },
  { id: 'ggez', icon: Gamepad2, text: 'gg ez', anim: 'wobble', c1: '#86efac', c2: '#16a34a' },
  { id: 'vibes', icon: Music, text: 'vibes', anim: 'bounce', c1: '#c4b5fd', c2: '#7c3aed' },
  { id: 'gm', icon: Sun, text: 'gm', anim: 'spin', c1: '#fde047', c2: '#fb923c' },
  { id: 'gn', icon: Moon, text: 'gn', anim: 'float', c1: '#c7d2fe', c2: '#4f46e5' },
  { id: 'coffee', icon: Coffee, text: 'need coffee', anim: 'wobble', c1: '#d6a77a', c2: '#78350f' },
  { id: 'eyes', icon: Eye, text: 'I see you', anim: 'pulse', c1: '#e0f2fe', c2: '#0ea5e9' },
  { id: 'bet', icon: ThumbsUp, text: 'bet', anim: 'bounce', c1: '#a7f3d0', c2: '#10b981' },
  { id: 'goated', icon: Star, text: 'goated', anim: 'spin', c1: '#fef3c7', c2: '#f59e0b' },
  { id: 'bigbrain', icon: Brain, text: 'big brain', anim: 'pulse', c1: '#fbcfe8', c2: '#db2777' },
  { id: 'chill', icon: Snowflake, text: 'chill', anim: 'spin', c1: '#cffafe', c2: '#06b6d4' },
]
export const WORD_STICKERS: WordSticker[] = [
  { id: 'w', text: 'W', anim: 'bounce', c1: '#4ade80', c2: '#15803d' },
  { id: 'l', text: 'L', anim: 'float', c1: '#f87171', c2: '#991b1b' },
  { id: 'fr', text: 'FR', anim: 'pulse', c1: '#f0abfc', c2: '#a21caf' },
  { id: 'nocap', text: 'NO CAP', anim: 'shake', c1: '#93c5fd', c2: '#1d4ed8' },
  { id: 'bet', text: 'BET', anim: 'zoom', c1: '#fde047', c2: '#ca8a04' },
  { id: 'sheesh', text: 'SHEESH', anim: 'wobble', c1: '#67e8f9', c2: '#0e7490' },
  { id: 'mid', text: 'MID', anim: 'float', c1: '#d4d4d8', c2: '#52525b' },
  { id: 'rizz', text: 'RIZZ', anim: 'pulse', c1: '#f9a8d4', c2: '#be185d' },
  { id: 'brb', text: 'BRB', anim: 'bounce', c1: '#c4b5fd', c2: '#6d28d9' },
  { id: 'gg', text: 'GG', anim: 'zoom', c1: '#86efac', c2: '#047857' },
  { id: 'lol', text: 'LOL', anim: 'shake', c1: '#fdba74', c2: '#c2410c' },
  { id: 'aura', text: '+1000 AURA', anim: 'zoom', c1: '#fde68a', c2: '#a855f7' },
]

export type StickerHit = { data: string; label: string }
/** every built-in sticker, for /sticker <name> and the picker */
export const ALL_STICKERS: StickerHit[] = [
  ...BOT_STICKERS.map((s) => ({ data: 'zeet:bot/' + s.id, label: s.text })),
  ...VIBE_STICKERS.map((s) => ({ data: 'zeet:vibe/' + s.id, label: s.text })),
  ...WORD_STICKERS.map((s) => ({ data: 'zeet:word/' + s.id, label: s.text })),
]
export function findSticker(q: string): StickerHit | null {
  const k = q.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!k) return null
  return ALL_STICKERS.find((s) => s.data.split('/')[1] === k) || ALL_STICKERS.find((s) => s.label.toLowerCase().replace(/[^a-z0-9]/g, '') === k) || ALL_STICKERS.find((s) => s.label.toLowerCase().replace(/[^a-z0-9]/g, '').includes(k)) || null
}

export const isZeetSticker = (d?: string) => typeof d === 'string' && /^zeet:(bot|vibe|word)\/[a-z0-9]{1,12}$/.test(d)
/** GIFs only from KLIPY's CDN */
export function safeGif(u?: string) {
  if (typeof u !== 'string' || !u.startsWith('https://')) return false
  try { const h = new URL(u).hostname; return h === 'klipy.com' || h.endsWith('.klipy.com') || h.endsWith('.klipy.co') } catch { return false }
}

/** draws a built-in sticker */
export function ZeetSticker({ data, size = 120 }: { data: string; size?: number }) {
  const [pack, id] = data.slice(5).split('/')
  if (pack === 'bot') {
    const s = BOT_STICKERS.find((x) => x.id === id)
    if (!s) return null
    return (
      <span className={'zs zs-bot anim-' + s.anim} style={{ width: size, height: size }} role="img" aria-label={'ZeeT Bot sticker: ' + s.text}>
        <BotFace size={size * 0.78} />
        <b className="zs-cap" style={{ fontSize: size * 0.17 }}>{s.text}</b>
      </span>
    )
  }
  if (pack === 'vibe') {
    const s = VIBE_STICKERS.find((x) => x.id === id)
    if (!s) return null
    const I = s.icon
    return (
      <span className={'zs zs-vibe anim-' + s.anim} style={{ width: size, height: size, ['--c1' as string]: s.c1, ['--c2' as string]: s.c2 }} role="img" aria-label={'Sticker: ' + s.text}>
        <span className="zs-ico"><I size={size * 0.5} strokeWidth={2.2} /></span>
        <b className="zs-cap" style={{ fontSize: size * 0.15 }}>{s.text}</b>
      </span>
    )
  }
  const s = WORD_STICKERS.find((x) => x.id === id)
  if (!s) return null
  return (
    <span className={'zs zs-word anim-' + s.anim} style={{ width: size, height: size * 0.7, ['--c1' as string]: s.c1, ['--c2' as string]: s.c2 }} role="img" aria-label={'Sticker: ' + s.text}>
      <b style={{ fontSize: Math.min(size * 0.42, (size * 1.5) / Math.max(2, s.text.length)) }}>{s.text}</b>
    </span>
  )
}

/** a sticker or GIF inside a chat bubble (returns null for anything we don't trust) */
export function MediaMsg({ kind, data, onSave }: { kind: string; data?: string; onSave?: () => void }) {
  if (kind === 'sticker' && isZeetSticker(data)) return <ZeetSticker data={data!} size={130} />
  if (kind === 'gif' && safeGif(data)) return <img className="gif-msg" src={data} alt="GIF" loading="lazy" onClick={onSave} />
  return null
}

// ---------------------------------------------------------------- GIF search
export type Gif = { id: string; url: string; preview: string; w: number; h: number }
const gifCache = new Map<string, Gif[]>()
export async function searchGifs(q: string): Promise<{ gifs: Gif[]; error?: string }> {
  const key = q.trim().toLowerCase()
  if (gifCache.has(key)) return { gifs: gifCache.get(key)! }
  const { data, error } = await sb.functions.invoke('zt-gif', { body: { q: key } })
  if (error) return { gifs: [], error: 'GIFs are taking a nap. Try again in a bit' }
  const r = data as { gifs?: Gif[]; error?: string }
  if (r.error) return { gifs: [], error: r.error === 'nokey' ? 'GIFs are almost ready: a creator needs to add the KLIPY key in Admin' : r.error }
  const gifs = (r.gifs || []).filter((g) => safeGif(g.url) && safeGif(g.preview))
  gifCache.set(key, gifs)
  return { gifs }
}

function GifTab({ onPick }: { onPick: (url: string) => void }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<{ gifs: Gif[]; error?: string } | null>(null)
  const t = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    clearTimeout(t.current)
    t.current = setTimeout(() => searchGifs(q).then(setRes), q ? 400 : 0)
    return () => clearTimeout(t.current)
  }, [q])
  return (
    <div className="gif-tab">
      <label className="gif-search"><Search size={16} /><input className="in" placeholder="Search KLIPY" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {!res ? <div className="tiny sub">Loading…</div> : res.error ? <div className="tiny sub">{res.error}</div> : (
        <div className="gif-grid">
          {res.gifs.map((g) => (
            <button key={g.id} className="gif-pick" onClick={() => onPick(g.url)} aria-label="Send GIF"><img src={g.preview} alt="" loading="lazy" /></button>
          ))}
          {!res.gifs.length && <div className="tiny sub">Nothing for that. Try another word</div>}
        </div>
      )}
      <div className="tiny sub gif-credit">Powered by KLIPY</div>
    </div>
  )
}

/** the sticker + GIF drawer: ZeeT Bot, Vibes, Words, GIFs, and your own stickers (passed in as `mine`) */
export function MediaPicker({ onPick, mine }: { onPick: (kind: 'sticker' | 'gif', data: string) => void; mine?: ReactNode }) {
  const [tab, setTab] = useState<'bot' | 'vibe' | 'word' | 'gif' | 'mine'>('bot')
  const tabs: [typeof tab, string][] = [['bot', 'ZeeT Bot'], ['vibe', 'Vibes'], ['word', 'Words'], ['gif', 'GIFs'], ...(mine ? [['mine', 'Mine'] as [typeof tab, string]] : [])]
  const list = tab === 'bot' || tab === 'vibe' || tab === 'word' ? ALL_STICKERS.filter((s) => s.data.startsWith('zeet:' + tab + '/')) : []
  return (
    <div className="media-picker">
      <div className="tabs media-tabs">
        {tabs.map(([k, l]) => <button key={k} className={'chip' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'gif' ? <GifTab onPick={(u) => onPick('gif', u)} /> : tab === 'mine' ? mine : (
        <div className="sticker-grid">
          {list.map((s) => (
            <button key={s.data} className="sticker-btn" onClick={() => onPick('sticker', s.data)} aria-label={'Send sticker ' + s.label}>
              <ZeetSticker data={s.data} size={72} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
