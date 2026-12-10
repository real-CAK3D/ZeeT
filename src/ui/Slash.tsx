// Slash-command bits shared by DMs and rooms: the suggestion menu above the composer,
// the game card a command posts, and the ZeeT Bot sheet.
import { useEffect, useState } from 'react'
import {
  Bot, Biohazard, Shield, Thermometer, Heart, Pill, Syringe, Flame, Crosshair, Trophy, EyeOff, Swords, Gamepad2, Sparkles, Dices,
  Coins, CircleHelp, Search, Smile, BellOff, Bell, Gem, AlarmClock, Wand2, Trash2, TriangleAlert, BadgeCheck, Ghost, Cat, Skull,
  Rocket, Zap, Star, Flower2, type LucideIcon
} from 'lucide-react'
import { Sheet, busyClick } from './kit'
import { Ico } from './icons'
import { toast } from '../lib/app'
import { sb } from '../lib/supabase'
import {
  suggest, customCommands, myBot, saveBot, botLevel, botSays, verifyCard, dropCustomCache,
  type CmdDef, type CustomCmd, type GameCard, type Bot as BotT
} from '../lib/commands'

const ICONS: Record<string, LucideIcon> = {
  bot: Bot, biohazard: Biohazard, shield: Shield, thermometer: Thermometer, heart: Heart, pill: Pill, syringe: Syringe, flame: Flame,
  crosshair: Crosshair, trophy: Trophy, 'eye-off': EyeOff, swords: Swords, gamepad: Gamepad2, sparkles: Sparkles, dices: Dices, coins: Coins,
  'circle-help': CircleHelp, search: Search, smile: Smile, 'bell-off': BellOff, bell: Bell, gem: Gem, 'alarm-clock': AlarmClock, wand: Wand2,
  trash: Trash2, alert: TriangleAlert
}
export const BOT_FACES: Record<string, LucideIcon> = { bot: Bot, ghost: Ghost, cat: Cat, skull: Skull, rocket: Rocket, zap: Zap, star: Star, flower: Flower2 }
const VIBES: BotT['vibe'][] = ['hype', 'chill', 'savage', 'wholesome']

/** suggestions while the message starts with "/" */
export function SlashMenu({ text, onPick }: { text: string; onPick: (t: string) => void }) {
  const [custom, setCustom] = useState<CustomCmd[]>([])
  const open = /^\/[a-z0-9]*$/i.test(text)
  useEffect(() => {
    if (open) customCommands().then(setCustom, () => {})
  }, [open])
  const list: CmdDef[] = open ? suggest(text, custom) : []
  if (!list.length) return null
  return (
    <div className="slash-menu" role="listbox" aria-label="Commands">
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

/** a posted command result. Cards from others are checked against the server log. */
export function GameCardView({ g, from, mine }: { g: GameCard; from: string; mine?: boolean }) {
  const [ok, setOk] = useState<boolean | null>(mine ? true : null)
  useEffect(() => {
    if (!mine && !g.only) verifyCard(g, from).then(setOk, () => setOk(null))
  }, [g, from, mine])
  const I = ICONS[g.icon || ''] || Sparkles
  return (
    <div className={'gcard' + (g.only ? ' only' : '') + (ok === false ? ' fake' : '')}>
      <div className="gcard-top">
        <span className="gcard-ico"><I size={18} /></span>
        <b>{g.title}</b>
        {g.only ? <span className="gcard-tag">only you</span> : ok ? <span className="gcard-tag ok" title="Checked with ZeeT"><BadgeCheck size={13} /> real</span> : ok === false ? <span className="gcard-tag bad">not verified</span> : null}
      </div>
      <div className="gcard-text">{g.text}</div>
      {g.bot && <div className="gcard-bot"><Bot size={12} /> {g.bot}{g.byName && !g.only ? ' · for ' + g.byName : ''}</div>}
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
  const gang = cmds.filter((c) => !c.mine)
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title="Your ZeeT Bot" portal>
      <div className="bot-hero">
        <div className={'bot-face vibe-' + (bot?.vibe || 'hype')}><Face size={44} /></div>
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

      <label className="slbl">Look</label>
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
          Type <b>/</b> in any chat or room. Your bot runs games (/infect, /potato, /bounty, /duel), rolls dice, sets your status, and pings you with <b>/remind 10 drink water</b>. Every command it runs levels it up.
        </div>
      </div>

      <label className="slbl">Make a command</label>
      <div className="sub small" style={{ marginBottom: 6 }}>
        Use <code>{'{me}'}</code> <code>{'{target}'}</code> <code>{'{num:1-100}'}</code> <code>{'{pick:a|b|c}'}</code> <code>{'{coin}'}</code> <code>{'{count}'}</code>. Your gang can use them too.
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
      {gang.length > 0 && <label className="slbl">From your gang</label>}
      {gang.map((c) => (
        <div key={c.name + c.by} className="cmd-row">
          <b>/{c.name}</b> <span className="sub small">by {c.by}</span>
          <div className="sub small ellipsis">{c.template}</div>
        </div>
      ))}
    </Sheet>
  )
}
