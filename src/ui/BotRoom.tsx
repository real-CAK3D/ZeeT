// The Bot Room: your bot's own little 3D place. Locked door -> key after day one -> buy with aura -> the room,
// where the bot chills, does stuff, says things it remembers about you, and you can redecorate.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { AppWindow, Armchair, ArrowLeft, BedDouble, Brain, Check, ChevronDown, ChevronUp, Circle, Clock, Coffee, Computer, DoorClosed, DoorOpen, Disc3, Fish, Footprints, Gamepad2, Guitar, Home, Image, Joystick, KeyRound, Lamp, LampFloor, Laptop, LibraryBig, Lightbulb, Lock, MapPin, MessageCircle, MessagesSquare, Monitor, Paintbrush, PcCase, Plus, Power, Refrigerator, RotateCw, Send, Sofa, Speaker, Sprout, Square, Table, Trash2, Tv, Undo2, Volume2, VolumeX, X, Zap,
  Bug, Bird, Candy, Cat, Dog, Turtle, Worm, Clover, Dumbbell, Egg, Flower, Flower2, Ghost, Gift, Heart, Leaf, Palette, PartyPopper, Snowflake, Sparkles, Sun, Telescope, TreePalm, TreePine, Shell, Droplet, Bone, HandHeart, Eye, EyeOff, LocateFixed, Hand, ArrowUpFromLine, FaceGrinning, BicepsFlexed, HandsFolded, FaceSlightlySmiling, ListChecks, Trophy, ChevronLeft, ChevronRight, Mic, MicOff, PhoneOff, type LucideIcon, ZoomIn, ZoomOut } from 'lucide-react'
import { app, toast } from '../lib/app'
import { sb, privateChannel } from '../lib/supabase'
import { useBack } from '../lib/back'
import { askLocation, forgetLocation, getWeather, hasLocation, type Weather } from '../lib/weather'
import { CHANNELS, GAMES, onAir } from './botroom/screens'
import { myBot, saveLook, oilBot, buyOil, careToday, careClaim, careMilestone, careMark, careReady, careDone, CARE_NEED, type Bot, type CareToday } from '../lib/commands'
import { botMood, careBump, daysAway, oilLevel, MOOD_INFO, OIL_PRICE } from '../lib/botcare'
import { phrase } from '../lib/brain/phrases'
import { dailyNow, loadDaily } from '../lib/brain/daily'
import { SOCIALS } from '../lib/levels'
import { musing, type BrainRow } from '../lib/brain/brain'
import { roomStatus, saveLayout, loadBrain, myFacts, roomShop, buyRoomItem, visitRoom, gangRooms, inviteToRoom, roomMsgs, roomSay, openBotRoom, type GangRoom, type RoomItem, type RoomLayout, type RoomMsg, type ShopItem } from '../lib/brain/client'
import { goShop, useCountdown } from './BotKey'
import { Ico } from './icons'
import { roomSfx, roomSound, sfx, type RoomSfx } from '../lib/sounds'
import { busyClick, confetti } from './kit'

import { BrainPanel } from './BrainChat'
import { BOT_COLORS, BOT_STYLES } from './botroom/bot'
import { CATALOG, DEFAULT_LAYOUT, SEASONS, TABLE_TOP, besideTv, cat, inSeason, phaseOf, roomHour, seasonBack, seasonsNow, snapWall, starterLayout, type Group, type SeasonKey } from './botroom/scene'
import type { Guest, Pose, Say, TvMode, Emote, EmoteAt } from './botroom/BotRoomView'
import { PET_VARIANTS } from './botroom/pets'
import { RoomVoice } from './botroom/voice'

const EMOTE_LIST: { k: Emote; name: string; i: LucideIcon }[] = [
  { k: 'wave', name: 'Wave', i: Hand }, { k: 'dance', name: 'Dance', i: Disc3 }, { k: 'jump', name: 'Jump', i: ArrowUpFromLine }, { k: 'spin', name: 'Spin', i: RotateCw },
  { k: 'heart', name: 'Love', i: Heart }, { k: 'laugh', name: 'LOL', i: FaceGrinning }, { k: 'flex', name: 'Flex', i: BicepsFlexed }, { k: 'bow', name: 'Bow', i: HandsFolded },
]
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
  pet: ['Who’s a good kitty? You are.', 'Pspspsps. Purr mode activated.', 'This cat is the main character.', 'Scritches for my little guy.'],
  box: ['Hiyah! Cardio but make it boxing.', 'Float like a drone, sting like a bee.', 'The bag never wins. Never.', 'Jab, jab, uppercut. Locked in.'],
  stargaze: ['Spotted a star. Making a wish.', 'Space is lowkey so big.', 'Is that a planet or a plane?', 'One day I’m going up there.'],
  paint: ['Painting a masterpiece. Don’t look yet.', 'It’s abstract. That’s the vibe.', 'Bob Ross would be proud.', 'Art era unlocked.'],
  'item:christmas_tree': ['The tree is giving cozy.', 'Look at all the lights!', 'Best tree on the block, no cap.', 'I counted the ornaments. Twice.'],
  'item:presents': ['No peeking… okay one peek.', '*shakes box* It rattles. Hmm.', 'Which one’s mine?', 'Presents! The best kind of boxes.'],
  'item:snowman': ['Snowman bestie.', 'He’s chill. Literally.', 'Nice scarf, my guy.'],
  'item:ny_balloons': ['New year, new bot.', 'Countdown loading…', 'This year is gonna be a W.'],
  'item:heart_balloons': ['Love is in the air. Literally, it’s balloons.', 'Sending hearts to the whole gang.'],
  'item:egg_basket': ['Egg hunt champion right here.', 'So many colors.', 'I found them all. Again.'],
  'item:pumpkin': ['Spooky season!', 'That face is so goofy.', 'Glowing pumpkin, glowing vibes.'],
  'item:ghost': ['Boo! Hah, got you.', 'This ghost is my roommate now.', 'Friendly ghost, no scary stuff.'],
  admire: ['Ooh, nice.', 'That’s fire.', 'Love this.'],
  pet_dog: ['Who’s a good pup? YOU are.', 'Zoomies incoming. Brace.', 'Sit. Stay. Okay you can wag.', 'Best boy energy, no cap.', 'Belly rub? Belly rub.'],
  feed_snake: ['One mouse, coming right up.', 'Dinner time, noodle.', 'Sssnack time. Get it?', 'Danger noodle is eating good tonight.', 'He said thank you. Probably. Snakes don’t talk.'],
  feed_chameleon: ['Bug buffet is open.', 'Watch the tongue. Zap!', 'He changed colors. That means he’s happy. I think.', 'Lowkey jealous of that color change.'],
  feed_cat: ['Din-din, kitty!', 'Fancy cat food for my fancy cat.', 'She ate it in four seconds. Respect.', 'Purr means thank you. I checked.'],
  feed_dog: ['Kibble drop!', 'Who wants dinner? Okay calm down.', 'He inhaled it. Speedrun.', 'Good boy gets the good bowl.'],
  feed_bird: ['A fresh scoop of seed, birdie!', 'Seed time, birdie!', 'Tweet tweet. That means thanks.', 'Somebody’s singing for their supper.', 'This bird has more bars than me.'],
  oil: ['Ahh, fresh oil. I feel brand new.', 'Squeak-free era unlocked.', 'Oiled up and ready to vibe.', 'My joints thank you fr.'],
  creaky: ['*creak* I really need some oil…', 'My elbows sound like a haunted door.', 'Oil me pls. Running on fumes.', 'Squeak… squeak… that’s me. Oil?'],
}
const LOOK_LINES = ['New fit, who dis?', 'I look so fresh right now.', 'Glow-up complete.', 'Okay I’m actually serving.', 'Do I look cool? Be honest. Actually don’t.']
/** your bot scrolling one of your socials on its computer */
const SOCIAL_LINES = ['Scrolling your {s} rn.', 'Checking out your {s}. Lowkey fire.', 'Your {s} is giving main character.', 'Hyping up your {s}. Everyone should follow.', 'Peep this, your {s}!', 'Catching up on your {s}.']
const ALWAYS = new Set(['sleep', 'yawn', 'nocoffee', 'go', 'coffee', 'console_on', 'oil', 'creaky', 'feed_cat', 'feed_dog', 'feed_snake', 'feed_bird'])
/** what you hear when your bot does stuff (if room sound is on) */
const SFX: Record<string, RoomSfx> = {
  tv_on: 'click', lights_on: 'click', lights_off: 'click', feed: 'bubbles', music_on: 'tune', console_on: 'boot', pet: 'purr', pet_dog: 'bark', feed_cat: 'purr', feed_dog: 'bark', feed_snake: 'hiss', feed_chameleon: 'zap', feed_bird: 'tweet', oil: 'squeak', creaky: 'squeak', box: 'punch',
  paint: 'swish', stargaze: 'twinkle', admire: 'twinkle', coffee: 'pour', guitar: 'strum', sleep: 'snore', computer: 'beep', game: 'beep', go: 'hop', snack: 'pop', dance: 'tune',
}

