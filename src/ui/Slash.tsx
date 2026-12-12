// Slash-command bits shared by DMs and rooms: the suggestion menu above the composer,
// the game card a command posts, and the ZeeT Bot sheet.
import { useEffect, useState } from 'react'
import { BotKeyCard, goShop } from './BotKey'
import { openBotRoom, openBrain, openCmdBoard } from '../lib/brain/client'
import {
  Bot, Biohazard, Shield, Thermometer, Heart, Pill, Syringe, Flame, Crosshair, Trophy, EyeOff, Swords, Gamepad2, Sparkles, Dices,
  CircleHelp, Search, Smile, BellOff, Bell, Gem, AlarmClock, Wand2, Trash2, TriangleAlert, BadgeCheck, Ghost, Cat, Skull,
  Rocket, Zap, Star, Flower2, BarChart3, Brain, Split, MessageCircle, Hand, Eye, Shuffle, Hash, Film, Users, Laugh, Lightbulb,
  Quote, Calculator, Timer, Sticker, Image as ImageIcon, X, Check, type LucideIcon
} from 'lucide-react'
import { Sheet, busyClick, Avatar } from './kit'
import { Ico, ZeetCoin } from './icons'
import { BotFace } from './BotFace'
import { roomBot, roomBots, roomGames, type RoomBot, type BotGame } from '../lib/botgames'
import { roomZts } from '../lib/zts/client'
import { openStudio, openZtsDocs } from '../lib/zts/slash'
import { ZtsCardParts, ZTS_ICONS } from './ZtsCard'
import { BotGames, setBotRooms } from './BotGames'
import { toast } from '../lib/app'
import { sb } from '../lib/supabase'
import {
  suggest, customCommands, myBot, saveBot, botLevel, botSays, verifyCard, dropCustomCache,
  type CmdDef, type CustomCmd, type GameCard, type Bot as BotT
} from '../lib/commands'

const ICONS: Record<string, LucideIcon> = {
  bot: Bot, biohazard: Biohazard, shield: Shield, thermometer: Thermometer, heart: Heart, pill: Pill, syringe: Syringe, flame: Flame,
  crosshair: Crosshair, trophy: Trophy, 'eye-off': EyeOff, swords: Swords, gamepad: Gamepad2, sparkles: Sparkles, dices: Dices, coins: ZeetCoin,
  'circle-help': CircleHelp, search: Search, smile: Smile, 'bell-off': BellOff, bell: Bell, gem: Gem, 'alarm-clock': AlarmClock, wand: Wand2,
  trash: Trash2, alert: TriangleAlert, 'bar-chart': BarChart3, star: Star, brain: Brain, x: X, split: Split, 'message-circle': MessageCircle,
  hand: Hand, eye: Eye, shuffle: Shuffle, hash: Hash, film: Film, users: Users, zap: Zap, laugh: Laugh, lightbulb: Lightbulb, quote: Quote,
  calculator: Calculator, timer: Timer, rocket: Rocket, sticker: Sticker, image: ImageIcon
}
export const BOT_FACES: Record<string, LucideIcon> = { bot: Bot, ghost: Ghost, cat: Cat, skull: Skull, rocket: Rocket, zap: Zap, star: Star, flower: Flower2 }
const VIBES: BotT['vibe'][] = ['hype', 'chill', 'savage', 'wholesome']

