// Slash commands for chats and rooms: "/infect @maya", "/roll 20", "/remind 10 drink water".
// Games and custom commands run on the server (zt_game / zt_cmd_run) so nobody can fake a win;
// a public result is posted as a game card that friends' apps check against zt_game_log.
// Everything else (roll, flip, 8ball…) is a plain message your ZeeT Bot says for you.
import { sb } from './supabase'
import { MORE, runMore, moreText } from './morecmds'
import { roomBot, roomGames, playBotGame, type Check } from './botgames'
import { app, toast, go, updateProfile, sendToUserLive } from './app'
import { uid, type LocalMsg } from './db'
import { findZtsCommand, runZtsCommand, type ZtsExtra } from './zts/client'

/** face: which bot posted it ('zeet' = ZeeT Bot, else the room bot's face). check: the answer check for quiz-type cards */
export type GameCard = { title: string; text: string; icon?: string; log?: number; by?: string; byName?: string; bot?: string; face?: string; only?: boolean; check?: Check; zts?: ZtsExtra
  /** signed by the sender's own bot (your own custom commands); others check it really is their bot */
  own?: boolean }
export type Person = { id: string; name: string; handle?: string }
export type SlashCtx = {
  where: 'dm' | 'room'
  /** people a command can target here: the friend in a DM, everyone in a room (plus your gang) */
  people: Person[]
  /** post a card everyone in this chat sees */
  post: (card: GameCard) => Promise<void> | void
  /** show a card only you see */
  local: (card: GameCard) => void
  /** the friend in a DM (default target) */
  friendId?: string
  /** the room you're in (room mods can switch official commands off there) */
  roomId?: string
  /** start a poll here */
  poll?: (q: string, options: string[]) => Promise<void> | void
  /** send a sticker ('zeet:<pack>/<id>' or a sticker URL) or a GIF URL */
  send?: (kind: 'sticker' | 'gif', data: string) => Promise<void> | void
  /** the cards already in this chat, oldest first (so anyone here can /answer a question) */
  recent?: () => GameCard[]
}