// ---------- your bot notices its room: how full it is, what's missing, what you just added
const ROOM_LINES = {
  empty: [
    'It’s kinda empty in here, not gonna lie.', 'Echo… echo… yeah this room needs stuff.', 'Minimalist era? Or we just broke?', 'Bare walls. Bare floor. Big potential.',
    'This room is a blank canvas. Let’s cook.', 'I could use a few more things in here, just saying.', 'Hit Decorate and let’s glow up this place.',
    'It’s giving empty apartment on move-in day.', 'I have so much room to zoom around. Too much room.', 'Lowkey lonely in here. Add something?',
    'Every cool room starts empty. This is the start.', 'The Swag shop has room stuff. Just saying.',
  ],
  some: [
    'It’s coming together!', 'Getting cozy in here.', 'This room is starting to feel like home.', 'Okay we’re getting somewhere.',
    'A few more things and this place is fire.', 'Not bad, not bad at all.', 'Room glow-up in progress.', 'I’m starting to like it here.',
  ],
  cozy: [
    'I love my room so much.', 'This place is a whole vibe.', 'Okay this room is actually fire.', 'Best room on ZeeT? Probably.',
    'Cozy level: maximum.', 'Show this room to the gang fr.', 'Ten out of ten, no notes.', 'I never wanna leave.',
  ],
  packed: [
    'So much stuff, I love it.', 'Okay this room is STACKED.', 'I can barely walk in here. Worth it.', 'Museum of cool stuff, curated by you.',
    'This room has everything.', 'We might need a bigger room.', 'Your gang is gonna be so jealous.',
  ],
  couch: ['Where am I supposed to sit? A couch would hit.', 'My legs are tired. Couch maybe?', 'No seats… I’ll just stand here. Forever.'],
  bed: ['Where do I sleep? The floor? Okay…', 'A bed would be nice. Just saying.', 'No bed, no sleep. That’s the rule.'],
  lamp: ['It’s getting dark. A lamp would help.', 'Can’t see a thing in here at night.', 'Lights? Anyone? Lamp?'],
  tv: ['No TV? What do I even watch?', 'I’d watch the weather channel if I had a TV.', 'A TV would be a W.'],
  plant: ['A plant would make it feel alive in here.', 'I wanna take care of a plant.', 'Plants grow a little every day. Just saying.'],
  window: ['No window? I wanna see the sky.', 'I miss the sun. A window would be nice.', 'What’s the weather even like? I need a window.'],
  added: ['Ooh, a new {item}!', 'A {item}? For me? W.', 'The {item} looks so good there.', 'I love the {item}!', 'New {item} just dropped.', 'Okay the {item} is fire.', 'Yesss, a {item}.'],
  removed: ['Wait, where’d the {item} go?', 'RIP {item}.', 'Bye {item}, you were real.', 'Okay, no more {item}. I’ll adjust.'],
  first: ['So… this is my room? It’s kinda empty. Let’s fix that.', 'New room, who dis? It needs some stuff though.', 'I’m home! It’s a little bare. Decorate with me?'],
}
const fill = (t: string, item: string) => t.replace('{item}', item.toLowerCase())
const stuff = (l: RoomLayout) => (l.items || []).filter((i) => i.type !== 'door')
/** something your bot says about its room, or null if it has nothing to say */
function roomTalk(l: RoomLayout): string | null {
  const its = stuff(l), n = its.length, has = (...t: string[]) => its.some((i) => t.includes(i.type))
  const ph = phaseOf(roomHour()), r = Math.random()
  // a holiday is on: wish for the stuff, or love it
  for (const k of seasonsNow()) {
    const set = CATALOG.filter((c) => c.season === k)
    if (r < 0.25) return its.some((i) => cat(i.type)?.season === k) ? pick([`Happy ${SEASONS[k].name} season!`, `${SEASONS[k].name} vibes in here.`, 'Festive and fire.']) : pick([`It’s ${SEASONS[k].name} season! The shop has ${set[0].name.toLowerCase()}s and stuff.`, `We need some ${SEASONS[k].name} decorations fr.`])
  }
  const missing: string[] = []
  if (!has('couch', 'armchair', 'beanbag', 'stool', 'chair', 'beach_chair')) missing.push('couch')
  if ((ph === 'evening' || ph === 'night') && !has('bed')) missing.push('bed')
  if ((ph === 'evening' || ph === 'night') && !has('lamp', 'arc_lamp', 'lava_lamp')) missing.push('lamp')
  if (!has('tv')) missing.push('tv')
  if (!has('plant', 'cactus', 'bonsai', 'sunflower', 'palm_tree', 'clover_pot', 'rose_vase')) missing.push('plant')
  if (!has('window')) missing.push('window')
  if (missing.length && r < 0.5) return pick(ROOM_LINES[pick(missing) as 'couch'])
  return pick(n <= 3 ? ROOM_LINES.empty : n <= 7 ? ROOM_LINES.some : n <= 14 ? ROOM_LINES.cozy : ROOM_LINES.packed)
}
/** what a visitor's bot hears about the room */
function visitTalk(l: RoomLayout, owner: string, me: string): string {
  const n = stuff(l).length
  return pick([
    `Hey ${me}! Welcome to ${owner}’s room.`, 'Make yourself at home.',
    ...(n <= 3 ? [`${owner} just moved in. It’s a little empty still.`, 'Pardon the empty room, we’re still decorating.']
      : n <= 10 ? ['You like the setup? Lowkey fire, right?', `${owner} decorated all of this.`]
      : [`${owner} went all out in here.`, 'Welcome to the coolest room on ZeeT.', 'Take the tour, there’s a lot to see.']),
  ])
}
/** a little icon for each thing in the shop */
const ICON: Record<string, LucideIcon> = {
  door: DoorClosed, window: AppWindow, desk: Monitor, chair: Armchair, couch: Sofa, coffee_table: Table, tv: Tv, rug: Square, plant: Sprout, lamp: LampFloor,
  poster: Image, poster_space: Image, poster_game: Image, poster_music: Image, wall_clock: Clock, neon_sign: Zap, string_lights: Lightbulb,
  cactus: Sprout, rug_round: Circle, lava_lamp: Lamp, arc_lamp: LampFloor, stool: Circle, armchair: Armchair, beanbag: Sofa, bed: BedDouble,
  side_table: Table, round_table: Table, bookshelf: LibraryBig, laptop_desk: Laptop, retro_pc: Computer, gaming_rig: PcCase, speaker: Speaker,
  record_player: Disc3, game_console: Gamepad2, coffee_maker: Coffee, mini_fridge: Refrigerator, guitar: Guitar, fish_tank: Fish, arcade: Joystick, treadmill: Footprints,
  fish_bowl: Fish, reef_tank: Shell, jelly_tank: Sparkles, disco_ball: Sparkles, robo_cat: Cat, robo_dog: Dog, snake_tank: Worm, chameleon_tank: Turtle, bird_cage: Bird, punching_bag: Dumbbell, telescope: Telescope, easel: Palette, bonsai: Sprout, sunflower: Flower,
  christmas_tree: TreePine, presents: Gift, stocking: Gift, xmas_lights: Lightbulb, snowman: Snowflake, ny_balloons: PartyPopper, ny_banner: PartyPopper, red_lanterns: Lamp,
  heart_balloons: Heart, rose_vase: Flower2, clover_pot: Clover, egg_basket: Egg, beach_chair: Sun, palm_tree: TreePalm, pumpkin: Ghost, ghost: Ghost, spider_web: Bug, candy_bowl: Candy, fall_wreath: Leaf,
}
/** dark item colors would vanish on the dark tiles */
const tint = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 90 ? '#c9b8ff' : hex }
const GROUPS: Group[] = ['Basics', 'Walls', 'Decor', 'Seats', 'Tables', 'Tech', 'Fun', 'Holiday']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items?.length ? l.items : DEFAULT_LAYOUT.items })
/** v0.28: a brand-new room starts empty: the door, your bot and 3 random basics (no surprise console on top) */
function fresh(): Required<RoomLayout> { return starterLayout() }
/** someone else's room they haven't set up yet: just the door */
const bare = (l: RoomLayout): Required<RoomLayout> => (l.items?.length ? full(l) : { ...DEFAULT_LAYOUT, ...l, items: DEFAULT_LAYOUT.items.filter((i) => i.type === 'door') })
/** v0.29: the ZeeT Station moved off the coffee table to the TV (its controller stays on the table).
 *  Rooms saved with the console on a table get it moved next to the TV. It's a shop item now, so it's never added for you. */