/** suggestions while the message starts with "/" */
export function SlashMenu({ text, onPick, roomId }: { text: string; onPick: (t: string) => void; roomId?: string }) {
  const [custom, setCustom] = useState<CustomCmd[]>([])
  const [games, setGames] = useState<BotGame[]>([])
  const [rb, setRb] = useState<RoomBot | null>(null)
  const [zts, setZts] = useState<{ name: string; about: string }[]>([])
  const open = /^\/[a-z0-9]*$/i.test(text)
  useEffect(() => {
    if (!open) return
    customCommands(false, roomId).then(setCustom, () => {})
    roomBot(roomId).then(setRb, () => {})
    roomGames(roomId).then(setGames, () => {})
    roomZts(roomId).then((bs) => setZts(bs.flatMap((b) => b.manifest.commands.map((c) => ({ name: c.name, about: (c.about || 'A ' + b.name + ' command') + (c.usage.includes(' ') ? ' · ' + c.usage : '') })))), () => {})
  }, [open, roomId])
  const list: CmdDef[] = open ? suggest(text, custom, [...zts, ...games]) : []
  if (!list.length) return null
  return (
    <div className="slash-menu" role="listbox" aria-label="Commands">
      <div className="slash-head"><BotAvatar face={rb ? rb.face : 'zeet'} size={26} /> <span>{rb ? rb.name : 'ZeeT Bot'} commands</span> <BotTag verified={!rb || rb.verified} /></div>
      {list.map((c) => (
        <button key={c.group + c.name} className="slash-item" role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick('/' + c.name + (c.args ? ' ' : ''))}>
          <b>/{c.name}</b>
          {c.args && <span className="sub small"> {c.args}</span>}
          <span className="slash-about">{c.about}</span>
          <span className="slash-group">{c.group}</span>
        </button>
      ))}
    </div>
  )
}

/** the sender's own bot, as the server knows it (cached) */
const ownBots = new Map<string, Promise<{ name: string; face: string; verified: boolean } | null>>()
const ownBot = (uid: string) => {
  if (!ownBots.has(uid)) ownBots.set(uid, Promise.resolve(sb.rpc('zt_bot_card', { p_user: uid })).then(({ data }) => (data as { name: string; face: string; verified: boolean } | null) || null, () => null))
  return ownBots.get(uid)!
}
/** who sent a card (for your own commands the card is from you; your bot just does it) */
type Sender = { id: string; display_name: string; avatar: string; color: string; avatar_url: string | null }
const senders = new Map<string, Promise<Sender | null>>()
const sender = (uid: string) => {
  if (!senders.has(uid)) senders.set(uid, Promise.resolve(sb.from('zt_profiles').select('id, display_name, avatar, color, avatar_url').eq('id', uid).maybeSingle()).then(({ data }) => (data as Sender | null) || null, () => null))
  return senders.get(uid)!
}
function useSender(uid: string, on: boolean) {
  const [s, setS] = useState<Sender | null>(null)
  useEffect(() => { if (on && uid) sender(uid).then(setS) }, [uid, on])
  return s
}
/** the bot that posted a card: ZeeT Bot, a room's own bot when the card really comes from that room's bot,
 *  or the sender's own bot for their own commands (checked with the server, so nobody can fake one) */
function useCardBot(g: GameCard, roomId?: string, mine?: boolean, from?: string) {
  const custom = !!g.face && g.face !== 'zeet'
  const [rbs, setRbs] = useState<RoomBot[]>([])
  const [own, setOwn] = useState<{ name: string; face: string; verified: boolean } | null>(null)
  useEffect(() => {
    if (g.own && from) { ownBot(from).then(setOwn); return }
    if (custom && !(mine && g.only)) roomBots(roomId).then(setRbs, () => setRbs([]))
  }, [g.face, roomId, from])
  const rb = rbs.find((b) => b.name === g.bot && b.face === g.face)
  if (g.own) return own && own.name === g.bot ? { name: own.name, face: own.face, verified: own.verified } : mine ? { name: g.bot || 'Your bot', face: g.face || 'bot' } : { name: 'ZeeT Bot', face: 'zeet' }
  if (!custom) return { name: 'ZeeT Bot', face: 'zeet' }
  if (mine && g.only) return { name: g.bot || 'ZeeT Bot', face: g.face! }
  // only trust a custom bot if it is this room's bot (anyone could type a name into a card)
  return rb ? { name: rb.name, face: rb.face, verified: rb.verified } : { name: 'ZeeT Bot', face: 'zeet' }
}

