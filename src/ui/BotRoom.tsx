// The Bot Room: your bot's own little 3D place. Locked door -> key after day one -> buy with aura -> the room,
// where the bot chills, does stuff, says things it remembers about you, and you can redecorate.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AppWindow, Armchair, ArrowLeft, BedDouble, Brain, Check, ChevronDown, ChevronUp, Circle, Clock, Coffee, Computer, DoorClosed, DoorOpen, Disc3, Fish, Footprints, Gamepad2, Guitar, Home, Image, Joystick, KeyRound, Lamp, LampFloor, Laptop, LibraryBig, Lightbulb, Lock, MapPin, MessageCircle, MessagesSquare, Monitor, Paintbrush, PcCase, Plus, Power, Refrigerator, RotateCw, Send, Sofa, Speaker, Sprout, Square, Table, Trash2, Tv, Undo2, Volume2, VolumeX, X, Zap, type LucideIcon } from 'lucide-react'
import { app, toast } from '../lib/app'
import { sb, privateChannel } from '../lib/supabase'
import { useBack } from '../lib/back'
import { askLocation, forgetLocation, getWeather, hasLocation, type Weather } from '../lib/weather'
import { CHANNELS, GAMES, onAir } from './botroom/screens'
import { myBot, type Bot } from '../lib/commands'
import { musing, type BrainRow } from '../lib/brain/brain'
import { roomStatus, saveLayout, loadBrain, myFacts, roomShop, buyRoomItem, visitRoom, gangRooms, inviteToRoom, roomMsgs, roomSay, openBotRoom, type GangRoom, type RoomItem, type RoomLayout, type RoomMsg, type ShopItem } from '../lib/brain/client'
import { goShop, useCountdown } from './BotKey'
import { Ico } from './icons'
import { busyClick } from './kit'
import { helperSay } from './Helper'
import { BrainPanel } from './BrainChat'
import { CATALOG, DEFAULT_LAYOUT, snapWall, type Group } from './botroom/scene'
import type { Guest, Say, TvMode } from './botroom/BotRoomView'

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
  console: ['Game time.', 'Controller in hand. Locked in.'],
  console_on: ['One more round, then bed. Maybe.', 'Booting up the ZeeT Station.', 'Watch me cook in this game.'],
}
const ALWAYS = new Set(['sleep', 'yawn', 'nocoffee', 'go', 'coffee', 'console_on'])
/** a little icon for each thing in the shop */
const ICON: Record<string, LucideIcon> = {
  door: DoorClosed, window: AppWindow, desk: Monitor, chair: Armchair, couch: Sofa, coffee_table: Table, tv: Tv, rug: Square, plant: Sprout, lamp: LampFloor,
  poster: Image, poster_space: Image, poster_game: Image, poster_music: Image, wall_clock: Clock, neon_sign: Zap, string_lights: Lightbulb,
  cactus: Sprout, rug_round: Circle, lava_lamp: Lamp, arc_lamp: LampFloor, stool: Circle, armchair: Armchair, beanbag: Sofa, bed: BedDouble,
  side_table: Table, round_table: Table, bookshelf: LibraryBig, laptop_desk: Laptop, retro_pc: Computer, gaming_rig: PcCase, speaker: Speaker,
  record_player: Disc3, game_console: Gamepad2, coffee_maker: Coffee, mini_fridge: Refrigerator, guitar: Guitar, fish_tank: Fish, arcade: Joystick, treadmill: Footprints,
}
/** dark item colors would vanish on the dark tiles */
const tint = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 90 ? '#c9b8ff' : hex }
const GROUPS: Group[] = ['Basics', 'Walls', 'Decor', 'Seats', 'Tables', 'Tech', 'Fun']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items?.length ? l.items : DEFAULT_LAYOUT.items })
/** v0.27: the free game console lands on your coffee table once (remove it and it stays gone) */
function withConsole(l: Required<RoomLayout>, owner: string): Required<RoomLayout> {
  const k = 'zeet:console-added:' + owner
  if (localStorage.getItem(k) || l.items.some((i) => i.type === 'game_console')) return l
  localStorage.setItem(k, '1')
  const t = l.items.find((i) => i.type === 'coffee_table')
  if (!t) return l
  return { ...l, items: [...l.items, { id: 'console', type: 'game_console', x: t.x, z: t.z + 0.25, rot: t.rot, color: '#f3f0ff' }] }
}
/** whose room this is */
type Owner = { id: string; name: string; color: string; bot: string; vibe: string; bought_at: string | null; layout: RoomLayout; mine: boolean }