function withConsole(l: Required<RoomLayout>): Required<RoomLayout> {
  const tv = l.items.find((i) => i.type === 'tv')
  if (!tv) return l
  const items = l.items.map((i) => {
    if (i.type !== 'game_console' || !l.items.some((o) => TABLE_TOP[o.type] && Math.hypot(o.x - i.x, o.z - i.z) < 1.1)) return i
    return { ...i, ...besideTv(tv) }
  })
  return items.some((i, k) => i !== l.items[k]) ? { ...l, items } : l
}
/** whose room this is */
type Owner = { id: string; name: string; color: string; bot: string; vibe: string; bought_at: string | null; layout: RoomLayout; mine: boolean; botColor: string; style: string; socials: { id: string; handle: string }[]; oilLeft?: number; oiledAt?: string | null }

export default function BotRoom({ visit, onClose }: { visit: string; onClose: () => void }) {
  const me = app.use((s) => s.me)
  const [owner, setOwner] = useState<Owner | null>(null)
  const [gate, setGate] = useState<Parameters<typeof Gate>[0]['st'] | null>(null)
  const [err, setErr] = useState('')
  useBack(true, onClose)
  useEffect(() => {
    if (!me) return
    if (visit) visitRoom(visit).then((v) => setOwner({ id: v.id, name: v.name, color: v.color, bot: v.bot.name, vibe: v.bot.vibe, bought_at: v.bought_at, layout: v.layout, mine: false, botColor: v.bot.color || v.color || '#b026ff', style: v.bot.style || 'classic', socials: v.socials || [] }), (e) => setErr((e as Error).message))
    else roomStatus().then(async (r) => {
      if (!r.owned) return setGate(r)
      const b = await myBot().catch(() => null)
      setOwner({ id: me.id, name: me.display_name, color: me.color || '#b026ff', bot: b && !b.locked && b.name && b.name !== 'ZeeT Bot' ? b.name : 'Your bot', vibe: b?.vibe || 'hype', bought_at: r.bought_at, layout: r.layout, mine: true,
        botColor: b?.color || me.color || '#b026ff', style: b?.style || 'classic', socials: (me.socials || []).filter((x) => x.handle?.trim()), oilLeft: b?.oil_left ?? 30, oiledAt: b?.oiled_at ?? null })
    }, (e) => setErr((e as Error).message))
  }, [visit, me?.id])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="botroom" role="dialog" aria-label="Bot Room">
      {owner ? <RoomInside key={owner.id} owner={owner} onClose={onClose} onLook={(c, st) => setOwner((o) => o && { ...o, botColor: c, style: st })} />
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

function RoomInside({ owner, onClose, onLook }: { owner: Owner; onClose: () => void; onLook: (color: string, style: string) => void }) {
  const mine = owner.mine
  const me = app.use((s) => s.me)
  const friends = app.use((s) => s.friends)
  const isNew = mine && !owner.layout.items?.length
  const [saved, setSaved] = useState<Required<RoomLayout>>(() => (isNew ? fresh() : withConsole(mine ? full(owner.layout) : bare(owner.layout))))
  const [layout, setLayout] = useState<Required<RoomLayout>>(saved)
  const [decor, setDecor] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [chat, setChat] = useState<null | 'chat' | 'memory'>(null)
  const [panel, setPanel] = useState<null | 'tv' | 'gang' | 'door' | 'look' | 'care'>(null)
  const memory = useRef<BrainRow[]>([])
  const bubble = useRef<HTMLDivElement>(null)
  // tap the cat or dog: pet it or feed it
  const doRef = useRef<((id: string, act: 'pet' | 'feed') => void) | null>(null)
  const [fpv, setFpv] = useState(false)
  const fpvOri = useRef<{ a: number; b: number; g: number; o: number } | null>(null)
  const recenter = useRef<(() => void) | null>(null)
  // first-person zoom (1x-8x): pinch, mouse wheel or the slider
  const [zoom, setZoomS] = useState(1)
  const zoomRef = useRef(1)
  const setZoom = (z: number) => { const v = Math.min(8, Math.max(1, Math.round(z * 10) / 10)); zoomRef.current = v; setZoomS(v) }
  useEffect(() => { if (!fpv) setZoom(1) }, [fpv])
  const dpad = useRef({ f: 0, r: 0 })
  const [sensor, setSensor] = useState<boolean | null>(null)
  useEffect(() => {
    if (!fpv) { fpvOri.current = null; setSensor(null); return }
    let got = false
    const on = (e: DeviceOrientationEvent) => {
      if (e.alpha == null || e.beta == null || e.gamma == null) return
      got = true; setSensor(true)
      fpvOri.current = { a: e.alpha, b: e.beta, g: e.gamma, o: screen.orientation?.angle ?? 0 }
    }
    window.addEventListener('deviceorientation', on)
    const t = setTimeout(() => { if (!got) setSensor(false) }, 1500)
    return () => { window.removeEventListener('deviceorientation', on); clearTimeout(t); fpvOri.current = null }
  }, [fpv])
  const startFpv = async () => {
    // iPhones ask first (has to come right from the tap)
    const DO = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
    if (DO?.requestPermission) { try { await DO.requestPermission() } catch { /* falls back to drag to look */ } }
    setPanel(null); setDecor(false); setFpv(true)
  }
  const [petMenu, setPetMenu] = useState<{ id: string; type: string; x: number; y: number } | null>(null)
  useEffect(() => { if (!petMenu) return; const t = setTimeout(() => setPetMenu(null), 6000); return () => clearTimeout(t) }, [petMenu])
  useEffect(() => { if (mine) loadBrain('mine').then((r) => (memory.current = r), () => {}) }, [])
  // plants grow a little every day, fully grown after about 10 days
  const grow = owner.bought_at ? Math.min(1, (Date.now() - Date.parse(owner.bought_at)) / (10 * 864e5)) : 1

  // the bot bleeps a little when it says something
  const talk = useCallback((t: string) => { setSay(t); if (t) roomSfx('robot') }, [])
  // ---------- care: oil once a day, and a mood that follows how its life is going
  const [oil, setOil] = useState({ left: owner.oilLeft ?? 30, at: owner.oiledAt ?? null })
  const [away] = useState(() => (mine ? daysAway() : 0))
  const [careTick, setCareTick] = useState(0)
  const care = useCallback((k = 1) => { if (mine) { careBump(k); setCareTick((n) => n + 1) } }, [mine])
  const moodNow = useMemo(() => botMood({ oiledAt: oil.at, oilLeft: oil.left, layout: saved, away }), [oil, saved, away, careTick])
  const rusty = mine ? oilLevel(oil.at) : 0
  const moodRef = useRef(moodNow); moodRef.current = moodNow
  useEffect(() => { loadDaily().catch(() => {}) }, [])
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(''), 5500); return () => clearTimeout(t) }, [say])
  const layoutRef = useRef(saved); layoutRef.current = layout
  const mused = useRef(0)
  const oilRef = useRef(oil.at); oilRef.current = oil.at
  const muse = useCallback(() => {
    if (!me) return
    const l = layoutRef.current
    if (!mine) return talk(visitTalk(l, owner.name, me.display_name))
    // the first thing it says in a brand-new room, then about half the time it talks about the room
    const first = mused.current++ === 0
    if (first && stuff(l).length <= 3) return talk(pick(ROOM_LINES.first))
    if (oilLevel(oilRef.current) >= 1 && Math.random() < (first ? 1 : 0.3)) { roomSfx('squeak'); return talk(phrase('creaky')) }
    const rt = Math.random() < 0.35 ? roomTalk(l) : null
    talk(rt || musing({ who: 'mine', bot: { name: owner.bot, vibe: owner.vibe as Bot['vibe'] }, me: { name: me.display_name, nick: memory.current.find((r) => r.k === 'nickname')?.v }, facts: myFacts(), memory: memory.current, mood: moodRef.current.mood, daily: dailyNow() }))
  }, [me, talk])
  // every so often it says something it knows about you
  useEffect(() => { const first = setTimeout(muse, 2500); const t = setInterval(muse, 26000); return () => { clearTimeout(first); clearInterval(t) } }, [muse])
  const onAct = useCallback((a: Say, byYou?: boolean) => {
    const fx = SFX[a] || (a.startsWith('item:') ? 'twinkle' : undefined); if (fx) roomSfx(fx)
    // side quests count what you asked your bot to do (not what it does on its own)
    if (byYou && owner.mine && CARE_ACT[a]) careMark(CARE_ACT[a])
    if (a === 'pet' || a === 'pet_dog' || a.startsWith('feed')) care()
    if (a.startsWith('social:')) { const so = SOCIALS.find((x) => x.id === a.slice(7)); if (so) talk(pick(SOCIAL_LINES).replace('{s}', so.name)); return }
    if (ACT_LINES[a] && (ALWAYS.has(a) || Math.random() < 0.6)) talk(pick(ACT_LINES[a]))
  }, [talk, care, owner.mine])
  // room sound: your own switch (also mutes the TV)
  const [sound, setSound] = useState(roomSound.get())
  useEffect(() => { if (say) roomSfx('chirp') }, [say])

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
    v.muted = muted || !roomSound.get()
    v.play().catch(() => { v.muted = true; setMuted(true); v.play().catch(() => {}) })
  }, [tvMode, channel, muted])
  useEffect(() => { tune() }, [tvMode, channel])
  useEffect(() => { if (video.current) video.current.muted = muted || !sound }, [muted, sound])
  const chName = CHANNELS[channel].name

  // ---------- the gang: who's in the room (presence) and room chat
  type Here = { id: string; name: string; color: string; bc?: string; bs?: string; v?: boolean }
  const [here, setHere] = useState<Here[]>([])
  const [msgs, setMsgs] = useState<RoomMsg[]>([])
  const [said, setSaid] = useState<Record<string, { text: string; at: number }>>({})
  const [text, setText] = useState('')
  const [unread, setUnread] = useState(0)
  const panelRef = useRef(panel); panelRef.current = panel
  const guestEls = useRef<Record<string, HTMLDivElement | null>>({})
  // first person: where everybody's bot is and looks (shared over the room channel, never saved)
  const presRef = useRef<{ send: (m: { type: 'broadcast'; event: string; payload: Pose | { id: string; k: Emote } }) => unknown } | null>(null)
  const poses = useRef<Record<string, Pose>>({})
  // side quests: time in first person, pulling up to the gang, the TV
  useEffect(() => { if (!fpv) return; const t = setInterval(() => careMark('fpv', 10), 10000); return () => clearInterval(t) }, [fpv])
  useEffect(() => { if (!owner.mine && me) careMark('visit') }, [owner.mine, me?.id])
  useEffect(() => { if (power && owner.mine) careMark('tv') }, [power, owner.mine])
  // the emote wheel: what each bot is doing (yours goes out to the gang too)
  const emotes = useRef<Record<string, EmoteAt>>({})
  const [wheel, setWheel] = useState(false)
  const emote = (k: Emote) => {
    if (!me) return
    emotes.current[me.id] = { k, at: Date.now() }
    presRef.current?.send({ type: 'broadcast', event: 'emote', payload: { id: me.id, k } })
    setWheel(false); roomSfx('pop'); careMark('emote')
  }
  const onPose = useCallback((p: Pose) => { presRef.current?.send({ type: 'broadcast', event: 'pose', payload: p }) }, [])
  // voice: talk out loud to the gang in the room (peer to peer, never recorded). Your bot's mouth moves when you talk.
  const voiceRef = useRef<RoomVoice | null>(null)
  const [vstate, setVstate] = useState({ live: false, muted: false })
  const trackRef = useRef<{ ch: { track: (p: Here) => unknown } | null; me: Here | null }>({ ch: null, me: null })
  const retrack = (v: boolean) => { const t = trackRef.current; if (t.ch && t.me) { t.me = { ...t.me, v }; t.ch.track(t.me) } }
  const levels = useMemo(() => ({ get current() { return voiceRef.current?.levels ?? {} } }) as React.RefObject<Record<string, number>>, [])
  const startVoice = async () => {
    if (!me || !presRef.current) return toast('Still connecting to the room, try again in a sec', '⏳')
    if (!navigator.mediaDevices?.getUserMedia) return toast('This browser can’t use a mic', '⚠️')
    const v = voiceRef.current ?? new RoomVoice(me.id, presRef.current as never, () => setVstate({ live: !!voiceRef.current?.live, muted: !!voiceRef.current?.isMuted }))
    voiceRef.current = v
    try {
      await v.start(); retrack(true); roomSfx('pop')
      toast('Mic on. The gang in this room can hear you', '🎙️')
    } catch { toast('Mic blocked. Allow the microphone for ZeeT in your browser settings', '⚠️') }
  }
  const stopVoice = () => { voiceRef.current?.stop(); retrack(false) }
  useEffect(() => () => { voiceRef.current?.close(); voiceRef.current = null }, [owner.id])
  useEffect(() => {
    if (!me) return
    let alive = true
    let pres: Awaited<ReturnType<typeof privateChannel>> | null = null
    privateChannel('zt-botroom-' + owner.id, { presence: { key: me.id } }).then((ch) => {
      if (!alive) { sb.removeChannel(ch); return }
      pres = ch
      presRef.current = ch as unknown as typeof presRef.current
      ch.on('broadcast', { event: 'pose' }, ({ payload }) => {
        const p = payload as Pose
        if (p && typeof p.id === 'string' && p.id !== me.id && [p.x, p.z, p.yaw, p.pitch].every((n) => typeof n === 'number' && isFinite(n))) poses.current[p.id] = { ...p, at: Date.now() }
      })
      ch.on('broadcast', { event: 'emote' }, ({ payload }) => {
        const e = payload as { id?: unknown; k?: unknown }
        if (e && typeof e.id === 'string' && e.id !== me.id && typeof e.k === 'string' && EMOTE_LIST.some((x) => x.k === e.k)) emotes.current[e.id] = { k: e.k as Emote, at: Date.now() }
      })
      // voice: who's in, the hellos and the connection signals (only to people in this room's private channel)
      const sid = (x: unknown) => (typeof x === 'string' && x.length < 64 ? x : '')
      ch.on('broadcast', { event: 'vjoin' }, ({ payload }) => { const id = sid((payload as { id?: unknown })?.id); if (id) voiceRef.current?.hello(id) })
      ch.on('broadcast', { event: 'vhere' }, ({ payload }) => { const q = payload as { id?: unknown; to?: unknown }; if (sid(q?.to) === me.id && sid(q?.id)) voiceRef.current?.joined(sid(q.id)) })
      ch.on('broadcast', { event: 'vleave' }, ({ payload }) => { const id = sid((payload as { id?: unknown })?.id); if (id) voiceRef.current?.gone(id) })
      ch.on('broadcast', { event: 'vsig' }, ({ payload }) => {
        const q = payload as { from?: unknown; to?: unknown; sig?: unknown }
        if (q && sid(q.from) && sid(q.to) && q.sig && typeof q.sig === 'object') voiceRef.current?.signal(sid(q.from), sid(q.to), q.sig as never)
      })
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState() as Record<string, Here[]>
        const list = Object.values(st).map((v) => v[0]).filter(Boolean)
        setHere(list)
        // anyone who left the room (or the voice) gets hung up on
        for (const id of voiceRef.current?.talkers() ?? []) if (!list.some((h) => h.id === id && h.v)) voiceRef.current?.gone(id)
      }).subscribe(async (status) => {
        if (status !== 'SUBSCRIBED') return
        // your bot shows up looking like your bot
        const b = await myBot().catch(() => null)
        trackRef.current = { ch: ch as never, me: { id: me.id, name: me.display_name, color: me.color || '#b026ff', bc: b?.color || me.color || '#b026ff', bs: b?.style || 'classic', v: !!voiceRef.current?.live } }
        ch.track(trackRef.current.me!)
      })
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
    return () => { alive = false; presRef.current = null; trackRef.current = { ch: null, me: null }; if (pres) sb.removeChannel(pres); sb.removeChannel(live) }
  }, [owner.id, me?.id])
  // bubbles fade after a few seconds
  const now = useTick(1000)
  const guests: Guest[] = useMemo(() => here.filter((h) => h.id !== owner.id).map((h) => ({ id: h.id, color: h.bc || h.color, style: h.bs, talking: !!said[h.id] && now - said[h.id].at < 5000 })), [here, said, now, owner.id])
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
    talk(fill(pick(ROOM_LINES.added), c.name))
  }
  const save = async () => {
    try { await saveLayout(layout); if (dirty) careMark('decorate'); setSaved(layout); setDecor(false); setSel(null); toast('Bet, saved.', '🎨') } catch (e) { toast((e as Error).message, '⚠️') }
  }
  // the console the first time: save it so your gang sees it too
  useEffect(() => { if (mine && JSON.stringify(saved) !== JSON.stringify(full(owner.layout))) saveLayout(saved).catch(() => {}) }, [])
  const botColor = owner.botColor
  const name = owner.bot
  const nameOf = (id: string) => (id === me?.id ? 'You' : here.find((h) => h.id === id)?.name || msgs.find((m) => m.user_id === id)?.name || 'Someone')
  const togglePanel = (p: 'tv' | 'gang' | 'door' | 'look' | 'care') => { setPanel((x) => (x === p ? null : p)); if (p === 'gang') setUnread(0) }
  useBack(!!panel, () => setPanel(null))
  useBack(!!chat, () => setChat(null))

  return (
    <div className="botroom-inside">
      <div className="botroom-top">
        <button className="iconbtn" aria-label="Leave the Bot Room" onClick={() => { if (dirty && !confirm('Leave without saving your changes?')) return; onClose() }}><Ico i={ArrowLeft} /></button>
        <div className="grow botroom-title"><b>{mine ? (/'s Bot$/.test(name) ? name.replace(/'s Bot$/, '’s Bot Room') : name + '’s room') : owner.name + '’s Bot Room'}</b><div className="sub small">{decor ? 'Tap a thing, then drag it. Drag the floor to look around.' : mine ? 'Drag to look around. Tap your bot to say hi. Tap the door to visit your gang.' : `You’re visiting with your bot. ${here.length > 1 ? here.length + ' here now.' : ''}`}</div></div>
        <button className="btn ghost small" aria-label={sound ? 'Room sound off' : 'Room sound on'} aria-pressed={sound} title={sound ? 'Room sound is on' : 'Room sound is off'} onClick={() => { roomSound.set(!sound); setSound(!sound); if (!sound) roomSfx('pop') }}><Ico i={sound ? Volume2 : VolumeX} /></button>
        {mine && <button className={'btn small' + (decor ? '' : ' ghost')} aria-label={decor ? 'Cancel decorating' : 'Decorate and room shop'} onClick={() => { if (decor && dirty) setLayout(saved); setDecor(!decor); setSel(null); setPanel(null) }}><Ico i={decor ? X : Paintbrush} /><span className="keep"> {decor ? 'Cancel' : 'Decorate & shop'}</span></button>}
      </div>

      <div className="botroom-stage">
        <div ref={tvEl} className="botroom-tv" style={{ display: 'none' }}><video ref={video} playsInline muted preload="none" onEnded={tune} onError={() => setTimeout(tune, 3000)} /></div>
        <Suspense fallback={<div className="botroom-gate"><div className="sub">Building the room…</div></div>}>
          <View key={botColor + owner.style} layout={layout} botColor={botColor} botStyle={owner.style} socials={owner.socials} decorating={decor} selected={sel} onSelect={setSel}
            onMove={(id, x, z) => patch(id, { x, z })} onBotTap={() => { if (!decor) { care(); muse() } }} botMood={mine ? moodNow.mood : undefined} creaky={rusty} onAct={onAct} bubble={bubble} talking={!!say}
            grow={grow} tv={tv} tvEl={tvEl} onTv={setTvMode} guests={guests} guestEls={guestEls} onDoor={() => { roomSfx('door'); setPanel('door') }}
            meId={me?.id} hostId={owner.id} fpv={fpv} fpvOri={fpvOri} recenterRef={recenter} zoom={zoomRef} onZoom={(z) => setZoomS(Math.round(z * 10) / 10)} poses={poses} onPose={onPose} emotes={emotes} dpad={dpad} voice={levels}
            doRef={doRef} onPetTap={(id, type, x, y) => setPetMenu({ id, type, x, y })} />
        </Suspense>
        <div ref={bubble} className={'botroom-bubble' + (say ? ' on' : '')} aria-live="polite">{say}</div>
        {guests.map((g) => {
          const talking = g.talking && said[g.id]
          return <div key={g.id} ref={(el) => { guestEls.current[g.id] = el }} className={'botroom-bubble guest on' + (talking ? '' : ' tag')} style={{ borderColor: g.color }}>{talking ? said[g.id].text : nameOf(g.id) + (g.id === me?.id ? ' (your bot)' : '’s bot')}</div>
        })}
        {fpv && (
          <div className="fpv-hud">
            <div className="fpv-hint chip small"><Ico i={Eye} /> {sensor ? 'Move your phone or drag to look around' : 'Drag to look around'} · tap the floor or a thing, or use the pad</div>
            <button className="fpv-recenter btn ghost small" onClick={() => recenter.current?.()} aria-label="Look straight ahead"><Ico i={LocateFixed} /> Recenter</button>
            <div className="fpv-cross" aria-hidden />
            <div className="fpv-zoom" role="group" aria-label="Zoom">
              <button className="iconbtn" onClick={() => setZoom(zoomRef.current * 1.5)} aria-label="Zoom in"><Ico i={ZoomIn} /></button>
              <input type="range" min={1} max={8} step={0.1} value={zoom} onChange={(e) => setZoom(+e.target.value)} aria-label="Zoom level" />
              <button className="iconbtn" onClick={() => setZoom(zoomRef.current / 1.5)} aria-label="Zoom out"><Ico i={ZoomOut} /></button>
              <button className="chip small fpv-zoom-val" onClick={() => setZoom(1)} aria-label="Reset zoom">{zoom.toFixed(1)}x</button>
            </div>
            <div className="fpv-pad" role="group" aria-label="Walk and turn">
              {([['up', 'Walk forward', ChevronUp, { f: 1, r: 0 }], ['left', 'Turn left', ChevronLeft, { f: 0, r: -1 }], ['right', 'Turn right', ChevronRight, { f: 0, r: 1 }], ['down', 'Walk back', ChevronDown, { f: -1, r: 0 }]] as const).map(([k, label, ic, v]) => (
                <button key={k} className={'fpv-pad-btn ' + k} aria-label={label}
                  onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); dpad.current = { ...v } }}
                  onPointerUp={() => (dpad.current = { f: 0, r: 0 })} onPointerCancel={() => (dpad.current = { f: 0, r: 0 })} onContextMenu={(e) => e.preventDefault()}><Ico i={ic} /></button>
              ))}
            </div>
            <div className="fpv-chat">
              <div className="fpv-lines" aria-live="polite">
                {msgs.slice(-3).map((m) => <div key={m.id} className="fpv-line"><b style={{ color: here.find((h) => h.id === m.user_id)?.color }}>{nameOf(m.user_id)}</b> {m.text}</div>)}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <input className="in grow" placeholder="Talk to the gang" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} aria-label="Talk to the gang" />
                <button className="btn small" onClick={send} aria-label="Send"><Ico i={Send} /></button>
                <button className="btn ghost small" onClick={() => setWheel(!wheel)} aria-label="Emotes"><Ico i={FaceSlightlySmiling} /></button>
                <button className="btn ghost small" onClick={() => setFpv(false)}><Ico i={EyeOff} /> Exit</button>
              </div>
            </div>
          </div>
        )}
        {wheel && !decor && (
          <div className="emote-wheel" role="menu" aria-label="Emotes">
            {EMOTE_LIST.map((e, i) => {
              const a = (i / EMOTE_LIST.length) * Math.PI * 2 - Math.PI / 2
              return <button key={e.k} className="emote-btn" role="menuitem" style={{ left: `calc(50% + ${Math.cos(a) * 104}px)`, top: `calc(50% + ${Math.sin(a) * 104}px)` }} onClick={() => emote(e.k)}><Ico i={e.i} /><span>{e.name}</span></button>
            })}
            <button className="emote-close iconbtn" aria-label="Close emotes" onClick={() => setWheel(false)}><Ico i={X} /></button>
          </div>
        )}
        {petMenu && !decor && (
          <div className="petmenu" style={{ left: Math.min(Math.max(petMenu.x, 90), window.innerWidth - 90), top: Math.max(petMenu.y - 64, 70) }} role="menu" aria-label={petMenu.type === 'robo_dog' ? 'Robo dog' : 'Robo cat'}>
            <button className="chip" role="menuitem" onClick={() => { doRef.current?.(petMenu.id, 'pet'); setPetMenu(null) }}><Ico i={HandHeart} /> Pet</button>
            <button className="chip" role="menuitem" onClick={() => { doRef.current?.(petMenu.id, 'feed'); setPetMenu(null) }}><Ico i={Bone} /> {petMenu.type === 'robo_dog' ? 'Dog food' : 'Cat food'}</button>
          </div>
        )}
        {tvMode !== 'off' && !panel && !decor && <button className="botroom-onair" onClick={() => setPanel('tv')}><Ico i={Tv} /> {tvMode === 'console' ? 'ZeeT Station' : chName}</button>}
      </div>
      {!decor && (
        <div className="botroom-dock" role="toolbar" aria-label="Room actions">
          <button className={'dock-btn' + (panel === 'gang' ? ' on' : '')} aria-label="Gang chat" onClick={() => togglePanel('gang')}><Ico i={MessagesSquare} /><span>Chat</span>{unread > 0 && <span className="botroom-dot">{unread}</span>}</button>
          {vstate.live ? (
            <>
              <button className={'dock-btn' + (vstate.muted ? '' : ' on live')} aria-pressed={!vstate.muted} aria-label={vstate.muted ? 'Unmute your mic' : 'Mute your mic'} onClick={() => voiceRef.current?.setMuted(!vstate.muted)}><Ico i={vstate.muted ? MicOff : Mic} /><span>{vstate.muted ? 'Muted' : 'Mic on'}</span></button>
              <button className="dock-btn" aria-label="Leave voice" onClick={stopVoice}><Ico i={PhoneOff} /><span>Leave voice</span></button>
            </>
          ) : (
            <button className="dock-btn" aria-label="Turn your mic on and talk to the gang" onClick={startVoice}><Ico i={Mic} /><span>{here.some((h) => h.v && h.id !== me?.id) ? `Talk (${here.filter((h) => h.v && h.id !== me?.id).length} on)` : 'Talk'}</span></button>
          )}
          <button className={'dock-btn' + (fpv ? ' on' : '')} aria-label={fpv ? 'Leave first person' : 'First person'} aria-pressed={fpv} onClick={() => (fpv ? setFpv(false) : startFpv())}><Ico i={fpv ? EyeOff : Eye} /><span>{fpv ? 'Exit eyes' : 'Bot eyes'}</span></button>
          <button className={'dock-btn' + (wheel ? ' on' : '')} aria-label="Emotes" aria-pressed={wheel} onClick={() => setWheel(!wheel)}><Ico i={FaceSlightlySmiling} /><span>Emotes</span></button>
          <button className={'dock-btn' + (panel === 'tv' ? ' on' : '')} aria-label="TV remote" onClick={() => togglePanel('tv')}><Ico i={Tv} /><span>TV</span></button>
          {mine && <button className={'dock-btn botcare-btn' + (panel === 'care' ? ' on' : '')} aria-label={'Bot care: ' + MOOD_INFO[moodNow.mood].name + (rusty ? ', needs oil' : '')} onClick={() => togglePanel('care')}><Ico i={Droplet} /><span>Care</span><span className="botcare-dot" style={{ background: MOOD_INFO[moodNow.mood].color }} />{rusty > 0 && <span className="botroom-dot">!</span>}</button>}
          {mine && <button className={'dock-btn' + (panel === 'look' ? ' on' : '')} aria-label="Bot look" onClick={() => togglePanel('look')}><Ico i={Palette} /><span>Look</span></button>}
          {mine && <button className="dock-btn" aria-label={'Talk to ' + name} onClick={() => { care(); setChat('chat') }}><Ico i={MessageCircle} /><span>DM bot</span></button>}
          {mine && <button className="dock-btn" onClick={() => setChat('memory')} aria-label="Bot memory"><Ico i={Brain} /><span>Memory</span></button>}
        </div>
      )}

      {panel === 'care' && mine && <CarePanel name={name} mood={moodNow} oil={oil} rusty={rusty} onClose={() => setPanel(null)}
        onOil={async () => { const r = await oilBot(); if (!r.ok) { toast(r.reason === 'Out of oil' ? 'Out of oil. Grab a can' : r.reason || 'Couldn’t oil', '⚠️'); return } setOil({ left: r.oil_left, at: r.oiled_at || new Date().toISOString() }); care(3); roomSfx('squeak'); talk(pick(ACT_LINES.oil)) }}
        onBuy={async () => { const r = await buyOil(); if (!r.ok) { toast(r.reason || 'Couldn’t buy that', '⚠️'); return } setOil((o) => ({ ...o, left: r.oil_left ?? o.left })); roomSfx('coin'); toast('Oil can bought. 30 more days', '🛢️') }} />}
      {panel === 'look' && mine && <LookPanel name={name} color={botColor} style={owner.style} onClose={() => setPanel(null)} onLook={(c, st) => { onLook(c, st); talk(pick(LOOK_LINES)) }} />}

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
            <button className="btn small ghost" aria-label={muted ? 'Sound on' : 'Sound off'} onClick={() => { if (muted && !sound) { roomSound.set(true); setSound(true) } setMuted(!muted); if (video.current) { video.current.muted = !muted; video.current.play().catch(() => {}) } }}><Ico i={muted ? VolumeX : Volume2} /></button>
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
                <button className="btn small ghost danger" aria-label="Remove it" onClick={() => { setLayout((l) => ({ ...l, items: l.items.filter((i) => i.id !== item.id) })); setSel(null); talk(fill(pick(ROOM_LINES.removed), cat(item.type)?.name || 'thing')) }}><Ico i={Trash2} /></button>
                <button className="iconbtn" aria-label="Done with this" onClick={() => setSel(null)}><Ico i={Check} /></button>
              </div>
              {PET_VARIANTS[item.type] && (
                <div className="row wrap" role="radiogroup" aria-label="Pet look" style={{ gap: 6, marginTop: 8 }}>
                  {PET_VARIANTS[item.type].map((nm, k) => <button key={nm} role="radio" aria-checked={(item.v ?? 0) === k} className={'chip small' + ((item.v ?? 0) === k ? ' on' : '')} onClick={() => patch(item.id, { v: k })}>{nm}</button>)}
                </div>
              )}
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
                {CATALOG.filter((c) => c.group === tab)
                  // holiday stuff: what's in season first
                  .sort((a, b) => (a.season && b.season ? Number(inSeason(b.season)) - Number(inSeason(a.season)) : 0))
                  .map((c) => {
                  const s = shop?.find((x) => x.type === c.type)
                  const own = !shop || owns(c.type)
                  const away = !own && !!c.season && !inSeason(c.season)
                  return (
                    <button key={c.type} className={'botroom-tile' + (own ? ' owned' : '') + (away ? ' away' : '')} disabled={away} onClick={() => add(c.type)}
                      aria-label={(own ? 'Add ' : away ? '' : 'Buy ') + c.name + (away ? ', back ' + seasonBack(c.season as SeasonKey) : '')}>
                      <span className="botroom-tile-ico" style={{ color: tint(c.color) }}><Ico i={ICON[c.type] || Square} size={22} /></span>
                      <span className="botroom-tile-name">{c.name}</span>
                      {c.season && <span className="botroom-tile-season">{SEASONS[c.season].name}</span>}
                      <span className="botroom-tile-price">{own ? <><Ico i={Plus} /> Add</> : away ? <><Ico i={Lock} /> Back {seasonBack(c.season as SeasonKey)}</> : <><Ico e="🪙" /> {(s?.price ?? 0).toLocaleString()}</>}</span>
                    </button>
                  )
                })}
                {tab === 'Holiday' && <div className="sub small botroom-shopnote">Holiday stuff is only in the shop around its holiday. Once you buy it, it’s yours all year.</div>}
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
            <button className="btn ghost small" onClick={() => { if (!confirm('Start over with an empty room? (Your stuff stays bought.)')) return; setLayout(starterLayout()); setSel(null); talk(pick(ROOM_LINES.first)) }}><Ico i={Undo2} /> Start over</button>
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