/** Discord-style BOT tag; verified bots get a check */
export function BotTag({ verified }: { verified?: boolean }) {
  return <span className={'bot-tag' + (verified ? ' verified' : '')} title={verified ? 'Verified bot' : 'Bot'}>{verified && <Check size={10} strokeWidth={3.5} />}BOT</span>
}

export function BotAvatar({ face, size = 32 }: { face: string; size?: number }) {
  if (face === 'zeet') return <BotFace size={size} />
  const F = BOT_FACES[face] || Bot
  return <span className="bot-av-custom" style={{ width: size, height: size }}><F size={Math.round(size * 0.58)} /></span>
}

/** a posted command result, Discord style: the bot's avatar, name and BOT tag on top. Cards from others are checked against the server log. */
export function GameCardView({ g, from, mine, roomId }: { g: GameCard; from: string; mine?: boolean; roomId?: string }) {
  const [ok, setOk] = useState<boolean | null>(mine ? true : null)
  useEffect(() => {
    if (!mine && !g.only) verifyCard(g, from).then(setOk, () => setOk(null))
  }, [g, from, mine])
  const bot = useCardBot(g, roomId, mine, from)
  // your own commands: the card is from you, your bot just did the work
  const you = useSender(from, !!g.own && bot.face !== 'zeet')
  const I = ICONS[g.icon || ''] || ZTS_ICONS[g.icon || ''] || Sparkles
  return (
    <div className={'gcard' + (g.only ? ' only' : '') + (ok === false ? ' fake' : '') + (g.zts?.t ? ' zts-t-' + g.zts.t : '')} style={g.zts?.c ? ({ '--zc': g.zts.c } as React.CSSProperties) : undefined}>
      <div className="gcard-head">
        {g.own && bot.face !== 'zeet' ? (
          <>
            <Avatar emoji={you?.avatar || '🙂'} color={you?.color || '#b026ff'} url={you?.avatar_url} size={30} />
            <b className="gcard-botname">{mine ? 'You' : you?.display_name || 'Someone'}</b>
            <span className="gcard-via" title={bot.name + ' did it'}><BotAvatar face={bot.face} size={16} /> {bot.name} did it</span>
          </>
        ) : (
          <>
            <BotAvatar face={bot.face} size={30} />
            <b className="gcard-botname">{bot.name}</b>
            <BotTag verified={bot.face === 'zeet' || !!(bot as { verified?: boolean }).verified} />
          </>
        )}
        {g.only ? <span className="gcard-tag">only you</span> : ok ? <span className="gcard-tag ok" title="Checked with ZeeT"><BadgeCheck size={13} /> real</span> : ok === false ? <span className="gcard-tag bad">not verified</span> : null}
      </div>
      <div className="gcard-top">
        <span className="gcard-ico"><I size={16} /></span>
        <b>{g.title}</b>
      </div>
      {g.text && <div className="gcard-text">{g.text}</div>}
      {g.zts && <ZtsCardParts g={g} roomId={roomId} live={ok !== false} />}
      {g.byName && !g.only && <div className="gcard-for">for {g.byName}</div>}
    </div>
  )
}

