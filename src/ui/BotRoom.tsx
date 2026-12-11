// The Bot Room: your bot's own little 3D place. Locked door -> key after day one -> buy with aura -> the room,
// where the bot chills, does stuff, says things it remembers about you, and you can redecorate.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AppWindow, Armchair, ArrowLeft, BedDouble, Brain, Check, Circle, Clock, Coffee, Computer, DoorClosed, Disc3, Fish, Footprints, Guitar, Image, Joystick, KeyRound, Lamp, LampFloor, Laptop, LibraryBig, Lightbulb, Lock, MessageCircle, Monitor, Paintbrush, PcCase, Plus, Refrigerator, RotateCw, Sofa, Speaker, Sprout, Square, Table, Trash2, Tv, Undo2, X, Zap, type LucideIcon } from 'lucide-react'
import { app, toast } from '../lib/app'
import { myBot, type Bot } from '../lib/commands'
import { musing, type BrainRow } from '../lib/brain/brain'
import { roomStatus, saveLayout, loadBrain, myFacts, roomShop, buyRoomItem, type RoomItem, type RoomLayout, type RoomStatus, type ShopItem, type Who } from '../lib/brain/client'
import { goShop, useCountdown } from './BotKey'
import { Ico } from './icons'
import { busyClick } from './kit'
import { helperSay } from './Helper'
import { BrainPanel } from './BrainChat'
import { CATALOG, DEFAULT_LAYOUT, snapWall, type Group } from './botroom/scene'
import type { Say } from './botroom/BotRoomView'

const View = lazy(() => import('./botroom/BotRoomView'))
const ACT_LINES: Record<string, string[]> = {
  tv: ['Watching TV. This show is wild.', 'Couch time. Don’t judge.', 'One more episode…'],
  computer: ['Coding something cool rn.', 'Checking the GOATs list…', 'Typing at 900 words a minute.'],
  window: ['Nice view tonight.', 'Wonder what’s out there…', 'Looking at the moon.'],
  plant: ['Watering my plant. Grow, buddy.', 'Plant check: still alive. W.'],
  read: ['Reading. Big brain moves.', 'This book is goated.'],
  nap: ['Zzz…', 'Power nap. Recharging.'],
  dance: ['Vibing to the music.', 'Can’t stop won’t stop.'],
  coffee: ['Morning coffee. Loading…', 'Coffee first, then vibes.', 'Can’t talk. Coffee.'],
  snack: ['Snack run. Don’t tell anyone.', 'Fridge check… W snacks.'],
  game: ['Gaming. Don’t talk to me rn.', 'One more round.', 'New high score incoming.'],
  music: ['This track slaps.', 'Spinning records like a pro.'],
  guitar: ['Learning a new song.', 'Lowkey a rockstar.'],
  fish: ['Hi fishies.', 'The fish are vibing too.'],
  run: ['Cardio era.', 'Gotta keep these servos fresh.'],
  sit: ['Just chilling.', 'Sitting here, being iconic.'],
  sleep: ['Zzz…', 'Goodnight… zzz', 'Sleepy bot hours.'],
  yawn: ['*yawn* It’s getting late.', 'So sleepy…', 'Bedtime soon.'],
  nocoffee: ['I could really use a coffee maker…', 'Morning without coffee? Rough. (Coffee maker’s in the shop 👀)'],
  go: ['On it!', 'Bet, going.', 'Say less.'],
  lights_on: ['Lights on. Cozy mode.', 'Let there be light.'],
  lights_off: ['Lights out.', 'Click. Dark mode IRL.'],
  feed: ['Snack time, fishies!', 'Fish food incoming.'],
  tv_on: ['Remote secured. TV on.', 'Click. What’s on?'],
  music_on: ['Dropping the needle…', 'Record’s spinning.'],
  stretch: ['*stretches* Ahh.', 'Stretch break.'],
}
const ALWAYS = new Set(['sleep', 'yawn', 'nocoffee', 'go', 'coffee'])
/** a little icon for each thing in the shop */
const ICON: Record<string, LucideIcon> = {
  door: DoorClosed, window: AppWindow, desk: Monitor, chair: Armchair, couch: Sofa, coffee_table: Table, tv: Tv, rug: Square, plant: Sprout, lamp: LampFloor,
  poster: Image, poster_space: Image, poster_game: Image, poster_music: Image, wall_clock: Clock, neon_sign: Zap, string_lights: Lightbulb,
  cactus: Sprout, rug_round: Circle, lava_lamp: Lamp, arc_lamp: LampFloor, stool: Circle, armchair: Armchair, beanbag: Sofa, bed: BedDouble,
  side_table: Table, round_table: Table, bookshelf: LibraryBig, laptop_desk: Laptop, retro_pc: Computer, gaming_rig: PcCase, speaker: Speaker,
  record_player: Disc3, coffee_maker: Coffee, mini_fridge: Refrigerator, guitar: Guitar, fish_tank: Fish, arcade: Joystick, treadmill: Footprints,
}
/** dark item colors would vanish on the dark tiles */
const tint = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 90 ? '#c9b8ff' : hex }
const GROUPS: Group[] = ['Basics', 'Walls', 'Decor', 'Seats', 'Tables', 'Tech', 'Fun']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items?.length ? l.items : DEFAULT_LAYOUT.items })