/** keep your bot happy: oil it once a day, and see what's making it feel how it feels */
const CARE_ACT: Partial<Record<Say, string>> = { feed: 'feed_fish', feed_snake: 'feed_snake', feed_chameleon: 'feed_cham', feed_bird: 'feed_bird', feed_cat: 'feed_cat', feed_dog: 'feed_dog', pet: 'pet_cat', pet_dog: 'pet_dog', tv_on: 'tv' }
const CARE_LABEL: Record<string, (name: string) => string> = {
  oil: (n) => `Oil ${n}`, feed_fish: () => 'Feed the fish', feed_snake: () => 'Give the snake its mouse', feed_cham: () => 'Feed the chameleon a fly',
  feed_bird: () => 'Top up the bird seed', feed_cat: () => 'Feed the cat', feed_dog: () => 'Feed the dog', pet_cat: () => 'Pet the cat', pet_dog: () => 'Pet the dog',
  emote: () => 'Hit 3 emotes', fpv: () => 'Chill in first person for a minute', visit: () => 'Pull up to a gang member’s Bot Room', decorate: () => 'Switch up your room and save it', tv: () => 'Put something on the TV',
}
const CARE_HOW: Record<string, string> = {
  feed_fish: 'Tap the tank', feed_snake: 'Tap the terrarium', feed_cham: 'Tap the terrarium', feed_bird: 'Tap the cage', feed_cat: 'Tap the cat, pick Cat food', feed_dog: 'Tap the dog, pick Dog food',
  pet_cat: 'Tap the cat, pick Pet', pet_dog: 'Tap the dog, pick Pet', emote: 'Emotes, in the bar at the bottom', fpv: 'Bot eyes, in the bar at the bottom', visit: 'Tap the door', decorate: 'Decorate & shop up top, move a thing, Save', tv: 'TV, in the bar at the bottom', oil: 'Oil it above',
}
const CARE_TITLES: Record<number, string> = { 10: 'Bot Buddy', 30: 'Caretaker', 75: 'Pet Whisperer', 150: 'Legendary Keeper' }
/** the daily care jobs, the all-done bonus and the big one-time rewards */
function CareQuests({ name, rusty }: { name: string; rusty: number }) {
  const [q, setQ] = useState<CareToday | null>(null)
  const [, bump] = useState(0)
  const load = useCallback(() => careToday().then(setQ, () => {}), [])
  useEffect(() => { load(); const on = () => bump((n) => n + 1); window.addEventListener('zeet:care', on); return () => window.removeEventListener('zeet:care', on) }, [load])
  useEffect(() => { load() }, [rusty, load])
  if (!q) return <div className="sub small">Loading side quests…</div>
  const pay = (r: { ok: boolean; reason?: string; reward?: number }) => {
    if (!r.ok) { toast(r.reason || 'Not yet', '⚠️'); return }
    const me = app.get().me; if (me) app.set({ me: { ...me, points: (me.points || 0) + (r.reward || 0) } })
    sfx('claim'); confetti({ count: 40, style: 'coins' }); toast(`+${r.reward} Aura`, '🪙'); load()
  }
  const claim = async (id: string) => pay(await careClaim(id))
  const done = careDone()
  const allIn = q.jobs.every((j) => q.claimed.includes(j.id))
  return (
    <div className="carequests">
      <b className="carequests-h"><Ico i={ListChecks} /> Side quests <span className="sub small">· new ones every day</span></b>
      <ul>
        {q.jobs.map((j) => {
          const got = q.claimed.includes(j.id), ready = careReady(j.id), need = CARE_NEED[j.id]
          return (
            <li key={j.id} className={got ? 'got' : ''}>
              <div className="grow"><div>{CARE_LABEL[j.id]?.(name) || j.id}{need && !got ? <span className="sub small"> · {Math.min(need, done[j.id] || 0)}{j.id === 'fpv' ? 's' : ''}/{need}{j.id === 'fpv' ? 's' : ''}</span> : null}</div>{!got && !ready && <div className="sub small">{CARE_HOW[j.id]}</div>}</div>
              {got ? <span className="chip small on"><Ico i={Check} /> {j.reward}</span> : <button className="btn small primary" disabled={!ready} onClick={busyClick(() => claim(j.id))}>Claim {j.reward}</button>}
            </li>
          )
        })}
        <li className={'bonus' + (q.claimed.includes('all') ? ' got' : '')}>
          <div className="grow"><div>Do them all</div><div className="sub small">Bonus for a fully cared-for bot</div></div>
          {q.claimed.includes('all') ? <span className="chip small on"><Ico i={Check} /> {q.bonus}</span> : <button className="btn small primary" disabled={!allIn} onClick={busyClick(() => claim('all'))}>Claim {q.bonus}</button>}
        </li>
      </ul>
      <b className="carequests-h"><Ico i={Trophy} /> Keeper ranks <span className="sub small">· {q.total} jobs done</span></b>
      <div className="carequests-ms">
        {q.milestones.map((m) => (
          <button key={m.n} className={'chip small' + (m.got ? ' on' : '')} disabled={m.got || q.total < m.n} title={m.n + ' jobs'} onClick={busyClick(async () => pay(await careMilestone(m.n)))}>
            {m.got ? <Ico i={Check} /> : null} {CARE_TITLES[m.n]} · {m.got ? 'unlocked' : `${Math.min(q.total, m.n)}/${m.n} · ${m.reward}`}
          </button>
        ))}
      </div>
    </div>
  )
}
function CarePanel({ name, mood, oil, rusty, onClose, onOil, onBuy }: { name: string; mood: ReturnType<typeof botMood>; oil: { left: number; at: string | null }; rusty: number; onClose: () => void; onOil: () => Promise<void>; onBuy: () => Promise<void> }) {
  const info = MOOD_INFO[mood.mood]
  const lvl = oilLevel(oil.at)
  const points = app.use((s) => s.me?.points ?? 0)
  return (
    <div className="botroom-panel botroom-care" role="dialog" aria-label="Bot care">
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <b className="grow"><Ico i={Droplet} /> {name}’s care</b>
        <button className="iconbtn" aria-label="Close bot care" onClick={onClose}><Ico i={X} /></button>
      </div>
      <div className="botcare-mood">
        <span className="botcare-face" style={{ color: info.color, borderColor: info.color }}>{info.name}</span>
        <div className="botcare-bar" role="meter" aria-label="Mood" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mood.score}><span style={{ width: mood.score + '%', background: info.color }} /></div>
      </div>
      <ul className="botcare-why">{mood.why.map((w) => <li key={w.label}><span>{w.label}</span><b className={w.pts >= 0 ? 'up' : 'down'}>{w.pts >= 0 ? '+' : ''}{w.pts}</b></li>)}</ul>
      <div className="botcare-oil">
        <div className="grow">
          <b>Oil</b>
          <div className="sub small">{lvl === 0 ? 'Oiled today. Smooth moves.' : lvl === 1 ? 'Needs a drop today.' : 'Rusty! It’s slow and grumpy until you oil it.'} Can: {oil.left} day{oil.left === 1 ? '' : 's'} left.</div>
        </div>
        <button className="btn small primary" disabled={lvl === 0 || oil.left <= 0} onClick={busyClick(onOil)}>{lvl === 0 ? 'Oiled' : 'Oil it'}</button>
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <div className="sub small grow">{oil.left <= 0 ? 'Out of oil!' : oil.left <= 5 ? 'Running low.' : 'One can lasts 30 days.'} You can hold 3 cans.</div>
        <button className="btn small" disabled={oil.left > 60 || points < OIL_PRICE} onClick={busyClick(onBuy)}>Buy a can · <Ico e="🪙" /> {OIL_PRICE}</button>
      </div>
      <div className="sub small" style={{ marginTop: 6 }}>Hang out, pet and feed its pets, fill the room and come back every day to keep it vibing.</div>
      <CareQuests name={name} rusty={rusty} />
    </div>
  )
}

