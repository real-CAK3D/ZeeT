// Loading and saving bot brains and the Bot Room. The database does the real checks (size budget, private info,
// owning the room); this file just talks to it and keeps a short chat log on the device.
import { sb } from '../supabase'
import { app } from '../app'
import { HELP } from '../help'
import { levelFor } from '../theme'
import { profileFacts, type BrainRow, type Knowledge, type ProfileFact } from './brain'

export type Who = 'mine' | 'zeet'
export type RoomItem = { id: string; type: string; x: number; z: number; rot: number; color: string; v?: number }
export type RoomLayout = { wall?: string; floor?: string; accent?: string; items?: RoomItem[] }
export type RoomStatus = { price: number; key_at: string; key: boolean; owned: boolean; bought_at: string | null; layout: RoomLayout; points: number }

const errText = (e: { message?: string } | null) => (e?.message || 'We’re cooked. Try again?').replace(/^.*?ERROR:\s*/, '')

export async function loadBrain(who: Who): Promise<BrainRow[]> {
  const { data, error } = await sb.from('zt_bot_brain').select('id,kind,k,v,source,updated_at').eq('bot', who).order('created_at')
  if (error) throw new Error(errText(error))
  return (data || []) as BrainRow[]
}
export async function addMemory(who: Who, row: { kind: 'note' | 'fact'; k: string | null; v: string }, source: 'you' | 'chat' = 'you'): Promise<BrainRow> {
  const me = app.get().userId
  const v = row.v.trim().slice(0, 300)
  if (row.kind === 'fact' && row.k) {
    // a fact with the same name gets replaced, not doubled
    const { data: old } = await sb.from('zt_bot_brain').select('id').eq('bot', who).eq('kind', 'fact').ilike('k', row.k.replace(/[%_]/g, '\\$&')).maybeSingle()
    if (old) return updateMemory(old.id, { k: row.k, v }, source)
  }
  const { data, error } = await sb.from('zt_bot_brain').insert({ owner_id: me, bot: who, kind: row.kind, k: row.k, v, source }).select('id,kind,k,v,source,updated_at').single()
  if (error) throw new Error(errText(error))
  return data as BrainRow
}
export async function updateMemory(id: number, patch: { k?: string | null; v?: string }, source?: 'you' | 'chat'): Promise<BrainRow> {
  const { data, error } = await sb.from('zt_bot_brain').update({ ...patch, ...(source ? { source } : {}) }).eq('id', id).select('id,kind,k,v,source,updated_at').single()
  if (error) throw new Error(errText(error))
  return data as BrainRow
}
export async function deleteMemory(ids: number[]) {
  if (!ids.length) return
  const { error } = await sb.from('zt_bot_brain').delete().in('id', ids)
  if (error) throw new Error(errText(error))
}

export function myFacts(): ProfileFact[] {
  const me = app.get().me
  if (!me) return []
  return profileFacts(me as never, levelFor(me.xp || 0))
}

// ---------- the chat log (device only, last 60 lines per bot)
export type ChatLine = { from: 'me' | 'bot'; text: string; at: number }
const logKey = (who: Who) => `zeet:brain-log:${app.get().userId}:${who}`
export function loadLog(who: Who): ChatLine[] { try { return JSON.parse(localStorage.getItem(logKey(who)) || '[]') } catch { return [] } }
export function saveLog(who: Who, lines: ChatLine[]) { try { localStorage.setItem(logKey(who), JSON.stringify(lines.slice(-60))) } catch { /* full */ } }