/** always mounted: listens for "open the Bot Room", and tells you once when your key shows up */
export function BotRoomHost() {
  const [open, setOpen] = useState<null | Who>(null)
  const me = app.use((s) => s.me)
  useEffect(() => {
    const o = (e: Event) => setOpen(((e as CustomEvent).detail?.who as Who) || 'mine')
    const c = () => setOpen(null)
    window.addEventListener('zeet:bot-room', o)
    window.addEventListener('zeet:bot-room-close', c)
    return () => { window.removeEventListener('zeet:bot-room', o); window.removeEventListener('zeet:bot-room-close', c) }
  }, [])
  useEffect(() => {
    if (!me) return
    const k = 'zeet:bot-key-told:' + me.id
    if (localStorage.getItem(k)) return
    const t = setTimeout(() => roomStatus().then((r) => {
      if (!r.key || r.owned) return
      localStorage.setItem(k, '1')
      helperSay({ title: 'Your key is in the shop!', text: 'You’ve been here a whole day, so your Bot Room key is in the Swag shop now. Buy it to open the door and wake up your very own bot.', actions: [{ label: 'Go to the Swag shop', primary: true, run: goShop }, { label: 'Later' }] })
    }, () => {}), 6000)
    return () => clearTimeout(t)
  }, [me?.id])
  if (!open) return null
  return createPortal(<BotRoom key={open} who={open} onClose={() => setOpen(null)} />, document.body)
}

// ZeeT Bot's room: the app's bot, open to everyone, no key, and nobody can redecorate it
const ZEET_ROOM: RoomStatus = {
  price: 0, key_at: '', key: true, owned: true, bought_at: null, points: 0,
  layout: { ...DEFAULT_LAYOUT, wall: '#2a2350', accent: '#8b5cf6', items: [
    ...DEFAULT_LAYOUT.items,
    { id: 'shelf', type: 'bookshelf', x: 5.4, z: -3.6, rot: 1, color: '#4a3420' },
    { id: 'speaker', type: 'speaker', x: 5.4, z: -5.3, rot: 1, color: '#18141f' },
    { id: 'poster', type: 'poster', x: 0.4, z: -6, rot: 0, color: '#ec4899' },
    { id: 'bag', type: 'beanbag', x: -4.3, z: 4.2, rot: 0, color: '#ec4899' },
    { id: 'coffee_maker', type: 'coffee_maker', x: -5.4, z: 2.4, rot: 3, color: '#6b4a2f' },
    { id: 'fish', type: 'fish_tank', x: -1.6, z: 5.4, rot: 2, color: '#2a2234' },
    { id: 'arcade', type: 'arcade', x: 1.6, z: 5.4, rot: 2, color: '#8b5cf6' },
    { id: 'clock', type: 'wall_clock', x: -2.4, z: -6, rot: 0, color: '#f3f0ff' },
    { id: 'lights', type: 'string_lights', x: 6, z: -0.5, rot: 1, color: '#ffd36e' },
    { id: 'guitar', type: 'guitar', x: 1.6, z: -5.5, rot: 0, color: '#d9542b' },
    { id: 'records', type: 'record_player', x: -3.3, z: 5.5, rot: 2, color: '#6b4a2f' },
  ] },
}