/** your ZeeT Bot: name, face, vibe, level, reminders and the commands you made */
export function BotSheet() {
  const [open, setOpen] = useState(false)
  const [bot, setBot] = useState<BotT | null>(null)
  const [name, setName] = useState('')
  const [cmds, setCmds] = useState<CustomCmd[]>([])
  const [newName, setNewName] = useState('')
  const [newText, setNewText] = useState('')
  useEffect(() => {
    const o = () => setOpen(true)
    window.addEventListener('zeet:bot', o)
    return () => window.removeEventListener('zeet:bot', o)
  }, [])
  const load = () => {
    myBot(true).then((b) => { setBot(b); setName(b.name) }, () => {})
    customCommands(true).then(setCmds, () => {})
  }
  useEffect(() => {
    if (open) load()
  }, [open])
  const save = async (b: Partial<BotT>) => {
    try {
      setBot(await saveBot(b))
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const Face = BOT_FACES[bot?.face || 'bot'] || Bot
  const lvl = botLevel(bot?.xp || 0)
  const next = 25 * lvl * lvl
  const mine = cmds.filter((c) => c.mine)
  const pack = cmds.filter((c) => c.official)
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={bot?.locked ? 'Your bot' : 'Your own bot'} portal>
      {bot?.locked && <LockedBot onGo={() => setOpen(false)} />}
      {bot && !bot.locked && <>
      <div className="bot-hero">
        <BotFace size={76} />
        <div className="grow">
          <div style={{ fontWeight: 800, fontSize: '1.15em' }}>{bot?.name || 'ZeeT Bot'}</div>
          <div className="sub small">Level {lvl} · {bot?.xp || 0} / {next} XP</div>
          <div className="xpbar thin" style={{ marginTop: 6 }}><i style={{ width: Math.min(100, ((bot?.xp || 0) / next) * 100) + '%' }} /></div>
          <div className="sub small" style={{ marginTop: 6 }}>"{botSays(bot, 'hi')}"</div>
        </div>
      </div>

      <label className="slbl">Name</label>
      <div className="row" style={{ gap: 8 }}>
        <input className="in grow" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        <button className="btn sm" disabled={!name.trim() || name === bot?.name} onClick={busyClick(() => save({ name }))}>Save</button>
      </div>

      <label className="slbl">Card icon <Face size={14} /></label>
      <div className="row wrap" style={{ gap: 6 }}>
        {Object.entries(BOT_FACES).map(([k, I]) => (
          <button key={k} className={'chip' + (bot?.face === k ? ' on' : '')} aria-label={k} onClick={() => save({ face: k })}><I size={18} /></button>
        ))}
      </div>

      <label className="slbl">Vibe</label>
      <div className="row wrap" style={{ gap: 6 }}>
        {VIBES.map((v) => (
          <button key={v} className={'chip' + (bot?.vibe === v ? ' on' : '')} onClick={() => save({ vibe: v })}>{v}</button>
        ))}
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <b><Ico i={Sparkles} /> How to use it</b>
        <div className="sub small" style={{ marginTop: 6, lineHeight: 1.5 }}>
          Type <b>/</b> in any chat or room. Your bot is for <b>your</b> stuff: the commands you make, the ones you add from the command board, and the games you write in ZeeTScript. It signs those with its own name. ZeeT Bot is the app’s helper: it still runs the app’s commands (/infect, /potato, /duel, /hug, /rizz, /remind…). Every command levels your bot up. Only you control your bot.
        </div>
      </div>

      <div className="zts-botcard">
        <div className="grow">
          <b>Bot Room & brain</b>
          <div className="sub small">Your bot's own 3D room. It remembers stuff about you and chats with you.</div>
        </div>
        <button className="btn small" onClick={() => { setOpen(false); openBotRoom() }}>Bot Room</button>
        <button className="btn ghost small" onClick={() => { setOpen(false); openBrain('mine', 'memory') }}>Memory</button>
      </div>

      <div className="zts-botcard">
        <div className="grow">
          <b>Command board</b>
          <div className="sub small">Grab commands other people made, or share yours (staff check them first)</div>
        </div>
        <button className="btn small" onClick={() => { setOpen(false); openCmdBoard() }}>Open board</button>
      </div>

      <div className="zts-botcard">
        <div className="grow">
          <b>ZeeTScript Studio</b>
          <div className="sub small">Write your bot's own commands, buttons, games and welcomes</div>
        </div>
        <button className="btn small" onClick={() => { setOpen(false); openStudio() }}>Open Studio</button>
        <button className="btn ghost small" onClick={() => { setOpen(false); openZtsDocs() }}>Docs</button>
      </div>

      <BotGames bot={bot} onBot={(b) => setBot(b as BotT)} inRooms={!!bot?.in_rooms} onRooms={async (on) => {
        try { setBot((await setBotRooms(on)) as BotT); toast(on ? 'Your bot runs your rooms now' : 'ZeeT Bot runs your rooms again', on ? '🤖' : '✨') } catch (e) { toast((e as Error).message, '⚠️') }
      }} />

      <label className="slbl">Make a command</label>
      <div className="sub small" style={{ marginBottom: 6 }}>
        Use <code>{'{me}'}</code> <code>{'{target}'}</code> <code>{'{num:1-100}'}</code> <code>{'{pick:a|b|c}'}</code> <code>{'{coin}'}</code> <code>{'{count}'}</code>. Only you can run them.
      </div>
      <div className="row" style={{ gap: 8 }}>
        <span className="sub">/</span>
        <input className="in" style={{ width: 110 }} placeholder="slap" value={newName} maxLength={16} onChange={(e) => setNewName(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} />
        <input className="in grow" placeholder="{me} slapped {target} with a {pick:fish|sock|pillow}" value={newText} maxLength={300} onChange={(e) => setNewText(e.target.value)} />
      </div>
      <button
        className="btn primary"
        style={{ marginTop: 8, width: '100%' }}
        disabled={newName.length < 2 || !newText.trim()}
        onClick={busyClick(async () => {
          const { data } = await sb.rpc('zt_cmd_save', { p_name: newName, p_kind: /\{count\}/.test(newText) ? 'counter' : 'reply', p_template: newText })
          const r = data as { ok: boolean; reason?: string } | null
          if (!r?.ok) return toast(r?.reason || 'Could not save it', '⚠️')
          toast(`/${newName} is ready`, '✨')
          setNewName('')
          setNewText('')
          dropCustomCache()
          load()
        })}
      >
        Save command
      </button>

      {mine.length > 0 && <label className="slbl">Yours ({mine.length}/10)</label>}
      {mine.map((c) => (
        <div key={c.name} className="row between cmd-row">
          <div className="grow" style={{ minWidth: 0 }}>
            <b>/{c.name}</b> <span className="sub small">· used {c.uses}x</span>
            <div className="sub small ellipsis">{c.template}</div>
          </div>
          <button className="iconbtn" aria-label={'Delete /' + c.name} onClick={busyClick(async () => { await sb.rpc('zt_cmd_delete', { p_name: c.name }); dropCustomCache(); load() })}><Trash2 size={16} /></button>
        </div>
      ))}
      </>}
      {pack.length > 0 && <label className="slbl">ZeeT pack ({pack.length})</label>}
      {pack.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }}>
          {pack.map((c) => (
            <span key={c.name} className="chip" title={c.template}>/{c.name}{c.about ? <span className="sub"> · {c.about}</span> : null}</span>
          ))}
        </div>
      )}
    </Sheet>
  )
}

/** before the key: your own bot is asleep behind its door, ZeeT Bot runs your commands */
function LockedBot({ onGo }: { onGo: () => void }) {
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="bot-hero">
        <BotFace size={76} />
        <div className="grow">
          <div style={{ fontWeight: 800, fontSize: '1.15em' }}>ZeeT Bot has you covered</div>
          <div className="sub small" style={{ marginTop: 4, lineHeight: 1.45 }}>
            Your very own bot is asleep behind its Bot Room door. Until you unlock it, ZeeT Bot (the app's bot) runs your <b>/</b> commands in every chat and room.
          </div>
        </div>
      </div>
      <BotKeyCard />
      <div className="sub small" style={{ lineHeight: 1.5 }}>
        The key shows up in the Swag shop after your first full day on ZeeT. Buy it with aura to open the door. Then you can name your bot, give it a vibe, write its own commands in ZeeTScript, let it run your rooms, and chat with it in its room.
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn" onClick={() => { onGo(); goShop() }}>Go to the Swag shop</button>
      </div>
    </div>
  )
}