/** pick your bot's look: 11 styles and a color (saves right away, everyone sees it) */
function LookPanel({ name, color, style, onClose, onLook }: { name: string; color: string; style: string; onClose: () => void; onLook: (c: string, s: string) => void }) {
  const [busy, setBusy] = useState(false)
  const pickT = useRef(0)
  const set = async (c: string, st: string) => {
    if (busy || (c === color && st === style)) return
    setBusy(true)
    try { const b = await saveLook(c, st); onLook(b.color || c, b.style || st) } catch (e) { toast((e as Error).message, '⚠️') }
    setBusy(false)
  }
  return (
    <div className="botroom-panel botroom-look" role="dialog" aria-label="Bot look">
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <b className="grow"><Ico i={Palette} /> {name}’s look</b>
        <button className="iconbtn" aria-label="Close the look picker" onClick={onClose}><Ico i={X} /></button>
      </div>
      <div className="sub small" style={{ margin: '4px 0 8px' }}>Your gang sees this when your bot visits them.</div>
      <div className="botroom-styles" role="radiogroup" aria-label="Style">
        {BOT_STYLES.map((s) => <button key={s.id} role="radio" aria-checked={style === s.id} className={'chip small' + (style === s.id ? ' on' : '')} title={s.about} disabled={busy} onClick={() => set(color, s.id)}>{s.name}</button>)}
      </div>
      <div className="botroom-swatches" role="radiogroup" aria-label="Color">
        {BOT_COLORS.map((c) => <button key={c} role="radio" aria-checked={color === c} aria-label={'Color ' + c} className={'botlook-swatch' + (color === c ? ' on' : '')} style={{ background: c }} disabled={busy} onClick={() => set(c, style)} />)}
        <label className="botlook-swatch custom" title="Pick your own"><Ico i={Plus} /><input type="color" aria-label="Your own color" defaultValue={color} onChange={(e) => { const v = e.target.value.toLowerCase(); clearTimeout(pickT.current); pickT.current = window.setTimeout(() => set(v, style), 500) }} /></label>
      </div>
    </div>
  )
}