function BotRoom({ who, onClose }: { who: Who; onClose: () => void }) {
  const [st, setSt] = useState<RoomStatus | null>(who === 'zeet' ? ZEET_ROOM : null)
  const [err, setErr] = useState('')
  const load = () => roomStatus().then(setSt, (e) => setErr((e as Error).message))
  useEffect(() => { if (who === 'mine') load() }, [who])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="botroom" role="dialog" aria-label="Bot Room">
      {!st ? (
        <div className="botroom-gate"><div className="sub">{err || 'Cooking…'}</div><button className="btn ghost" onClick={onClose}>Close</button></div>
      ) : st.owned ? <RoomInside key={who} who={who} st={st} onClose={onClose} /> : <Gate st={st} onClose={onClose} />}
    </div>
  )
}

function Gate({ st, onClose }: { st: RoomStatus; onClose: () => void }) {
  const cd = useCountdown(st.key_at)
  const ready = st.key || cd.done
  return (
    <div className="botroom-gate">
      <button className="iconbtn botroom-x" aria-label="Close" onClick={onClose}><Ico i={X} /></button>
      <div className={'botroom-door' + (ready ? ' has-key' : '')}><Ico i={DoorClosed} size={56} /></div>
      <h2>Your bot’s room is locked</h2>
      <p className="sub">Your very own bot is asleep behind this door. Unlock it to wake your bot up: name it, write its commands, let it run your rooms, and chat with it. It remembers stuff about you and keeps your notes.</p>
      <div className="card botroom-key">
        {ready ? (
          <>
            <b><Ico i={KeyRound} /> Your key is in the Swag shop</b>
            <div className="sub small">It costs {st.price.toLocaleString()} aura. Grab your Daily W and do side quests to stack it up.</div>
            <button className="btn" onClick={goShop}>Go to the Swag shop</button>
          </>
        ) : (
          <>
            <b><Ico i={KeyRound} /> Key shows up in {cd.text}</b>
            <div className="sub small">After your first full day on ZeeT, the key goes on sale in the Swag shop.</div>
          </>
        )}
      </div>
      <button className="btn ghost" onClick={() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { who: 'zeet' } }))}>Visit ZeeT Bot’s room</button>
    </div>
  )
}