export default function BotRoom({ visit, onClose }: { visit: string; onClose: () => void }) {
  const me = app.use((s) => s.me)
  const [owner, setOwner] = useState<Owner | null>(null)
  const [gate, setGate] = useState<Parameters<typeof Gate>[0]['st'] | null>(null)
  const [err, setErr] = useState('')
  useBack(true, onClose)
  useEffect(() => {
    if (!me) return
    if (visit) visitRoom(visit).then((v) => setOwner({ id: v.id, name: v.name, color: v.color, bot: v.bot.name, vibe: v.bot.vibe, bought_at: v.bought_at, layout: v.layout, mine: false }), (e) => setErr((e as Error).message))
    else roomStatus().then(async (r) => {
      if (!r.owned) return setGate(r)
      const b = await myBot().catch(() => null)
      setOwner({ id: me.id, name: me.display_name, color: me.color || '#b026ff', bot: b && !b.locked && b.name && b.name !== 'ZeeT Bot' ? b.name : 'Your bot', vibe: b?.vibe || 'hype', bought_at: r.bought_at, layout: r.layout, mine: true })
    }, (e) => setErr((e as Error).message))
  }, [visit, me?.id])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="botroom" role="dialog" aria-label="Bot Room">
      {owner ? <RoomInside key={owner.id} owner={owner} onClose={onClose} />
        : gate ? <Gate st={gate} onClose={onClose} />
        : <div className="botroom-gate"><div className="sub">{err || 'Cooking…'}</div><button className="btn ghost" onClick={onClose}>Close</button></div>}
    </div>
  )
}

function Gate({ st, onClose }: { st: { key_at: string; key: boolean; price: number }; onClose: () => void }) {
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
      <GangDoors mine={false} />
    </div>
  )
}

