// Custom statuses, like Discord's: "At work until 5:00 PM", "My birthday in 3d 4h 12m 09s" (live),
// a Busy switch that stops calls ringing, and up to 3 saved presets that can turn on and off by time.
// All times are unix milliseconds. Stored on zt_profiles.presence; the server reads it too (busy calls).
export type StatusKind = 'plain' | 'until' | 'countdown'
export type Status = {
  id: string
  emoji: string
  text: string
  kind: StatusKind
  /** until: when it ends · countdown: the moment it counts down to */
  at?: number | null
  busy?: boolean
  /** presets: show automatically from start to end */
  start?: number | null
  end?: number | null
}
export type Presence = { now?: Status | null; presets?: Status[] }

/** the status to show right now, or null */
export function activeStatus(p: Presence | null | undefined, now = Date.now()): Status | null {
  if (!p) return null
  const s = p.now
  if (s && (!s.end || s.end > now) && !(s.kind === 'until' && s.at && s.at < now)) return s
  for (const x of p.presets || []) if (x.start && x.start <= now && (!x.end || x.end > now)) return x
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')
/** "3d 4h 12m 09s" */
export function countdown(ms: number) {
  if (ms <= 0) return null
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return (d ? d + 'd ' : '') + (d || h ? h + 'h ' : '') + m + 'm ' + pad(s % 60) + 's'
}
export function clock(ms: number) {
  const d = new Date(ms)
  const today = new Date().toDateString() === d.toDateString()
  return d.toLocaleString([], today ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
/** the small grey part after the text: "until 5:00 PM" / "in 3d 4h…" / "is here!" */
export function statusTail(s: Status, now = Date.now()) {
  if (s.kind === 'until' && s.at) return 'until ' + clock(s.at)
  if (s.kind === 'countdown' && s.at) {
    const left = countdown(s.at - now)
    return left ? 'in ' + left : now - s.at < 86400000 ? 'is here! 🎉' : ''
  }
  return ''
}

// <input type="datetime-local"> wants local time without a zone
export const toLocalInput = (ms?: number | null) => {
  if (!ms) return ''
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const fromLocalInput = (v: string) => (v ? new Date(v).getTime() : null)

export const STATUS_EMOJI = ['💼', '📚', '🏋️', '🎮', '😴', '🍕', '🚗', '✈️', '🎂', '🎉', '🔕', '🎧', '🏀', '🤒', '🧠', '❤️', '🔥', '🫡']
export const SUGGESTED: Omit<Status, 'id'>[] = [
  { emoji: '💼', text: 'At work', kind: 'until', busy: true },
  { emoji: '📚', text: 'Studying', kind: 'until', busy: true },
  { emoji: '😴', text: 'Sleeping', kind: 'until', busy: true },
  { emoji: '🎂', text: 'My birthday', kind: 'countdown' },
  { emoji: '🎮', text: 'Gaming, pull up', kind: 'plain' }
]