function RoomInside({ who, st, onClose }: { who: Who; st: RoomStatus; onClose: () => void }) {
  const zeet = who === 'zeet'
  const me = app.use((s) => s.me)
  const [bot, setBot] = useState<Bot | null>(null)
  const [saved, setSaved] = useState<Required<RoomLayout>>(() => full(st.layout))
  const [layout, setLayout] = useState<Required<RoomLayout>>(saved)
  const [decor, setDecor] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [chat, setChat] = useState<null | 'chat' | 'memory'>(null)
  const memory = useRef<BrainRow[]>([])
  const bubble = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!zeet) myBot().then(setBot, () => {}); loadBrain(who).then((r) => (memory.current = r), () => {}) }, [])

  const talk = useCallback((t: string) => setSay(t), [])
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(''), 5500); return () => clearTimeout(t) }, [say])
  const muse = useCallback(() => {
    if (!me) return
    talk(musing({ who, bot: { name: zeet ? 'ZeeT Bot' : bot?.name || 'Bot', vibe: zeet ? 'hype' : bot?.vibe || 'hype' }, me: { name: me.display_name, nick: memory.current.find((r) => r.k === 'nickname')?.v }, facts: myFacts(), memory: memory.current }))
  }, [me, bot, talk])
  // every so often it says something it knows about you
  useEffect(() => { const first = setTimeout(muse, 2500); const t = setInterval(muse, 22000); return () => { clearTimeout(first); clearInterval(t) } }, [muse])
  const onAct = useCallback((a: Say) => { if (ACT_LINES[a] && (ALWAYS.has(a) || Math.random() < 0.6)) talk(pick(ACT_LINES[a])) }, [talk])

  const [shop, setShop] = useState<ShopItem[] | null>(null)
  const [tab, setTab] = useState<Group>('Basics')
  const [buying, setBuying] = useState<ShopItem | null>(null)
  const points = app.use((s) => s.me?.points ?? 0)
  useEffect(() => { if (decor && !zeet && !shop) roomShop().then(setShop, (e) => toast((e as Error).message, '⚠️')) }, [decor])
  const owns = (type: string) => !!shop?.find((x) => x.type === type)?.owned
  const item = layout.items.find((i) => i.id === sel) || null
  const patch = (id: string, p: Partial<RoomItem>) => setLayout((l) => ({ ...l, items: l.items.map((i) => (i.id === id ? snapWall({ ...i, ...p }) : i)) }))
  const add = (type: string) => {
    if (layout.items.length >= 40) return toast('40 things max', '⚠️')
    const s = shop?.find((x) => x.type === type)
    if (s && !s.owned) return setBuying(s)
    add2(type)
  }
  const dirty = useMemo(() => JSON.stringify(layout) !== JSON.stringify(saved), [layout, saved])
  const buy = async (s: ShopItem) => {
    try {
      await buyRoomItem(s.type)
      setShop((l) => l && l.map((x) => (x.type === s.type ? { ...x, owned: true } : x)))
      setBuying(null); toast('Copped it! ' + s.name + ' is yours', '🛍️')
      add2(s.type)
    } catch (e) { toast((e as Error).message, '⚠️') }
  }
  const add2 = (type: string) => {
    const c = CATALOG.find((x) => x.type === type)!
    const it = snapWall({ id: type + '-' + Math.random().toString(36).slice(2, 7), type, x: 0, z: c.wall ? -6 : 0, rot: 0, color: c.color })
    setLayout((l) => ({ ...l, items: [...l.items, it] })); setSel(it.id)
  }
  const save = async () => {
    try { await saveLayout(layout); setSaved(layout); setDecor(false); setSel(null); toast('Bet, saved.', '🎨') } catch (e) { toast((e as Error).message, '⚠️') }
  }
  const botColor = zeet ? '#8b5cf6' : me?.color || '#b026ff'
  const name = zeet ? 'ZeeT Bot' : bot && !bot.locked && bot.name && bot.name !== 'ZeeT Bot' ? bot.name : 'Your bot'

  return (
    <div className="botroom-inside">
      <div className="botroom-top">
        <button className="iconbtn" aria-label="Leave the Bot Room" onClick={() => { if (dirty && !confirm('Leave without saving your changes?')) return; onClose() }}><Ico i={ArrowLeft} /></button>
        <div className="grow botroom-title"><b>{/'s Bot$/.test(name) ? name.replace(/'s Bot$/, '’s Bot Room') : name + '’s room'}</b><div className="sub small">{decor ? 'Tap a thing, then drag it. Drag the floor to look around.' : (zeet ? 'Drag to look around. Tap ZeeT Bot to say hi.' : 'Drag to look around. Tap your bot to say hi.')}</div></div>
        {!decor && <button className="btn small" aria-label="Chat" onClick={() => setChat('chat')}><Ico i={MessageCircle} /><span className="lbl"> Chat</span></button>}
        {!decor && <button className="btn ghost small" onClick={() => setChat('memory')} aria-label="Bot memory"><Ico i={Brain} /></button>}
        {!zeet && <button className={'btn small' + (decor ? '' : ' ghost')} aria-label={decor ? 'Cancel decorating' : 'Decorate'} onClick={() => { if (decor && dirty) setLayout(saved); setDecor(!decor); setSel(null) }}><Ico i={decor ? X : Paintbrush} /><span className="lbl"> {decor ? 'Cancel' : 'Decorate'}</span></button>}
      </div>

      <div className="botroom-stage">
        <Suspense fallback={<div className="botroom-gate"><div className="sub">Building the room…</div></div>}>
          <View layout={layout} botColor={botColor} decorating={decor} selected={sel} onSelect={setSel}
            onMove={(id, x, z) => patch(id, { x, z })} onBotTap={() => { if (!decor) { muse() } }} onAct={onAct} bubble={bubble} talking={!!say} />
        </Suspense>
        <div ref={bubble} className={'botroom-bubble' + (say ? ' on' : '')} aria-live="polite">{say}</div>
      </div>

      {decor && (
        <div className="botroom-panel">
          {item ? (
            <>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <b className="grow">{CATALOG.find((c) => c.type === item.type)?.name}</b>
                <button className="btn small ghost" aria-label="Turn it" disabled={!!CATALOG.find((c) => c.type === item.type)?.wall} onClick={() => patch(item.id, { rot: (item.rot + 1) % 4 })}><Ico i={RotateCw} /> Turn</button>
                <label className="btn small ghost botroom-color">Color<input type="color" value={item.color} aria-label="Color" onChange={(e) => patch(item.id, { color: e.target.value })} /></label>
                <button className="btn small ghost danger" aria-label="Remove it" onClick={() => { setLayout((l) => ({ ...l, items: l.items.filter((i) => i.id !== item.id) })); setSel(null) }}><Ico i={Trash2} /></button>
                <button className="iconbtn" aria-label="Done with this" onClick={() => setSel(null)}><Ico i={Check} /></button>
              </div>
              <div className="row" style={{ gap: 6, marginTop: 8 }}>
                {(['←', '→', '↑', '↓'] as const).map((d) => (
                  <button key={d} className="chip" aria-label={'Move ' + { '←': 'left', '→': 'right', '↑': 'back', '↓': 'forward' }[d]} onClick={() => patch(item.id, { x: item.x + (d === '←' ? -0.5 : d === '→' ? 0.5 : 0), z: item.z + (d === '↑' ? -0.5 : d === '↓' ? 0.5 : 0) })}>{d}</button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="row wrap" style={{ gap: 10 }}>
                {([['wall', 'Walls'], ['floor', 'Floor'], ['accent', 'Lights']] as const).map(([k, label]) => (
                  <label key={k} className="botroom-swatch">{label}<input type="color" value={layout[k]} aria-label={label + ' color'} onChange={(e) => setLayout((l) => ({ ...l, [k]: e.target.value }))} /></label>
                ))}
              </div>
              <div className="row" style={{ alignItems: 'center', marginTop: 10 }}>
                <label className="slbl grow" style={{ margin: 0 }}>Room shop</label>
                <span className="botroom-aura"><Ico e="🪙" /> {points.toLocaleString()}</span>
              </div>
              <div className="botroom-tabs" role="tablist">
                {GROUPS.map((g) => <button key={g} role="tab" aria-selected={tab === g} className={'chip small' + (tab === g ? ' on' : '')} onClick={() => setTab(g)}>{g}</button>)}
              </div>
              <div className="botroom-shop">
                {CATALOG.filter((c) => c.group === tab).map((c) => {
                  const s = shop?.find((x) => x.type === c.type)
                  const own = !shop || owns(c.type)
                  return (
                    <button key={c.type} className={'botroom-tile' + (own ? ' owned' : '')} onClick={() => add(c.type)} aria-label={(own ? 'Add ' : 'Buy ') + c.name}>
                      <span className="botroom-tile-ico" style={{ color: tint(c.color) }}><Ico i={ICON[c.type] || Square} size={22} /></span>
                      <span className="botroom-tile-name">{c.name}</span>
                      <span className="botroom-tile-price">{own ? <><Ico i={Plus} /> Add</> : <><Ico e="🪙" /> {(s?.price ?? 0).toLocaleString()}</>}</span>
                    </button>
                  )
                })}
              </div>
              {buying && (
                <div className="card botroom-buy" role="dialog" aria-label={'Buy ' + buying.name}>
                  <span className="botroom-tile-ico"><Ico i={ICON[buying.type] || Lock} size={26} /></span>
                  <div className="grow"><b>{buying.name}</b><div className="sub small">{points >= buying.price ? 'Buy it once, place it as many times as you want.' : `You need ${(buying.price - points).toLocaleString()} more aura`}</div></div>
                  <button className="btn ghost small" onClick={() => setBuying(null)}>Nah</button>
                  <button className="btn small" disabled={points < buying.price} onClick={busyClick(() => buy(buying))}><Ico e="🪙" /> {buying.price.toLocaleString()}</button>
                </div>
              )}
            </>
          )}
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn ghost small" onClick={() => { setLayout(full({})); setSel(null) }}><Ico i={Undo2} /> Start over</button>
            <div className="grow" />
            <button className="btn" disabled={!dirty} onClick={busyClick(save)}>Save room</button>
          </div>
        </div>
      )}

      {chat && (
        <div className="botroom-chat">
          <div className="row" style={{ alignItems: 'center' }}><b className="grow">{name}</b><button className="iconbtn" aria-label="Close chat" onClick={() => { setChat(null); loadBrain(who).then((r) => (memory.current = r), () => {}) }}><Ico i={X} /></button></div>
          <BrainPanel who={who} tab={chat} onTab={setChat} compact />
        </div>
      )}
    </div>
  )
}

