// App icons: modern line icons (Lucide, ISC licence) in place of emoji wherever the emoji was
// just decoration. Real emoji people send (messages, reactions, stickers, pickers, avatars) stay emoji.
//   <Ico e="🔒" />            an icon picked by the emoji it replaces (falls back to the emoji)
//   <Ico i={Lock} />          an icon directly
//   iconize('🏦 Pool')        a string whose emoji become icons (for labels, toasts, titles)
import type { CSSProperties, ReactNode } from 'react'
import { Fragment, forwardRef, useId } from 'react'
import {
  TriangleAlert, CircleCheck, Flame, Lock, ClipboardList, MessageCircle, Gamepad2, Crown, PartyPopper, VolumeX, Star, Shield,
  DoorOpen, Gift, Mic, Music, Medal, Hand, Users, BicepsFlexed, Camera, ChevronRight, Pin, Settings, Hourglass, Library, ChartBar,
  CircleHelp, Sparkles, Ticket, Bug, Trophy, ShoppingBag, Smile, Ban, Image, Zap, Plus, Trash2, Cake, AlarmClock, Send, LifeBuoy,
  Flag, Sofa, Gem, X, ScrollText, Dices, ExternalLink, Eye, Bell, OctagonX, EyeOff, Heart, Monitor, Phone, Download, Circle, Handshake,
  TrainFront, ArrowUp, Smartphone, House, Wrench, Play, Hash, Moon, Palette, Target, Laugh, Skull, CircleDot, Pizza, Globe, Headphones,
  Key, Pencil, Wind, Landmark, Brain, Coffee, Save, Popcorn, Volume2, AppWindow, RefreshCw, Bot, Signal, Video, Copyright, Joystick,
  Megaphone, User, Undo2, Upload, Calendar, Brush, Store, Pause, Rocket, Timer, ThumbsUp, MapPin, LockOpen, Radio, GraduationCap,
  Clover, IdCard, UserSearch, SlidersHorizontal, Scale, NotebookPen, Search, FileText, LockKeyhole, Square, BellOff, FlaskConical,
  Package, Radar, Tv, Rewind, FastForward, ChevronDown, Puzzle, Speech, Flashlight, Swords, Tag, Award, Minus, Mailbox, HeartCrack,
  Guitar, Scissors, TrendingUp, Mail, Repeat, Accessibility, Keyboard, Link, PhoneOff, Siren, Compass, Vote, Paperclip, ArrowDown,
  Dumbbell, Inbox, Wand2, Ghost, Map, Anchor, Leaf, Activity, Shapes, Layers, Orbit, Glasses, BadgeCheck, MessageSquareWarning,
  Egg, Footprints, BookOpen, Mountain, Pickaxe, ChartPie, Worm,
  type LucideIcon, type LucideProps
} from 'lucide-react'

/** The ZeeT coin (aura): a thick gold coin with a big glossy purple Z, same as the coin on the scratch cards. */
export const ZeetCoin = forwardRef<SVGSVGElement, LucideProps>(function ZeetCoin({ size = 24, className, style, strokeWidth: _sw, absoluteStrokeWidth: _a, fill: _f, color: _c, ...rest }, ref) {
  const id = 'zc' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg ref={ref} viewBox="0 0 24 24" width={size} height={size} className={(className || '').replace(/\bico-gold\b/, '') + ' ico-zc'} style={style} {...rest}>
      <defs>
        <linearGradient id={id + 'f'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3a3" /><stop offset=".45" stopColor="#facc15" /><stop offset="1" stopColor="#d97706" /></linearGradient>
        <linearGradient id={id + 'z'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f5d0fe" /><stop offset=".5" stopColor="#d946ef" /><stop offset="1" stopColor="#9333ea" /></linearGradient>
      </defs>
      <circle cx="12.4" cy="12.8" r="10.8" fill="#9a3412" />
      <circle cx="12" cy="12" r="10.8" fill="#b45309" />
      <circle cx="11.7" cy="11.6" r="10.2" fill={`url(#${id}f)`} />
      <circle cx="11.7" cy="11.6" r="7.9" fill="none" stroke="#b45309" strokeWidth="1.1" opacity=".8" />
      <g transform="translate(1.7 0) skewX(-8)"><path d="M6.6 6.4 h10.4 v2.6 l-6 6.6 h6.2 v2.8 H6.4 v-2.6 l6-6.6 H6.6 z" fill={`url(#${id}z)`} stroke="#3b0764" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M7.6 7.3 h8.2" stroke="#fff" strokeOpacity=".7" strokeWidth=".8" strokeLinecap="round" /></g>
    </svg>
  )
}) as unknown as LucideIcon

/** a butterfly in Lucide's line style (Lucide has none) */
export const ButterflyIco = forwardRef<SVGSVGElement, LucideProps>(function ButterflyIco({ size = 24, strokeWidth = 2, className, style, absoluteStrokeWidth: _a, ...rest }, ref) {
  return (
    <svg ref={ref} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} {...rest}>
      <path d="M12 7v13" />
      <path d="M10.5 4.5 12 7l1.5-2.5" />
      <path d="M12 9C9.5 5 4 3.5 3 6c-.9 2.3 1.5 5.4 5 6-3 .8-4.2 3.8-2.6 5.3 1.7 1.6 5.2-.4 6.6-4.3" />
      <path d="M12 9c2.5-4 8-5.5 9-3 .9 2.3-1.5 5.4-5 6 3 .8 4.2 3.8 2.6 5.3-1.7 1.6-5.2-.4-6.6-4.3" />
    </svg>
  )
}) as unknown as LucideIcon

