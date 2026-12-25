import { useEffect, useState } from 'react'
import CrystalBall from '../ui/CrystalBall'
import { Bot as BotIcon, DoorOpen, Terminal } from 'lucide-react'
import { myBot, botLevel, type Bot } from '../lib/commands'
import { openBotRoom, openCmdBoard } from '../lib/brain/client'
import { WhatsNewCard } from '../ui/WhatsNew'
import { DailyReward } from '../ui/DailyReward'
import { IdeaNews } from '../ui/Ideas'
import { InboxBell } from '../ui/Inbox'
import { motion } from 'motion/react'
import { app, go, toast, sendToUserLive } from '../lib/app'
import { sb, type Room } from '../lib/supabase'
import { levelFor, xpForLevel, MODE_THEMES } from '../lib/theme'
import { streakMult } from '../lib/levels'

import { settings } from '../lib/settings'
import { config } from '../lib/roles'
import { Avatar, Sheet, Scanner, useNow, Name, busyClick, PointsCounter } from '../ui/kit'
import { NowPlayingEditor, NowPlayingLine } from '../ui/NowPlaying'
import { Ico } from '../ui/icons'
import { CreateRoomSheet, joinByCode, handleScan } from './Rooms'
import { Vibes } from '../ui/Vibes'
import { ServerEvents } from '../ui/ServerEvents'
import { SearchButton } from '../ui/Search'
import { openGangMap } from '../lib/gangmap'
import { callFriend } from '../lib/calls'
import { Phone } from 'lucide-react'
import { StatusEditor, StatusLine } from '../ui/StatusEditor'
import { activeStatus } from '../lib/presence'
import { HeroFx, HeroFxPicker, type HeroFxId } from '../ui/HeroFx'
import { Wand2 } from 'lucide-react'

type Ev = { id: number; title: string; starts_at: string; room_id: string }

export async function myStreak(userId: string) {
  const { data } = await sb.from('zt_attendance').select('day').eq('user_id', userId).order('day', { ascending: false }).limit(400)
  const days = new Set((data || []).map((d) => d.day))
  let n = 0
  const d = new Date()
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1)
  while (days.has(d.toISOString().slice(0, 10))) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

