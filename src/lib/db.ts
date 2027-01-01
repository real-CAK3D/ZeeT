import Dexie, { type Table } from 'dexie'

// Messages live on the device. Supabase only relays them.
export type LocalMsg = {
  id: string
  thread: string // 'dm:<friendId>' or 'room:<roomId>'
  from: string
  name?: string
  avatar?: string
  bubble?: string
  text: string
  kind: 'text' | 'image' | 'gif' | 'voice' | 'system' | 'sticker' | 'poll' | 'game'
  data?: string // dataURL for image / voice
  ts: number
  expiresAt?: number // disappearing
  ttl?: number
  readAt?: number
  reactions?: Record<string, string> // user id -> emoji
  poll?: { q: string; options: string[]; votes: Record<string, number> }
  /** slash-command result card (game moves, rolls, custom commands) */
  game?: import('./commands').GameCard
  mine?: boolean
  /** the account on this device it belongs to (someone else may sign in here later) */
  own?: string
  /** restored from a backup, its photo or voice note is still loading / wasn't in the backup */
  need?: 1
  lost?: 1
}

export type Todo = { id: string; room: string; text: string; done: boolean; by: string; ts: number }

class ZeetDB extends Dexie {
  msgs!: Table<LocalMsg, string>
  todos!: Table<Todo, string>
  kv!: Table<{ k: string; v: unknown }, string>
  constructor() {
    super('zeet')
    this.version(1).stores({
      msgs: 'id, thread, ts, [thread+ts], expiresAt',
      todos: 'id, room, ts',
      kv: 'k'
    })
  }
}
export const db = new ZeetDB()
/** who is signed in (set at boot), stamped on every message saved here */
export const owner = { id: '' }
db.msgs.hook('creating', (_k, m) => {
  if (!m.own && owner.id) m.own = owner.id
})

export async function saveMsg(m: LocalMsg) {
  await db.msgs.put(m)
}
/** Store a message from someone else: never replaces one that's already stored. */
export async function addMsg(m: LocalMsg) {
  await db.msgs.add(m).catch(() => {})
}
export async function threadMsgs(thread: string, limit = 200) {
  const rows = await db.msgs.where('[thread+ts]').between([thread, 0], [thread, Infinity]).reverse().limit(limit).toArray()
  return rows.reverse()
}
export async function purgeExpired() {
  await db.msgs.where('expiresAt').below(Date.now()).delete()
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
