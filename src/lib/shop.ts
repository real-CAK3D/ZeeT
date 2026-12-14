import raw from './shop.json'
import { createStore } from './store'
import { sb } from './supabase'
import type { Cur } from './wallet'

export type Slot = 'frame' | 'avatar_fx' | 'name_color' | 'name_fx' | 'title' | 'card_fx' | 'entrance' | 'bubble' | 'header_fx' | 'holo_fx' | 'profile_fx' | 'avatar_deco'
export type Tier = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'
export type ShopItem = { id: string; slot: Slot; name: string; price: number; tier: Tier; req_streak?: number; v?: string; anim?: string; glyphs?: string[]; ball?: boolean }
/** card_theme: your own two card colors, "#rrggbb,#rrggbb" (free, set in the card editor) */
export type Flair = Partial<Record<Slot | 'card_theme', string>>

export const SHOP = raw as ShopItem[]
const byId = new Map(SHOP.map((i) => [i.id, i]))
export const item = (id?: string | null) => (id ? byId.get(id) : undefined)

/** live switches from the database: items staff turned off, and current prices */
export const shopLive = createStore({ off: new Set<string>(), loaded: false })
/** which currency an item costs: legendary and mythic drip costs ZeeT Points (the database has the final say) */
const zpItems = new Set<string>()
export const itemCur = (it: ShopItem): 'aura' | 'zp' => (shopLive.get().loaded ? (zpItems.has(it.id) ? 'zp' : 'aura') : it.tier === 'legendary' || it.tier === 'mythic' ? 'zp' : 'aura')
/** what it costs in its own currency: ZP items cost their aura value / 1000, rounded up */
export const itemCost = (it: ShopItem) => (itemCur(it) === 'zp' ? Math.ceil(it.price / 1000) : it.price)
/** your balance in the item's currency */
export const balFor = (it: ShopItem, me: { points: number; zp?: number }) => (itemCur(it) === 'zp' ? me.zp || 0 : me.points)
/** Second prices. Epic: aura OR ZeeTCoin. Legendary: ZP OR ZeeTCoin. Mythic: ZP AND ZeeTCoin together.
 * The database has the final say; before it loads, the same rule is worked out from the tier. */
const alts = new Map<string, { c: Cur; n: number; both: boolean }>()
const tierAlt = (it: ShopItem): { c: Cur; n: number; both: boolean } | undefined =>
  it.tier === 'epic' ? { c: 'zc', n: Math.ceil(it.price / 12), both: false }
  : it.tier === 'legendary' ? { c: 'zc', n: Math.ceil(it.price / 25), both: false }
  : it.tier === 'mythic' ? { c: 'zc', n: Math.ceil(it.price / 100), both: true }
  : undefined
export type Part = { c: Cur; n: number }
/** ways to pay for an item: 'main' is its usual price (with the second currency added when it needs both),
 * 'alt' is the other currency on its own */
export type PayOpt = { pay: 'main' | 'alt'; parts: Part[] }
export function payOptions(it: ShopItem): PayOpt[] {
  const main: Part = { c: itemCur(it), n: itemCost(it) }
  const a = shopLive.get().loaded ? alts.get(it.id) : tierAlt(it)
  if (!a) return [{ pay: 'main', parts: [main] }]
  if (a.both) return [{ pay: 'main', parts: [main, { c: a.c, n: a.n }] }]
  return [{ pay: 'main', parts: [main] }, { pay: 'alt', parts: [{ c: a.c, n: a.n }] }]
}
type Bal = { points: number; zp?: number; zc?: number | string | null }
export const balOf = (c: Cur, me: Bal) => (c === 'aura' ? me.points : c === 'zp' ? me.zp || 0 : +(me.zc || 0))
export const canPay = (o: PayOpt, me: Bal) => o.parts.every((p) => balOf(p.c, me) >= p.n)
/** the shortfall for one way of paying, per currency (empty when you can afford it) */
export const shortBy = (o: PayOpt, me: Bal): Part[] => o.parts.filter((p) => balOf(p.c, me) < p.n).map((p) => ({ c: p.c, n: p.n - balOf(p.c, me) }))

