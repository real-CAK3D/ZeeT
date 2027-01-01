import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { levelReward } from './lib/wallet'
import { sfx } from './lib/sounds'
import { armBack, useBack } from './lib/back'
import { BotRoomHost } from './ui/BotRoomHost'
import { CmdBoardHost } from './ui/CmdBoard'
import { BrainSheet } from './ui/BrainChat'
import { AnimatePresence, motion } from 'motion/react'
import { app, boot, go, toast, joinGroup, refreshMe, pullMail, type Tab } from './lib/app'
import { sb, type Room } from './lib/supabase'
import { hasPasscode, lockAfterMinutes } from './lib/passcode'
import { finishSpotifyLogin, startNowPlaying, takeDiscordReturn, finishDiscordLogin, takeRolesAsk, finishRolesAsk } from './lib/nowplaying'
import { settings } from './lib/settings'
import { levelFor } from './lib/theme'
import { Background, Splash, Toasts, confetti } from './ui/kit'
import { BackupHost } from './ui/Backup'
import { DropsHost, openDrop, openDrops } from './ui/Drops'
import { ProfileCardHost } from './ui/ProfileCard'
import { AgeGate } from './ui/AgeCheck'
import { SearchHost } from './ui/Search'
import { VerifyHost, takeBnetReturn, finishBnet } from './ui/Verify'
import UpdateBanner from './ui/UpdateBanner'
import Progress from './screens/Progress'
import Shop, { entranceBurst } from './screens/Shop'
// staff-only: downloaded the first time someone opens Admin, not with every update
const Admin = lazy(() => import('./screens/Admin'))
import { roles, config, isStaff } from './lib/roles'
import { HelpButton, HelpBubble, Announcement } from './ui/Help'
import { StatBar } from './ui/Wallet'
import { syncPush, wirePushClicks } from './lib/push'
import { BugButton, BugSheet } from './ui/BugReport'
import { ButterflyWatch } from './ui/Ideas'
import { InboxSheet, InboxWatch } from './ui/Inbox'
import { BannedScreen, RestrictionBanner, restrictionOf } from './ui/Moderation'
import { DockNav } from './ui/DockNav'
import { Sparks } from './fx/Sparks'
import Tour from './ui/Tour'
import { Helper } from './ui/Helper'
import { RulesGate, RulesUpdateNote } from './ui/Legal'
import { LEGAL_VERSION } from './lib/legal'
import { item } from './lib/shop'
import Onboarding from './screens/Onboarding'
import Home from './screens/Home'
import Feed from './screens/Feed'
import Rooms, { joinByCode, RoomDetail } from './screens/Rooms'
import Chats from './screens/Chats'
import Board from './screens/Board'
import Friends from './screens/Friends'
import Settings from './screens/Settings'
import LockScreen from './screens/LockScreen'
import Call from './call/Call'
import PreJoin from './call/PreJoin'
import RoomHome from './call/RoomHome'
import { Ico } from './ui/icons'
import { Ringer } from './call/Ringer'
import { BotSheet } from './ui/Slash'
import { ZtsStudio } from './ui/ZtsStudio'
import { ZtsDocs } from './ui/ZtsDocs'
import { gangMap } from './lib/gangmap'
const GangMap = lazy(() => import('./ui/GangMap'))
import { checkRinging } from './lib/calls'

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'home', icon: '🏠', label: 'Home' },
  { id: 'feed', icon: '✨', label: 'Feed' },
  { id: 'rooms', icon: '🚪', label: 'Rooms' },
  { id: 'chats', icon: '💬', label: 'Chats' },
  { id: 'board', icon: '📌', label: 'Board' },
  { id: 'friends', icon: '👯', label: 'Gang' }
]

