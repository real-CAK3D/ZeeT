// Room bots and the games people build for them.
// ZeeT Bot answers / commands everywhere. In a room whose owner switched on "my bot runs my rooms",
// the owner's bot answers instead, and it runs the owner's creator-approved games for everyone there.
//
// Answers travel with the question: a card carries `check` = a short hash of the answer, so whoever
// is in the chat can /answer on their own phone (the answer itself never goes out in the card).
import { sb } from './supabase'
import type { GameCard, SlashCtx } from './commands'

export type RoomBot = { owner_id: string; name: string; face: string; vibe: string }
export type BotGame = {
  id: number; owner_id: string; name: string; about: string; kind: 'quiz' | 'wheel' | 'wyr' | 'scramble'
  data: { items: any[] }; status: 'pending' | 'approved' | 'rejected'; staff_note: string | null; plays: number; created_at: string
}
export type Check = { k: string; h: string; s: string; o?: string[]; done?: boolean }

const botCache = new Map<string, { at: number; bot: RoomBot | null }>()
export async function roomBot(roomId?: string): Promise<RoomBot | null> {
  if (!roomId) return null
  const c = botCache.get(roomId)
  if (c && Date.now() - c.at < 60000) return c.bot
  const { data } = await sb.rpc('zt_room_bot', { p_room: roomId })
  const bot = (data as RoomBot) || null
  botCache.set(roomId, { at: Date.now(), bot })
  return bot
}
export const dropRoomBot = () => botCache.clear()

const gameCache = new Map<string, { at: number; list: BotGame[] }>()
/** the approved games of this room's bot (empty when the room uses ZeeT Bot) */
export async function roomGames(roomId?: string): Promise<BotGame[]> {
  const bot = await roomBot(roomId)
  if (!bot) return []
  const c = gameCache.get(bot.owner_id)
  if (c && Date.now() - c.at < 60000) return c.list
  const { data } = await sb.from('zt_bot_games').select('*').eq('owner_id', bot.owner_id).eq('status', 'approved')
  const list = (data as BotGame[]) || []
  gameCache.set(bot.owner_id, { at: Date.now(), list })
  return list
}
export const dropRoomGames = () => gameCache.clear()

// ---------- answer checks ----------
export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
async function hash(salt: string, answer: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + norm(answer)))
  return [...new Uint8Array(buf)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('')
}
export async function makeCheck(k: string, answer: string, o?: string[]): Promise<Check> {
  const s = Math.random().toString(36).slice(2, 10)
  return { k, h: await hash(s, answer), s, ...(o ? { o } : {}) }
}
export const checkGuess = async (c: Check, guess: string) => (await hash(c.s, guess)) === c.h

/** the newest still-open question of these kinds in this chat (a later "solved" card closes it) */
export function openQuestion(recent: GameCard[], kinds: string[]): Check | null {
  const closed = new Set<string>()
  for (let i = recent.length - 1; i >= 0; i--) {
    const c = recent[i].check
    if (!c) continue
    if (c.done) closed.add(c.h)
    else if (kinds.includes(c.k)) return closed.has(c.h) ? null : c
  }
  return null
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
function shuffleWord(w: string) {
  for (let i = 0; i < 6; i++) {
    const s = [...w].sort(() => Math.random() - 0.5).join('')
    if (s !== w) return s
  }
  return [...w].reverse().join('')
}

type Out = { say: (c: Omit<GameCard, 'bot'>) => void; pub: (c: Omit<GameCard, 'bot'>) => Promise<void> | void; myName: string }

/** run one of the room bot's games */
export async function playBotGame(g: BotGame, ctx: SlashCtx, o: Out) {
  const items = g.data?.items || []
  if (!items.length) return o.say({ title: '/' + g.name, text: 'This game has nothing in it yet', icon: 'gamepad' })
  sb.rpc('zt_bot_game_played', { p_id: g.id }).then(() => {}, () => {})
  if (g.kind === 'quiz') {
    const it = pick(items) as { q: string; a: string }
    await o.pub({ title: '/' + g.name, text: `${it.q}\nAnswer with /answer <your answer>`, icon: 'brain', check: await makeCheck('quiz', it.a) })
  } else if (g.kind === 'scramble') {
    const w = pick(items) as string
    await o.pub({ title: '/' + g.name, text: `Unscramble this: ${shuffleWord(w).toUpperCase()}\nFirst to /unscramble it wins`, icon: 'shuffle', check: await makeCheck('scramble', w) })
  } else if (g.kind === 'wyr') {
    const it = pick(items) as { a: string; b: string }
    if (ctx.poll) await ctx.poll(`Would you rather ${it.a} or ${it.b}?`, [it.a, it.b])
    else await o.pub({ title: '/' + g.name, text: `Would you rather ${it.a} or ${it.b}?`, icon: 'split' })
  } else {
    await o.pub({ title: '/' + g.name, text: `${o.myName} spun the wheel... it landed on ${pick(items as string[])}!`, icon: 'dices' })
  }
}

/** /answer or /unscramble against a question someone posted in this chat */
export async function answerOpen(kinds: string[], guess: string, ctx: SlashCtx, o: Out & { xp: () => void }): Promise<boolean> {
  const c = openQuestion(ctx.recent?.() || [], kinds)
  if (!c) return false
  let g = guess.trim()
  if (c.o && /^[a-d]$/i.test(g)) g = c.o['abcd'.indexOf(g.toLowerCase())] ?? g // trivia: a/b/c/d -> the option
  if (!g) { o.say({ title: 'Answer', text: 'Type your answer after the command', icon: 'brain' }); return true }
  if (await checkGuess(c, g)) {
    await o.pub({ title: 'Correct!', text: `${o.myName} got it: ${g}`, icon: 'trophy', check: { ...c, done: true, o: undefined } })
    o.xp()
  } else o.say({ title: 'Nope', text: `Not "${g}". Keep trying`, icon: 'x' })
  return true
}
