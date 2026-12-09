// Scratch-off tickets: where things sit on each card's art, and how a result the server already
// decided is laid out so it looks right (3 in a row, matching numbers, a multiplier, ...).
// Positions are in pixels on the 512 x 512 art (public/scratch/<id>.webp).
import { sb } from './supabase'

export type Box = { x: number; y: number; w: number; h: number }
export type CardId = 'quick' | 'spin' | 'match3' | 'treasure' | 'royal' | 'blowout'
export type CatalogCard = { id: CardId; name: string; price: number; lotto_share: number; amounts: number[] }
export type Catalog = { cards: CatalogCard[]; jackpot: number; daily_limit: number; used_today: number }
export type Ticket = { id: string; card: CardId; tier: number; prize: number; lotto: number; amounts: number[] }
export type Spot = { icon: string; text?: string; win?: boolean; small?: boolean }

const c = (x: number, y: number, w: number, h: number): Box => ({ x: x - w / 2, y: y - h / 2, w, h })

type Def = {
  theme: string // accent colour for overlays
  price: Box
  win: Box
  spots: Box[]
  /** prize legend value boxes (Match 3X, Treasure Hunt) */
  legend?: Box[]
  /** the wheel's centre (Spin & Win) */
  wheel?: Box
  /** Blowout's bonus stars show the lotto result on the card itself */
  bonus?: Box[]
}

export const DEFS: Record<CardId, Def> = {
  quick: {
    theme: '#c04dff',
    price: { x: 74, y: 26, w: 62, h: 56 },
    win: { x: 312, y: 52, w: 176, h: 44 },
    spots: [c(112, 312, 112, 104), c(258, 312, 112, 104), c(403, 312, 112, 104), c(185, 414, 112, 104), c(330, 414, 112, 104)]
  },
  match3: {
    theme: '#7dff3a',
    price: { x: 78, y: 18, w: 58, h: 56 },
    win: { x: 305, y: 52, w: 186, h: 44 },
    spots: [228, 301, 375].flatMap((y) => [203, 266, 330, 394, 458].map((x) => c(x, y, 58, 62))),
    legend: [397, 417, 436, 455, 474].map((y) => ({ x: 88, y: y - 9, w: 72, h: 18 }))
  },
  royal: {
    theme: '#ffc531',
    price: { x: 72, y: 18, w: 70, h: 58 },
    win: { x: 322, y: 55, w: 170, h: 44 },
    spots: [
      ...[266, 306, 353, 402].map((y) => c(95, y, 58, 38)),
      ...[243, 302, 360].flatMap((y) => [190, 271, 352, 432].map((x) => c(x, y, 70, 52)))
    ]
  },
  blowout: {
    theme: '#31d8ff',
    price: { x: 80, y: 14, w: 70, h: 60 },
    win: { x: 312, y: 50, w: 178, h: 44 },
    spots: [218, 278, 340, 400].flatMap((y) => [186, 266, 350, 430].map((x) => c(x, y, 66, 54))),
    bonus: [c(75, 278, 64, 58), c(75, 338, 64, 58)]
  },
  spin: {
    theme: '#ff3b3b',
    price: { x: 72, y: 18, w: 54, h: 58 },
    win: { x: 326, y: 55, w: 166, h: 44 },
    spots: [58, 136, 213, 292, 370, 447].map((x) => c(x, 424, 66, 82)),
    wheel: c(296, 262, 84, 84)
  },
  treasure: {
    theme: '#c04dff',
    price: { x: 72, y: 18, w: 54, h: 58 },
    win: { x: 330, y: 55, w: 160, h: 44 },
    spots: [250, 312, 375, 432].flatMap((y) => [242, 322, 405].map((x) => c(x, y, 74, 54))),
    legend: [256, 292, 326, 360, 400, 436].map((y) => ({ x: 88, y: y - 11, w: 66, h: 22 }))
  }
}

/** short points: 2,500 → 2.5K, 1,000,000 → 1M */
export const short = (n: number) => {
  const f = (v: number, s: string) => (Number.isInteger(v) ? v : +v.toFixed(1)) + s
  return n >= 1e6 ? f(n / 1e6, 'M') : n >= 1e3 ? f(n / 1e3, 'K') : String(n)
}

