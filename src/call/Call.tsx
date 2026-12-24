import { LinkText } from '../ui/Embed'
import { pingWord } from '../lib/ping'
import { useEffect, useMemo, useRef, useState } from 'react'
import { hasRelay } from './ice'
import LatticeLoader from '../fx/bits/LatticeLoader'
import { motion, AnimatePresence } from 'motion/react'
import type { Profile, Room } from '../lib/supabase'
import { sb, roleRank, APP_URL } from '../lib/supabase'
import { app, setLobbyRoom, toast, copyText, report } from '../lib/app'
import { settings } from '../lib/settings'
import { setModeTheme, MODE_THEMES, levelFor } from '../lib/theme'
import { audioCtx, sfx } from '../lib/sounds'
import { RoomSession, camOf, screenOf, type Participant } from './session'
import { ActivitiesPanel, FormCoachModal, PollsPanel, TimerView, Whiteboard, WatchTogether } from './Activities'
import { DoorStrip, RoomCommands } from '../ui/Doors'
import { Avatar, Name, QR, confetti, useNow } from '../ui/kit'
import { bubbleBg } from '../lib/shop'
import { fmt } from './PreJoin'
import { fileToDataURL } from '../screens/Chats'
import { NowPlayingLine } from '../ui/NowPlaying'
import { restrictionOf } from '../ui/Moderation'
import { Ico } from '../ui/icons'
import { SlashMenu, GameCardView } from '../ui/Slash'
import { runSlash, textCommand, type GameCard } from '../lib/commands'
import { ztsOnMessage, ztsOnJoin, type ZtsCard } from '../lib/zts/client'
import { uid } from '../lib/db'
import { MediaPicker, MediaMsg } from '../ui/Media'
import { Mic, MicOff, Video as VideoIcon, VideoOff, ScreenShare, Hand, Smile, MessageCircle, Dices, Users, PhoneOff, Maximize, Ellipsis, Send, X, Footprints, Blend, Square, LayoutGrid, Presentation, Volume2, Camera, Sticker, FileCode2, PersonStanding } from 'lucide-react'

const QUICK = ['👍', '😂', '❤️', '🔥', '👏', '😮', '🎉', '💀', '🙌', '😭', '💯', '🤯']

function Video({ stream, mirror, contain, peer, muted = true }: { stream: MediaStream | null; mirror?: boolean; contain?: boolean; peer?: string; muted?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream
  }, [stream, stream?.getTracks().length])
  return <video ref={ref} data-peer={peer} autoPlay playsInline muted={muted} className={(mirror ? 'mirror ' : '') + (contain ? 'contain' : '')} />
}

