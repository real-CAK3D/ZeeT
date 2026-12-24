import { sb } from './supabase'
import { app, cleanCard } from './app'
import { addMsg, type LocalMsg } from './db'

// Room text chat (like a Discord channel). Saved in the room on the server (zt_room_msgs, 30 days, newest 500),
// readable by members only, sent through zt_room_say so mutes, bans and slow-down apply.
// Call chat in the same room is the same conversation: both use the message's own id, so nothing shows twice.

type Row = { id: number; room_id: string; client_id: string; user_id: string; name: string; avatar: string; bubble: string; kind: LocalMsg['kind']; text: string; data: string | null; game: unknown; created_at: string }

export const SERVER_KINDS: LocalMsg['kind'][] = ['text', 'gif', 'sticker', 'game']

export function fromRow(r: Row): LocalMsg {
  return {
    id: r.client_id,
    thread: 'room:' + r.room_id,
    from: r.user_id,
    name: r.name,
    avatar: r.avatar,
    bubble: r.bubble || undefined,
    text: r.text,
    kind: r.kind,
    data: r.data || undefined,
    game: r.kind === 'game' ? cleanCard(r.game) : undefined,
    ts: Date.parse(r.created_at) || Date.now(),
    mine: r.user_id === app.get().userId
  }
}

/** the room's recent messages from the server, oldest first (also stored on this device) */
export async function loadRoomChat(roomId: string, limit = 100): Promise<LocalMsg[]> {
  const { data } = await sb.from('zt_room_msgs').select('*').eq('room_id', roomId).order('id', { ascending: false }).limit(limit)
  const msgs = ((data as Row[]) || []).reverse().map(fromRow)
  await Promise.all(msgs.map((m) => addMsg(m)))
  return msgs
}

/** live new messages in a room; returns a stop function.
 * Phones drop the live connection while the app is in the background, so whenever the app comes back
 * (visible again, back online, or the channel reconnects) it pulls what it missed and hands each one to onMsg. */
export function watchRoomChat(roomId: string, onMsg: (m: LocalMsg) => void) {
  const seen = new Set<string>()
  const give = (m: LocalMsg) => {
    if (seen.has(m.id)) return
    seen.add(m.id)
    onMsg(m)
  }
  let joined = false
  let catching = false
  const catchUp = async () => {
    if (catching) return
    catching = true
    try {
      for (const m of await loadRoomChat(roomId, 60)) give(m)
    } finally {
      catching = false
    }
  }
  void loadRoomChat(roomId, 60).then((l) => l.forEach((m) => seen.add(m.id)))
  const ch = sb
    .channel('zt-roomchat-' + roomId + '-' + Math.random().toString(36).slice(2, 7))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'zt_room_msgs', filter: 'room_id=eq.' + roomId }, (p) => {
      const m = fromRow(p.new as Row)
      addMsg(m)
      give(m)
    })
    .subscribe((status) => {
      if (status !== 'SUBSCRIBED') return
      if (joined) void catchUp() // a reconnect: fill the gap
      joined = true
    })
  const vis = () => document.visibilityState === 'visible' && void catchUp()
  const online = () => void catchUp()
  document.addEventListener('visibilitychange', vis)
  window.addEventListener('online', online)
  window.addEventListener('focus', online)
  return () => {
    document.removeEventListener('visibilitychange', vis)
    window.removeEventListener('online', online)
    window.removeEventListener('focus', online)
    void sb.removeChannel(ch)
  }
}

/** save a message in the room. Returns a reason when it was refused. */
export async function sayRoom(roomId: string, m: Pick<LocalMsg, 'id' | 'kind' | 'text' | 'data' | 'game'>): Promise<string | null> {
  if (!SERVER_KINDS.includes(m.kind)) return null
  const { data, error } = await sb.rpc('zt_room_say', { p_room: roomId, p_client: m.id, p_kind: m.kind, p_text: m.text || '', p_data: m.data ?? null, p_game: m.kind === 'game' ? m.game ?? null : null })
  if (error) return /too fast/.test(error.message) ? "Slow down, you're sending too fast" : 'Could not send. Check your connection'
  return data?.ok ? null : data?.reason || 'Could not send'
}