// ---------- ZeeT Bot's knowledge of the app
const EXTRA: Knowledge[] = [
  { title: 'Aura', words: ['aura', 'points', 'coins', 'money', 'earn'], text: 'Aura is ZeeT money. Earn it from your Daily W, side quests, streaks, games and gifts. Spend it in the Swag shop, the Drip market and on your Bot Room.' },
  { title: 'Bot Room', words: ['bot room', 'key', 'unlock', 'brain', 'buy room', 'my own bot', 'my bot'], text: 'Everyone gets their very own bot, asleep behind its Bot Room door. After your first full day on ZeeT the key goes on sale in the Swag shop. Buy it with aura to open the door and wake your bot up. Until then I run your commands. You can visit my room any time, no key needed.' },
  { title: 'Room shop', words: ['room shop', 'decorate', 'furniture', 'coffee maker', 'bed', 'buy stuff', 'arcade', 'fish tank'], text: 'Once your Bot Room is open, tap Decorate to find the room shop: posters, lamps, chairs, beds, PC setups, an arcade, a fish tank and more. Buy a thing once with aura, then place it as many times as you want. Your bot uses stuff on its own: coffee in the morning (if you got it a coffee maker), games, music, and bed when it gets late.' },
  { title: 'Bot memory', words: ['memory', 'remember', 'forget', 'notes', 'brain', 'context'], text: 'Tell a bot “remember that…” or “my favorite game is…” and it saves it. Open its memory to see everything, edit it or delete it. The bar shows how much room is left.' },
  { title: 'ZeeTScript', words: ['zeetscript', 'zts', 'script', 'code', 'studio', 'commands', 'make a command'], text: 'ZeeTScript lets you write your own bot commands, buttons and games. Open your bot, tap Open Studio, write it, then Submit for a check. A creator approves it before it runs in rooms.' },
  { title: 'Review rooms', words: ['review', 'check', 'approve', 'sandbox'], text: 'While your bot waits for a check, tap Review room in the Studio. It’s a private room for you and the creators to try the waiting version together.' },
  { title: 'Streaks', words: ['streak', 'fire', 'days in a row'], text: 'Open ZeeT and do something every day to keep your streak. Longer streaks boost your Daily W and unlock some drip.' },
  { title: 'Making a room', words: ['make room', 'create room', 'new room', 'hangout'], text: 'Go to Rooms and tap the + button. Pick a name, a vibe (study, workout, gaming or chill) and who can get in. Share its code so your gang can pull up.' },
  { title: 'Adding friends', words: ['add friend', 'gang', 'friend code', 'qr'], text: 'Open Gang, tap Add, and type their friend code or scan their QR. When they accept, they’re in your gang.' },
  { title: 'Staying safe', words: ['safe', 'report', 'block', 'bully', 'creepy', 'mean'], text: 'You can block or report anyone from their profile. Never share your address, school, phone number or passwords. If something feels wrong, tell a grown-up you trust.' },
]
let kbCache: Knowledge[] | null = null
export async function zeetKnowledge(): Promise<Knowledge[]> {
  if (kbCache) return kbCache
  const help = Object.entries(HELP).map(([k, e]) => ({ title: e.title, text: e.text, words: k.split(/[-_ ]/) }))
  const { data } = await sb.from('zt_updates').select('version,title').order('published_at', { ascending: false }).limit(1)
  const latest = (data || [])[0] as { version: string; title: string } | undefined
  const news: Knowledge[] = latest ? [{ title: "What's new", words: ['new', 'update', 'latest', 'version', 'changed'], text: `The newest update is ${latest.version}: ${latest.title}. Open Settings → What's new to see everything.` }] : []
  kbCache = [...EXTRA, ...news, ...help]
  return kbCache
}

