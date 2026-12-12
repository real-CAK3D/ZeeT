// Bot care: your bot needs oil once a day (a can lasts 30 days) and its mood moves with how its life is going:
// oil, how full its room is, pets, how much you hang out and play with it, and how long you've been away.
// Oil lives on the server (zt_bots.oil_left / oiled_at); the hangout counters live on this device.
import type { RoomLayout } from './brain/client'

export type BotMood = 'happy' | 'meh' | 'sad' | 'grumpy' | 'creaky'
export const OIL_PRICE = 150
const PETS = new Set(['robo_cat', 'robo_dog', 'snake_tank', 'chameleon_tank', 'bird_cage', 'fish_tank', 'fish_bowl', 'reef_tank', 'jelly_tank'])
const day = () => new Date().toISOString().slice(0, 10)

/** 0 oiled lately, 1 due today, 2 overdue (more than ~2 days). A bot that's never been oiled starts at "due". */
export function oilLevel(oiledAt: string | null | undefined, now = Date.now()) {
  if (!oiledAt) return 1
  const h = (now - Date.parse(oiledAt)) / 36e5
  return h < 20 ? 0 : h < 44 ? 1 : 2
}
export const oiledToday = (oiledAt: string | null | undefined) => oilLevel(oiledAt) === 0

// ---------- hangout counters on this device
const CARE = 'zeet:bot-care', SEEN = 'zeet:bot-seen'
type Care = { day: string; n: number }
const readCare = (): Care => { try { const c = JSON.parse(localStorage.getItem(CARE) || 'null'); return c?.day === day() ? c : { day: day(), n: 0 } } catch { return { day: day(), n: 0 } } }
/** something nice happened (you chatted, tapped, fed, oiled, visited): counts toward today's mood */
export function careBump(k = 1) { const c = readCare(); c.n = Math.min(20, c.n + k); try { localStorage.setItem(CARE, JSON.stringify(c)) } catch { /* private mode */ } }
/** days since you last opened the room (read once, then reset to now) */
export function daysAway(): number {
  let last = 0; try { last = Number(localStorage.getItem(SEEN) || 0) } catch { /* */ }
  try { localStorage.setItem(SEEN, String(Date.now())) } catch { /* */ }
  return last ? Math.floor((Date.now() - last) / 864e5) : 0
}

export type MoodWhy = { label: string; pts: number }
export function botMood(o: { oiledAt?: string | null; oilLeft?: number; layout: RoomLayout; away: number }): { mood: BotMood; score: number; why: MoodWhy[] } {
  const why: MoodWhy[] = []
  const oil = oilLevel(o.oiledAt)
  why.push(oil === 0 ? { label: 'Oiled today', pts: 15 } : oil === 1 ? { label: 'Needs oil today', pts: -10 } : { label: 'Hasn’t been oiled in days', pts: -35 })
  if ((o.oilLeft ?? 30) === 0) why.push({ label: 'Out of oil', pts: -5 })
  const items = (o.layout.items || []).filter((i) => i.type !== 'door')
  const roomPts = Math.min(15, items.length)
  why.push({ label: items.length ? `${items.length} things in the room` : 'Empty room', pts: items.length ? roomPts : -5 })
  const pets = items.filter((i) => PETS.has(i.type)).length
  if (pets) why.push({ label: pets === 1 ? 'Has a pet' : `${pets} pets`, pts: Math.min(9, pets * 3) })
  const c = readCare().n
  why.push(c ? { label: 'Hung out today', pts: Math.min(20, c * 4) } : { label: 'No hangs yet today', pts: -5 })
  if (o.away >= 5) why.push({ label: `You were gone ${o.away} days`, pts: -25 })
  else if (o.away >= 2) why.push({ label: `You were gone ${o.away} days`, pts: -15 })
  const score = Math.max(0, Math.min(100, 50 + why.reduce((a, w) => a + w.pts, 0)))
  const mood: BotMood = oil === 2 ? 'creaky' : score >= 75 ? 'happy' : score >= 50 ? 'meh' : score >= 30 ? (oil === 1 ? 'grumpy' : 'sad') : 'grumpy'
  return { mood, score, why }
}

export const MOOD_INFO: Record<BotMood, { name: string; color: string }> = {
  happy: { name: 'Vibing', color: '#22c55e' },
  meh: { name: 'Mid', color: '#ffd36e' },
  sad: { name: 'Lonely', color: '#3a8bff' },
  grumpy: { name: 'Grumpy', color: '#ff7a1a' },
  creaky: { name: 'Rusty', color: '#ff3b3b' },
}