function RoomInside({ owner, onClose }: { owner: Owner; onClose: () => void }) {
  const mine = owner.mine
  const me = app.use((s) => s.me)
  const friends = app.use((s) => s.friends)
  const [saved, setSaved] = useState<Required<RoomLayout>>(() => (mine ? withConsole(full(owner.layout), owner.id) : full(owner.layout)))
  const [layout, setLayout] = useState<Required<RoomLayout>>(saved)
  const [decor, setDecor] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [chat, setChat] = useState<null | 'chat' | 'memory'>(null)
  const [panel, setPanel] = useState<null | 'tv' | 'gang' | 'door'>(null)
  const memory = useRef<BrainRow[]>([])
  const bubble = useRef<HTMLDivElement>(null)
  useEffect(() => { if (mine) loadBrain('mine').then((r) => (memory.current = r), () => {}) }, [])
  // plants grow a little every day, fully grown after about 10 days
  const grow = owner.bought_at ? Math.min(1, (Date.now() - Date.parse(owner.bought_at)) / (10 * 864e5)) : 1

  const talk = useCallback((t: string) => setSay(t), [])
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(''), 5500); return () => clearTimeout(t) }, [say])
  const muse = useCallback(() => {
    if (!me) return
    if (!mine) return talk(pick([`Hey ${me.display_name}! Welcome to ${owner.name}’s room.`, 'Make yourself at home.', 'You like the setup? Lowkey fire, right?', `${owner.name} decorated all of this.`]))
    talk(musing({ who: 'mine', bot: { name: owner.bot, vibe: owner.vibe as Bot['vibe'] }, me: { name: me.display_name, nick: memory.current.find((r) => r.k === 'nickname')?.v }, facts: myFacts(), memory: memory.current }))
  }, [me, talk])
  // every so often it says something it knows about you
  useEffect(() => { const first = setTimeout(muse, 2500); const t = setInterval(muse, 26000); return () => { clearTimeout(first); clearInterval(t) } }, [muse])
  const onAct = useCallback((a: Say) => { if (ACT_LINES[a] && (ALWAYS.has(a) || Math.random() < 0.6)) talk(pick(ACT_LINES[a])) }, [talk])

  // ---------- the TV
  const [channel, setChannel] = useState(() => Math.min(CHANNELS.length - 1, Math.max(0, Number(localStorage.getItem('zeet:tv-ch') || 0))))
  const [power, setPower] = useState(false)
  const [muted, setMuted] = useState(true)
  const [tvMode, setTvMode] = useState<TvMode>('off')
  const [weather, setWeather] = useState<Weather | null>(null)
  const [located, setLocated] = useState(hasLocation())
  useEffect(() => { getWeather().then(setWeather); const t = setInterval(() => getWeather().then(setWeather), 30 * 60e3); return () => clearInterval(t) }, [located])
  useEffect(() => localStorage.setItem('zeet:tv-ch', String(channel)), [channel])
  const tvEl = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const tv = useMemo(() => ({ channel, power, weather }), [channel, power, weather])
  // tune the video to what's "on air" for this channel right now
  const tune = useCallback(() => {
    const v = video.current
    const air = tvMode === 'video' ? onAir(CHANNELS[channel]) : null
    if (!v) return
    if (!air) { v.pause(); v.removeAttribute('src'); v.load(); return }
    if (v.dataset.url !== air.url) { v.dataset.url = air.url; v.src = air.url; v.currentTime = air.at }
    v.muted = muted
    v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}) })
  }, [tvMode, channel, muted])
  useEffect(() => { tune() }, [tvMode, channel])
  useEffect(() => { if (video.current) video.current.muted = muted }, [muted])
  const chName = CHANNELS[channel].name

  // ---------- the gang: who's in the room (presence) and room chat
  const [here, setHere] = useState<{ id: string; name: string; color: string }[]>([])
  const [msgs, setMsgs] = useState<RoomMsg[]>([])
  const [said, setSaid] = useState<Record<string, { text: string; at: number }>>({})
  const [text, setText] = useState('')
  const [unread, setUnread] = useState(0)
  const panelRef = useRef(panel); panelRef.current = panel
  const guestEls = useRef<Record<string, HTMLDivElement | null>>({})
  useEffect(() => {
    if (!me) return
    let alive = true
    let pres: Awaited<ReturnType<typeof privateChannel>> | null = null
    privateChannel('zt-botroom-' + owner.id, { presence: { key: me.id } }).then((ch) => {
      if (!alive) { sb.removeChannel(ch); return }
      pres = ch
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState() as Record<string, { id: string; name: string; color: string }[]>
        setHere(Object.values(st).map((v) => v[0]).filter(Boolean))
      }).subscribe((status) => { if (status === 'SUBSCRIBED') ch.track({ id: me.id, name: me.display_name, color: me.color || '#b026ff' }) })
    })
    roomMsgs(owner.id).then((m) => alive && setMsgs(m), () => {})
    const live = sb.channel('zt-botroom-msgs-' + owner.id + '-' + Math.random().toString(36).slice(2, 6))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'zt_botroom_msgs', filter: 'owner_id=eq.' + owner.id }, (p) => {
        const m = p.new as RoomMsg
        setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l.slice(-60), m]))
        if (m.user_id === owner.id) talk(m.text)
        setSaid((x) => ({ ...x, [m.user_id]: { text: m.text, at: Date.now() } }))
        if (panelRef.current !== 'gang' && m.user_id !== me.id) setUnread((n) => n + 1)
      }).subscribe()
    return () => { alive = false; if (pres) sb.removeChannel(pres); sb.removeChannel(live) }
  }, [owner.id, me?.id])
  // bubbles fade after a few seconds
  const now = useTick(1000)
  const guests: Guest[] = useMemo(() => here.filter((h) => h.id !== owner.id).map((h) => ({ id: h.id, color: h.color, talking: !!said[h.id] && now - said[h.id].at < 5000 })), [here, said, now, owner.id])
  const send = async () => {
    const t = text.trim(); if (!t) return
    setText('')
    try { await roomSay(owner.id, t) } catch (e) { toast((e as Error).message, '⚠️'); setText(t) }
  }

  const [shop, setShop] = useState<ShopItem[] | null>(null)
  const [tab, setTab] = useState<Group>('Basics')
  const [buying, setBuying] = useState<ShopItem | null>(null)
  const points = app.use((s) => s.me?.points ?? 0)
  useEffect(() => { if (decor && mine && !shop) roomShop().then(setShop, (e) => toast((e as Error).message, '⚠️')) }, [decor])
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
  // the console the first time: save it so your gang sees it too
  useEffect(() => { if (mine && JSON.stringify(saved) !== JSON.stringify(full(owner.layout))) saveLayout(saved).catch(() => {}) }, [])
  const botColor = owner.color || '#b026ff'
  const name = owner.bot
  const nameOf = (id: string) => (id === me?.id ? 'You' : here.find((h) => h.id === id)?.name || msgs.find((m) => m.user_id === id)?.name || 'Someone')
  const togglePanel = (p: 'tv' | 'gang' | 'door') => { setPanel((x) => (x === p ? null : p)); if (p === 'gang') setUnread(0) }
  useBack(!!panel, () => setPanel(null))
  useBack(!!chat, () => setChat(null))

  return (
    <div className="botroom-inside">
      <div className="botroom-top">
        <button className="iconbtn" aria-label="Leave the Bot Room" onClick={() => { if (dirty && !confirm('Leave without saving your changes?')) return; onClose() }}><Ico i={ArrowLeft} /></button>
        <div className="grow botroom-title"><b>{mine ? (/'s Bot$/.test(name) ? name.replace(/'s Bot$/, '’s Bot Room') : name + '’s room') : owner.name + '’s Bot Room'}</b><div className="sub small">{decor ? 'Tap a thing, then drag it. Drag the floor to look around.' : mine ? 'Drag to look around. Tap your bot to say hi. Tap the door to visit your gang.' : `You’re visiting with your bot. ${here.length > 1 ? here.length + ' here now.' : ''}`}</div></div>
        {!decor && <button className={'btn small' + (panel === 'gang' ? '' : ' ghost')} aria-label="Gang chat" onClick={() => togglePanel('gang')}><Ico i={MessagesSquare} /><span className="lbl"> Gang</span>{unread > 0 && <span className="botroom-dot">{unread}</span>}</button>}
        {!decor && <button className={'btn small' + (panel === 'tv' ? '' : ' ghost')} aria-label="TV remote" onClick={() => togglePanel('tv')}><Ico i={Tv} /></button>}
        {!decor && mine && <button className="btn ghost small" aria-label={'Talk to ' + name} onClick={() => setChat('chat')}><Ico i={MessageCircle} /></button>}
        {!decor && mine && <button className="btn ghost small" onClick={() => setChat('memory')} aria-label="Bot memory"><Ico i={Brain} /></button>}
        {mine && <button className={'btn small' + (decor ? '' : ' ghost')} aria-label={decor ? 'Cancel decorating' : 'Decorate'} onClick={() => { if (decor && dirty) setLayout(saved); setDecor(!decor); setSel(null); setPanel(null) }}><Ico i={decor ? X : Paintbrush} /><span className="lbl"> {decor ? 'Cancel' : 'Decorate'}</span></button>}
      </div>

      <div className="botroom-stage">
        <div ref={tvEl} className="botroom-tv" style={{ display: 'none' }}><video ref={video} playsInline muted preload="none" onEnded={tune} onError={() => setTimeout(tune, 3000)} /></div>
        <Suspense fallback={<div className="botroom-gate"><div className="sub">Building the room…</div></div>}>
          <View layout={layout} botColor={botColor} decorating={decor} selected={sel} onSelect={setSel}
            onMove={(id, x, z) => patch(id, { x, z })} onBotTap={() => { if (!decor) { muse() } }} onAct={onAct} bubble={bubble} talking={!!say}
            grow={grow} tv={tv} tvEl={tvEl} onTv={setTvMode} guests={guests} guestEls={guestEls} onDoor={() => setPanel('door')} />
        </Suspense>
        <div ref={bubble} className={'botroom-bubble' + (say ? ' on' : '')} aria-live="polite">{say}</div>
        {guests.map((g) => {
          const talking = g.talking && said[g.id]
          return <div key={g.id} ref={(el) => { guestEls.current[g.id] = el }} className={'botroom-bubble guest on' + (talking ? '' : ' tag')} style={{ borderColor: g.color }}>{talking ? said[g.id].text : nameOf(g.id) + (g.id === me?.id ? ' (your bot)' : '’s bot')}</div>
        })}
        {tvMode !== 'off' && !panel && !decor && <button className="botroom-onair" onClick={() => setPanel('tv')}><Ico i={Tv} /> {tvMode === 'console' ? 'ZeeT Station' : chName}</button>}
      </div>

      {panel === 'tv' && (
        <div className="botroom-panel botroom-remote">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <b className="grow"><Ico i={Tv} /> TV remote</b>
            <button className="iconbtn" aria-label="Close the remote" onClick={() => setPanel(null)}><Ico i={X} /></button>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
            <button className={'btn small' + (power ? '' : ' ghost')} aria-pressed={power} onClick={() => setPower(!power)}><Ico i={Power} /> {power ? 'On' : 'Off'}</button>
            <button className="btn small ghost" aria-label="Channel down" onClick={() => { setChannel((c) => (c + CHANNELS.length - 1) % CHANNELS.length); setPower(true) }}><Ico i={ChevronDown} /></button>
            <div className="grow center"><b>{channel + 1}</b> <span className="small">{chName}</span></div>
            <button className="btn small ghost" aria-label="Channel up" onClick={() => { setChannel((c) => (c + 1) % CHANNELS.length); setPower(true) }}><Ico i={ChevronUp} /></button>
            <button className="btn small ghost" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => { setMuted(!muted); if (video.current) { video.current.muted = !muted; video.current.play().catch(() => {}) } }}><Ico i={muted ? VolumeX : Volume2} /></button>
          </div>
          <div className="botroom-chans">
            {CHANNELS.map((c, i) => <button key={c.name} className={'chip small' + (i === channel ? ' on' : '')} onClick={() => { setChannel(i); setPower(true) }}>{i + 1} · {c.name}</button>)}
          </div>
          <div className="sub small" style={{ marginTop: 6 }}>{tvMode === 'console' ? `Your bot is on the ZeeT Station playing ${GAMES.map((g) => g.name).join(', ')}.` : CHANNELS[channel].tag + (channel ? ' · Public-domain films from the Internet Archive.' : '')}</div>
          <div className="row" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
            {located
              ? <><span className="sub small grow"><Ico i={MapPin} /> Weather uses your rough location (kept on this phone).</span><button className="btn small ghost" onClick={() => { forgetLocation(); setLocated(false); setWeather(null) }}>Forget it</button></>
              : <><span className="sub small grow">Real weather on channel 1 and in the window</span><button className="btn small" onClick={busyClick(async () => { if (await askLocation()) { setLocated(true); toast('Weather locked in', '🌤️') } else toast('Couldn’t get your location', '⚠️') })}><Ico i={MapPin} /> Use my location</button></>}
          </div>
        </div>
      )}

      {panel === 'gang' && (
        <div className="botroom-panel botroom-gangchat">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <b className="grow"><Ico i={MessagesSquare} /> Room chat</b>
            <span className="sub small">{here.length} here</span>
            <button className="iconbtn" aria-label="Close room chat" onClick={() => setPanel(null)}><Ico i={X} /></button>
          </div>
          <div className="botroom-here">
            {here.map((h) => <span key={h.id} className="chip small" style={{ borderColor: h.color }}>{h.id === me?.id ? 'You' : h.name}{h.id === owner.id ? ' · host' : ''}</span>)}
          </div>
          <div className="botroom-msgs">
            {msgs.length === 0 && <div className="sub small">No messages yet. Say something and your bot says it out loud.</div>}
            {msgs.map((m) => <div key={m.id} className="botroom-msg"><b style={{ color: m.color || undefined }}>{m.user_id === me?.id ? 'You' : m.name}</b> {m.text}</div>)}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            <input className="in grow" placeholder="Say something to the room" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
            <button className="btn small" aria-label="Send" disabled={!text.trim()} onClick={send}><Ico i={Send} /></button>
          </div>
          <div className="sub tiny" style={{ marginTop: 4 }}>Only your gang can see this. It’s saved for 3 days, and staff can check it if someone reports it.</div>
        </div>
      )}

      {panel === 'door' && (
        <div className="botroom-panel">
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <b className="grow"><Ico i={DoorOpen} /> The door</b>
            <button className="iconbtn" aria-label="Close" onClick={() => setPanel(null)}><Ico i={X} /></button>
          </div>
          {!mine && <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => openBotRoom()}><Ico i={Home} /> Go back to my room</button>}
          <GangDoors mine={mine} here={owner.id} friends={mine ? friends.filter((f) => f.status === 'accepted').map((f) => f.profile) : []} />
        </div>
      )}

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

      {chat && mine && (
        <div className="botroom-chat">
          <div className="row" style={{ alignItems: 'center' }}><b className="grow">{name}</b><button className="iconbtn" aria-label="Close chat" onClick={() => { setChat(null); loadBrain('mine').then((r) => (memory.current = r), () => {}) }}><Ico i={X} /></button></div>
          <BrainPanel who="mine" tab={chat} onTab={setChat} compact />
        </div>
      )}
    </div>
  )
}