/** links from push notifications: /?dm=<friend id>, /?join=<room code> (room chat too), /?gang=1 (gang requests), /?zsx=<ticker> (buyouts) */
function openFromUrl(href: string) {
  const u = new URL(href, location.origin)
  const dm = u.searchParams.get('dm')
  const join = u.searchParams.get('join')
  if (dm) app.set((s) => ({ tab: 'chats', openDM: dm, unread: { ...s.unread, [dm]: 0 } }))
  if (dm && app.get().userId) pullMail()
  if (join) app.set({ pendingJoin: join.toUpperCase() })
  const call = u.searchParams.get('call')
  if (call) setTimeout(() => checkRinging(call), app.get().userId ? 0 : 2500)
  const ticket = u.searchParams.get('ticket')
  if (ticket) {
    sessionStorage.setItem('zeet:settings-sec', 'support')
    app.set({ tab: 'settings' })
  }
  const gang = u.searchParams.get('gang')
  if (gang) app.set({ tab: 'friends' })
  const zsx = u.searchParams.get('zsx')
  if (zsx && /^[A-Za-z]{3,4}$/.test(zsx)) {
    sessionStorage.setItem('zeet:shop-mode', 'stocks')
    sessionStorage.setItem('zeet:zsx-open', zsx)
    app.set({ tab: 'shop' })
    setTimeout(() => window.dispatchEvent(new CustomEvent('zeet:zsx-open', { detail: zsx })), 600)
  }
  const botroom = u.searchParams.get('botroom')
  if (botroom) setTimeout(() => window.dispatchEvent(new CustomEvent('zeet:bot-room', { detail: { visit: botroom } })), app.get().userId ? 0 : 3000)
  const coach = u.searchParams.get('coach')
  const drops = u.searchParams.get('drops')
  // remembered until the Drops screen can open (sign-in and the first load can take a while)
  if (drops) { sessionStorage.setItem('zeet:open', 'drops'); openDrops() }
  if (coach) { sessionStorage.setItem('zeet:open', 'coach'); window.dispatchEvent(new Event('zeet:coach')) }
  // home screen widgets: ?draw=1 (new drop), ?go=chats|friends|progress|rooms
  const draw = u.searchParams.get('draw')
  if (draw) { sessionStorage.setItem('zeet:open', 'draw'); openDrop() }
  const goTo = u.searchParams.get('go')
  if (goTo && ['chats', 'friends', 'progress', 'rooms', 'home'].includes(goTo)) app.set({ tab: goTo as Tab })
  if ((dm || join || ticket || call || botroom || gang || zsx || coach || drops || draw || goTo) && location.search) history.replaceState(null, '', '/')
}

/** the Form coach on its own (from a ?coach=1 link), outside a workout room */
const PoseCoachLazy = lazy(() => import('./call/PoseCoach').then((m) => ({ default: m.PoseCoach })))
function CoachHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const f = () => { sessionStorage.removeItem('zeet:open'); setOpen(true) }
    if (sessionStorage.getItem('zeet:open') === 'coach') f()
    window.addEventListener('zeet:coach', f)
    return () => window.removeEventListener('zeet:coach', f)
  }, [])
  if (!open) return null
  return <Suspense fallback={null}><PoseCoachLazy open onClose={() => setOpen(false)} /></Suspense>
}