type Def = [LucideIcon, string?] // icon, optional tint class

const MAP: Record<string, Def> = {
  '⚠': [TriangleAlert, 'warn'], '🪙': [ZeetCoin], '✅': [CircleCheck, 'good'], '🔥': [Flame, 'hot'], '🔒': [Lock], '📋': [ClipboardList],
  '💬': [MessageCircle], '🎮': [Gamepad2], '👑': [Crown, 'gold'], '🎉': [PartyPopper, 'party'], '🔇': [VolumeX], '⭐': [Star, 'gold'],
  '🛡': [Shield], '🚪': [DoorOpen], '🎁': [Gift, 'party'], '🎤': [Mic], '🎵': [Music], '🏅': [Medal, 'gold'], '✋': [Hand], '👥': [Users],
  '💪': [BicepsFlexed], '📷': [Camera], '👉': [ChevronRight], '📌': [Pin], '⚙': [Settings], '⏳': [Hourglass], '📚': [Library],
  '📊': [ChartBar], '🤔': [CircleHelp], '✨': [Sparkles, 'party'], '🎟': [Ticket], '🐞': [Bug], '🏆': [Trophy, 'gold'], '🛍': [ShoppingBag],
  '🙂': [Smile], '🚫': [Ban, 'bad'], '🖼': [Image], '❓': [CircleHelp], '⚡': [Zap, 'gold'], '🎙': [Mic], '👋': [Hand], '➕': [Plus],
  '🗑': [Trash2], '🎂': [Cake], '⏰': [AlarmClock], '📨': [Send], '🛟': [LifeBuoy], '🚩': [Flag, 'bad'], '🛋': [Sofa], '💎': [Gem, 'cool'],
  '✖': [X], '❌': [X, 'bad'], '❎': [X], '📜': [ScrollText], '🎰': [Dices, 'gold'], '🎲': [Dices], '↗': [ExternalLink], '👀': [Eye],
  '👁': [Eye], '🔔': [Bell], '👯': [Users], '⛔': [OctagonX, 'bad'], '🙈': [EyeOff], '🫣': [EyeOff], '❤': [Heart, 'love'], '💜': [Heart, 'love'],
  '🖥': [Monitor], '📞': [Phone], '⬇': [Download], '🟢': [Circle, 'dot-good'], '🔴': [Circle, 'dot-bad'], '🟡': [Circle, 'dot-warn'],
  '🔵': [Circle, 'dot-cool'], '⚫': [Circle, 'dot'], '🤝': [Handshake], '🚂': [TrainFront], '⬆': [ArrowUp], '📲': [Smartphone],
  '📱': [Smartphone], '🏠': [House], '🛠': [Wrench], '▶': [Play], '🔢': [Hash], '🌙': [Moon], '🎨': [Palette], '🎯': [Target], '😂': [Laugh],
  '💀': [Skull], '⏺': [CircleDot, 'bad'], '🍕': [Pizza], '🌐': [Globe], '🌍': [Globe], '🎧': [Headphones], '🔑': [Key], '✏': [Pencil],
  '📝': [NotebookPen], '💨': [Wind], '🏦': [Landmark], '🧠': [Brain], '☕': [Coffee], '🥇': [Medal, 'gold'], '🥈': [Medal, 'silver'],
  '🥉': [Medal, 'bronze'], '💾': [Save], '🍿': [Popcorn], '🔊': [Volume2], '🪟': [AppWindow], '🔄': [RefreshCw], '🔁': [Repeat], '🤖': [Bot],
  '📶': [Signal], '📹': [Video], '🎥': [Video], '©': [Copyright], '🕹': [Joystick], '📣': [Megaphone], '👤': [User], '↩': [Undo2],
  '📤': [Upload], '📅': [Calendar], '🗓': [Calendar], '🧹': [Brush], '🏪': [Store], '⏸': [Pause], '🚀': [Rocket], '⏱': [Timer],
  '👍': [ThumbsUp], '📍': [MapPin], '🔓': [LockOpen], '📻': [Radio], '🏋': [Dumbbell], '🎓': [GraduationCap], '🍀': [Clover, 'good'],
  '🪪': [IdCard], '🕵': [UserSearch], '🎛': [SlidersHorizontal], '⚖': [Scale], '🙋': [Hand], '🔎': [Search], '🔍': [Search], '📄': [FileText],
  '🔐': [LockKeyhole], '🔳': [Square], '🔲': [Square], '⏹': [Square], '🔕': [BellOff], '🧪': [FlaskConical], '📦': [Package], '📡': [Radar],
  '📺': [Tv], '⏪': [Rewind], '⏩': [FastForward], '🔻': [ChevronDown], '🧩': [Puzzle], '🗣': [Speech], '🔦': [Flashlight], '⚔': [Swords],
  '🏷': [Tag], '🎖': [Award, 'gold'], '🆕': [Sparkles], '➖': [Minus], '📬': [Mailbox], '💔': [HeartCrack], '🎸': [Guitar], '✂': [Scissors],
  '📈': [TrendingUp], '💌': [Mail], '📧': [Mail], '♿': [Accessibility], '⌨': [Keyboard], '📸': [Camera], '🔗': [Link], '📵': [PhoneOff],
  '🚨': [Siren, 'bad'], '🧭': [Compass], '🗳': [Vote], '📎': [Paperclip], '📥': [Inbox], '🪄': [Wand2], '👻': [Ghost], '🗺': [Map],
  '🃏': [Layers, 'party'], '🎆': [PartyPopper, 'party'], '⚓': [Anchor], '🌿': [Leaf], '🌱': [Leaf, 'good'], '💓': [Activity], '🧱': [Shapes], '🗂': [Layers], '🌌': [Orbit], '🥽': [Glasses],
  '✔': [BadgeCheck, 'good'], '📢': [MessageSquareWarning], '🆙': [ArrowUp], '🙌': [PartyPopper], '🥳': [PartyPopper, 'party'],
  '💯': [BadgeCheck, 'good'], '🌟': [Star, 'gold'], '💫': [Sparkles], '🎡': [RefreshCw], '🏫': [GraduationCap], '🛒': [ShoppingBag],
  '🐣': [Egg], '🏃': [Footprints], '🦾': [BicepsFlexed], '📖': [BookOpen], '🥰': [Heart, 'love'], '💝': [Gift, 'love'], '☄': [Flame, 'hot'],
  '🌋': [Mountain, 'hot'], '🍄': [Gamepad2], '⭕': [Circle], '⛏': [Pickaxe], '🍩': [ChartPie], '🐛': [Worm, 'good'], '🦋': [ButterflyIco, 'love']
}

