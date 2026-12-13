// Art badges: community-voted ones, limited runs with serial numbers, automatic rules, and the aura market.
import { sb } from './supabase'
import { createStore } from './store'

export type BadgeRule =
  | { type: 'early'; days: number; min_days?: number; min_minutes?: number }
  | { type: 'window'; from: string; to: string; min_days?: number }
  | { type: 'age'; days: number; min_days?: number }
  | { type: 'collector'; count: number }
  | { type: 'active'; min_days?: number; min_minutes?: number }

export type Badge = {
  key: string
  name: string
  art: string
  description: string
  votable: boolean
  votes_needed: number | null
  max_supply: number | null
  active: boolean
  sort: number
  tradable: boolean
  auto: BadgeRule | null
}
export type OwnedBadge = { user_id: string; badge_key: string; serial: number; via: 'vote' | 'staff' | 'auto' | 'trade'; awarded_at: string }
export type Listing = { user_id: string; badge_key: string; price: number; created_at: string; serial?: number; seller?: string }
export type Trade = { id: number; badge_key: string; serial: number; seller_name: string | null; buyer_name: string | null; price: number; at: string }
export type Tally = { badge_key: string; votes: number; mine: boolean; needed: number }

export const badgeCat = createStore({ list: [] as Badge[], issued: {} as Record<string, number>, loaded: false })

export async function loadBadges() {
  const [{ data }, { data: iss }] = await Promise.all([
    sb.from('zt_badges').select('*').order('sort').order('name'),
    sb.from('zt_user_badges').select('badge_key')
  ])
  const issued: Record<string, number> = {}
  for (const r of iss || []) issued[r.badge_key] = (issued[r.badge_key] || 0) + 1
  if (data) badgeCat.set({ list: data as Badge[], issued, loaded: true })
}
export const badgeByKey = (k: string) => badgeCat.get().list.find((b) => b.key === k)

export async function ownedBy(uid: string) {
  const { data } = await sb.from('zt_user_badges').select('*').eq('user_id', uid).order('awarded_at')
  return (data as OwnedBadge[]) || []
}

export async function tallyFor(uid: string) {
  const { data, error } = await sb.rpc('zt_badge_tally', { p_target: uid })
  if (error) throw error
  return (data as Tally[]) || []
}
export async function voteBadge(uid: string, key: string, on: boolean) {
  const { data, error } = await sb.rpc('zt_vote_badge', { p_target: uid, p_key: key, p_on: on })
  if (error) throw error
  return data as { votes: number; needed: number; status: string }
}

export async function listBadge(key: string, price: number | null) {
  const { error } = await sb.rpc('zt_list_badge', { p_key: key, p_price: price })
  if (error) throw error
}
export async function buyBadge(seller: string, key: string, price: number) {
  const { data, error } = await sb.rpc('zt_buy_badge', { p_seller: seller, p_key: key, p_price: price })
  if (error) throw error
  return data as { serial: number; balance: number }
}
/** what a badge is worth on the market: the average of its last 10 sales (1,000 aura before any sale), and the
 *  price band a listing has to sit in (half to double that) */
export type BadgeValue = { value: number; sales: number; last: number | null; low: number | null; high: number | null; week_avg: number | null; prev_week_avg: number | null; min: number; max: number }
export async function badgeValues(keys: string[]) {
  const out: Record<string, BadgeValue> = {}
  await Promise.all([...new Set(keys)].map(async (k) => { const { data } = await sb.rpc('zt_badge_value', { p_key: k }); if (data) out[k] = data as BadgeValue }))
  return out
}
export async function loadMarket() {
  const [{ data: ls }, { data: tr }] = await Promise.all([
    sb.from('zt_badge_listings').select('*').order('created_at', { ascending: false }).limit(200),
    sb.from('zt_badge_trades').select('*').order('at', { ascending: false }).limit(60)
  ])
  const listings = (ls as Listing[]) || []
  const ids = [...new Set(listings.map((l) => l.user_id))]
  if (ids.length) {
    const [{ data: ps }, { data: ub }] = await Promise.all([
      sb.from('zt_profiles').select('id,display_name,handle').in('id', ids),
      sb.from('zt_user_badges').select('user_id,badge_key,serial').in('user_id', ids)
    ])
    for (const l of listings) {
      const p = ps?.find((x) => x.id === l.user_id)
      l.seller = p ? `${p.display_name} (@${p.handle})` : 'someone'
      l.serial = ub?.find((x) => x.user_id === l.user_id && x.badge_key === l.badge_key)?.serial
    }
  }
  return { listings, trades: (tr as Trade[]) || [] }
}

/** how rare a badge is, from the size of its run */
export function rarity(b: Badge): { label: string; cls: string } {
  if (!b.max_supply) return b.votable ? { label: 'Community', cls: 'r-community' } : { label: 'Special', cls: 'r-rare' }
  if (b.max_supply <= 5) return { label: 'Mythic', cls: 'r-mythic' }
  if (b.max_supply <= 25) return { label: 'Legendary', cls: 'r-legendary' }
  if (b.max_supply <= 100) return { label: 'Epic', cls: 'r-epic' }
  return { label: 'Rare', cls: 'r-rare' }
}

/** a plain-words description of how a badge is earned */
export function howToEarn(b: Badge) {
  const r = b.auto
  const need = (d?: number, m?: number) => [d ? `active on ${d} days` : '', m ? `${Math.round(m / 60)}+ hours in the app` : ''].filter(Boolean).join(' and ')
  if (r?.type === 'early') return `Join within ${r.days} days of launch and stay ${need(r.min_days, r.min_minutes) || 'active'}. First come, first served.`
  if (r?.type === 'window') return `Be active on ${r.min_days || 1} days between ${fmtDay(r.from)} and ${fmtDay(r.to)}.`
  if (r?.type === 'age') return `Have your account for ${r.days} days${r.min_days ? ` and be active on ${r.min_days} days` : ''}.`
  if (r?.type === 'collector') return `Own ${r.count} or more badges.`
  if (r?.type === 'active') return `Be a regular: ${need(r.min_days, r.min_minutes)}.`
  if (b.votable) return `Your gang votes it onto you (${b.votes_needed || 'enough'} votes).`
  return 'Handed out by the ZeeT team.'
}
const fmtDay = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

// ---------- activity heartbeat (counts real use for Day One and other rules) ----------
let beat: ReturnType<typeof setInterval> | undefined
export function startHeartbeat() {
  if (beat) return
  const ping = () => document.visibilityState === 'visible' && sb.rpc('zt_heartbeat').then(() => {}, () => {})
  ping()
  beat = setInterval(ping, 5 * 60 * 1000)
}
