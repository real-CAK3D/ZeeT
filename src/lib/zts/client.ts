// ZeeTScript in the app: talk to the zt-bot server, cache what each room's bots can do, and the Studio's data calls.
import { sb } from '../supabase'
import { app } from '../app'
import type { ZtsButton, ZtsMenu, ZtsAsk, ZtsOption, ZtsFile } from './engine'
import { triggered } from './engine'

export type ZtsExtra = {
  o: string
  b?: ZtsButton[]
  m?: ZtsMenu
  a?: ZtsAsk
  f?: { name: string; value: string }[]
  c?: string
  t?: string
  ft?: string
}
export type ZtsCommand = { name: string; about: string; options: ZtsOption[]; aliases: string[]; usage: string; reply: string }
export type ZtsManifest = { commands: ZtsCommand[]; triggers: { words: string[]; match: 'word' | 'start' | 'exact' | 'anywhere' } | null; join: boolean; files: number }
export type ZtsBot = { owner_id: string; name: string; face: string; host: boolean; manifest: ZtsManifest }
export type ZtsResult = {
  ok: boolean
  reason?: string
  scriptError?: boolean
  silent?: boolean
  only?: boolean
  log?: number
  card?: { title: string; text: string; icon: string }
  zts?: ZtsExtra
  bot?: { name: string; face: string }
  poll?: { q: string; options: string[] } | null
  react?: string[]
  dm?: boolean
}
/** a card as the chat shows it (same shape as commands.GameCard, kept loose to avoid an import loop) */
export type ZtsCard = { title: string; text: string; icon?: string; log?: number; bot?: string; face?: string; only?: boolean; zts?: ZtsExtra }
export type ZtsPoster = {
  post: (card: ZtsCard) => Promise<void> | void
  local: (card: ZtsCard) => void
  poll?: (q: string, options: string[]) => Promise<void> | void
  react?: (emoji: string) => void
}

// ---------- what bots in a room can do ----------
const cache = new Map<string, { at: number; bots: ZtsBot[] }>()
export async function roomZts(roomId?: string | null, fresh = false): Promise<ZtsBot[]> {
  if (!roomId) return []
  const c = cache.get(roomId)
  if (!fresh && c && Date.now() - c.at < 60000) return c.bots
  const { data, error } = await sb.rpc('zt_room_zts', { p_room: roomId })
  if (error) return c?.bots || []
  const bots = ((data as ZtsBot[]) || []).filter((b) => b.manifest && Array.isArray(b.manifest.commands))
  cache.set(roomId, { at: Date.now(), bots })
  return bots
}
export const dropRoomZts = (roomId?: string) => (roomId ? cache.delete(roomId) : cache.clear())

/** the bot (and command) that answers /name in this room: the room owner's bot wins a clash */
export async function findZtsCommand(roomId: string | undefined, name: string) {
  for (const b of await roomZts(roomId)) {
    const c = b.manifest.commands.find((x) => x.name === name || x.aliases.includes(name))
    if (c) return { bot: b, cmd: c }
  }
  return null
}

// ---------- running ----------
export async function callZts(body: Record<string, unknown>): Promise<ZtsResult> {
  const { data, error } = await sb.functions.invoke('zt-bot', { body: { action: 'run', tz: new Date().getTimezoneOffset(), ...body } })
  if (error) {
    // the function answers 200 with ok:false for normal problems; a thrown error means it couldn't be reached
    const ctx = (error as { context?: Response }).context
    try {
      const j = ctx ? await ctx.json() : null
      if (j && typeof j === 'object') return j as ZtsResult
    } catch { /* fall through */ }
    return { ok: false, reason: "Couldn't reach the bot server" }
  }
  return data as ZtsResult
}

/** show a run's result in the chat */
export async function showZts(r: ZtsResult, to: ZtsPoster, fallbackBot?: { name: string; face: string }) {
  const bot = r.bot?.name ? { name: r.bot.name, face: r.bot.face } : fallbackBot || { name: 'Bot', face: 'bot' }
  if (!r.ok) {
    if (r.reason) to.local({ title: r.scriptError ? 'Script error' : bot.name, text: r.reason, icon: r.scriptError ? 'bug' : 'alert', bot: bot.name, face: bot.face, only: true })
    return
  }
  for (const e of r.react || []) to.react?.(e)
  if (r.poll && to.poll) await to.poll(r.poll.q, r.poll.options)
  if (r.dm) to.local({ title: bot.name, text: 'Sent you something. Check your inbox', icon: 'mail', bot: bot.name, face: bot.face, only: true })
  if (r.silent || !r.card) return
  const card: ZtsCard = { ...r.card, bot: bot.name, face: bot.face, zts: r.zts }
  if (r.only) to.local({ ...card, only: true, log: r.log })
  else await to.post({ ...card, log: r.log })
}

export async function runZtsCommand(roomId: string, ownerId: string, name: string, args: string, to: ZtsPoster) {
  const r = await callZts({ room: roomId, owner: ownerId, kind: 'command', name, args })
  await showZts(r, to)
  return r
}