// ---------- seeded randomness (the same ticket always looks the same) ----------
function rngFor(seed: string) {
  let h = 1779033703
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19))
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)]
function shuffle<T>(r: () => number, a: T[]) {
  const b = a.slice()
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

export const MATCH_SYMS = ['Z', '👑', '💎', '🎧', '▶']
export const TREASURE_SYMS = ['💀', '💎', '🧰', '👑', 'Z', '⚓']
const FILLERS = ['⭐', '🍀', '🔥', '🎲']

/** every run of three in Match 3X's 5 x 3 grid: rows, columns and both diagonals */
const LINES: number[][] = (() => {
  const at = (r: number, col: number) => r * 5 + col
  const out: number[][] = []
  for (let r = 0; r < 3; r++) for (let col = 0; col <= 2; col++) out.push([at(r, col), at(r, col + 1), at(r, col + 2)])
  for (let col = 0; col < 5; col++) out.push([at(0, col), at(1, col), at(2, col)])
  for (let col = 0; col <= 2; col++) out.push([at(0, col), at(1, col + 1), at(2, col + 2)], [at(0, col + 2), at(1, col + 1), at(2, col)])
  return out
})()

/** Lay out a ticket's result on its card. */
export function layout(t: Ticket): { spots: Spot[]; wheel?: string; bonus?: Spot[] } {
  const r = rngFor(t.id)
  const amts = t.amounts.length ? t.amounts : [t.prize || 1]
  const won = t.prize > 0
  const lowAmt = () => pick(r, amts.slice(0, Math.max(1, amts.length - 1)))
  switch (t.card) {
    case 'quick': {
      const winAt = won ? Math.floor(r() * 5) : -1
      return { spots: Array.from({ length: 5 }, (_, i) => (i === winAt ? { icon: '▶', text: short(t.prize), win: true } : { icon: '✖', text: short(lowAmt()) })) }
    }
    case 'match3': {
      const syms = MATCH_SYMS.slice(0, Math.max(1, Math.min(5, amts.length)))
      const target = won ? syms[Math.max(0, amts.indexOf(t.prize))] || syms[0] : null
      const winLine = target ? pick(r, LINES) : null
      for (let tries = 0; tries < 400; tries++) {
        const g = Array.from({ length: 15 }, () => pick(r, [...syms, ...FILLERS]))
        if (winLine && target) winLine.forEach((i) => (g[i] = target))
        const bad = LINES.some((ln) => ln !== winLine && g[ln[0]] === g[ln[1]] && g[ln[1]] === g[ln[2]])
        if (!bad) return { spots: g.map((s, i) => ({ icon: s, win: !!winLine?.includes(i) })) }
      }
      return { spots: Array.from({ length: 15 }, (_, i) => ({ icon: FILLERS[i % FILLERS.length] })) }
    }
    case 'royal': {
      const nums = shuffle(r, Array.from({ length: 30 }, (_, i) => i + 1))
      const winning = nums.slice(0, 4)
      const mine = nums.slice(4, 16)
      const spots: Spot[] = [
        ...winning.map((n) => ({ icon: String(n) })),
        ...mine.map((n) => ({ icon: String(n), text: short(lowAmt()), small: true }))
      ]
      if (won) {
        const at = 4 + Math.floor(r() * 12)
        if (t.prize % 10 === 0 && r() < 0.3) spots[at] = { icon: '👑', text: short(t.prize / 10) + ' ×10', win: true, small: true }
        else spots[at] = { icon: String(pick(r, winning)), text: short(t.prize), win: true, small: true }
      }
      return { spots }
    }
    case 'blowout': {
      const spots: Spot[] = Array.from({ length: 16 }, () => ({ icon: '✖', text: short(lowAmt()), small: true }))
      if (won) {
        const at = Math.floor(r() * 16)
        const roll = r()
        if (t.prize % 20 === 0 && roll < 0.15) spots[at] = { icon: '20X', text: short(t.prize / 20), win: true, small: true }
        else if (t.prize % 10 === 0 && roll < 0.35) spots[at] = { icon: '10X', text: short(t.prize / 10), win: true, small: true }
        else spots[at] = { icon: 'Z', text: short(t.prize), win: true, small: true }
      }
      const bonus: Spot[] = t.lotto > 0 ? [{ icon: '⭐', text: short(t.lotto), win: true, small: true }, { icon: '✖' }] : [{ icon: '✖' }, { icon: '✖' }]
      return { spots, bonus: r() < 0.5 ? bonus : bonus.reverse() }
    }
    case 'spin': {
      const mults = [1, 2, 3, 10, 20]
      const ok = won ? mults.filter((m) => t.prize % m === 0 && t.prize / m >= 100) : mults
      const mult = pick(r, ok.length ? ok : [1])
      const winAt = won ? Math.floor(r() * 6) : -1
      return {
        wheel: mult + 'X',
        spots: Array.from({ length: 6 }, (_, i) => (i === winAt ? { icon: 'Z', text: short(t.prize / mult), win: true, small: true } : { icon: '✖', text: short(lowAmt()), small: true }))
      }
    }
    case 'treasure': {
      const syms = TREASURE_SYMS.slice(0, Math.max(1, Math.min(6, amts.length)))
      const target = won ? syms[Math.max(0, amts.indexOf(t.prize))] || syms[0] : null
      // everything at most twice, except the winning icon (three times)
      const pool: string[] = []
      for (const s of syms) if (s !== target) pool.push(s, s)
      const extra = TREASURE_SYMS.filter((s) => !syms.includes(s))
      for (const s of extra) pool.push(s, s)
      const body = shuffle(r, pool).slice(0, target ? 9 : 12)
      const all = target ? shuffle(r, [...body, target, target, target]) : body
      while (all.length < 12) all.push('🌿')
      return { spots: all.map((s) => ({ icon: s, win: s === target })) }
    }
  }
}

// ---------- server calls ----------
export async function loadCatalog(): Promise<Catalog> {
  const { data, error } = await sb.rpc('zt_scratch_catalog')
  if (error) throw error
  return data as Catalog
}
export async function buyTicket(card: CardId): Promise<Ticket> {
  const { data, error } = await sb.rpc('zt_scratch_buy', { p_card: card })
  if (error) throw error
  return data as Ticket
}
export async function revealTicket(id: string): Promise<number> {
  const { data, error } = await sb.rpc('zt_scratch_reveal', { p_id: id })
  if (error) throw error
  return (data?.paid as number) || 0
}
export async function unrevealed(): Promise<Ticket[]> {
  const { data } = await sb.rpc('zt_scratch_unrevealed')
  return (data as Ticket[]) || []
}
export type PoolInfo = { month: string; total: number; tickets: number; my_tickets: number; my_total: number; ticket_this_week: boolean; last: { month: string; winner: string | null; won: number } | null }
export async function poolInfo(): Promise<PoolInfo> {
  const { data, error } = await sb.rpc('zt_pool_info')
  if (error) throw error
  return data as PoolInfo
}
export async function poolContribute(amount: number): Promise<{ ticket: boolean; total: number }> {
  const { data, error } = await sb.rpc('zt_pool_contribute', { p_amount: amount })
  if (error) throw error
  return data
}