export async function loadShopLive() {
  const { data } = await sb.from('zt_shop_items').select('id,price,active,currency,alt_currency,alt_price,need_both')
  if (!data) return
  const off = new Set<string>()
  zpItems.clear()
  alts.clear()
  for (const r of data as { id: string; price: number; active: boolean; currency?: string; alt_currency?: Cur | null; alt_price?: number | null; need_both?: boolean }[]) {
    if (r.currency === 'zp') zpItems.add(r.id)
    if (r.alt_currency && r.alt_price) alts.set(r.id, { c: r.alt_currency, n: +r.alt_price, both: !!r.need_both })
    const it = byId.get(r.id)
    if (it) it.price = r.price
    if (!r.active) off.add(r.id)
  }
  shopLive.set({ off, loaded: true })
}

export const SLOTS: { id: Slot; icon: string; name: string; desc: string }[] = [
  { id: 'frame', icon: '⭕', name: 'Frames', desc: 'A border around your picture' },
  { id: 'avatar_fx', icon: '💫', name: 'Avatar FX', desc: 'Make your picture move' },
  { id: 'avatar_deco', icon: '🐱', name: 'Decorations', desc: 'Ears, halos, headsets and more on your picture' },
  { id: 'name_color', icon: '🎨', name: 'Name color', desc: 'Color your display name' },
  { id: 'name_fx', icon: '✨', name: 'Name FX', desc: 'Animate your display name' },
  { id: 'title', icon: '🏷️', name: 'Titles', desc: 'A tag under your name' },
  { id: 'card_fx', icon: '🪪', name: 'Card FX', desc: 'Animated profile card background' },
  { id: 'entrance', icon: '🚪', name: 'Entrances', desc: 'Everyone sees it when you join a room' },
  { id: 'bubble', icon: '💬', name: 'Chat bubbles', desc: 'Color your messages in rooms' },
  { id: 'header_fx', icon: '🌌', name: 'Headers', desc: 'A live animation across the top of your profile card' },
  { id: 'holo_fx', icon: '🃏', name: 'Holo cards', desc: 'The holographic foil on your profile card, at full shine' },
  { id: 'profile_fx', icon: '🎆', name: 'Profile effects', desc: 'A quick animation that plays over your whole card when someone opens it' }
]

export const TIERS: Record<Tier, { name: string; color: string }> = {
  common: { name: 'Common', color: '#94a3b8' },
  rare: { name: 'Rare', color: '#38bdf8' },
  epic: { name: 'Epic', color: '#a855f7' },
  legendary: { name: 'Legendary', color: '#f59e0b' },
  mythic: { name: 'Mythic', color: '#f43f5e' }
}

export const fmtPts = (n: number) => n.toLocaleString()
export const shortPts = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n))

/** CSS custom properties + classes for an equipped look */
export function frameProps(f?: Flair | null) {
  const fr = item(f?.frame)
  return fr ? { cls: ' fr' + (fr.anim ? ' fr-' + fr.anim : ''), style: { ['--fr' as string]: fr.v } } : { cls: '', style: {} }
}
export function nameProps(f?: Flair | null) {
  const nc = item(f?.name_color)
  const nf = item(f?.name_fx)
  let cls = 'uname'
  const style: Record<string, string> = {}
  if (nc?.v) {
    if (nc.v.startsWith('linear')) {
      cls += ' grad'
      style['--nc'] = nc.v
    } else style.color = nc.v
  }
  if (nf) cls += ' ' + nf.id.replace('_', '-')
  return { cls, style }
}
export const bubbleBg = (f?: Flair | null) => item(f?.bubble)?.v
export const entranceGlyph = (f?: Flair | null) => {
  const e = item(f?.entrance)
  return e ? e.glyphs?.[0] || '🎉' : null
}

/** your own card colors ("#rrggbb,#rrggbb" in flair.card_theme), or null */
export function cardTheme(f?: Flair | null): [string, string] | null {
  const m = /^(#[0-9a-f]{6}),(#[0-9a-f]{6})$/i.exec(f?.card_theme || '')
  return m ? [m[1], m[2]] : null
}