function useTick(ms: number) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t) }, [ms])
  return n
}

/** behind the door: your gang's Bot Rooms to visit, and (in your own room) inviting them over */
function GangDoors({ mine, here, friends = [] }: { mine: boolean; here?: string; friends?: { id: string; display_name: string; color?: string | null }[] }) {
  const [rooms, setRooms] = useState<GangRoom[] | null>(null)
  useEffect(() => { gangRooms().then(setRooms, () => setRooms([])) }, [])
  const list = (rooms || []).filter((r) => r.id !== here)
  return (
    <div className="col" style={{ gap: 6, marginTop: 10, width: '100%' }}>
      <label className="slbl" style={{ margin: 0 }}>Visit your gang</label>
      {rooms === null ? <div className="sub small">Knocking on doors…</div>
        : list.length === 0 ? <div className="sub small">Nobody in your gang has a Bot Room yet{mine ? '. Invite them so they unlock theirs.' : '.'}</div>
        : list.map((r) => (
          <button key={r.id} className="botroom-doorrow" onClick={() => openBotRoom(r.id)}>
            <span className="botroom-doorico" style={{ background: r.color || '#b026ff' }}><Ico i={DoorClosed} /></span>
            <span className="grow" style={{ textAlign: 'left' }}><b>{r.name}</b><span className="sub small"> · {r.bot}</span></span>
            <span className="small">Pull up</span>
          </button>
        ))}
      {mine && friends.length > 0 && (
        <>
          <label className="slbl" style={{ margin: '8px 0 0' }}>Invite your gang over</label>
          <div className="row wrap" style={{ gap: 6 }}>
            {friends.map((f) => <button key={f.id} className="chip small" onClick={busyClick(async () => { try { await inviteToRoom(f.id); toast('Invite sent to ' + f.display_name, '🚪') } catch (e) { toast((e as Error).message, '⚠️') } })}>{f.display_name}</button>)}
          </div>
        </>
      )}
    </div>
  )
}