// ---------- the Bot Room
export async function roomStatus(): Promise<RoomStatus> {
  const { data, error } = await sb.rpc('zt_bot_room_status')
  if (error) throw new Error(errText(error))
  return data as RoomStatus
}
export async function buyRoom(): Promise<number> {
  const { data, error } = await sb.rpc('zt_bot_room_buy')
  if (error) throw new Error(errText(error))
  const r = data as { ok: boolean; reason?: string; balance?: number }
  if (!r.ok) throw new Error(r.reason || 'Couldn’t buy it')
  const me = app.get().me
  if (me && r.balance !== undefined) app.set({ me: { ...me, points: r.balance } })
  return r.balance ?? 0
}
export async function saveLayout(layout: RoomLayout) {
  const { data, error } = await sb.rpc('zt_bot_room_save', { p_layout: layout })
  if (error) throw new Error(errText(error))
  const r = data as { ok: boolean; reason?: string }
  if (!r.ok) throw new Error(r.reason || 'Couldn’t save')
}
export type ShopItem = { type: string; name: string; price: number; owned: boolean }
export async function roomShop(): Promise<ShopItem[]> {
  const { data, error } = await sb.rpc('zt_bot_room_shop')
  if (error) throw new Error(errText(error))
  return (data as ShopItem[]) || []
}
export async function buyRoomItem(type: string): Promise<number> {
  const { data, error } = await sb.rpc('zt_bot_room_buy_item', { p_type: type })
  if (error) throw new Error(errText(error))
  const r = data as { ok: boolean; reason?: string; balance?: number }
  if (!r.ok) throw new Error(r.reason || 'Couldn’t buy it')
  const me = app.get().me
  if (me && r.balance !== undefined) app.set({ me: { ...me, points: r.balance } })
  return r.balance ?? 0
}
/** your own Bot Room, or (visit = their id) someone in your gang's */
export const openBotRoom = (visit?: string) => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: visit || null } }))

// ---------- visiting your gang's Bot Rooms
const rpcOk = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(errText(error))
  const r = data as { ok?: boolean; reason?: string } | null
  if (r && r.ok === false) throw new Error(r.reason || 'Couldn’t do that')
  return data as T
}
export type GangRoom = { id: string; name: string; handle: string; avatar: string; avatar_url: string | null; color: string; bot: string }
export const gangRooms = () => rpcOk<GangRoom[]>('zt_gang_rooms').then((r) => r || [])
export type Visit = { id: string; name: string; color: string; bought_at: string; layout: RoomLayout; socials?: { id: string; handle: string }[]; bot: { name: string; face: string; vibe: string; color?: string | null; style?: string } }
export const visitRoom = (owner: string) => rpcOk<Visit>('zt_bot_room_visit', { p_owner: owner })
export const inviteToRoom = (friend: string) => rpcOk('zt_botroom_invite', { p_friend: friend })
export type RoomMsg = { id: number; owner_id: string; user_id: string; name: string; color: string; text: string; created_at: string }
export const roomSay = (owner: string, text: string) => rpcOk('zt_botroom_say', { p_owner: owner, p_text: text })
export async function roomMsgs(owner: string): Promise<RoomMsg[]> {
  const { data, error } = await sb.from('zt_botroom_msgs').select('*').eq('owner_id', owner).order('id', { ascending: false }).limit(40)
  if (error) throw new Error(errText(error))
  return ((data || []) as RoomMsg[]).reverse()
}

// ---------- the command board
export type BoardCmd = { id: number; name: string; kind: string; template: string; about: string; status: 'pending' | 'approved' | 'rejected' | 'retired'; note: string; adds: number; by: string; handle: string; mine: boolean; have: boolean; created_at: string }
export const boardList = (mode: 'board' | 'mine' | 'review') => rpcOk<BoardCmd[]>('zt_cmd_board_list', { p_mode: mode }).then((r) => r || [])
export const boardPost = (name: string, about: string) => rpcOk('zt_cmd_board_post', { p_name: name, p_about: about })
export const boardReview = (id: number, status: 'approved' | 'rejected' | 'retired', note = '') => rpcOk('zt_cmd_board_review', { p_id: id, p_status: status, p_note: note })
export const boardAdd = (id: number) => rpcOk('zt_cmd_board_add', { p_id: id })
export const boardStaff = () => sb.rpc('zt_cmd_board_staff').then(({ data }) => !!data, () => false)
export const openCmdBoard = () => window.dispatchEvent(new CustomEvent('zeet:cmd-board'))
export const openBrain = (who: Who, tab: 'chat' | 'memory' = 'chat') => window.dispatchEvent(new CustomEvent('zeet:brain', { detail: { who, tab } }))
