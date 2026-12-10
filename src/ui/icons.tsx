// App icons: modern line icons (Lucide, ISC licence) in place of emoji wherever the emoji was
// just decoration. Real emoji people send (messages, reactions, stickers, pickers, avatars) stay emoji.
//   <Ico e="🔒" />            an icon picked by the emoji it replaces (falls back to the emoji)
//   <Ico i={Lock} />          an icon directly
//   iconize('🏦 Pool')        a string whose emoji become icons (for labels, toasts, titles)
import type { CSSProperties, ReactNode } from 'react'
import { Fragment, forwardRef } from 'react'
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
  Egg, Footprints, BookOpen, Mountain, Pickaxe, ChartPie,
  type LucideIcon, type LucideProps
} from 'lucide-react'

/** The ZeeT coin (aura): a gold coin with the crown and Z. Shown wherever aura is. */
export const ZeetCoin = forwardRef<SVGSVGElement, LucideProps>(function ZeetCoin({ size = 24, className, style, strokeWidth: _sw, absoluteStrokeWidth: _a, fill: _f, color: _c, ...rest }, ref) {
  return (
    <svg ref={ref} viewBox="0 0 24 24" width={size} height={size} className={(className || '').replace(/\bico-gold\b/, '') + ' ico-zc'} style={style} {...rest}>
      <circle cx="12" cy="12" r="11" fill="#b7791f" />
      <circle cx="12" cy="11.4" r="10.4" fill="#f5c542" />
      <circle cx="12" cy="11.4" r="8.2" fill="#7e22ce" stroke="#fde68a" strokeWidth="1" />
      <path d="M8.2 7.9 l1.3 1.4 1.2 -2 1.3 1.9 1.3 -1.9 1.2 2 1.3 -1.4 -.5 2.5 h-6.6 z" fill="#fde68a" />
      <path d="M8.6 11.6 h6.8 v1.5 l-4.3 3.3 h4.4 v1.6 h-7.1 v-1.5 l4.3 -3.3 h-4.1 z" fill="#fff" />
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
  '🌋': [Mountain, 'hot'], '🍄': [Gamepad2], '⭕': [Circle], '⛏': [Pickaxe], '🍩': [ChartPie]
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
