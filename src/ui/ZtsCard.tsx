// The extra parts of a ZeeTScript card: fields, footer, buttons, a pick menu and a little form.
// Taps go to the zt-bot server, which checks the button really was on this bot's card.
import { useState } from 'react'
import {
  Trophy, Brain, Dices, Flame, Star, Heart, Zap, Gift, Rocket, Crown, Coins, Wallet, HandCoins, Store, Briefcase, Cookie, Cat, Dog,
  PartyPopper, Hand, List, Hash, Gamepad2, Lightbulb, MessageCircle, StickyNote, Sparkles, Music, Camera, Sun, Moon, Cloud, Snowflake,
  Ghost, Skull, Smile, Laugh, Bot, Bell, Clock, Calendar, Map, Flag, Target, Sword, Shield, Wand2, Bug, Terminal, Code, Braces, Package,
  Waves, Candy, Pizza, IceCreamCone, Cake, Medal, Award, ThumbsUp, Eye, Search, Lock, Key, Mail, Send, Play, Pause, Megaphone, Book, Globe,
  Plane, Car, TreePine, Flower2, Leaf, Fish, Bird, Rabbit, Turtle, Apple, Coffee, Headphones, Tv, Film, Palette, Brush, Pencil, Puzzle,
  Diamond, Gem, Sparkle, Shirt, Footprints, Swords, Castle, type LucideIcon
} from 'lucide-react'
import type { GameCard } from '../lib/commands'
import { ztsPress, ztsPoster } from '../lib/zts/client'
import { toast } from '../lib/app'

/** names you can use in {icon:...} and "icon:" headers */
export const ZTS_ICONS: Record<string, LucideIcon> = {
  trophy: Trophy, brain: Brain, dices: Dices, dice: Dices, flame: Flame, fire: Flame, star: Star, heart: Heart, zap: Zap, gift: Gift, rocket: Rocket,
  crown: Crown, coins: Coins, wallet: Wallet, 'hand-coins': HandCoins, store: Store, briefcase: Briefcase, cookie: Cookie, cat: Cat, dog: Dog,
  'party-popper': PartyPopper, party: PartyPopper, hand: Hand, list: List, hash: Hash, gamepad: Gamepad2, lightbulb: Lightbulb, idea: Lightbulb,
  'message-circle': MessageCircle, chat: MessageCircle, 'sticky-note': StickyNote, note: StickyNote, sparkles: Sparkles, music: Music, camera: Camera,
  sun: Sun, moon: Moon, cloud: Cloud, snowflake: Snowflake, ghost: Ghost, skull: Skull, smile: Smile, laugh: Laugh, bot: Bot, bell: Bell, clock: Clock,
  calendar: Calendar, map: Map, flag: Flag, target: Target, sword: Sword, swords: Swords, shield: Shield, wand: Wand2, bug: Bug, terminal: Terminal,
  code: Code, braces: Braces, package: Package, waves: Waves, candy: Candy, pizza: Pizza, 'ice-cream': IceCreamCone, cake: Cake, medal: Medal,
  award: Award, 'thumbs-up': ThumbsUp, eye: Eye, search: Search, lock: Lock, key: Key, mail: Mail, send: Send, play: Play, pause: Pause,
  megaphone: Megaphone, book: Book, globe: Globe, plane: Plane, car: Car, tree: TreePine, flower: Flower2, leaf: Leaf, fish: Fish, bird: Bird,
  rabbit: Rabbit, turtle: Turtle, apple: Apple, coffee: Coffee, headphones: Headphones, tv: Tv, film: Film, palette: Palette, brush: Brush,
  pencil: Pencil, puzzle: Puzzle, diamond: Diamond, gem: Gem, sparkle: Sparkle, shirt: Shirt, footprints: Footprints, castle: Castle
}

export function ZtsCardParts({ g, roomId, live }: { g: GameCard; roomId?: string; live: boolean }) {
  const z = g.zts!
  const [busy, setBusy] = useState('')
  const [form, setForm] = useState(false)
  const [input, setInput] = useState('')
  const canTap = !!roomId && live && !!g.log
  const press = async (key: string, kind: 'button' | 'menu' | 'ask', file: string, extra: Record<string, string>) => {
    if (!roomId) return toast('Bot buttons work in rooms', '🤖')
    if (!g.log) return toast('This card is only a preview', '🤖')
    if (busy) return
    setBusy(key)
    try {
      await ztsPress(roomId, g, kind, file, extra, ztsPoster(roomId))
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      {z.f && (
        <div className="zts-fields">
          {z.f.map((f, i) => (
            <div key={i} className="zts-field">
              <span className="zts-fname">{f.name}</span>
              <span className="zts-fval">{f.value}</span>
            </div>
          ))}
        </div>
      )}
      {z.ft && <div className="zts-footer">{z.ft}</div>}
      {(z.b || z.m || z.a) && (
        <div className="zts-actions">
          {z.b?.map((b, i) => (
            <button key={i} className={'zts-btn ' + b.style} disabled={!canTap || !!busy} aria-busy={busy === 'b' + i} onClick={() => press('b' + i, 'button', b.file, { data: b.data })}>
              {b.label}
            </button>
          ))}
          {z.m && (
            <select className="zts-menu" aria-label={z.m.placeholder} disabled={!canTap || !!busy} value="" onChange={(e) => e.target.value && press('m', 'menu', z.m!.file, { picked: e.target.value })}>
              <option value="">{z.m.placeholder}</option>
              {z.m.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          )}
          {z.a && !form && (
            <button className="zts-btn purple" disabled={!canTap || !!busy} onClick={() => setForm(true)}>{z.a.label}</button>
          )}
        </div>
      )}
      {z.a && form && (
        <form className="zts-form" onSubmit={(e) => { e.preventDefault(); if (input.trim()) press('a', 'ask', z.a!.file, { input: input.trim() }).then(() => { setForm(false); setInput('') }) }}>
          <label className="small">{z.a.question}</label>
          <div className="row" style={{ gap: 6 }}>
            <input className="in" autoFocus maxLength={200} value={input} onChange={(e) => setInput(e.target.value)} aria-label={z.a.question} />
            <button className="zts-btn purple" disabled={!input.trim() || !!busy}>{z.a.label}</button>
            <button type="button" className="zts-btn gray" onClick={() => setForm(false)}>Cancel</button>
          </div>
        </form>
      )}
    </>
  )
}