/** someone sent a chat message: let bots with triggers answer (the server checks again and slows it down) */
export async function ztsOnMessage(roomId: string, text: string, to: ZtsPoster) {
  if (!text || text.startsWith('/')) return
  for (const b of await roomZts(roomId)) {
    if (!triggered(text, b.manifest.triggers)) continue
    const r = await callZts({ room: roomId, owner: b.owner_id, kind: 'message', message: text.slice(0, 500) })
    if (r.ok) await showZts(r, to)
  }
}

/** first time in a room: welcome messages (once per person per room, the server remembers) */
export async function ztsOnJoin(roomId: string, to: ZtsPoster) {
  const k = 'zeet:zts-joined:' + roomId
  if (localStorage.getItem(k)) return
  const bots = (await roomZts(roomId)).filter((b) => b.manifest.join)
  localStorage.setItem(k, '1')
  for (const b of bots) {
    const r = await callZts({ room: roomId, owner: b.owner_id, kind: 'join' })
    if (r.ok) await showZts(r, to)
  }
}

/** a button / menu pick / form answer on a ZTS card */
export async function ztsPress(roomId: string, card: ZtsCard, kind: 'button' | 'menu' | 'ask', file: string, extra: Record<string, string>, to: ZtsPoster) {
  if (!card.zts) return
  const r = await callZts({ room: roomId, owner: card.zts.o, kind, name: file, extra, log: card.log })
  await showZts(r, to, card.bot ? { name: card.bot, face: card.face || 'bot' } : undefined)
}

/** posting from inside a card (buttons): Call.tsx listens and posts into the room */
export function ztsPoster(roomId: string): ZtsPoster {
  const fire = (t: string, detail: unknown) => { window.dispatchEvent(new CustomEvent('zeet:zts-' + t, { detail: { roomId, ...(detail as object) } })) }
  return {
    post: (card) => fire('post', { card }),
    local: (card) => fire('local', { card }),
    poll: (q, options) => fire('poll', { q, options }),
    react: (emoji) => fire('react', { emoji })
  }
}

// ---------- the Studio ----------
export type Release = { id: number; status: 'pending' | 'live' | 'declined' | 'old' | 'pulled'; note?: string; at: string }
export type Mine = { files: (ZtsFile & { at: string })[]; live: { id: number; at: string; files: ZtsFile[]; manifest: ZtsManifest } | null; latest: Release | null; memory: number }
const rpc = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}
export const studioMine = () => rpc<Mine>('zt_bot_code_mine')
export async function studioSave(path: string, body: string) {
  const r = await rpc<{ ok: boolean; reason?: string }>('zt_bot_code_save', { p_path: path, p_body: body })
  if (!r.ok) throw new Error(r.reason || 'Could not save')
}
export async function studioDelete(path: string) {
  await rpc('zt_bot_code_delete', { p_path: path })
}
export async function studioImport(files: ZtsFile[], overwrite = false) {
  const r = await rpc<{ ok: boolean; reason?: string; added?: number; skipped?: string[]; path?: string }>('zt_bot_code_import', { p_files: files, p_overwrite: overwrite })
  if (!r.ok) throw new Error((r.reason || 'Could not add those files') + (r.path ? ' (' + r.path + ')' : ''))
  return { added: r.added || 0, skipped: r.skipped || [] }
}
export async function studioSubmit() {
  const { data, error } = await sb.functions.invoke('zt-bot', { body: { action: 'submit' } })
  if (error) return { ok: false, reason: "Couldn't reach the bot server" } as { ok: boolean; reason?: string; problems?: { path: string; errors: string[] }[] }
  return data as { ok: boolean; reason?: string; problems?: { path: string; errors: string[] }[] }
}
export const studioPull = () => rpc('zt_bot_zts_pull')
export const studioMemory = () => rpc<{ k: string; v: string; at: string }[]>('zt_bot_memory_mine')
export const studioWipe = (key?: string) => rpc('zt_bot_memory_wipe', { p_key: key ?? null })
export type ReleaseReview = { id: number; owner_id: string; by: string; handle: string; bot: string; files: ZtsFile[]; manifest: ZtsManifest; at: string; live: ZtsFile[] | null; room?: string | null }
export const releaseQueue = () => rpc<ReleaseReview[]>('zt_bot_release_queue')
export async function releaseReview(id: number, ok: boolean, note?: string) {
  const r = await rpc<{ ok: boolean; reason?: string }>('zt_bot_release_review', { p_id: id, p_ok: ok, p_note: note || null })
  if (!r.ok) throw new Error(r.reason || 'Could not save that')
}

// ---------- review rooms: a private sandbox where the maker shows a creator the waiting version ----------
export async function openReviewRoom(release: number) {
  const r = await rpc<{ ok: boolean; reason?: string; code?: string; room_id?: string }>('zt_bot_review_room', { p_release: release })
  if (!r.ok || !r.code) throw new Error(r.reason || "Couldn't open the review room")
  dropRoomZts(r.room_id)
  app.set({ pendingJoin: r.code })
  return r
}
export type ReviewCode = { id: number; status: Release['status']; note?: string | null; owner_id: string; bot: string; files: ZtsFile[]; manifest: ZtsManifest; live: ZtsFile[] | null }
export const reviewRoomCode = (roomId: string) => rpc<ReviewCode | null>('zt_review_room_code', { p_room: roomId })