export default function App() {
  const [splash, setSplash] = useState(true)
  const [err, setErr] = useState('')
  const s = app.use()
  const mapOpen = gangMap.use((m) => m.open)
  const cfg = config.use()
  const showHelp = settings.use((x) => x.showHelp)
  const showBug = settings.use((x) => x.showBug)
  // agreed to the rules at least once (later updates show a note instead of blocking: RulesUpdateNote)
  const accepted = !!s.me?.terms_version
  roles.use((r) => r.list)
  const [prejoin, setPrejoin] = useState<Room | null>(null)
  // a room opens to its text chat first (like a Discord channel); 1:1 calls go straight to the pre-join
  const [roomHome, setRoomHome] = useState<Room | null>(null)
  const [inCall, setInCall] = useState<{ room: Room; mic: boolean; cam: boolean } | null>(null)
  const doneSplash = useCallback(() => setSplash(false), [])
  // banned or timed out while in a call: leave it
  const blockedFromCalls = ['ban', 'timeout'].includes(restrictionOf(s.me) || '')
  useEffect(() => {
    if (blockedFromCalls && inCall) {
      setInCall(null)
      toast('Staff removed you from calls for now', '⛔')
    }
  }, [blockedFromCalls, inCall])

  // boot + deep links
  useEffect(() => {
    if (hasPasscode()) app.set({ locked: true })
    armBack()
    // Connect Discord comes back to /discord#access_token=…: take it before anything reads the URL
    const discordBack = takeDiscordReturn()
    const bnetBack = takeBnetReturn()
    takeRolesAsk()
    const path = location.pathname
    openFromUrl(location.href)
    wirePushClicks(openFromUrl)
    const m = path.match(/^\/(j|f|g)\/([A-Za-z0-9_]+)/)
    if (m) {
      if (m[1] === 'j') app.set({ pendingJoin: m[2].toUpperCase() })
      else if (m[1] === 'g') app.set({ pendingGroup: m[2].toUpperCase() })
      else app.set({ pendingFriend: m[2] })
      history.replaceState(null, '', '/')
    }
    const landing = settings.get().landingTab
    if (landing && landing !== 'home') app.set({ tab: landing as Tab })
    // a failed or cancelled Spotify sign-in must never stop the app from starting
    finishSpotifyLogin()
      .catch(() => toast('Spotify sign-in did not finish. Try again from Settings.', '🎵'))
      .then(boot)
      .then(() => {
        if (app.get().me) startNowPlaying()
        if (app.get().me) syncPush()
        finishBnet(bnetBack)
        finishDiscordLogin(discordBack).catch(() => toast('Discord connect did not finish. Try again from Settings.', '💬'))
      })
      .catch((e) => setErr(e.message || String(e)))
    const bip = (e: Event) => {
      e.preventDefault()
      app.set({ installPrompt: e as unknown as { prompt: () => Promise<void> } })
    }
    window.addEventListener('beforeinstallprompt', bip)
    const t = (e: Event) => toast((e as CustomEvent).detail.text, (e as CustomEvent).detail.icon)
    window.addEventListener('zeet:toast', t)
    // re-lock after being in the background
    let hiddenAt = 0
    const vis = () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hasPasscode() && hiddenAt && Date.now() - hiddenAt > lockAfterMinutes() * 60000) app.set({ locked: true })
    }
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('beforeinstallprompt', bip)
      window.removeEventListener('zeet:toast', t)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [])

  // someone may be ringing us right now (the app was closed when they called)
  const meId = s.me?.id
  useEffect(() => {
    if (meId && !s.locked) checkRinging()
    if (meId && !s.locked) finishRolesAsk()
  }, [meId, s.locked])

  // handle pending join / friend links once signed in
  useEffect(() => {
    if (!s.me || s.locked) return
    if (s.pendingJoin) {
      const code = s.pendingJoin
      app.set({ pendingJoin: null })
      joinByCode(code).then((room) => room && (room.is_call ? setPrejoin(room) : setRoomHome(room)))
    }
    if (s.pendingFriend) {
      const code = s.pendingFriend
      app.set({ pendingFriend: null })
      import('./lib/app').then((m) => m.addFriend(code))
      // new accounts: count who invited them (welcome bonus); quietly ignored otherwise
      sb.rpc('zt_claim_invite', { p_code: code }).then(({ data }) => {
        if (data?.ok) {
          toast(`Welcome bonus: +${data.bonus} aura for pulling up with a gang link`, '🎉')
          refreshMe()
        }
      })
    }
    if (s.pendingGroup) {
      const code = s.pendingGroup
      app.set({ pendingGroup: null })
      joinGroup(code).then((gid) => gid && app.set({ tab: 'rooms' }))
    }
  }, [s.me, s.locked, s.pendingJoin, s.pendingFriend, s.pendingGroup])

  // level-up + milestone celebrations
  const lvl = s.me ? levelFor(s.me.xp) : 0
  const [lastLvl, setLastLvl] = useState(0)
  useEffect(() => {
    if (!lvl) return
    if (lastLvl && lvl > lastLvl) {
      confetti({ count: 180, style: 'fireworks' })
      sfx('levelup')
      let aura = 0, zp = 0, zc = 0
      for (let l = lastLvl + 1; l <= lvl; l++) { const r = levelReward(l); aura += r.aura; zp += r.zp; zc += r.zc }
      toast(`Glow up! Level ${lvl}: +${aura.toLocaleString()} aura, +${zp} ZP, +${zc} ZeeTCoin`, '🆙')
      void refreshMe()
    }
    setLastLvl(lvl)
  }, [lvl])
  useEffect(() => {
    const ms = (e: Event) => {
      confetti({ count: 220, emoji: '🔥' })
      toast(`${(e as CustomEvent).detail} day streak milestone, locked in! Bonus aura added`, '🏅')
    }
    const xp = (e: Event) => {
      const d = (e as CustomEvent).detail
      if (settings.get().xpToasts && d?.xp) toast(`+${d.xp} XP${d.mult > 1 ? ` (${d.mult}×)` : ''}`, '⚡')
    }
    const ent = (e: Event) => {
      const d = (e as CustomEvent).detail
      const it = item(d.id)
      if (!it) return
      entranceBurst(it.glyphs?.[0] || '🎉')
      toast(`${d.name} made an entrance`, it.glyphs?.[0] || '🎉')
    }
    window.addEventListener('zeet:milestone', ms)
    window.addEventListener('zeet:xp', xp)
    window.addEventListener('zeet:entrance', ent)
    return () => {
      window.removeEventListener('zeet:entrance', ent)
      window.removeEventListener('zeet:milestone', ms)
      window.removeEventListener('zeet:xp', xp)
    }
  }, [])

  // open a room (from anywhere): window event 'zeet:open-room'
  const [roomDetail, setRoomDetail] = useState<string | null>(null)
  useBack(!!roomHome && !prejoin && !inCall, () => setRoomHome(null))
  useBack(!!roomDetail, () => setRoomDetail(null))
  useBack(!!prejoin && !inCall, () => setPrejoin(null))
  useEffect(() => {
    const open = (e: Event) => {
      const r = (e as CustomEvent).detail as Room
      if (r.is_call) setPrejoin(r)
      else setRoomHome(r)
    }
    window.addEventListener('zeet:open-room', open)
    const det = (e: Event) => setRoomDetail((e as CustomEvent).detail)
    window.addEventListener('zeet:room-detail', det)
    // a room was deleted: close anything still showing it
    const gone = (e: Event) => {
      const id = (e as CustomEvent).detail as string
      setRoomDetail((d) => (d === id ? null : d))
      setRoomHome((r) => (r?.id === id ? null : r))
    }
    window.addEventListener('zeet:room-deleted', gone)
    const kicked = async (e: Event) => {
      const d = (e as CustomEvent).detail
      toast(`You were removed from the room${d?.by ? ' by ' + d.by : ''}`, '🚪')
      setInCall(null)
      const { loadRooms } = await import('./lib/app')
      loadRooms()
    }
    window.addEventListener('zeet:kicked', kicked)
    // a 1:1 call was answered: go straight in, mic on
    const joinCall = (e: Event) => {
      const d = (e as CustomEvent).detail as { room: Room; cam: boolean }
      setPrejoin(null)
      setInCall({ room: d.room, mic: true, cam: d.cam })
    }
    window.addEventListener('zeet:join-call', joinCall)
    return () => {
      window.removeEventListener('zeet:open-room', open)
      window.removeEventListener('zeet:room-detail', det)
      window.removeEventListener('zeet:room-deleted', gone)
      window.removeEventListener('zeet:kicked', kicked)
      window.removeEventListener('zeet:join-call', joinCall)
    }
  }, [])

  const unread = Object.values(s.unread).reduce((a, b) => a + b, 0)
  const incoming = s.friends.filter((f) => f.incoming && f.status === 'pending').length

  let content: React.ReactNode
  if (err) {
    content = (
      <div className="empty" style={{ paddingTop: 120 }}>
        <div className="big"><Ico e="📡" size={48} /></div>
        <h2>We're cooked, can't connect</h2>
        <p>{err}</p>
        <button className="btn primary" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    )
  } else if (!s.ready) {
    content = null
  } else if (!s.me) {
    content = <Onboarding />
  } else if (s.me.banned_at) {
    content = <BannedScreen />
  } else if (!s.me.terms_version) {
    content = <RulesGate updated={false} />
  } else {
    const staff = isStaff(s.me.roles)
    const f = cfg.features
    const Page = { home: Home, feed: Feed, rooms: Rooms, chats: Chats, board: f.board ? Board : Home, friends: Friends, settings: Settings, progress: Progress, shop: f.shop ? Shop : Home, admin: staff ? Admin : Home }[s.tab]
    const tabs = TABS.filter((t) => t.id !== 'board' || f.board)
    content = (
      <div className="shell">
        <aside className="side">
          <div className="brand" style={{ padding: '4px 10px 16px' }}>
            <img src="/icon-192.png" alt="" />
          </div>
          {[...tabs, { id: 'progress' as Tab, icon: '🏆', label: 'Grind' }, ...(f.shop ? [{ id: 'shop' as Tab, icon: '🛍️', label: 'Swag shop' }] : []), ...(staff ? [{ id: 'admin' as Tab, icon: '🛠️', label: 'Admin' }] : []), { id: 'settings' as Tab, icon: '⚙️', label: 'Settings' }].map((t) => (
            <button key={t.id} className={'navbtn' + (s.tab === t.id ? ' on' : '')} onClick={() => go(t.id)} data-help={'nav-' + t.id}>
              <span className="ic"><Ico e={t.icon} /></span>
              {t.label}
              {t.id === 'chats' && unread > 0 && <span className="badge" style={{ position: 'static', marginLeft: 'auto' }}>{unread}</span>}
              {t.id === 'friends' && incoming > 0 && <span className="badge" style={{ position: 'static', marginLeft: 'auto' }}>{incoming}</span>}
            </button>
          ))}
        </aside>
        <main className="main">
          <StatBar />
          <Announcement />
          <RestrictionBanner me={s.me} />
          <AnimatePresence mode="wait">
            <motion.div key={s.tab} className="page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
              <Suspense fallback={<div className="card sub">Cooking…</div>}>
                <Page />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <nav className="nav">
          <DockNav
            tab={s.tab}
            main={tabs.filter((t) => t.id !== 'board').map((t) => ({ ...t, badge: t.id === 'chats' ? unread : t.id === 'friends' ? incoming : 0 }))}
            more={[
              ...(tabs.some((t) => t.id === 'board') ? [{ id: 'board' as Tab, icon: '📌', label: 'Board' }] : []),
              { id: 'progress' as Tab, icon: '🏆', label: 'Grind' },
              ...(f.shop ? [{ id: 'shop' as Tab, icon: '🛍️', label: 'Swag shop' }] : []),
              ...(staff ? [{ id: 'admin' as Tab, icon: '🛠️', label: 'Admin' }] : []),
              { id: 'settings' as Tab, icon: '⚙️', label: 'Settings' }
            ]}
          />
        </nav>
      </div>
    )
  }

  return (
    <>
      <Background tick={s.activeRoom?.mode} />
      {content}
      <AnimatePresence>
        {roomHome && !inCall && s.me && (
          <RoomHome
            key={roomHome.id}
            room={roomHome}
            inThisCall={false}
            onClose={() => setRoomHome(null)}
            onBackToCall={() => setRoomHome(null)}
            onVideo={() => setPrejoin(roomHome)}
            onVoice={() => {
              if (restrictionOf(s.me) === 'timeout') return toast("You're in a timeout and can't join calls", '⏳')
              setInCall({ room: roomHome, mic: !settings.get().joinMuted, cam: false })
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {prejoin && !inCall && (
          <PreJoin
            room={prejoin}
            onCancel={() => setPrejoin(null)}
            onJoin={(mic, cam) => {
              if (restrictionOf(s.me) === 'timeout') {
                toast("You're in a timeout and can't join calls", '⏳')
                setPrejoin(null)
                return
              }
              setInCall({ room: prejoin, mic, cam })
              setPrejoin(null)
            }}
          />
        )}
      </AnimatePresence>
      {roomDetail && s.me && <RoomDetail roomId={roomDetail} onClose={() => setRoomDetail(null)} />}
      {s.me && <Ringer />}
      {s.me && <BotSheet />}
      {s.me && <BotRoomHost />}
      {s.me && <CoachHost />}
      {s.me && <DropsHost />}
      {s.me && <BackupHost />}
      {s.me && <CmdBoardHost />}
      {s.me && <BrainSheet />}
      {s.me && <ZtsStudio />}
      <ZtsDocs />
      {s.me && mapOpen && (
        <Suspense fallback={null}>
          <GangMap />
        </Suspense>
      )}
      {inCall && s.me && <Call room={inCall.room} me={s.me} mic={inCall.mic} cam={inCall.cam} onLeave={() => setInCall(null)} />}
      <AnimatePresence>{splash && <Splash onDone={doneSplash} />}</AnimatePresence>
      {s.locked && !splash && <LockScreen />}
      <ProfileCardHost />
      {s.me && accepted && !s.locked && !splash && !inCall && <AgeGate />}
      {s.me && accepted && <SearchHost />}
      {s.me && accepted && <VerifyHost />}
      {s.me && accepted && !s.locked && !splash && showHelp !== false && <HelpButton inCall={!!inCall} />}
      <HelpBubble />
      {s.me && accepted && !s.locked && !splash && showBug !== false && <BugButton inCall={!!inCall} />}
      {s.me && <BugSheet />}
      {s.me && <InboxSheet />}
      {s.me && accepted && <InboxWatch />}
      {s.me && accepted && s.me.terms_version !== LEGAL_VERSION && !s.locked && !splash && !inCall && <RulesUpdateNote />}
      {s.me && accepted && !s.locked && <ButterflyWatch />}
      {s.me && accepted && !s.locked && !splash && !inCall && cfg.features.tour && <Tour />}
      {s.me && accepted && !s.locked && !splash && <Helper hidden={!!inCall || !!prejoin || !!roomHome || mapOpen} />}
      <UpdateBanner />
      <Toasts />
      <Sparks />
    </>
  )
}

// keep auth fresh when the app comes back
sb.auth.onAuthStateChange(() => {})