/** plays a remote participant's audio (video tags stay muted so audio keeps going with camera off) */
function AudioSink({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  const speaker = settings.use((s) => s.speakerId)
  useEffect(() => {
    const a = ref.current
    if (!a) return
    if (a.srcObject !== stream) a.srcObject = stream
    // phones block autoplay until the user taps: tell the call screen so it can offer "Tap to hear"
    a.play().catch(() => window.dispatchEvent(new Event('zeet:audio-blocked')))
    if (speaker && 'setSinkId' in a) (a as any).setSinkId(speaker).catch(() => {})
  }, [stream, stream?.getAudioTracks().length, speaker])
  return <audio ref={ref} autoPlay />
}

type TileInfo = { key: string; p: Participant; stream: MediaStream | null; isScreen: boolean; isMe: boolean; state?: string }

function Tile({ t, level, onPin, pinned, ses, myRank, vonly }: { t: TileInfo; level: number; onPin: () => void; pinned: boolean; ses: RoomSession; myRank: number; vonly?: boolean }) {
  const mirror = t.isMe && !t.isScreen && settings.get().mirrorSelf
  const speaking = !t.isScreen && t.p.mic && level > 0.04
  // vonly: this link is voice-only today (one of you is past the daily relay limit), so show the face, not a frozen frame
  const showVideo = t.isScreen || (!vonly && t.p.cam && t.stream && t.stream.getVideoTracks().length > 0)
  const bday = t.p.bday && t.p.bday === new Date().toLocaleDateString('sv').slice(5)
  const ring = 72 + Math.min(40, level * 300)
  return (
    <motion.div layout className={'tile' + (speaking ? ' speaking' : '')} initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
      {showVideo ? (
        <Video stream={t.stream} mirror={mirror} contain={t.isScreen} peer={t.p.peerId} />
      ) : (
        <div className="face" style={{ background: `radial-gradient(circle at 50% 40%, ${t.p.color}55, transparent 70%)` }}>
          <div className="ring" style={{ width: ring, height: ring, fontSize: 40, background: t.p.color, boxShadow: speaking ? `0 0 0 6px ${t.p.color}55, 0 0 30px ${t.p.color}` : 'none' }}>
            {t.p.photo ? <img src={t.p.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : t.p.avatar}
          </div>
        </div>
      )}
      {vonly && t.p.cam && (!t.state || t.state === 'connected') && <div className="poor">Voice only today</div>}
      {t.p.hand && !t.isScreen && <div className="hand"><Ico e="✋" /></div>}
      {bday && !t.isScreen && <div className="bday" title="Birthday!"><Ico e="🎂" /></div>}
      {t.state && t.state !== 'connected' && t.state !== 'new' && !t.isMe && <div className="poor">{t.state === 'connecting' ? <LatticeLoader label="Connecting" pattern="ripple" color="#fff" showTimer={false} fontSize={12} cellSize={4} /> : t.state === 'failed' ? (hasRelay ? 'Connection failed' : "Can't get through this network") : 'Reconnecting…'}</div>}
      <div className="who">
        {!t.isScreen && <span><Ico i={t.p.mic ? (speaking ? Volume2 : Mic) : MicOff} /></span>}
        <span>
          {t.isScreen ? <><Ico e="🖥️" /> {t.p.name}'s screen</> :<><Name p={{ display_name: t.p.name, flair: t.p.flair }} />{t.isMe && ' (you)'}</>}
        </span>
        {t.p.role !== 'member' && !t.isScreen && <span><Ico e={t.p.role === 'owner' ? '👑' : t.p.role === 'admin' ? '⭐' : '🛡️'} /></span>}
        {!t.isScreen && t.p.lvl && settings.get().showLevelsOnTiles && <span className="lvl tiny">L{t.p.lvl}</span>}
        {t.p.recording && <span title="Recording"><Ico e="⏺️" /></span>}
      </div>
      <div className="tbtns">
        <button onClick={onPin} title={pinned ? 'Unpin' : 'Pin'}><Ico e={pinned ? '📌' : '📍'} /></button>
        <button
          title="Full screen"
          onClick={(e) => {
            const tile = (e.currentTarget as HTMLElement).closest('.tile') as HTMLElement
            tile.requestFullscreen?.().catch(() => {})
          }}
        >
          <Ico i={Maximize} />
        </button>
        {!t.isMe && !t.isScreen && myRank >= 2 && roleRank(t.p.role) < myRank && (
          <button title="Mute them" onClick={() => ses.force(t.p.uid, 'mute')}>
            <Ico i={MicOff} />
          </button>
        )}
      </div>
    </motion.div>
  )
}

export default function Call({ room, me, mic, cam, onLeave }: { room: Room; me: Profile; mic: boolean; cam: boolean; onLeave: () => void }) {
  const ses = useMemo(() => new RoomSession(room, me), [room.id])
  const st = ses.store.use()
  const shared = ses.shared.use()
  const set = settings.use()
  const [panel, setPanel] = useState<null | 'chat' | 'people' | 'activities' | 'polls' | 'invite' | 'doors'>(null)
  const [actStart, setActStart] = useState<string | undefined>()
  const [stickOpen, setStickOpen] = useState(false)
  const [pinned, setPinned] = useState<string | null>(null)
  const [layout, setLayout] = useState<'grid' | 'speaker'>('grid')
  const [reactOpen, setReactOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [coachOpen, setCoachOpen] = useState(false)
  const [chatText, setChatText] = useState('')
  const [knocks, setKnocks] = useState<{ id: number; user_id: string; name: string; avatar: string }[]>([])
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const recRef = useRef<MediaRecorder | null>(null)
  recRef.current = rec
  const [audioBlocked, setAudioBlocked] = useState(false)
  useEffect(() => {
    const f = () => setAudioBlocked(true)
    window.addEventListener('zeet:audio-blocked', f)
    return () => window.removeEventListener('zeet:audio-blocked', f)
  }, [])
  const [speaker, setSpeaker] = useState<string | null>(null)
  const [hideUI, setHideUI] = useState(false)
  const now = useNow(1000)
  const chatEnd = useRef<HTMLDivElement>(null)
  const lastEsc = useRef(0)
  const myRank = roleRank(st.role)
  const rooms = app.use((s) => s.rooms)
  const liveRoom = rooms.find((r) => r.id === room.id) || room

  // join / leave
  // staff muted me (app-wide) during the call: mic and screen share go off
  const appMuted = app.use((st) => !!restrictionOf(st.me))
  useEffect(() => {
    if (!appMuted) return
    if (ses.store.get().me?.mic) ses.setMic(false)
    if (ses.store.get().localScreen) ses.shareScreen(false)
  }, [appMuted])
  useEffect(() => {
    setModeTheme(room.mode)
    app.set({ activeRoom: room })
    setLobbyRoom(room)
    audioCtx()
    ses.join({ mic, cam }).catch((e) => {
      toast(e.message, '⚠️')
      onLeave()
    })
    const bye = () => ses.leave()
    // page restored from the back/forward cache: the call was already left, so close the dead call screen
    const back = (e: PageTransitionEvent) => e.persisted && onLeave()
    window.addEventListener('pagehide', bye)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pagehide', bye)
      window.removeEventListener('pageshow', back)
      // stop a running screen recording too (kicked / switched rooms), not only via the Leave button
      const r = recRef.current
      if (r && r.state !== 'inactive') r.stop()
      ses.leave()
      setModeTheme(null)
      app.set({ activeRoom: null })
      setLobbyRoom(null)
    }
  }, [ses])

  // settings that change the media pipeline mid-call
  useEffect(() => {
    if (st.status === 'live') ses.applyVideoPipeline()
  }, [set.bgEffect, set.bgColor])
  useEffect(() => {
    if (st.status === 'live') ses.applyAudioPipeline()
  }, [set.voiceFx])
  useEffect(() => {
    if (st.status === 'live') ses.applyBitrate()
  }, [set.dataSaver, set.videoQuality, set.relayQuality, Object.keys(st.peers).length])
  useEffect(() => {
    if (st.status === 'live') ses.setCaptions(set.captions)
  }, [set.captions, st.status])

  // active speaker (sticky)
  useEffect(() => {
    let best: string | null = null
    let max = 0.05
    for (const [k, v] of Object.entries(st.levels)) {
      if (k === 'me') continue
      if (v > max && st.peers[k]?.mic) {
        max = v
        best = k
      }
    }
    if (best && best !== speaker) setSpeaker(best)
  }, [st.levels])

  // chat badge + scroll
  useEffect(() => {
    ses.chatOpen = panel === 'chat'
    if (panel === 'chat') ses.store.set({ unreadChat: 0 })
  }, [panel])
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' })
  }, [st.chat.length, panel])

  // birthday confetti for anyone here today
  useEffect(() => {
    const today = new Date().toLocaleDateString('sv').slice(5) // local MM-DD
    const b = [st.me, ...Object.values(st.peers)].find((p) => p?.bday === today)
    if (b && !sessionStorage.getItem('zeet:bday:' + b.uid + room.id)) {
      sessionStorage.setItem('zeet:bday:' + b.uid + room.id, '1')
      setTimeout(() => confetti({ count: 120, emoji: '🎂' }), 800)
    }
  }, [Object.keys(st.peers).length, st.me?.uid])

  // knocks (mods+)
  useEffect(() => {
    if (myRank < 2) return
    const load = async () => {
      const { data } = await sb.from('zt_knocks').select('id,user_id,zt_profiles(display_name,avatar)').eq('room_id', room.id).eq('status', 'pending')
      setKnocks((data || []).map((k: any) => ({ id: k.id, user_id: k.user_id, name: k.zt_profiles?.display_name, avatar: k.zt_profiles?.avatar })))
    }
    load()
    const t = setInterval(load, 6000)
    const k = () => load()
    window.addEventListener('zeet:knock', k)
    return () => {
      clearInterval(t)
      window.removeEventListener('zeet:knock', k)
    }
  }, [myRank])

  // keyboard shortcuts
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea, select')) return
      const k = e.key.toLowerCase()
      if (e.key === 'Escape') {
        if (Date.now() - lastEsc.current < 600) panic()
        lastEsc.current = Date.now()
      }
      if (e.code === 'Space' && set.pushToTalk) {
        e.preventDefault()
        if (!e.repeat) ses.setPTT(true)
      }
      if (k === 'm') ses.setMic(!st.me?.mic)
      if (k === 'v') ses.setCam(!st.me?.cam)
      if (k === 's') ses.shareScreen(!st.localScreen)
      if (k === 'h') ses.setHand(!st.me?.hand)
      if (k === 'c') setPanel((p) => (p === 'chat' ? null : 'chat'))
      if (k === 'l') leave()
      if (/^[1-6]$/.test(e.key)) ses.react(QUICK[+e.key - 1])
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' && set.pushToTalk) ses.setPTT(false)
    }
    // switching windows while holding Space never delivers keyup: release the mic
    const blur = () => set.pushToTalk && ses.setPTT(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [st.me, st.localScreen, set.pushToTalk])

  function leave() {
    if (rec) rec.stop()
    ses.leave()
    onLeave()
  }
  function panic() {
    ses.setMic(false)
    ses.setCam(false)
    if (st.localScreen) ses.shareScreen(false)
    app.set({ locked: !!localStorage.getItem('zeet:passcode') })
    setHideUI(true)
    toast('Hidden. Camera and mic are off.', '🫣')
  }

  async function toggleRecord() {
    if (rec) {
      rec.stop()
      return
    }
    if (!confirm('Record this hangout? Everyone will see a red recording dot next to your name. The video saves to your device only.')) return
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, preferCurrentTab: true } as any)
      const ctx = audioCtx()
      const dest = ctx.createMediaStreamDestination()
      for (const s of ses.allStreamsForRecording()) ctx.createMediaStreamSource(s).connect(dest)
      const mixed = new MediaStream([...display.getVideoTracks(), ...dest.stream.getAudioTracks()])
      const mr = new MediaRecorder(mixed, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : undefined })
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => chunks.push(e.data)
      mr.onstop = () => {
        display.getTracks().forEach((t) => t.stop())
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'video/webm' }))
        a.download = `zeet-${room.name.replace(/\W+/g, '-')}-${new Date().toISOString().slice(0, 16).replace(':', '')}.webm`
        a.click()
        setRec(null)
        ses.updateMe({ recording: false })
        ses.dispatch({ t: 'recording/set', uid: me.id, on: false })
        toast('Recording saved to your device. Bet.', '💾')
      }
      display.getVideoTracks()[0].onended = () => mr.state === 'recording' && mr.stop()
      mr.start(1000)
      setRec(mr)
      ses.updateMe({ recording: true })
      ses.dispatch({ t: 'recording/set', uid: me.id, on: true })
    } catch {
      /* cancelled */
    }
  }

  async function pip() {
    const id = pinned || speaker || Object.keys(st.peers)[0]
    const v = document.querySelector(`video[data-peer="${id}"]`) as HTMLVideoElement | null
    if (!v) return toast('Nobody has their camera on to pop out', '🪟')
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await v.requestPictureInPicture()
    } catch {
      toast("Picture-in-picture isn't supported here", '🪟')
    }
  }

  // ---------- build tiles ----------
  const groups = shared.groups
  const myGroup = groups?.[me.id] ?? ''
  const visiblePeers = Object.values(st.peers).filter((p) => (groups?.[p.uid] ?? '') === myGroup)
  // ZeeTScript bots post into this room: buttons on cards, chat triggers and welcomes
  const roomPoster = {
    post: (card: ZtsCard) => ses.sendCard(card as GameCard),
    local: (card: ZtsCard) => ses.localCard(card as GameCard),
    poll: (q: string, options: string[]) => {
      ses.dispatch({ t: 'poll/create', poll: { id: uid(), q, options, votes: {}, closed: false, by: ses.meProfile.id, anon: false, at: Date.now() } })
      return ses.sendCard({ title: 'New poll', text: q + ' · Tap Polls to vote', icon: 'bar-chart' })
    },
    react: (emoji: string) => ses.react(emoji)
  }
  const posterRef = useRef(roomPoster)
  posterRef.current = roomPoster
  useEffect(() => {
    const on = (t: string) => (e: Event) => {
      const d = (e as CustomEvent).detail
      if (!d || d.roomId !== room.id) return
      const P = posterRef.current
      if (t === 'post') P.post(d.card)
      else if (t === 'local') P.local(d.card)
      else if (t === 'poll') P.poll(d.q, d.options)
      else if (t === 'react') P.react(d.emoji)
    }
    const hs = ['post', 'local', 'poll', 'react'].map((t) => [t, on(t)] as const)
    for (const [t, h] of hs) window.addEventListener('zeet:zts-' + t, h)
    const j = setTimeout(() => ztsOnJoin(room.id, posterRef.current).catch(() => {}), 2500)
    return () => {
      clearTimeout(j)
      for (const [t, h] of hs) window.removeEventListener('zeet:zts-' + t, h)
    }
  }, [room.id])
  const sendRoom = async () => {
    const t = chatText.trim()
    if (!t) return
    setChatText('')
    if (t.startsWith('/')) {
      const asText = textCommand(t)
      if (asText) return ses.sendChat(asText)
      const done = await runSlash(t, {
        where: 'room',
        roomId: room.id,
        people: Object.values(st.peers).map((p) => ({ id: p.uid, name: p.name })),
        post: (card) => ses.sendCard(card),
        local: (card) => ses.localCard(card),
        recent: () => ses.store.get().chat.filter((m) => m.kind === 'game' && m.game && !m.game.only).map((m) => m.game!),
        poll: (q, options) => {
          ses.dispatch({ t: 'poll/create', poll: { id: uid(), q, options, votes: {}, closed: false, by: ses.meProfile.id, anon: false, at: Date.now() } })
          return ses.sendCard({ title: 'New poll', text: q + ' · Tap Polls to vote', icon: 'bar-chart' })
        },
        send: (kind, data) => ses.sendChat('', kind, data)
      }).catch((e) => {
        toast('Command failed: ' + (e as Error).message, '⚠️')
        return true
      })
      if (done) return
    }
    await ses.sendChat(t)
    ztsOnMessage(room.id, t, roomPoster).catch(() => {})
  }
  const tiles: TileInfo[] = []
  if (st.me) {
    tiles.push({ key: 'me', p: st.me, stream: st.localCam, isScreen: false, isMe: true })
    if (st.localScreen) tiles.push({ key: 'me-screen', p: st.me, stream: st.localScreen, isScreen: true, isMe: true })
  }
  const stage = shared.stage
  const isListenerP = (p: Participant) => !!stage && roleRank(p.role) < 2 && !stage.speakers.includes(p.uid)
  const audience = stage ? [st.me, ...visiblePeers].filter((p): p is Participant => !!p && isListenerP(p)) : []
  if (stage && st.me && isListenerP(st.me)) tiles.length = 0
  for (const p of visiblePeers) {
    if (isListenerP(p)) continue
    const m = st.media[p.peerId]
    tiles.push({ key: p.peerId, p, stream: camOf(p, m), isScreen: false, isMe: false, state: m?.state })
    const sc = screenOf(p, m)
    if (sc) tiles.push({ key: p.peerId + '-screen', p, stream: sc, isScreen: true, isMe: false })
  }
  const spotlightUid = shared.spotlight
  const featuredKey =
    pinned ||
    tiles.find((t) => t.isScreen && !t.isMe)?.key ||
    (spotlightUid ? tiles.find((t) => t.p.uid === spotlightUid && !t.isScreen)?.key : null) ||
    (layout === 'speaker' ? speaker || tiles.find((t) => !t.isMe)?.key : null) ||
    null
  const featured = featuredKey ? tiles.find((t) => t.key === featuredKey) : null
  const rest = featured ? tiles.filter((t) => t !== featured) : tiles
  const n = rest.length
  const narrow = typeof innerWidth !== 'undefined' && innerWidth < 600
  const cols = featured ? Math.min(n, 6) : narrow ? (n <= 2 ? 1 : 2) : n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4
  const activity = shared.activity
  const th = MODE_THEMES[room.mode]
  const deadline = liveRoom.join_deadline ? Date.parse(liveRoom.join_deadline) : null
  // stage mode: listeners are muted with cameras off; tell people when they're invited up
  const listening = ses.isListener(me.id, st.role)
  const wasListening = useRef(listening)
  useEffect(() => {
    if (listening) {
      if (st.me?.mic) ses.setMic(false)
      if (st.me?.cam) ses.setCam(false)
      if (st.localScreen) ses.shareScreen(false)
    } else if (wasListening.current && shared.stage) toast("You're invited to speak! Unmute when you're ready.", '🎤')
    wasListening.current = listening
  }, [listening])
  const hands = [st.me, ...visiblePeers].filter((p) => p?.hand).sort((a, b) => a!.hand! - b!.hand!) as Participant[]
  const recorders = [st.me, ...Object.values(st.peers)].filter((p) => p?.recording) as Participant[]

  if (hideUI) {
    return (
      <div className="call" style={{ display: 'grid', placeItems: 'center' }}>
        <div className="center">
          <div style={{ fontSize: 60 }}><Ico e="🫣" size={60} /></div>
          <p className="sub">Camera and mic are off.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => setHideUI(false)}>Back to call</button>
            <button className="btn danger" onClick={leave}>Leave</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <motion.div className="call" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {audioBlocked && (
        <button
          className="btn primary tap-to-hear"
          onClick={() => {
            audioCtx().resume?.()
            document.querySelectorAll('.call audio').forEach((a) => (a as HTMLAudioElement).play().catch(() => {}))
            setAudioBlocked(false)
          }}
        >
          <Ico i={Volume2} /> Tap to hear everyone
        </button>
      )}
      {/* remote audio */}
      {visiblePeers.map((p) => {
        const m = st.media[p.peerId]
        return (
          <span key={'a' + p.peerId}>
            <AudioSink stream={camOf(p, m)} />
            {screenOf(p, m) && <AudioSink stream={screenOf(p, m)} />}
          </span>
        )
      })}

      <div className="call-top">
        <div style={{ fontSize: 26 }}>{room.emoji}</div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{liveRoom.name}</div>
          <div className="tiny sub">
<Ico e={th.icon} /> {th.label} · {visiblePeers.length + 1} here {groups && `· ${myGroup}`} {liveRoom.locked && <>· <Ico e="🔒" /></>}
            {st.status === 'joining' && ' · connecting…'}
          </div>
        </div>
        {shared.timer && activity !== 'timer' && (
          <button className="chip" onClick={() => setPanel('activities')}>
            <MiniTimer ses={ses} />
          </button>
        )}
        {room.review_of && (
          <button className="chip review-chip" title="This is a private bot check room. See the bot's code" onClick={() => window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: room.id }))}>
            <Ico i={FileCode2} /> Bot check · Code
          </button>
        )}
        {deadline && now < deadline && <span className="chip" title="Join deadline"><Ico e="⏰" /> {fmt(deadline - now)}</span>}
        {recorders.length > 0 && <span className="chip" style={{ background: '#ef444433', borderColor: '#ef4444' }}><Ico e="⏺️" /> REC</span>}
        <button className="iconbtn" title="Switch layout" onClick={() => setLayout(layout === 'grid' ? 'speaker' : 'grid')}>
          <Ico i={layout === 'grid' ? LayoutGrid : Presentation} />
        </button>
        <button className="iconbtn" title="Panic: hide everything (Esc Esc)" onClick={panic}>
          <Ico e="🫣" />
        </button>
      </div>

      {liveRoom.rules && <div className="banner"><Ico e="📋" /> <span className="grow" style={{ whiteSpace: 'pre-wrap' }}>{liveRoom.rules}</span></div>}
      {shared.focus && <div className="banner"><Ico e="🎯" /> Locked in mode is on: sounds and pings are muted. Do your thing.</div>}
      {st.relayOver && Object.keys(st.voiceOnly).length > 0 && <div className="banner"><Ico e="📶" /> You've used today's relay data, so friends who need the relay hear you but can't see you until tomorrow. Direct connections keep video.</div>}
      {st.error && <div className="banner" style={{ borderColor: 'var(--warn)' }}><Ico e="⚠️" /> {st.error} <button className="chip" onClick={() => ses.store.set({ error: null })}>Dismiss</button></div>}
      {st.mutedUntil && <div className="banner"><Ico e="🔇" /> A mod muted you until {new Date(st.mutedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>}
      {knocks.map((k) => (
        <motion.div key={k.id} className="banner" initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} style={{ borderColor: 'var(--accent)' }}>
          <Ico e="🚪" /> <b>{k.avatar} {k.name}</b> <span className="grow">is knocking</span>
          <button className="btn primary sm" onClick={async () => { await sb.rpc('zt_answer_knock', { p_knock: k.id, p_approve: true }); setKnocks((x) => x.filter((y) => y.id !== k.id)) }}>Let in</button>
          <button className="btn sm" onClick={async () => { await sb.rpc('zt_answer_knock', { p_knock: k.id, p_approve: false }); setKnocks((x) => x.filter((y) => y.id !== k.id)) }}>Keep out</button>
        </motion.div>
      ))}

      <div className="call-body">
        <div className="stage">
          {activity && (
            <div style={{ flex: activity === 'timer' ? '0 0 auto' : '1 1 60%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              {activity === 'whiteboard' && <Whiteboard ses={ses} />}
              {activity === 'watch' && <WatchTogether ses={ses} />}
              {activity === 'timer' && (
                <div className="card" style={{ display: 'grid', placeItems: 'center' }}>
                  <TimerView ses={ses} big />
                </div>
              )}
            </div>
          )}
          {featured && !activity && (
            <div style={{ flex: '1 1 70%', minHeight: 0, display: 'flex' }}>
              <div style={{ flex: 1, display: 'grid' }}>
                <Tile t={featured} level={st.levels[featured.isMe ? 'me' : featured.p.peerId] || 0} pinned={pinned === featured.key} onPin={() => setPinned(pinned === featured.key ? null : featured.key)} ses={ses} myRank={myRank} vonly={!featured.isMe && !featured.isScreen && !!st.voiceOnly[featured.p.peerId]} />
              </div>
            </div>
          )}
          <div
            className="tiles"
            style={{
              gridTemplateColumns: featured || activity ? 'none' : `repeat(${Math.max(1, cols)}, minmax(0, 1fr))`,
              flex: featured || activity ? '0 0 auto' : 1,
              maxHeight: featured || activity ? 150 : undefined,
              overflowX: featured || activity ? 'auto' : undefined,
              gridAutoFlow: featured || activity ? 'column' : undefined,
              gridAutoColumns: featured || activity ? 'minmax(150px, 200px)' : undefined
            }}
          >
            <AnimatePresence>
              {rest.map((t) => (
                <Tile key={t.key} t={t} level={st.levels[t.isMe ? 'me' : t.p.peerId] || 0} pinned={pinned === t.key} onPin={() => setPinned(pinned === t.key ? null : t.key)} ses={ses} myRank={myRank} vonly={!t.isMe && !t.isScreen && !!st.voiceOnly[t.p.peerId]} />
              ))}
            </AnimatePresence>
          </div>
          {stage && (
            <div className="stage-audience">
              <div className="tiny sub">
                <Ico e="🎤" /> Stage · {tiles.filter((t) => !t.isScreen).length} speaking · {audience.length} listening
                {st.me && isListenerP(st.me) && <> · you're listening, raise your hand <Ico e="✋" /> to ask to speak</>}
              </div>
              <div className="row" style={{ gap: 6, overflowX: 'auto' }}>
                {audience.map((p) => (
                  <div key={p.peerId} className="aud" title={p.name}>
                    <Avatar emoji={p.avatar} color={p.color} size={34} url={p.photo} />
                    {p.hand && <span className="aud-hand"><Ico e="✋" /></span>}
                  </div>
                ))}
              </div>
            </div>
          )}
          {visiblePeers.length === 0 && st.status === 'live' && !activity && (
            <div className="center sub small" style={{ padding: 6 }}>
              Waiting for the gang… share code <b className="code">{liveRoom.code}</b> or tap <Ico e="📨" />
            </div>
          )}

          {/* floating reactions */}
          <div className="reactions">
            <AnimatePresence>
              {!shared.focus &&
                st.reactions.map((r) => (
                  <motion.div key={r.id} className="floater" style={{ left: r.x + '%' }} initial={{ y: 0, opacity: 0, scale: 0.4 }} animate={{ y: -320, opacity: [0, 1, 1, 0], scale: [0.4, 1.3, 1, 1], x: [0, 15, -10, 5] }} transition={{ duration: 3.2, ease: 'easeOut' }}>
                    {r.emoji}
                    <small>{r.name}</small>
                  </motion.div>
                ))}
            </AnimatePresence>
          </div>
          {/* captions */}
          {set.captions && (
            <div className="captions">
              {Object.values(st.captions)
                .filter((c) => now - c.at < 5000)
                .map((c) => (
                  <div key={c.from}>
                    <b>{c.name}:</b> {c.text}
                  </div>
                ))}
            </div>
          )}
        </div>

        <AnimatePresence>
          {panel && (
            <motion.aside className="panel" initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: 'spring', damping: 26, stiffness: 300 }}>
              <div className="panel-head">
                <div className="tabs grow">
                  {(
                    [
                      ['chat', '💬'],
                      ['people', '👥'],
                      ['activities', '🎲'],
                      ['polls', '📊'],
                      ['doors', '🚪'],
                      ['invite', '📨']
                    ] as const
                  ).map(([id, ic]) => (
                    <button key={id} className={'chip' + (panel === id ? ' on' : '')} onClick={() => setPanel(id)}>
                      <Ico e={ic} /> {id === 'chat' ? 'Chat' : id === 'people' ? `People ${visiblePeers.length + 1}` : id === 'activities' ? 'Do stuff' : id === 'polls' ? 'Polls' : id === 'doors' ? 'Doors' : 'Invite'}
                    </button>
                  ))}
                </div>
                <button className="iconbtn" onClick={() => setPanel(null)} aria-label="Close panel"><Ico i={X} /></button>
              </div>
              {panel === 'chat' ? (
                <>
                  <div className="panel-body">
                    {st.chat.length === 0 && <div className="empty">Room chat shows on everyone's device here. Start yapping!</div>}
                    {st.chat.map((m) => (
                      <div key={m.id} className={'msg' + (m.mine ? ' mine' : '')}>
                        {!m.mine && <span style={{ fontSize: 22 }}>{m.avatar}</span>}
                        {m.kind === 'game' && m.game ? (
                          <div className="bubble bubble-game"><GameCardView g={m.game} from={m.from} mine={m.mine} roomId={room.id} /></div>
                        ) : (
                          <div className="bubble" style={bubbleBg({ bubble: m.bubble }) ? { background: bubbleBg({ bubble: m.bubble }), color: '#fff' } : undefined}>
                            {!m.mine && <div className="tiny" style={{ fontWeight: 800, opacity: 0.8 }}>{m.name}</div>}
                            {m.kind === 'image' && m.data?.startsWith('data:image/') && <img src={m.data} alt="" />}
                            {(m.kind === 'sticker' || m.kind === 'gif') && <MediaMsg kind={m.kind} data={m.data} />}
                            <LinkText text={m.text} />
                          </div>
                        )}
                      </div>
                    ))}
                    <div ref={chatEnd} />
                  </div>
                  {stickOpen && <MediaPicker onPick={(kind, data) => (ses.sendChat('', kind, data), setStickOpen(false))} />}
                  <div className="composer composer-wrap">
                    <SlashMenu text={chatText} onPick={setChatText} roomId={room.id} />
                    <button className={'iconbtn' + (stickOpen ? ' on' : '')} onClick={() => setStickOpen((x) => !x)} aria-label="Stickers and GIFs"><Ico i={Sticker} /></button>
                    <label className="iconbtn" style={{ cursor: 'pointer' }} aria-label="Send photo">
                      <Ico i={Camera} />
                      <input type="file" accept="image/*" hidden onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (f) ses.sendChat('', 'image', await fileToDataURL(f, 700, 0.7))
                      }} />
                    </label>
                    <input className="in" placeholder="Message the room (type /)" value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendRoom()} />
                    <button className="iconbtn" style={{ background: 'var(--grad)' }} onClick={sendRoom} aria-label="Send"><Ico i={Send} /></button>
                  </div>
                </>
              ) : (
                <div className="panel-body">
                  {panel === 'people' && <PeoplePanel ses={ses} hands={hands} myRank={myRank} />}
                  {panel === 'activities' && <ActivitiesPanel ses={ses} start={actStart} key={actStart || 'hub'} />}
                  {panel === 'doors' && (
                    <div className="col">
                      <DoorStrip roomId={room.id} canEdit={myRank >= 3} onGame={(t) => (setActStart(t), setPanel('activities'))} />
                      <RoomCommands roomId={room.id} canEdit={myRank >= 2} />
                    </div>
                  )}
                  {panel === 'polls' && <PollsPanel ses={ses} />}
                  {panel === 'invite' && (
                    <div className="col center" style={{ alignItems: 'center' }}>
                      <QR text={`${APP_URL}/j/${liveRoom.code}`} size={200} />
                      <div className="code" style={{ fontSize: 28 }}>{liveRoom.code}</div>
                      <button className="btn" onClick={() => copyText(`${APP_URL}/j/${liveRoom.code}`, 'Link copied. Pull up!')}><Ico e="📋" /> Copy invite link (pull up)</button>
                      {myRank >= 3 && (
                        <button className="btn" onClick={async () => { await sb.from('zt_rooms').update({ locked: !liveRoom.locked }).eq('id', room.id); const { loadRooms } = await import('../lib/app'); loadRooms() }}>
                          {liveRoom.locked ? <><Ico e="🔓" /> Unlock room</> : <><Ico e="🔒" /> Lock room</>}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* reaction picker */}
      <AnimatePresence>
        {reactOpen && (
          <motion.div className="card row wrap call-pop" style={{ left: '50%', translate: '-50% 0', justifyContent: 'center', width: 'max-content', maxWidth: 'min(360px, calc(100vw - 24px))' }} initial={{ y: 20, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 20, opacity: 0 }}>
            {QUICK.map((e) => (
              <motion.button key={e} whileTap={{ scale: 1.6 }} whileHover={{ scale: 1.25 }} style={{ fontSize: 28, padding: 4 }} onClick={() => ses.react(e)}>
                {e}
              </motion.button>
            ))}
          </motion.div>
        )}
        {moreOpen && (
          <motion.div className="card col call-pop" style={{ right: 12, width: 270, gap: 4 }} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }}>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => ses.flipCamera()}><Ico e="🔄" /> Flip camera</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={pip}><Ico e="🪟" /> Pop out video</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => ses.shareScreen(!st.localScreen, true)}><Ico e="🎮" /> Share game (60fps)</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={toggleRecord}>{rec ? <><Ico i={Square} /> Stop recording</> : <><Ico e="⏺️" /> Record (saves to device)</>}</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => settings.set({ captions: !set.captions })}><Ico e="💬" /> Captions {set.captions ? 'on' : 'off'}</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => settings.set({ bgEffect: set.bgEffect === 'none' ? 'blur' : 'none' })}><Ico i={Blend} /> Blur background {set.bgEffect !== 'none' ? 'on' : 'off'}</button>
            <select className="in" value={set.voiceFx} onChange={(e) => settings.set({ voiceFx: e.target.value as never })}>
              <option value="none">Normal voice</option>
              <option value="robot">Robot</option>
              <option value="alien">Alien</option>
              <option value="radio">Radio</option>
              <option value="cave">Cave</option>
            </select>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => settings.set({ dataSaver: !set.dataSaver })}><Ico e="📶" /> Data saver {set.dataSaver ? 'on' : 'off'}</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={() => settings.set({ pushToTalk: !set.pushToTalk })}><Ico e="🎤" /> Push to talk {set.pushToTalk ? 'on' : 'off'}</button>
            <button className="btn ghost" style={{ justifyContent: 'flex-start' }} onClick={async () => { const r = prompt('Report a problem in this room:'); if (r) await report(null, r, room.id) }}><Ico e="🛡️" /> Report</button>
            <Stats ses={ses} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="controls" onClick={() => { setReactOpen(false); setMoreOpen(false) }}>
        {set.pushToTalk ? (
          <button
            className={'cbtn' + (st.pttDown ? ' on' : ' off')}
            onPointerDown={() => ses.setPTT(true)}
            onPointerUp={() => ses.setPTT(false)}
            onPointerLeave={() => st.pttDown && ses.setPTT(false)}
            aria-label="Hold to talk"
          >
            <Ico i={st.pttDown ? Mic : MicOff} />
            <small>hold to talk</small>
          </button>
        ) : (
          <button className={'cbtn' + (st.me?.mic ? '' : ' off')} onClick={() => ses.setMic(!st.me?.mic)} aria-label="Toggle mic">
            <Ico i={st.me?.mic ? Mic : MicOff} />
          </button>
        )}
        <button className={'cbtn' + (st.me?.cam ? '' : ' off')} onClick={() => ses.setCam(!st.me?.cam)} aria-label="Toggle camera">
          <Ico i={st.me?.cam ? VideoIcon : VideoOff} />
        </button>
        <button className={'cbtn' + (st.localScreen ? ' on' : '')} onClick={() => ses.shareScreen(!st.localScreen)} aria-label="Share screen">
          <Ico i={ScreenShare} />
        </button>
        <button className={'cbtn' + (st.me?.hand ? ' on' : '')} onClick={() => ses.setHand(!st.me?.hand)} aria-label="Raise hand">
          <Ico i={Hand} />
        </button>
        <button className="cbtn" onClick={(e) => { e.stopPropagation(); setReactOpen(!reactOpen); setMoreOpen(false) }} aria-label="React">
          <Ico i={Smile} />
        </button>
        <button className={'cbtn' + (panel === 'chat' ? ' on' : '')} onClick={() => setPanel(panel === 'chat' ? null : 'chat')} aria-label="Chat">
          <Ico i={MessageCircle} />{st.unreadChat > 0 && <span className="badge">{st.unreadChat}</span>}
        </button>
        <button className={'cbtn' + (panel === 'activities' ? ' on' : '')} onClick={() => setPanel(panel === 'activities' ? null : 'activities')} aria-label="Activities">
          <Ico i={Dices} />
        </button>
        {ses.room.mode === 'workout' && (
          <button className={'cbtn coach' + (coachOpen ? ' on' : '')} onClick={() => setCoachOpen(true)} aria-label="Form coach" title="Form coach: track your reps and form">
            <Ico i={PersonStanding} />
          </button>
        )}
        <button className={'cbtn' + (panel === 'people' ? ' on' : '')} onClick={() => setPanel(panel === 'people' ? null : 'people')} aria-label="People">
          <Ico i={Users} />{hands.length > 0 && <span className="badge"><Ico e="✋" />{hands.length}</span>}
        </button>
        <button className="cbtn" onClick={(e) => { e.stopPropagation(); setMoreOpen(!moreOpen); setReactOpen(false) }} aria-label="More">
          <Ico i={Ellipsis} />
        </button>
        <button className="cbtn red" onClick={leave} aria-label="Leave">
          <Ico i={PhoneOff} />
        </button>
        {ses.room.mode === 'workout' && <FormCoachModal ses={ses} open={coachOpen} onClose={() => setCoachOpen(false)} />}
      </div>
    </motion.div>
  )
}

function MiniTimer({ ses }: { ses: RoomSession }) {
  return (
    <TimerView ses={ses} mini />
  )
}

function Stats({ ses }: { ses: RoomSession }) {
  const [s, setS] = useState<Record<string, Awaited<ReturnType<RoomSession['engine']['stats']>>[string]>>({})
  useEffect(() => {
    const t = setInterval(() => ses.engine.stats().then(setS), 2000)
    return () => clearInterval(t)
  }, [])
  const peers = ses.store.get().peers
  const vals = Object.entries(s)
  if (!vals.length) return null
  return (
    <div className="tiny sub" style={{ marginTop: 4 }}>
      {vals.map(([id, v]) => (
        <div key={id}>
          <Ico e="📶" /> <b>{peers[id]?.name || '…'}</b>: {v.state === 'connected' ? (v.rtt != null ? `${Math.round(v.rtt)} ms ping (${pingWord(v.rtt).word})` : 'connected') : v.state}
          {v.route && ` · ${v.route === 'direct' ? 'direct' : 'through relay'}`}{v.net && ` · ${v.net === 'cellular' ? 'cell' : v.net}`}
          {v.loss != null && ` · ${v.loss < 0.5 ? 'no' : v.loss.toFixed(1) + '%'} loss`}{v.jitter != null && ` · ±${Math.round(v.jitter)} ms`}
          {v.res && ` · ${v.res}${v.fps ? ` ${Math.round(v.fps)}fps` : ''}`}
          {v.kbpsIn != null && ` · ↓${Math.round(v.kbpsIn)} ↑${Math.round(v.kbpsOut || 0)} kbps`}
        </div>
      ))}
    </div>
  )
}

function PeoplePanel({ ses, hands, myRank }: { ses: RoomSession; hands: Participant[]; myRank: number }) {
  const st = ses.store.use()
  const shared = ses.shared.use()
  const friends = app.use((s) => s.friends)
  const all = [st.me!, ...Object.values(st.peers)].filter(Boolean)
  const mod = async (uid: string, action: string, arg?: string) => {
    const { error } = await sb.rpc('zt_moderate', { p_room: ses.room.id, p_target: uid, p_action: action, p_arg: arg ?? null })
    if (error) return toast(error.message, '⚠️')
    if (action === 'kick' || action === 'ban') ses.force(uid, 'kick')
    if (action === 'mute') ses.force(uid, 'mute')
    if (action === 'role') ses.force(uid, 'role', { role: arg })
    toast('Done', '🛡️')
  }
  return (
    <div className="col">
      {hands.length > 0 && (
        <div className="card">
          <b><Ico e="✋" /> Hands up</b>
          {hands.map((h, i) => (
            <div key={h.peerId} className="row between small" style={{ marginTop: 6 }}>
              <span>{i + 1}. {h.avatar} {h.name}</span>
              {(myRank >= 2 || h.uid === ses.meProfile.id) && <button className="chip" onClick={() => (h.uid === ses.meProfile.id ? ses.setHand(false) : ses.force(h.uid, 'lower-hand'))}>Lower</button>}
            </div>
          ))}
        </div>
      )}
      {myRank >= 2 && (
        <div className="row wrap">
          <button className="btn sm" onClick={() => ses.force('*', 'mute')}><Ico e="🔇" /> Mute everyone</button>
          <button className={'btn sm' + (shared.stage ? ' primary' : '')} onClick={() => ses.dispatch({ t: 'stage/set', on: !shared.stage })}><Ico e="🎤" /> {shared.stage ? 'End stage' : 'Stage mode'}</button>
          {shared.spotlight && <button className="btn sm" onClick={() => ses.dispatch({ t: 'spotlight/set', uid: null })}>Clear spotlight</button>}
        </div>
      )}
      {all.map((p) => {
        const isMe = p.uid === ses.meProfile.id
        const f = friends.find((x) => x.profile.id === p.uid)?.profile
        return (
          <div key={p.peerId} className="card" style={{ padding: 10 }}>
            <div className="row">
              <Avatar emoji={p.avatar} color={p.color} size={36} url={isMe ? ses.meProfile.avatar_url : f?.avatar_url} uid={p.uid} flair={p.flair} />
              <div className="grow" style={{ minWidth: 0 }}>
                <b><Name p={{ display_name: p.name, flair: p.flair }} />{isMe && ' (you)'}</b>
                <div className="tiny sub">
                  {p.role === 'owner' ? <><Ico e="👑" /> Owner</> : p.role === 'admin' ? <><Ico e="⭐" /> Admin</> : p.role === 'mod' ? <><Ico e="🛡️" /> Mod</> : 'Member'} <Ico i={p.mic ? Mic : MicOff} /> {p.cam && <Ico i={VideoIcon} />} {p.screenId && <Ico i={ScreenShare} />}
                  {p.playing && <> · <Ico e="🎮" /> {p.playing}</>}
                </div>
                {f && <NowPlayingLine p={f} compact />}
              </div>
            </div>
            {!isMe && myRank >= 2 && roleRank(p.role) < myRank && (
              <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>
                <button className="chip" onClick={() => mod(p.uid, 'mute', '5')}><Ico e="🔇" /> Mute 5m</button>
                <button className="chip" onClick={() => ses.force(p.uid, 'cam-off')}><Ico i={VideoOff} /> Cam off</button>
                <button className="chip" onClick={() => ses.dispatch({ t: 'spotlight/set', uid: p.uid })}><Ico e="🔦" /> Spotlight</button>
                {shared.stage && roleRank(p.role) < 2 && (shared.stage.speakers.includes(p.uid) ? (
                  <button className="chip" onClick={() => ses.dispatch({ t: 'stage/speaker', uid: p.uid, on: false })}><Ico e="⬇️" /> Move to audience</button>
                ) : (
                  <button className="chip" onClick={() => { ses.dispatch({ t: 'stage/speaker', uid: p.uid, on: true }); ses.force(p.uid, 'lower-hand') }}><Ico e="🎤" /> Invite to speak</button>
                ))}
                {myRank >= 3 && p.role !== 'mod' && <button className="chip" onClick={() => mod(p.uid, 'role', 'mod')}><Ico e="🛡️" /> Make mod</button>}
                {myRank >= 3 && p.role === 'mod' && <button className="chip" onClick={() => mod(p.uid, 'role', 'member')}>Remove mod</button>}
                {myRank >= 4 && p.role !== 'admin' && <button className="chip" onClick={() => mod(p.uid, 'role', 'admin')}><Ico e="⭐" /> Make admin</button>}
                <button className="chip" onClick={() => confirm(`Kick ${p.name}?`) && mod(p.uid, 'kick')}><Ico i={Footprints} /> Kick</button>
                <button className="chip" style={{ borderColor: 'var(--danger)' }} onClick={() => confirm(`Ban ${p.name} from this room?`) && mod(p.uid, 'ban')}><Ico e="🚫" /> Ban</button>
              </div>
            )}
          </div>
        )
      })}
      <div className="tiny sub">Level {levelFor(ses.meProfile.xp)} · you earn 1 XP per minute here</div>
    </div>
  )
}

void sfx