export type CmdDef = { name: string; args?: string; about: string; group: 'Chat' | 'Bot' | 'Infect' | 'Hot potato' | 'Bounty' | 'Duel' | 'Yours' | 'ZeeT pack' | 'Polls' | 'Games' | 'Stats' | 'Fun' | 'Tools' | 'Stickers & GIFs' | 'Room bot' }
export const COMMANDS: CmdDef[] = [
  { name: 'help', about: 'Every command', group: 'Chat' },
  { name: 'roll', args: '[sides]', about: 'Roll a die (6 by default)', group: 'Chat' },
  { name: 'flip', about: 'Heads or tails', group: 'Chat' },
  { name: '8ball', args: '<question>', about: 'Ask the magic 8 ball', group: 'Chat' },
  { name: 'shrug', args: '[text]', about: '¯\\_(ツ)_/¯', group: 'Chat' },
  { name: 'me', args: '<action>', about: 'Say it in third person', group: 'Chat' },
  { name: 'nudge', args: '[@name]', about: 'Shake their phone', group: 'Chat' },
  { name: 'status', args: '<text>', about: 'Set your status', group: 'Bot' },
  { name: 'busy', about: 'Busy: calls stop ringing', group: 'Bot' },
  { name: 'free', about: 'Clear your status', group: 'Bot' },
  { name: 'afk', args: '[reason]', about: 'Set yourself away', group: 'Bot' },
  { name: 'aura', about: 'Check your aura', group: 'Bot' },
  { name: 'remind', args: '<minutes> <text>', about: 'Your bot pings you later', group: 'Bot' },
  { name: 'bot', about: 'Open your ZeeT Bot', group: 'Bot' },
  { name: 'zts', args: '[docs|studio|templates|import|run]', about: 'ZeeTScript: build your bot\'s own commands', group: 'Bot' },
  { name: 'map', about: 'Open the gang map', group: 'Bot' },
  { name: 'shop', about: 'Open the Swag shop', group: 'Bot' },
  { name: 'games', about: 'Your game status and stats', group: 'Bot' },
  { name: 'commands', about: 'Your commands and the ZeeT pack', group: 'Bot' },
  { name: 'make', args: '<name> <what it says>', about: 'Make your own command', group: 'Bot' },
  { name: 'unmake', args: '<name>', about: 'Delete one of your commands', group: 'Bot' },
  { name: 'outbreak', args: '[strain name]', about: 'Become patient zero (once a day)', group: 'Infect' },
  { name: 'infect', args: '@name', about: 'Cough on someone (every 10 min)', group: 'Infect' },
  { name: 'symptoms', about: 'How sick are you? Get the cure scramble', group: 'Infect' },
  { name: 'cure', args: '<word>', about: 'Unscramble the antidote', group: 'Infect' },
  { name: 'vaccine', args: '@name', about: 'Make someone immune for 2h', group: 'Infect' },
  { name: 'outbreaks', about: 'Biggest strains right now', group: 'Infect' },
  { name: 'potato', args: '@name', about: 'Toss a hot potato with a secret fuse', group: 'Hot potato' },
  { name: 'pass', args: '@name', about: 'Pass it before it blows', group: 'Hot potato' },
  { name: 'bounty', args: '@name [aura]', about: 'Put aura on their head (30 min)', group: 'Bounty' },
  { name: 'tag', args: '@name <guess>', about: 'Guess their 3-digit code', group: 'Bounty' },
  { name: 'hide', about: 'Scramble your code once', group: 'Bounty' },
  { name: 'duel', args: '@name', about: 'Rock paper scissors, best of 3', group: 'Duel' },
  { name: 'throw', args: 'rock|paper|scissors', about: 'Your move (only they see the result)', group: 'Duel' },
  ...MORE
]
const GAME = new Set(['outbreak', 'infect', 'symptoms', 'cure', 'vaccine', 'outbreaks', 'potato', 'pass', 'bounty', 'tag', 'hide', 'duel', 'throw', 'games'])
const NEEDS_TARGET_MORE = new Set(['whois'])
const NEEDS_TARGET = new Set([...NEEDS_TARGET_MORE, 'infect', 'vaccine', 'potato', 'pass', 'bounty', 'tag', 'duel', 'nudge'])

const EIGHT = ['No cap, yes', 'It is giving yes', 'Bet', 'Lowkey yes', 'Ask again after a snack', 'The vibes are unclear', 'Not today, bestie', 'Big no', 'That is a flop', 'Hmm, sus. No']

/** your own commands (only you can run them) and the official ZeeT pack (off = this room switched it off) */
export type CustomCmd = { id?: number; name: string; kind: 'reply' | 'counter'; template: string; about?: string; uses: number; mine: boolean; official?: boolean; off?: boolean; by: string }
let customCache: { at: number; room: string; list: CustomCmd[] } = { at: 0, room: '', list: [] }
export async function customCommands(force = false, roomId?: string): Promise<CustomCmd[]> {
  const room = roomId || ''
  if (!force && customCache.room === room && Date.now() - customCache.at < 60000) return customCache.list
  const { data } = await sb.rpc('zt_cmd_list', { p_room: roomId || null })
  customCache = { at: Date.now(), room, list: Array.isArray(data) ? data : [] }
  return customCache.list
}
export const dropCustomCache = () => (customCache.at = 0)