const strip = (e: string) => e.replace(/[️‍]/g, '').replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '')
export const iconFor = (e: string): Def | undefined => MAP[strip(e)] || MAP[[...strip(e)][0]]

export function Ico({ e, i, size, className, style, title }: { e?: string; i?: LucideIcon; size?: number | string; className?: string; style?: CSSProperties; title?: string }) {
  const d: Def | undefined = i ? [i] : e ? iconFor(e) : undefined
  if (!d) return <span className={'ico-emoji' + (className ? ' ' + className : '')} style={style}>{e}</span>
  const [Icon, tint] = d
  const dot = tint?.startsWith('dot')
  return (
    <Icon
      className={'ico' + (tint ? ' ico-' + tint : '') + (className ? ' ' + className : '')}
      size={size ?? '1.1em'}
      strokeWidth={2.1}
      fill={dot ? 'currentColor' : 'none'}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      style={style}
    />
  )
}

const EMOJI_RE = /\p{Extended_Pictographic}(?:️|[\u{1F3FB}-\u{1F3FF}])?(?:‍\p{Extended_Pictographic}️?)*/gu

/** Turn the emoji in a label into icons. Emoji without an icon stay as they are. */
export function iconize(text: ReactNode): ReactNode {
  if (typeof text !== 'string' || !EMOJI_RE.test(text)) return text
  EMOJI_RE.lastIndex = 0
  const out: ReactNode[] = []
  let last = 0
  let k = 0
  for (const m of text.matchAll(EMOJI_RE)) {
    const at = m.index!
    if (at > last) out.push(text.slice(last, at))
    out.push(iconFor(m[0]) ? <Ico key={k++} e={m[0]} /> : m[0])
    last = at + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return <Fragment>{out}</Fragment>
}