export default function Home() {
  const s = app.use()
  const me = s.me!
  const shopOn = config.use((c) => c.features.shop)
  const npOn = config.use((c) => c.features.nowplaying)
  const now = useNow(30000)
  const [streak, setStreak] = useState(0)
  const [events, setEvents] = useState<Ev[]>([])
  const [create, setCreate] = useState(false)
  const [ball, setBall] = useState(false)
  const [fxOpen, setFxOpen] = useState(false)
  const heroFx = settings.use((x) => x.heroFx)
  // spins left today: the big card only shows until you've spun once; after that the orb up top opens it
  const [ballLeft, setBallLeft] = useState<number | null>(null)
  useEffect(() => {
    if (ball) return
    sb.rpc('zt_ball_left').then(({ data }) => typeof data === 'number' && setBallLeft(Math.max(0, data)))
  }, [ball])
  const [join, setJoin] = useState(false)
  const [scan, setScan] = useState(false)
  const [np, setNp] = useState(false)
  const [st, setSt] = useState(false)
  const [code, setCode] = useState('')
  const lvl = levelFor(me.xp)
  const pct = ((me.xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100
  const hour = new Date().getHours()
  const hi = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Wsg' : 'Good evening'
  const friends = s.friends.filter((f) => f.status === 'accepted')
  const onlineFriends = friends.filter((f) => s.online[f.profile.id])
  const liveRooms = s.rooms.filter((r) => !r.hidden).map((r) => ({ r, n: Object.values(s.online).filter((o) => o.room === r.id).length })).filter((x) => x.n > 0)
  const isBday = me.birthday && me.birthday.slice(5) === new Date().toLocaleDateString('sv').slice(5)

  useEffect(() => {
    myStreak(me.id).then(setStreak)
    if (s.rooms.length)
      sb.from('zt_events')
        .select('id,title,starts_at,room_id')
        .gte('starts_at', new Date(Date.now() - 3600e3).toISOString())
        .order('starts_at')
        .limit(5)
        .then(({ data }) => setEvents((data as Ev[]) || []))
  }, [me.id, s.rooms.length])

  // 10-minute reminders while the app is open
  useEffect(() => {
    if (!settings.get().notifyEvents) return
    for (const e of events) {
      const mins = (Date.parse(e.starts_at) - now) / 60000
      const key = 'zeet:rem:' + e.id
      if (mins > 0 && mins <= 10 && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1')
        const room = s.rooms.find((r) => r.id === e.room_id)
        toast(`"${e.title}" starts in ${Math.ceil(mins)} min`, '⏰', room ? { label: 'Open', run: () => window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: room })) } : undefined)
      }
    }
  }, [events, now, s.rooms])

  const openRoom = (r: Room) => window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: r }))

  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row between">
        <div className="brand">
          <img src="/icon-192.png" alt="ZeeT" />
        </div>
        <div className="row" style={{ gap: 6 }}>
          {ballLeft !== null && ballLeft < 3 && (
            <button className="iconbtn ball-mini" onClick={() => setBall(true)} aria-label={`Crystal ball, ${ballLeft} spins left today`} title="Crystal ball">
              <span className="ballcard-orb sm" aria-hidden />
              {ballLeft > 0 && <span className="ball-mini-n">{ballLeft}</span>}
            </button>
          )}
          <SearchButton />
          <InboxBell />
          <button className="iconbtn" onClick={() => go('settings')} aria-label="Settings" data-help="nav-settings">
            <Ico e="⚙️" />
          </button>
        </div>
      </div>

      <WhatsNewCard />
      <IdeaNews />
      <DailyReward compact />
      {ballLeft === 3 && <button className="card row ballcard" onClick={() => setBall(true)} aria-label="Crystal ball daily spin">
        <span className="ballcard-orb" aria-hidden />
        <div className="grow" style={{ textAlign: 'left' }}>
          <b>Crystal ball spin</b>
          <div className="tiny sub">3 free spins a day for Aura, and a rare drop you can only get here</div>
        </div>
        <span className="chip small">Spin</span>
      </button>}
      <CrystalBall open={ball} onClose={() => setBall(false)} start="spin" />
      {!me.has_login && (
        <div className="card row lockin" style={{ gap: 12, borderColor: 'var(--accent)' }}>
          <Ico e="🔐" size={28} />
          <div className="grow">
            <b>Lock in your account</b>
            <div className="tiny sub">Set a password so you can log in as @{me.handle} on any phone. Without one, clearing this browser loses your account.</div>
          </div>
          <button className="btn sm primary" onClick={() => (sessionStorage.setItem('zeet:settings-sec', 'account'), go('settings'))}>Set password</button>
        </div>
      )}

      <motion.div className="hero" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} data-help="hero">
        <HeroFx fx={heroFx as HeroFxId} />
        <button className="iconbtn hero-fxbtn" onClick={() => setFxOpen(true)} aria-label="Card effect" title="Card effect"><Ico i={Wand2} /></button>
        <div className="row" style={{ position: 'relative', zIndex: 1 }}>
          <Avatar emoji={me.avatar} color={me.color} size={58} url={me.avatar_url} flair={me.flair} uid={me.id} />
          <div className="grow">
            <div style={{ fontSize: '1.35em', fontWeight: 900 }}>
              {isBday ? <>Happy birthday, {me.display_name}! <Ico e="🎂" /></> : `${hi}, ${me.display_name}`}
            </div>
            <div className="row small" style={{ gap: 8, opacity: 0.95 }}>
              <span className="lvl" style={{ background: '#fff3' }}>
                LVL {lvl}
              </span>
              <span><Ico e="🔥" /> {Math.max(streak, me.active_streak)} day streak</span>
              {me.active_streak >= 3 && <span><Ico e="⚡" /> {streakMult(me.active_streak)}×</span>}
            </div>
            <div className="xpbar" style={{ marginTop: 8 }}>
              <motion.div initial={{ width: 0 }} animate={{ width: pct + '%' }} transition={{ type: 'spring', stiffness: 60 }} />
            </div>
            <div className="tiny" style={{ opacity: 0.8, marginTop: 4 }}>
              {me.xp} XP · {xpForLevel(lvl + 1) - me.xp} to glow up to level {lvl + 1} · workouts earn 2×, study 1.5×
            </div>
          </div>
        </div>
        <button className="herostatus" onClick={() => setSt(true)} aria-label="Set your status">
          <span className="hero-lbl">Status</span>
          {activeStatus(me.presence) ? <StatusLine p={me} /> : <span><Ico e="💬" /> Set a status</span>}
        </button>
        <StatusEditor open={st} onClose={() => setSt(false)} />
        <Sheet open={fxOpen} onClose={() => setFxOpen(false)} title="Card effect">
          <div className="col" style={{ gap: 10 }}>
            <div className="small sub">A little something moving on your home card. Only you see it. More unlock as you glow up.</div>
            <HeroFxPicker />
          </div>
        </Sheet>
        {npOn && (
          <button className="btn sm" style={{ marginTop: 12, marginRight: 8, background: '#fff2', color: 'white', position: 'relative', zIndex: 1 }} onClick={() => setNp(true)} data-help="np">
            <span className="hero-lbl">Activity</span>
            {me.game ? <><Ico e="🎮" /> {me.game.title}</> : me.listening ? <><Ico e="🎵" /> {me.listening.track}</> : <><Ico e="🎧" /> Set what you’re playing</>}
          </button>
        )}
        <button className="btn sm" style={{ marginTop: 12, background: '#fff2', color: 'white', position: 'relative', zIndex: 1 }} onClick={() => go('progress')} data-help="nav-progress">
          <Ico e="🏆" /> Side quests & rewards
        </button>
        {shopOn && (
          <button className="btn sm" style={{ marginTop: 12, marginLeft: 8, background: '#fff2', color: 'white', position: 'relative', zIndex: 1 }} onClick={() => go('shop')} data-help="nav-shop">
            <Ico e="🛍️" /> Swag shop
          </button>
        )}
      </motion.div>

      <div className="grid3" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {[
          { icon: '✨', label: 'New room', run: () => setCreate(true), help: 'new-room' },
          { icon: '🔢', label: 'Join code', run: () => setJoin(true), help: 'join-code' },
          { icon: '📷', label: 'Scan QR', run: () => setScan(true), help: 'scan-qr' },
          { icon: '🤝', label: 'Add to gang', run: () => go('friends'), help: 'add-friend' }
        ].map((a, i) => (
          <motion.button key={a.label} className="card tap center" style={{ padding: '14px 6px' }} onClick={a.run} data-help={a.help} initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.05 * i }} whileTap={{ scale: 0.94 }}>
            <div style={{ fontSize: 28 }}><Ico e={a.icon} /></div>
            <div className="small" style={{ fontWeight: 700 }}>
              {a.label}
            </div>
          </motion.button>
        ))}
      </div>

      <YourBot />

      {liveRooms.length > 0 && (
        <section>
          <h2><Ico e="🔴" /> Live now</h2>
          <div className="grid2">
            {liveRooms.map(({ r, n }) => (
              <motion.button key={r.id} className="card tap row" onClick={() => openRoom(r)} whileTap={{ scale: 0.97 }} style={{ textAlign: 'left', borderColor: MODE_THEMES[r.mode].accent }}>
                <div style={{ fontSize: 30 }}>{r.emoji}</div>
                <div className="grow">
                  <b>{r.name}</b>
                  <div className="small sub">
                    <Ico e={MODE_THEMES[r.mode].icon} /> {MODE_THEMES[r.mode].label} · {n} here
                  </div>
                </div>
                <span className="btn primary sm">Drop in</span>
              </motion.button>
            ))}
          </div>
        </section>
      )}

      <section data-help="around">
        <div className="row between">
          <h2><Ico e="👀" /> Who's around</h2>
          <button className="btn sm" onClick={openGangMap}><Ico e="🗺️" /> Map</button>
          <span className="sub small">
            {onlineFriends.length}/{friends.length} online
          </span>
        </div>
        {friends.length === 0 ? (
          <div className="card empty">
            <div className="big"><Ico e="👯" size={40} /></div>
            No gang yet. Touch grass and add some from the Gang tab.
          </div>
        ) : (
          <div className="col" style={{ gap: 8 }}>
            {[...onlineFriends, ...friends.filter((f) => !s.online[f.profile.id])].slice(0, 12).map((f) => {
              const o = s.online[f.profile.id]
              return (
                <div key={f.profile.id} className="card row" style={{ padding: 12, opacity: o ? 1 : 0.6 }}>
                  <Avatar emoji={f.profile.avatar} color={f.profile.color} size={42} online={!!o && !o.room} live={!!o?.room} url={f.profile.avatar_url} flair={f.profile.flair} uid={f.profile.id} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b><Name p={f.profile} /></b>
                    <div className="tiny sub">{o?.room ? `In ${o.roomName}` : o ? 'Online' : 'Offline'}</div>
                    <NowPlayingLine p={f.profile} compact />
                  </div>
                  <button className="iconbtn" title="Call" aria-label={'Call ' + f.profile.display_name} onClick={() => callFriend(f.profile, true)}>
                    <Ico i={Phone} />
                  </button>
                  <button className="iconbtn" title="Nudge" onClick={() => sendToUserLive(f.profile.id, 'nudge', {}).then(() => toast(`Nudged ${f.profile.display_name}`, '👉'))}>
                    <Ico e="👉" />
                  </button>
                  {o?.room && s.rooms.find((r) => r.id === o.room) && (
                    <button className="btn primary sm" onClick={() => openRoom(s.rooms.find((r) => r.id === o.room)!)}>
                      Join
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <ServerEvents />

      <Vibes scope="gang" limit={5} more={() => go('feed')} />

      {events.length > 0 && (
        <section>
          <h2><Ico e="📅" /> Coming up</h2>
          <div className="col" style={{ gap: 8 }}>
            {events.map((e) => (
              <div key={e.id} className="card row">
                <div style={{ fontSize: 26 }}><Ico e="⏰" /></div>
                <div className="grow">
                  <b>{e.title}</b>
                  <div className="small sub">
                    {new Date(e.starts_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · {s.rooms.find((r) => r.id === e.room_id)?.name}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {s.installPrompt && (
        <div className="card row">
          <div style={{ fontSize: 30 }}><Ico e="📲" /></div>
          <div className="grow">
            <b>Add ZeeT to your home screen</b>
            <div className="small sub">Opens full-screen like a real app.</div>
          </div>
          <button className="btn primary sm" onClick={() => s.installPrompt!.prompt().then(() => app.set({ installPrompt: null }))}>
            Install
          </button>
        </div>
      )}

      <CreateRoomSheet open={create} onClose={() => setCreate(false)} />
      <Sheet open={join} onClose={() => setJoin(false)} title="Join with a code">
        <div className="col">
          <input className="in code center" style={{ fontSize: 26 }} maxLength={6} placeholder="ABC123" aria-label="Room code, like ABC123" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoFocus />
          <button
            className="btn primary"
            disabled={code.length < 6}
            onClick={busyClick(async () => {
              const r = await joinByCode(code)
              if (r) {
                setJoin(false)
                setCode('')
                openRoom(r)
              }
            })}
          >
            Join
          </button>
        </div>
      </Sheet>
      <Sheet open={scan} onClose={() => setScan(false)} title="Scan a QR code">
        {scan && (
          <Scanner
            onResult={(t) => {
              setScan(false)
              handleScan(t)
            }}
          />
        )}
      </Sheet>
      <NowPlayingEditor open={np} onClose={() => setNp(false)} />
    </div>
  )
}

/** once your own bot is unlocked: a quick way into its room, its commands and the command board */
function YourBot() {
  const [bot, setBot] = useState<Bot | null>(null)
  useEffect(() => { myBot().then(setBot, () => {}) }, [])
  if (!bot || bot.locked) return null
  return (
    <div className="card home-bot" data-help="your-bot">
      <span style={{ fontSize: 30 }}><Ico i={BotIcon} size={30} /></span>
      <div className="grow" style={{ minWidth: 0 }}>
        <b>{bot.name && bot.name !== 'ZeeT Bot' ? bot.name : 'Your bot'}</b>
        <div className="tiny sub">Your bot · level {botLevel(bot.xp || 0)}</div>
        <div className="row" style={{ gap: 6, marginTop: 8 }}>
          <button className="btn sm primary" onClick={() => openBotRoom()}><Ico i={DoorOpen} /> Bot Room</button>
          <button className="btn sm" onClick={() => window.dispatchEvent(new CustomEvent('zeet:bot'))}><Ico i={Terminal} /> Commands</button>
          <button className="btn sm ghost" onClick={openCmdBoard}>Command board</button>
        </div>
      </div>
    </div>
  )
}