export type Bot = { name: string; face: string; vibe: 'chill' | 'hype' | 'savage' | 'wholesome'; xp: number; in_rooms?: boolean; verify_state?: 'none' | 'asked' | 'verified' | 'declined'; verify_note?: string | null; unlocked?: boolean; locked?: boolean; color?: string | null; style?: string | null; oil_left?: number; oiled_at?: string | null }
/** before you buy its key, your own bot is asleep and ZeeT Bot (the app's bot) does everything */
export const ZEET_BOT: Bot = { name: 'ZeeT Bot', face: 'bot', vibe: 'hype', xp: 0, locked: true }
let botCache: Bot | null = null
export async function myBot(force = false): Promise<Bot> {
  if (botCache && !force) return botCache
  const { data } = await sb.rpc('zt_bot_get')
  const b = data as Bot | null
  botCache = b?.unlocked ? b : ZEET_BOT
  return botCache
}
export async function saveBot(b: Partial<Bot>) {
  const { data, error } = await sb.rpc('zt_bot_set', { p_name: b.name ?? null, p_face: b.face ?? null, p_vibe: b.vibe ?? null })
  if (error) throw error
  botCache = data as Bot
  return botCache
}
/** oil your bot (once a day, uses a day from the can) */
export async function oilBot(): Promise<{ ok: boolean; reason?: string; oil_left: number; oiled_at?: string | null }> {
  const { data, error } = await sb.rpc('zt_bot_oil')
  if (error) throw error
  if (data?.ok && botCache) botCache = { ...botCache, oil_left: data.oil_left, oiled_at: data.oiled_at }
  return data
}
/** a new can of oil: 30 more days for 150 aura */
export async function buyOil(): Promise<{ ok: boolean; reason?: string; oil_left?: number; balance?: number }> {
  const { data, error } = await sb.rpc('zt_bot_buy_oil')
  if (error) throw error
  if (data?.ok && botCache) botCache = { ...botCache, oil_left: data.oil_left }
  return data
}
/** bot care side quests: today's jobs, what you claimed, and the big one-time rewards */
export type CareJob = { id: string; reward: number }
export type CareToday = { day: string; jobs: CareJob[]; claimed: string[]; bonus: number; total: number; milestones: { n: number; reward: number; got: boolean }[] }
export async function careToday(): Promise<CareToday> {
  const { data, error } = await sb.rpc('zt_bot_care_today')
  if (error) throw error
  return data as CareToday
}
export async function careClaim(id: string): Promise<{ ok: boolean; reason?: string; reward?: number }> {
  const { data, error } = await sb.rpc('zt_bot_care_claim', { p_id: id })
  if (error) throw error
  return data
}
export async function careMilestone(n: number): Promise<{ ok: boolean; reason?: string; reward?: number }> {
  const { data, error } = await sb.rpc('zt_bot_care_milestone', { p_n: n })
  if (error) throw error
  return data
}
/** jobs you did today (kept on this device until you claim them). fpv/emote count up. */
const careKey = () => 'zeet:care:' + new Date().toISOString().slice(0, 10)
export const careDone = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(careKey()) || '{}') } catch { return {} } }
export const CARE_NEED: Record<string, number> = { emote: 3, fpv: 60 }
export function careMark(id: string, by = 1) {
  const d = careDone(); d[id] = (d[id] || 0) + by
  localStorage.setItem(careKey(), JSON.stringify(d))
  window.dispatchEvent(new CustomEvent('zeet:care'))
}
export const careReady = (id: string) => id === 'oil' || (careDone()[id] || 0) >= (CARE_NEED[id] || 1)

/** your bot's look: a color and one of 11 styles (only once it's unlocked) */
export async function saveLook(color: string | null, style: string | null) {
  const { data, error } = await sb.rpc('zt_bot_look', { p_color: color, p_style: style })
  if (error) throw error
  botCache = data as Bot
  return botCache
}
export const botLevel = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 25))

/** a line in the bot's voice */
export function botSays(b: Bot | null, kind: 'ok' | 'fail' | 'hi'): string {
  const v = b?.vibe || 'hype'
  const L = {
    hype: { ok: ['LET\'S GO', 'Say less', 'W move', 'Done and done'], fail: ['Nah that flopped', 'Big L, try again'], hi: ['Yo! Type / to see what I can do'] },
    chill: { ok: ['Done', 'Got you', 'All good'], fail: ['Hmm, that didn\'t work'], hi: ['Hey. Type / for commands'] },
    savage: { ok: ['Fine. Done.', 'You\'re welcome, I guess'], fail: ['Skill issue', 'Try again, maybe read this time'], hi: ['What. Type / like everyone else'] },
    wholesome: { ok: ['Yay, done!', 'Proud of you!'], fail: ['Oops, almost! Try again'], hi: ['Hiii! Type / and I\'ll help'] }
  }[v][kind]
  return L[Math.floor(Math.random() * L.length)]
}

