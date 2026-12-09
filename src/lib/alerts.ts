import { createStore, saved } from './store'
import type { Online } from './app'
import { sfx, vibrate } from './sounds'

// Alerts live on this device: "tell me when X comes online" / "when room Y opens".
type AlertCfg = { people: string[]; rooms: string[]; quietStart: string; quietEnd: string }
const persisted = saved<AlertCfg>('alerts', { people: [], rooms: [], quietStart: '', quietEnd: '' })
export const alerts = createStore<AlertCfg>(persisted.get())
alerts.subscribe(() => persisted.set(alerts.get()))

export function toggleAlert(kind: 'people' | 'rooms', id: string) {
  const list = alerts.get()[kind]
  alerts.set({ [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } as Partial<AlertCfg>)
}

function quiet() {
  const { quietStart: a, quietEnd: b } = alerts.get()
  if (!a || !b) return false
  const now = new Date()
  const m = now.getHours() * 60 + now.getMinutes()
  const [ah, am] = a.split(':').map(Number)
  const [bh, bm] = b.split(':').map(Number)
  const s = ah * 60 + am
  const e = bh * 60 + bm
  return s <= e ? m >= s && m < e : m >= s || m < e
}

function roomCounts(o: Record<string, Online>) {
  const c: Record<string, number> = {}
  for (const v of Object.values(o)) if (v.room) c[v.room] = (c[v.room] || 0) + 1
  return c
}

/** compare presence before/after and fire any matching alerts */
export function checkAlerts(
  prev: Record<string, Online>,
  next: Record<string, Online>,
  names: { person: (id: string) => string | undefined; room: (id: string) => string | undefined },
  notify: (text: string, icon: string, roomId?: string) => void,
  first: boolean
) {
  if (first || quiet()) return
  const cfg = alerts.get()
  for (const id of cfg.people) {
    if (next[id] && !prev[id]) fire(`${names.person(id) || 'Someone from the gang'} just pulled up (online)`, '🟢')
    else if (next[id]?.room && prev[id]?.room !== next[id].room) fire(`${names.person(id) || 'Someone from the gang'} joined ${next[id].roomName || 'a room'}`, '🔴', next[id].room!)
  }
  const pc = roomCounts(prev)
  const nc = roomCounts(next)
  for (const id of cfg.rooms) {
    if ((nc[id] || 0) > 0 && !(pc[id] || 0)) fire(`${names.room(id) || 'A group'} is open now`, '🚪', id)
  }
  function fire(text: string, icon: string, roomId?: string) {
    sfx('knock')
    vibrate([120, 60, 120])
    notify(text, icon, roomId)
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('ZeeT', { body: text, icon: '/icon-192.png', tag: 'zeet-alert-' + (roomId || text) })
    }
  }
}
