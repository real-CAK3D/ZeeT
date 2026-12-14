// Which servers a call uses to find a path between phones.
// STUN (free, public) finds a direct path when there is one. TURN is a relay for when there isn't: phones on
// mobile data, and Android phones on the same home Wi-Fi, often need it, or each side only sees its own video.
// The relay passwords come from our edge function zt-turn (the real key stays on the server) and last 2 hours.
import { sb } from '../lib/supabase'

const STUN: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
]
let relay: RTCIceServer[] = []
let until = 0
let pending: Promise<void> | null = null
/** false until a relay key has been added in Admin → Keys (calls then only work when a direct path exists) */
export let hasRelay = false

// an optional relay baked in at build time still works
if (import.meta.env.VITE_TURN_URL) {
  relay = [{ urls: String(import.meta.env.VITE_TURN_URL).split(','), username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS }]
  until = Infinity
  hasRelay = true
}

/** fetch relay passwords if we don't have fresh ones. Never throws; gives up after 8 s so a call still starts
 * (a call's watchdog asks again and picks them up later). */
export function loadIce(): Promise<void> {
  if (Date.now() < until - 30 * 60 * 1000) return Promise.resolve()
  if (!pending) {
    pending = (async () => {
      try {
        const r = await Promise.race([
          sb.functions.invoke('zt-turn', { body: {} }),
          new Promise<null>((res) => setTimeout(() => res(null), 8000))
        ])
        const list = (r && !r.error && Array.isArray(r.data?.iceServers) ? r.data.iceServers : []) as RTCIceServer[]
        if (list.length) {
          relay = list
          hasRelay = true
          until = Date.now() + (Number(r?.data?.ttl) || 86400) * 1000
        }
      } catch {
        /* direct only */
      } finally {
        pending = null
      }
    })()
  }
  return pending
}

export const iceServers = (): RTCIceServer[] => [...STUN, ...relay]

// bytes that went through the relay, sent to the monthly total once a minute (zt-turn stops the relay at 900 GB).
// The server also keeps each person's total for the day: past the daily limit (2 GB) their relayed calls go
// voice-only until tomorrow (UTC). Direct calls cost nothing, so they keep video.
let unsent = 0
let flushT = 0
/** true once my relay use today is past the daily limit */
export let relayOver = false
let dayBytes = 0
let dayCap = 2e9
let dayKey = ''
const today = () => new Date().toISOString().slice(0, 10)
function setDay(day: number, cap: number) {
  dayBytes = day
  dayCap = cap || 2e9
  dayKey = today()
  const over = dayBytes >= dayCap
  if (over !== relayOver) {
    relayOver = over
    window.dispatchEvent(new CustomEvent('zeet:relay-over', { detail: over }))
  }
}
/** a new day (UTC) clears the limit */
export function relayOverNow() {
  if (relayOver && dayKey && dayKey !== today()) setDay(0, dayCap)
  return relayOver
}
/** ask the server for today's use (at the start of a call) */
export async function loadRelayDay() {
  const { data } = await sb.rpc('zt_relay_month')
  if (data) setDay(Number(data.day) || 0, Number(data.day_cap) || 2e9)
}
export function reportRelay(bytes: number) {
  if (!(bytes > 0)) return
  unsent += bytes
  if (!flushT) flushT = window.setTimeout(flushRelay, 60_000)
}
export function flushRelay() {
  clearTimeout(flushT)
  flushT = 0
  const n = Math.round(unsent)
  unsent = 0
  if (n > 0)
    void sb.rpc('zt_relay_add', { p_bytes: n }).then(({ data, error }) => {
      if (error) unsent += n
      else if (data) setDay(Number(data.day) || 0, Number(data.day_cap) || 2e9)
    })
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushRelay)
  if (import.meta.env.DEV) {
    // test hooks
    ;(window as any).__flushRelay = flushRelay
    ;(window as any).__relayDay = (day: number, cap = 2e9) => setDay(day, cap)
  }
}

/** this month's relay use for everyone together, and the cap */
export async function relayMonth(): Promise<{ bytes: number; cap: number; day: number; dayCap: number } | null> {
  const { data } = await sb.rpc('zt_relay_month')
  return data ? { bytes: Number(data.bytes) || 0, cap: Number(data.cap) || 9e11, day: Number(data.day) || 0, dayCap: Number(data.day_cap) || 2e9 } : null
}