/** "/infect @maya extra words" -> { cmd, target, rest } */
export function parse(text: string) {
  const m = /^\/([a-z0-9]{1,16})\b\s*([\s\S]*)$/i.exec(text.trim())
  if (!m) return null
  const cmd = m[1].toLowerCase()
  let rest = m[2].trim()
  let mention: string | null = null
  const at = /^@(\S+)\s*/.exec(rest)
  if (at) {
    mention = at[1]
    rest = rest.slice(at[0].length).trim()
  }
  return { cmd, mention, rest }
}

function findPerson(ctx: SlashCtx, mention: string | null): Person | null | 'none' {
  if (!mention) return ctx.friendId ? ctx.people.find((p) => p.id === ctx.friendId) || null : null
  const q = mention.toLowerCase().replace(/^@/, '')
  const all = [...ctx.people, ...app.get().friends.filter((f) => f.status === 'accepted').map((f) => ({ id: f.profile.id, name: f.profile.display_name, handle: f.profile.handle }))]
  const hit = all.find((p) => p.handle?.toLowerCase() === q) || all.find((p) => p.name.toLowerCase().replace(/\s+/g, '') === q) || all.find((p) => p.name.toLowerCase().startsWith(q))
  return hit || 'none'
}

/** what the composer should suggest for the text typed so far */
export function suggest(text: string, custom: CustomCmd[], games: { name: string; about: string }[] = []): CmdDef[] {
  const m = /^\/([a-z0-9]*)$/i.exec(text)
  if (!m) return []
  const q = m[1].toLowerCase()
  const extra = custom
    .filter((c) => !c.off)
    .map((c) => ({ name: c.name, about: c.about || c.template.slice(0, 50), group: c.mine ? ('Yours' as const) : ('ZeeT pack' as const), args: '[@name]' }))
  const bot = games.map((g) => ({ name: g.name, about: g.about || 'A room bot game', group: 'Room bot' as const }))
  return [...bot, ...COMMANDS, ...extra].filter((c) => c.name.startsWith(q)).slice(0, 8)
}

/** Run a slash command. Returns true when the text was a command (the composer then clears). */
export async function runSlash(text: string, ctx: SlashCtx): Promise<boolean> {
  const p = parse(text)
  if (!p) return false
  const bot = await myBot().catch(() => null)
  // ZeeT Bot answers, unless this is a room whose owner put their own bot in charge
  const rbot = ctx.where === 'room' ? await roomBot(ctx.roomId).catch(() => null) : null
  const botName = rbot?.name || 'ZeeT Bot'
  const botFace = rbot ? rbot.face : 'zeet'
  const me = app.get().me
  const myName = me?.display_name || 'Someone'
  const say = (card: Omit<GameCard, 'bot'>) => ctx.local({ ...card, bot: botName, face: botFace, only: true })
  const pub = (card: Omit<GameCard, 'bot'>) => ctx.post({ ...card, bot: botName, face: botFace })
  const xp = () => sb.rpc('zt_bot_xp').then(({ data }) => data && (botCache = data as Bot), () => {})

  let target: Person | null = null
  if (NEEDS_TARGET.has(p.cmd) || (p.mention && !['make', 'unmake', 'remind', 'status', 'afk', 'me', 'shrug', '8ball', 'poll', 'yesno', 'rate', 'pick', 'choose', 'calc', 'gif', 'sticker', 'mock', 'clap', 'reverse'].includes(p.cmd))) {
    const f = findPerson(ctx, p.mention)
    if (f === 'none') {
      say({ title: 'Who?', text: `Can't find @${p.mention} here. Use their @handle`, icon: 'search' })
      return true
    }
    target = f
    if (!target && NEEDS_TARGET.has(p.cmd) && p.cmd !== 'nudge') {
      say({ title: 'Who?', text: `Pick someone: /${p.cmd} @name`, icon: 'search' })
      return true
    }
  }

  switch (p.cmd) {
    case 'help':
    case 'commands': {
      const custom = await customCommands(true, ctx.roomId)
      const groups = new Map<string, string[]>()
      for (const c of COMMANDS) groups.set(c.group, [...(groups.get(c.group) || []), '/' + c.name + (c.args ? ' ' + c.args : '')])
      const yours = custom.filter((c) => c.mine).map((c) => '/' + c.name)
      const pack = custom.filter((c) => c.official && !c.off).map((c) => '/' + c.name)
      const body =
        p.cmd === 'commands'
          ? (yours.length ? 'Yours: ' + yours.join(', ') : 'None of your own yet. Make one: /make hype {me} is SO hyped for {target}') +
            (pack.length ? '\nZeeT pack: ' + pack.join(', ') : '')
          : [...groups].map(([g, l]) => g + ': ' + l.join(', ')).join('\n') + (pack.length ? '\nZeeT pack: ' + pack.join(', ') : '') + (yours.length ? '\nYours: ' + yours.join(', ') : '')
      say({ title: p.cmd === 'help' ? 'Commands' : 'Your commands', text: body, icon: 'bot' })
      return true
    }
    case 'roll': {
      const n = Math.min(1000000, Math.max(2, parseInt(p.rest) || 6))
      await pub({ title: 'Roll d' + n, text: `${myName} rolled ${1 + Math.floor(Math.random() * n)}`, icon: 'dices' })
      xp()
      return true
    }
    case 'flip':
      await pub({ title: 'Coin flip', text: `${myName} flipped ${Math.random() < 0.5 ? 'heads' : 'tails'}`, icon: 'coins' })
      xp()
      return true
    case '8ball':
      if (!p.rest) {
        say({ title: '8 ball', text: 'Ask a question: /8ball will it rain?', icon: 'circle-help' })
        return true
      }
      await pub({ title: '8 ball', text: `"${p.rest.slice(0, 140)}"\n${EIGHT[Math.floor(Math.random() * EIGHT.length)]}`, icon: 'circle-help' })
      xp()
      return true
    case 'shrug':
      return false // handled as text by the caller
    case 'me':
      return false
    case 'nudge': {
      const who = target || (ctx.friendId ? { id: ctx.friendId, name: '' } : null)
      if (!who) {
        say({ title: 'Who?', text: 'Pick someone: /nudge @name', icon: 'search' })
        return true
      }
      await sendToUserLive(who.id, 'nudge', { from: app.get().userId, name: myName })
      toast('Nudged!', '👉')
      return true
    }
    case 'status': {
      if (!p.rest) {
        say({ title: 'Status', text: 'Write one: /status gaming till 9', icon: 'smile' })
        return true
      }
      const pres = me?.presence || {}
      await updateProfile({ presence: { ...pres, now: { id: uid(), emoji: '💬', text: p.rest.slice(0, 80), kind: 'plain' } } })
      say({ title: botSays(bot, 'ok'), text: 'Status set: ' + p.rest.slice(0, 80), icon: 'smile' })
      xp()
      return true
    }
    case 'afk': {
      const pres = me?.presence || {}
      await updateProfile({ presence: { ...pres, now: { id: uid(), emoji: '💤', text: ('AFK' + (p.rest ? ': ' + p.rest : '')).slice(0, 80), kind: 'plain' } } })
      say({ title: botSays(bot, 'ok'), text: "You're AFK. /free when you're back", icon: 'smile' })
      return true
    }
    case 'busy':
    case 'free': {
      const pres = me?.presence || {}
      await updateProfile({ presence: { ...pres, now: p.cmd === 'busy' ? { id: uid(), emoji: '⛔', text: 'Busy', kind: 'plain', busy: true } : null } })
      say({ title: botSays(bot, 'ok'), text: p.cmd === 'busy' ? 'You\'re on Busy. Calls won\'t ring' : 'Status cleared', icon: p.cmd === 'busy' ? 'bell-off' : 'bell' })
      return true
    }
    case 'aura':
      say({ title: 'Your aura', text: `${(me?.points || 0).toLocaleString()} aura (ZeeT coins)`, icon: 'coins' })
      return true
    case 'remind': {
      const m = /^(\d{1,5})\s*(m|min|mins|h|hr|hrs|d)?\s+([\s\S]+)$/i.exec(p.rest)
      if (!m) {
        say({ title: 'Remind', text: 'Try /remind 10 drink water, /remind 2h call mum', icon: 'alarm-clock' })
        return true
      }
      const unit = (m[2] || 'm').toLowerCase()
      const mins = parseInt(m[1]) * (unit.startsWith('h') ? 60 : unit === 'd' ? 1440 : 1)
      const { data } = await sb.rpc('zt_bot_remind', { p_minutes: mins, p_text: m[3].trim() })
      const r = data as { ok: boolean; reason?: string } | null
      say(r?.ok ? { title: botSays(bot, 'ok'), text: `I'll ping you in ${mins >= 60 ? Math.round(mins / 6) / 10 + 'h' : mins + ' min'}: ${m[3].trim().slice(0, 100)}`, icon: 'alarm-clock' } : { title: botSays(bot, 'fail'), text: r?.reason || 'Could not set that', icon: 'alarm-clock' })
      xp()
      return true
    }
    case 'bot':
      window.dispatchEvent(new CustomEvent('zeet:bot'))
      return true
    case 'zts':
    case 'studio':
    case 'docs': {
      const { ztsCommand } = await import('./zts/slash')
      await ztsCommand(p.cmd === 'zts' ? p.rest : p.cmd + ' ' + p.rest, ctx, say)
      return true
    }
    case 'map':
      import('./gangmap').then((m) => m.openGangMap())
      return true
    case 'shop':
      go('shop')
      return true
    case 'make': {
      const m = /^([a-z0-9]{2,16})\s+([\s\S]+)$/i.exec(p.rest)
      if (!m) {
        say({ title: 'Make a command', text: 'Try /make hype {me} is SO hyped for {target}. Use {me} {target} {num:1-100} {pick:a|b|c} {coin}', icon: 'wand' })
        return true
      }
      const { data } = await sb.rpc('zt_cmd_save', { p_name: m[1], p_kind: /\{count\}/.test(m[2]) ? 'counter' : 'reply', p_template: m[2] })
      const r = data as { ok: boolean; reason?: string } | null
      dropCustomCache()
      say(r?.ok ? { title: botSays(bot, 'ok'), text: `/${m[1].toLowerCase()} is ready. Only you can run it`, icon: 'wand' } : { title: botSays(bot, 'fail'), text: r?.reason || 'Could not save it', icon: 'wand' })
      return true
    }
    case 'unmake':
      await sb.rpc('zt_cmd_delete', { p_name: p.rest })
      dropCustomCache()
      say({ title: botSays(bot, 'ok'), text: `/${p.rest.toLowerCase()} is gone`, icon: 'trash' })
      return true
  }

  if (await runMore(p.cmd, p.rest, ctx, { say, pub, myName, target, xp })) return true

  if (GAME.has(p.cmd)) {
    const { data, error } = await sb.rpc('zt_game', { p_cmd: p.cmd, p_target: target?.id ?? null, p_arg: p.rest || null })
    const r = data as { ok: boolean; public?: boolean; title?: string; text: string; icon?: string; log_id?: number } | null
    if (error || !r) say({ title: botSays(bot, 'fail'), text: error?.message || 'Game server hiccup', icon: 'alert' })
    else if (!r.ok) say({ title: botSays(bot, 'fail'), text: r.text, icon: 'gamepad' })
    else if (r.public) await pub({ title: r.title || '', text: r.text, icon: r.icon, log: r.log_id })
    else say({ title: r.title || '', text: r.text, icon: r.icon })
    if (r?.ok) xp()
    return true
  }

  // a room bot's ZeeTScript command (runs on the server)
  if (ctx.where === 'room' && ctx.roomId) {
    const z = await findZtsCommand(ctx.roomId, p.cmd).catch(() => null)
    if (z) {
      const raw = text.trim().replace(/^\/\S+\s*/, '')
      await runZtsCommand(ctx.roomId, z.bot.owner_id, z.cmd.name, raw, {
        post: (c) => ctx.post(c as GameCard), local: (c) => ctx.local(c as GameCard), poll: ctx.poll,
        react: (e) => window.dispatchEvent(new CustomEvent('zeet:zts-react', { detail: { roomId: ctx.roomId, emoji: e } }))
      })
      xp()
      return true
    }
  }

  // the room bot's own games (creator-approved)
  const bg = (await roomGames(ctx.roomId).catch(() => [])).find((g) => g.name === p.cmd)
  if (bg) {
    // the game's own bot runs it (a guest bot's games are signed by that bot)
    const gsay = (card: Omit<GameCard, 'bot'>) => ctx.local({ ...card, bot: bg.bot.name, face: bg.bot.face, only: true })
    const gpub = (card: Omit<GameCard, 'bot'>) => ctx.post({ ...card, bot: bg.bot.name, face: bg.bot.face })
    await playBotGame(bg, ctx, { say: gsay, pub: gpub, myName })
    xp()
    return true
  }

  // your own command or one from the ZeeT pack (in a DM it's aimed at the friend unless you @ someone else)
  if (!target && !p.mention && ctx.friendId) target = ctx.people.find((x) => x.id === ctx.friendId) || null
  // your own commands are your own bot's thing: it signs them. The app's commands stay with ZeeT Bot (or the room's bot)
  const yours = !!bot && !bot.locked && (await customCommands(false, ctx.roomId).catch(() => [] as CustomCmd[])).some((c) => c.mine && c.name === p.cmd)
  const ownName = bot && bot.name && bot.name !== 'ZeeT Bot' ? bot.name : myName + "'s Bot"
  const sign = (card: Omit<GameCard, 'bot'>) => (yours && bot ? ctx.post({ ...card, bot: ownName, face: bot.face || 'bot', own: true }) : pub(card))
  const { data, error } = await sb.rpc('zt_cmd_run', { p_name: p.cmd, p_target: target?.id ?? null, p_room: ctx.roomId ?? null })
  const r = data as { ok: boolean; title?: string; text: string; icon?: string; log_id?: number } | null
  if (error || !r || !r.ok) {
    say({ title: 'Unknown command', text: r?.text || `No /${p.cmd}. Type /help`, icon: 'circle-help' })
    return true
  }
  await sign({ title: r.title || '/' + p.cmd, text: r.text, icon: r.icon, log: r.log_id })
  xp()
  return true
}

/** /shrug and /me just become text */
export function textCommand(text: string): string | null {
  const p = parse(text)
  if (!p) return null
  const name = app.get().me?.display_name || 'Someone'
  if (p.cmd === 'shrug') return (p.rest ? p.rest + ' ' : '') + '¯\\_(ツ)_/¯'
  if (p.cmd === 'me' && p.rest) return `* ${name} ${p.rest}`
  return moreText(p.cmd, p.rest)
}

/** turn a card into a chat message */
export function cardMsg(card: GameCard, thread: string): LocalMsg {
  const me = app.get()
  return { id: uid(), thread, from: me.userId, name: me.me?.display_name, text: card.title + ': ' + card.text, kind: 'game', game: { ...card, by: me.userId, byName: me.me?.display_name }, ts: Date.now(), mine: true }
}

/** JSON with sorted keys (the database reorders them) */
export function canon(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon((v as Record<string, unknown>)[k])).join(',') + '}'
  return JSON.stringify(v ?? null)
}

/** check a card someone sent against the server log. true = real, false = faked, null = can't tell */
const verified = new Map<number, boolean>()
export async function verifyCard(g: GameCard, from: string): Promise<boolean | null> {
  if (!g.log) return null
  if (verified.has(g.log)) return verified.get(g.log)!
  const { data, error } = await sb.from('zt_game_log').select('by_id, title, text, extra').eq('id', g.log).maybeSingle()
  if (error) return null
  const ok = !!data && data.by_id === from && data.text === g.text && data.title === g.title && canon(data.extra ?? null) === canon(g.zts ?? null)
  verified.set(g.log, ok)
  return ok
}
