import type { RealtimeChannel } from '@supabase/supabase-js'
import { sb, privateChannel, roleRank, type Room, type Profile } from '../lib/supabase'
import { createStore } from '../lib/store'
import { settings } from '../lib/settings'
import { uid, saveMsg, addMsg, type LocalMsg } from '../lib/db'
import { playJoin, sfx, SOUNDBOARD, vibrate } from '../lib/sounds'
import { P2PEngine, type CallEngine, type Signal } from './engine'
import { loadIce, loadRelayDay, relayOverNow } from './ice'
import { getMic, getCam, voiceFx, backgroundFx, levelMeter, type VoicePipe, type VideoPipe } from './media'
import { reduce, emptyShared, type Action, type Shared } from './shared'
import { app, canSend, chatXp, refreshMe, cleanCard } from '../lib/app'
import { loadRoomChat, watchRoomChat, sayRoom } from '../lib/roomchat'
import type { GameCard } from '../lib/commands'
import { restrictionOf } from '../ui/Moderation'

const toastEv = (text: string, icon: string) => window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text, icon } }))
/** app-wide mute / timeout / ban set by staff (not the room-level mute) */
const appBlocked = () => restrictionOf(app.get().me)

export type Participant = {
  peerId: string
  uid: string
  name: string
  avatar: string
  color: string
  mic: boolean
  cam: boolean
  hand: number | null
  screenId: string | null
  playing: string
  bday: string | null
  lvl?: number
  photo?: string | null
  flair?: import('../lib/shop').Flair
  joinSound: string
  group: string
  joinedAt: number
  role: string
  away: boolean
  recording: boolean
  /** past today's relay limit: friends send them no video over the relay (voice keeps going) */
  relayVoice?: boolean
}
export type RemoteMedia = { streams: MediaStream[]; state: string }
export const camOf = (p: Participant | undefined, m: RemoteMedia | undefined) => m?.streams.find((s) => s.id !== p?.screenId) || null
export const screenOf = (p: Participant | undefined, m: RemoteMedia | undefined) => (p?.screenId ? m?.streams.find((s) => s.id === p.screenId) || null : null)
export type Reaction = { id: string; emoji: string; from: string; name: string; x: number }
export type Caption = { from: string; name: string; text: string; at: number }

export type CallState = {
  status: 'idle' | 'joining' | 'live' | 'left'
  me: Participant | null
  peers: Record<string, Participant> // by peerId
  media: Record<string, RemoteMedia> // by peerId
  localCam: MediaStream | null
  localScreen: MediaStream | null
  levels: Record<string, number> // peerId or 'me'
  chat: LocalMsg[]
  reactions: Reaction[]
  captions: Record<string, Caption>
  role: string
  mutedUntil: number | null
  pttDown: boolean
  error: string | null
  unreadChat: number
  /** links that are voice-only right now because of the daily relay limit (by peerId) */
  voiceOnly: Record<string, boolean>
  /** I'm past today's relay limit */
  relayOver: boolean
}

/** Shape-check a chat line that came over the room channel. */
function cleanRoomMsg(raw: any, roomId: string): LocalMsg | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.from !== 'string') return null
  return {
    ...raw,
    id: raw.id.slice(0, 80),
    thread: 'room:' + roomId,
    text: typeof raw.text === 'string' ? raw.text.slice(0, 4000) : '',
    name: typeof raw.name === 'string' ? raw.name.slice(0, 60) : '',
    ts: Number.isFinite(raw.ts) ? Math.min(raw.ts, Date.now() + 60000) : Date.now(),
    game: raw.kind === 'game' ? cleanCard(raw.game) : undefined,
    mine: false
  }
}

const ROOM_EVENTS = ['sig', 'chat', 'react', 'sound', 'act', 'state-req', 'state-full', 'caption', 'hist-req', 'hist']

export class RoomSession {
  peerId = uid()
  room: Room
  meProfile: Profile
  ch!: RealtimeChannel
  /** server-only control channel: mod actions arrive here, checked by zt_room_force / zt_room_stage */
  ctl?: RealtimeChannel
  engine: CallEngine
  store = createStore<CallState>({
    status: 'idle',
    me: null,
    peers: {},
    media: {},
    localCam: null,
    localScreen: null,
    levels: {},
    chat: [],
    reactions: [],
    captions: {},
    role: 'member',
    mutedUntil: null,
    pttDown: false,
    error: null,
    unreadChat: 0,
    voiceOnly: {},
    relayOver: false
  })
  shared = createStore<Shared>(emptyShared())
  private rawMic: MediaStreamTrack | null = null
  private rawCam: MediaStreamTrack | null = null
  private voicePipe: VoicePipe | null = null
  private videoPipe: VideoPipe | null = null
  private meters = new Map<string, ReturnType<typeof levelMeter>>()
  private timers: number[] = []
  private lowBattery = false // battery under 20% during this call: send less video, just for now
  private joinedAt = Date.now()
  private loggedAt = Date.now()
  private recog: any = null
  private gotState = false
  private left = false
  chatOpen = false
  facing: 'user' | 'environment' = 'user'

  constructor(room: Room, me: Profile) {
    this.room = room
    this.meProfile = me
    this.engine = new P2PEngine(this.peerId, {
      sendSignal: (to, sig) => this.send('sig', { to, from: this.peerId, sig }),
      onStream: (peerId, stream) => this.onRemoteStream(peerId, stream),
      onStreamRemoved: (peerId, streamId) => {
        const m = this.store.get().media[peerId]
        if (m) this.setMedia(peerId, { streams: m.streams.filter((s) => s.id !== streamId) })
      },
      onState: (peerId, state) => this.setMedia(peerId, { state })
    })
    if (import.meta.env.DEV) (window as any).__ses = this // test hook
  }

  // ---------- lifecycle ----------
  async join(opts: { mic: boolean; cam: boolean }) {
    this.store.set({ status: 'joining' })
    const ice = loadIce() // relay passwords, fetched while the camera starts
    void loadRelayDay()
    window.addEventListener('zeet:relay-over', this.onRelayOver)
    const { data: mem } = await sb.from('zt_room_members').select('role, muted_until').eq('room_id', this.room.id).eq('user_id', this.meProfile.id).maybeSingle()
    const mutedUntil = mem?.muted_until ? Date.parse(mem.muted_until) : null
    this.store.set({ role: mem?.role || 'member', mutedUntil: mutedUntil && mutedUntil > Date.now() ? mutedUntil : null })
    if (this.left) return
    try {
      this.rawMic = await getMic()
    } catch (e) {
      this.store.set({ error: 'Microphone blocked: you can still listen and chat.' })
    }
    if (this.left) return this.releaseMedia()
    if (opts.cam) {
      try {
        this.rawCam = await getCam()
      } catch {
        this.store.set({ error: 'Camera blocked or busy.' })
      }
    }
    if (this.left) return this.releaseMedia()
    await this.applyAudioPipeline()
    await this.applyVideoPipeline()
    await ice
    if (this.left) return this.releaseMedia()
    const micOn = opts.mic && !!this.rawMic && !this.store.get().mutedUntil && !settings.get().pushToTalk
    this.setTrackEnabled('audio', micOn)

    const me: Participant = {
      peerId: this.peerId,
      uid: this.meProfile.id,
      name: this.meProfile.display_name,
      avatar: this.meProfile.avatar,
      color: this.meProfile.color,
      mic: micOn,
      cam: !!this.rawCam,
      hand: null,
      screenId: null,
      playing: this.meProfile.playing,
      bday: this.meProfile.birthday ? this.meProfile.birthday.slice(5) : null,
      lvl: Math.floor(Math.sqrt(Math.max(0, this.meProfile.xp) / 10)) + 1,
      photo: this.meProfile.avatar_url,
      flair: this.meProfile.flair || {},
      joinSound: this.meProfile.join_sound,
      group: '',
      joinedAt: Date.now(),
      role: this.store.get().role,
      away: false,
      recording: false,
      relayVoice: relayOverNow()
    }
    this.store.set({ me, relayOver: !!me.relayVoice })
    this.engine.setVoiceOnly(!!me.relayVoice)

    const ch = await privateChannel('zt-room-' + this.room.id, { presence: { key: this.peerId }, broadcast: { self: false, ack: false } })
    if (this.left) {
      sb.removeChannel(ch)
      return this.releaseMedia()
    }
    this.ch = ch
    for (const ev of ROOM_EVENTS) this.ch.on('broadcast', { event: ev }, ({ payload }) => this.onEvent(ev, payload))
    this.ch.on('presence', { event: 'sync' }, () => this.onPresence())
    // A presence update (mic/cam/hand toggle) arrives as leave+join for the same key:
    // only react to real arrivals and departures.
    this.ch.on('presence', { event: 'join' }, ({ key, currentPresences, newPresences }) => {
      if (key === this.peerId || (currentPresences && currentPresences.length)) return
      for (const p of newPresences as unknown as Participant[]) if (Date.now() - p.joinedAt < 15000) {
          playJoin(p.joinSound)
          if (p.flair?.entrance) window.dispatchEvent(new CustomEvent('zeet:entrance', { detail: { id: p.flair.entrance, name: p.name } }))
        }
    })
    this.ch.on('presence', { event: 'leave' }, ({ key, currentPresences }) => {
      if (key !== this.peerId && !(currentPresences && currentPresences.length)) sfx('leave')
    })
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Could not reach the room. Check your connection.')), 12000)
      this.ch.subscribe(async (s) => {
        if (s === 'SUBSCRIBED') {
          clearTimeout(t)
          // also runs again after a network reconnect: announce my CURRENT state, not the join-time one
          await this.ch.track(this.store.get().me || me)
          resolve()
        } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
          clearTimeout(t)
          reject(new Error('You are not allowed in this room (or it was deleted).'))
        }
      })
    })
    if (this.left) {
      // Leave was tapped while we were connecting: leave() already ran, so finish the job here
      try {
        await this.ch.untrack()
        await sb.removeChannel(this.ch)
      } catch {
        /* ignore */
      }
      return this.releaseMedia()
    }
    this.store.set({ status: 'live' })
    this.joinControl()
    playJoin(this.meProfile.join_sound)
    if (this.meProfile.flair?.entrance) window.dispatchEvent(new CustomEvent('zeet:entrance', { detail: { id: this.meProfile.flair.entrance, name: this.meProfile.display_name } }))
    this.send('state-req', { from: this.peerId })
    this.send('hist-req', { from: this.peerId })
    this.startRoomChat()
    this.startLoops()
    if (settings.get().captions) this.setCaptions(true)
    this.applyBitrate()
  }

  /** the room's saved text chat: show its history, and messages sent from outside the call */
  private stopRoomChat: (() => void) | null = null
  private startRoomChat() {
    if (this.room.is_call) return
    const merge = (list: LocalMsg[]) => {
      const known = new Set(this.store.get().chat.map((m) => m.id))
      const add = list.filter((m) => !known.has(m.id))
      if (add.length) this.store.set((s) => ({ chat: [...s.chat, ...add].sort((a, b) => a.ts - b.ts).slice(-300) }))
      return add
    }
    void loadRoomChat(this.room.id, 60).then(merge)
    this.stopRoomChat = watchRoomChat(this.room.id, (m) => {
      if (merge([m]).length && !m.mine) {
        this.store.set((s) => ({ unreadChat: this.chatOpen ? 0 : s.unreadChat + 1 }))
        if (!this.shared.get().focus) sfx('message')
      }
    })
  }

  /** stop every local track/pipe we hold (used when a join is abandoned half-way) */
  private releaseMedia() {
    this.videoGen++
    this.voicePipe?.stop()
    this.videoPipe?.stop()
    this.rawMic?.stop()
    this.rawCam?.stop()
    this.voicePipe = this.videoPipe = null
    this.rawMic = this.rawCam = null
    this.engine.close()
    this.store.set({ status: 'left' })
  }

  async leave() {
    if (this.left || this.store.get().status === 'left') return
    this.left = true
    window.removeEventListener('zeet:relay-over', this.onRelayOver)
    window.dispatchEvent(new CustomEvent('zeet:left-room', { detail: this.room.id }))
    this.logTime()
    this.setCaptions(false)
    this.timers.forEach((t) => clearInterval(t))
    sb.rpc('zt_call_ping', { p_room: null }).then(() => {}, () => {})
    this.stopRoomChat?.()
    this.engine.close()
    this.voicePipe?.stop()
    this.videoPipe?.stop()
    this.rawMic?.stop()
    this.rawCam?.stop()
    this.store.get().localScreen?.getTracks().forEach((t) => t.stop())
    this.meters.forEach((m) => m.stop())
    try {
      await this.ch?.untrack()
      await sb.removeChannel(this.ch)
      if (this.ctl) await sb.removeChannel(this.ctl)
    } catch {
      /* ignore */
    }
    this.store.set({ status: 'left' })
  }

  private logTime() {
    const secs = Math.round((Date.now() - this.loggedAt) / 1000)
    this.loggedAt = Date.now()
    if (secs <= 20) return
    const others = Object.keys(this.store.get().peers).length
    sb.rpc('zt_log_time', { p_room: this.room.id, p_seconds: secs, p_with: others }).then(({ data }) => {
      refreshMe()
      if (data?.xp) window.dispatchEvent(new CustomEvent('zeet:xp', { detail: data }))
    })
  }

  /** tells the server I'm in this call (only kept if the room shows in ZeeT Chat) */
  private pingLive() { if (!this.left) sb.rpc('zt_call_ping', { p_room: this.room.id }).then(() => {}, () => {}) }

  private startLoops() {
    this.pingLive()
    this.timers.push(window.setInterval(() => this.pingLive(), 60000))
    // speaking levels
    this.timers.push(
      window.setInterval(() => {
        const levels: Record<string, number> = {}
        const { peers, media } = this.store.get()
        for (const [pid, m] of Object.entries(media)) {
          const cam = camOf(peers[pid], m)
          const key = pid + '|' + (cam?.id || '')
          if (cam && cam.getAudioTracks().length && !this.meters.has(key)) {
            for (const k of [...this.meters.keys()]) if (k.startsWith(pid + '|')) { this.meters.get(k)!.stop(); this.meters.delete(k) }
            this.meters.set(key, levelMeter(cam))
          }
        }
        this.meters.forEach((m, k) => (levels[k.split('|')[0]] = m.read()))
        this.store.set({ levels })
      }, 150)
    )
    // call report: someone who has been here 20 s but whose video never arrived. Saves one short technical note
    // per person per call (route types and states, no addresses) so a broken call can be looked into later.
    this.timers.push(window.setInterval(() => void this.checkLinks(), 5000))
    // attendance/XP every 5 minutes
    this.timers.push(window.setInterval(() => this.logTime(), 60000))
    // server-side temp mute expiry + kicks
    this.timers.push(
      window.setInterval(async () => {
        const mu = this.store.get().mutedUntil
        if (mu && Date.now() > mu) this.store.set({ mutedUntil: null })
      }, 5000)
    )
    // remove stale reactions
    this.timers.push(
      window.setInterval(() => {
        const r = this.store.get().reactions
        if (r.length) this.store.set({ reactions: r.filter((x) => Date.now() - Number(x.id.split(':')[0]) < 3500) })
      }, 1000)
    )
    // battery-aware data saver
    const nav = navigator as any
    if (nav.getBattery && settings.get().batteryAuto) {
      nav.getBattery().then((b: any) => {
        const check = () => {
          // just for this call: never flip the saved Data saver setting (it used to, and stayed on)
          const low = b.level < 0.2 && !b.charging
          if (low !== this.lowBattery) {
            this.lowBattery = low
            this.applyBitrate()
          }
        }
        b.addEventListener('levelchange', check)
        check()
      })
    }
  }

  // ---------- realtime ----------
  send(event: string, payload: Record<string, unknown>) {
    this.ch?.send({ type: 'broadcast', event, payload })
  }

  private onPresence() {
    const st = this.ch.presenceState() as Record<string, Participant[]>
    const peers: Record<string, Participant> = {}
    for (const [k, arr] of Object.entries(st)) {
      if (k === this.peerId) continue
      peers[k] = arr[arr.length - 1]
    }
    const prev = this.store.get().peers
    this.store.set({ peers })
    this.engine.setVoiceOnly(relayOverNow(), new Set(Object.values(peers).filter((p) => p.relayVoice).map((p) => p.peerId)))
    this.syncConnections()
    for (const k of Object.keys(prev)) if (!peers[k]) this.dropPeer(k)
  }

  /** connect to everyone in my breakout group (or everyone if no groups) */
  syncConnections() {
    const peers = this.store.get().peers
    const groups = this.shared.get().groups
    const myGroup = groups?.[this.meProfile.id] ?? ''
    for (const p of Object.values(peers)) {
      const theirGroup = groups?.[p.uid] ?? ''
      if (theirGroup === myGroup) this.engine.connect(p.peerId)
      else if (this.engine.peers().includes(p.peerId)) this.dropPeer(p.peerId)
    }
  }

  private dropPeer(peerId: string) {
    this.engine.disconnect(peerId)
    for (const k of [...this.meters.keys()]) if (k.startsWith(peerId + '|')) { this.meters.get(k)!.stop(); this.meters.delete(k) }
    const media = { ...this.store.get().media }
    delete media[peerId]
    this.store.set({ media })
  }

  private setMedia(peerId: string, patch: Partial<RemoteMedia>) {
    const cur = this.store.get().media[peerId] || { streams: [], state: 'new' }
    this.store.set({ media: { ...this.store.get().media, [peerId]: { ...cur, ...patch } } })
  }

  private linkSeen = new Map<string, number>()
  private linkReported = new Set<string>()
  /** my relay use passed today's limit (or a new day cleared it) */
  private onRelayOver = (e: Event) => {
    const over = !!(e as CustomEvent).detail
    if (this.left || !this.store.get().me) return
    this.store.set({ relayOver: over })
    this.updateMe({ relayVoice: over })
    this.engine.setVoiceOnly(over)
    if (over) toastEv("You've used today's relay data, so calls that need the relay are voice-only until tomorrow. Direct calls keep video.", '📶')
  }

  private async checkLinks() {
    const { peers } = this.store.get()
    const now = Date.now()
    // which links are voice-only right now (relay limit), for the tiles; also notices a new day
    if (this.store.get().me?.relayVoice && !relayOverNow()) window.dispatchEvent(new CustomEvent('zeet:relay-over', { detail: false }))
    const vo: Record<string, boolean> = {}
    for (const pid of this.engine.peers()) if (!this.engine.videoAllowed(pid)) vo[pid] = true
    const prevVo = this.store.get().voiceOnly
    if (Object.keys(vo).join() !== Object.keys(prevVo).join()) this.store.set({ voiceOnly: vo })
    for (const pid of this.engine.peers()) {
      if (!this.linkSeen.has(pid)) this.linkSeen.set(pid, now)
      if (this.linkReported.has(pid) || now - this.linkSeen.get(pid)! < 20000 || document.visibilityState !== 'visible') continue
      const r = await this.engine.report(pid)
      if (!r) continue
      const theirCam = !!peers[pid]?.cam
      if (r.conn === 'connected' && (!theirCam || r.inV > 50000)) {
        this.linkReported.add(pid) // fine: never report this one
        continue
      }
      this.linkReported.add(pid)
      const ua = navigator.userAgent
      const info = { ...r, theirCam, myCam: !!this.rawCam, secs: Math.round((now - this.linkSeen.get(pid)!) / 1000), android: /Android/.test(ua), ios: /iPhone|iPad/.test(ua), chrome: /Chrome\/(\d+)/.exec(ua)?.[1] || null, samsung: /SamsungBrowser/.test(ua), standalone: matchMedia('(display-mode: standalone)').matches, net: (navigator as any).connection?.type || null }
      void sb.rpc('zt_call_diag_add', { p_room: this.room.id, p_info: info }).then(({ error }) => error && console.warn('call report', error.message))
    }
  }

  private onRemoteStream(peerId: string, stream: MediaStream) {
    const cur = this.store.get().media[peerId]?.streams || []
    this.setMedia(peerId, { streams: [...cur.filter((s) => s.id !== stream.id), stream] })
    stream.onaddtrack = () => {
      const now = this.store.get().media[peerId]?.streams || []
      this.setMedia(peerId, { streams: [...now] })
    }
  }

  private onEvent(ev: string, p: any) {
    switch (ev) {
      case 'sig':
        if (p.to === this.peerId) this.engine.handleSignal(p.from, p.sig as Signal)
        break
      case 'chat': {
        // room broadcasts can't prove who sent them: keep them in this room's thread,
        // never mark them as mine, and never let them overwrite a stored message
        const m = cleanRoomMsg(p, this.room.id)
        if (!m || this.store.get().chat.some((x) => x.id === m.id)) break
        addMsg(m)
        this.store.set((s) => ({ chat: [...s.chat, m].slice(-300), unreadChat: this.chatOpen ? 0 : s.unreadChat + 1 }))
        if (!this.shared.get().focus) sfx('message')
        break
      }
      case 'react':
        this.addReaction(p.emoji, p.from, p.name)
        break
      case 'sound':
        if (!this.shared.get().focus) SOUNDBOARD[p.id]?.play()
        break
      case 'act': {
        // stage actions only count when they come from the server (control channel)
        if (String(p.t || '').startsWith('stage/')) break
        this.applyAction(p as Action, false)
        break
      }
      case 'state-req':
        if (this.isOldest()) this.send('state-full', { to: p.from, shared: this.shared.get() })
        break
      case 'state-full':
        if (p.to === this.peerId && !this.gotState) {
          this.gotState = true
          this.shared.set(p.shared)
          this.syncConnections()
        }
        break
      case 'hist-req':
        if (this.isOldest()) this.send('hist', { to: p.from, msgs: this.store.get().chat.slice(-60) })
        break
      case 'hist':
        if (p.to === this.peerId) {
          const known = new Set(this.store.get().chat.map((m) => m.id))
          const add = (Array.isArray(p.msgs) ? p.msgs : []).map((m: unknown) => cleanRoomMsg(m, this.room.id)).filter((m: LocalMsg | null): m is LocalMsg => !!m && !known.has(m.id))
          add.forEach((m: LocalMsg) => addMsg(m))
          this.store.set((s) => ({ chat: [...add, ...s.chat].sort((a, b) => a.ts - b.ts).slice(-300) }))
        }
        break
      case 'caption':
        this.store.set((s) => ({ captions: { ...s.captions, [p.from]: { from: p.from, name: p.name, text: p.text, at: Date.now() } } }))
        break
    }
  }

  private isOldest() {
    const me = this.store.get().me
    if (!me) return false
    return Object.values(this.store.get().peers).every((p) => p.joinedAt > me.joinedAt || (p.joinedAt === me.joinedAt && p.peerId > me.peerId))
  }

  // ---------- server control channel ----------
  private async joinControl() {
    const ctl = await privateChannel('zt-roomctl-' + this.room.id)
    if (this.left) return void sb.removeChannel(ctl)
    this.ctl = ctl
    ctl.on('broadcast', { event: 'force' }, ({ payload }) => this.onForce(payload))
    ctl.on('broadcast', { event: 'act' }, ({ payload }) => {
      if (payload?._by !== this.meProfile.id) this.applyAction(payload as Action, false)
    })
    ctl.subscribe()
  }
  private async onForce(p: { target: string; what: string; by: string; name: string; role?: string }) {
    if (p.by === this.meProfile.id) return
    if (p.target !== this.meProfile.id && p.target !== '*') return
    if (p.what === 'mute') {
      this.setMic(false)
      window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: `${p.name} muted you`, icon: '🔇' } }))
    } else if (p.what === 'cam-off') {
      this.setCam(false)
    } else if (p.what === 'kick') {
      window.dispatchEvent(new CustomEvent('zeet:kicked', { detail: { room: this.room.id, by: p.name } }))
    } else if (p.what === 'lower-hand') {
      this.setHand(false)
    } else if (p.what === 'role') {
      // read the real role back from the server instead of trusting the message
      const { data } = await sb.from('zt_room_members').select('role').eq('room_id', this.room.id).eq('user_id', this.meProfile.id).maybeSingle()
      const role = data?.role || 'member'
      this.store.set({ role })
      this.updateMe({ role })
    }
  }

  // ---------- shared actions ----------
  dispatch(a: Action) {
    if (a.t.startsWith('stage/')) {
      // stage control is mods-only: the server checks and tells everyone
      sb.rpc('zt_room_stage', { p_room: this.room.id, p_action: a }).then(({ error }) => {
        if (error) window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: error.message, icon: '⚠️' } }))
        else this.applyAction(a, true)
      })
      return
    }
    this.applyAction(a, true)
    this.send('act', { ...(a as unknown as Record<string, unknown>), _from: this.peerId })
  }
  private applyAction(a: Action, local: boolean) {
    const before = this.shared.get()
    const after = reduce(before, a)
    this.shared.set(after)
    if (a.t === 'groups/set') this.syncConnections()
    if (!local) {
      if (a.t === 'ready/start') {
        sfx('knock')
        vibrate(200)
      }
      if (a.t === 'roll/set' || a.t === 'spin/set') sfx('tick')
    }
  }

  // ---------- my state ----------
  updateMe(patch: Partial<Participant>) {
    const me = { ...this.store.get().me!, ...patch }
    this.store.set({ me })
    this.ch?.track(me)
  }

  private setTrackEnabled(kind: 'audio' | 'video', on: boolean) {
    if (kind === 'audio') {
      if (this.rawMic) this.rawMic.enabled = on
      if (this.voicePipe) this.voicePipe.track.enabled = on
    } else {
      if (this.rawCam) this.rawCam.enabled = on
      if (this.videoPipe) this.videoPipe.track.enabled = on
    }
  }

  /** in stage mode, people who aren't hosts or invited speakers just listen */
  isListener(uid = this.meProfile.id, role = this.store.get().role) {
    const stage = this.shared.get().stage
    return !!stage && roleRank(role) < 2 && !stage.speakers.includes(uid)
  }

  async setMic(on: boolean) {
    if (on && this.isListener()) {
      window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'This is a stage. Raise your hand ✋ to ask to speak.', icon: '🎤' } }))
      return
    }
    if (on && (this.store.get().mutedUntil || appBlocked())) {
      toastEv(appBlocked() ? "Staff muted you, so you can't talk right now" : 'A mod muted you for a bit', '🔇')
      return
    }
    if (on && !this.rawMic) {
      try {
        this.rawMic = await getMic()
        await this.applyAudioPipeline()
      } catch {
        window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Microphone is blocked. Allow it in your browser settings.', icon: '🎙️' } }))
        return
      }
    }
    this.setTrackEnabled('audio', on)
    this.updateMe({ mic: on })
  }

  async setCam(on: boolean) {
    if (on && this.isListener()) {
      window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Only speakers can turn their camera on during a stage.', icon: '🎤' } }))
      return
    }
    if (on) {
      if (!this.rawCam || this.rawCam.readyState === 'ended') {
        try {
          this.rawCam = await getCam(this.facing)
        } catch {
          window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Camera is blocked or busy', icon: '📷' } }))
          return
        }
        await this.applyVideoPipeline()
      }
      this.setTrackEnabled('video', true)
    } else {
      // stop the camera completely so the light goes off and no data is sent
      this.videoPipe?.stop()
      this.videoPipe = null
      this.rawCam?.stop()
      this.rawCam = null
      this.engine.setVideo(null)
      this.store.set({ localCam: null })
    }
    this.updateMe({ cam: on })
  }

  async flipCamera() {
    this.facing = this.facing === 'user' ? 'environment' : 'user'
    if (this.store.get().me?.cam) {
      const prev = this.facing === 'user' ? 'environment' : 'user'
      this.rawCam?.stop()
      try {
        this.rawCam = await getCam(this.facing)
      } catch {
        this.facing = prev
        try {
          this.rawCam = await getCam(prev)
        } catch {
          this.rawCam = null
          window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Could not switch camera', icon: '📷' } }))
          return this.setCam(false)
        }
        window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'No other camera available', icon: '📷' } }))
      }
      await this.applyVideoPipeline()
    }
  }

  async applyAudioPipeline() {
    this.voicePipe?.stop()
    this.voicePipe = null
    if (!this.rawMic) return this.engine.setAudio(null)
    const fx = settings.get().voiceFx
    this.voicePipe = voiceFx(this.rawMic, fx)
    const t = this.voicePipe?.track || this.rawMic
    t.enabled = this.store.get().me?.mic ?? this.rawMic.enabled
    this.engine.setAudio(t)
    this.meters.get('me')?.stop()
    this.meters.set('me', levelMeter(new MediaStream([this.rawMic])))
  }

  private videoGen = 0
  async applyVideoPipeline() {
    const gen = ++this.videoGen
    this.videoPipe?.stop()
    this.videoPipe = null
    if (!this.rawCam) {
      this.engine.setVideo(null)
      this.store.set({ localCam: null })
      return
    }
    const cam = this.rawCam
    const s = settings.get()
    let pipe: VideoPipe | null = null
    try {
      pipe = await backgroundFx(cam, s.bgEffect, s.bgColor)
    } catch (e) {
      console.warn('background effect failed', e)
      window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Background effect could not load on this device', icon: '🖼️' } }))
    }
    // a newer call (effect toggled again, camera turned off/flipped, or we left) wins: drop this result
    if (gen !== this.videoGen || this.rawCam !== cam || this.left) {
      pipe?.stop()
      return
    }
    this.videoPipe = pipe
    const t = this.videoPipe?.track || this.rawCam
    this.engine.setVideo(t)
    this.store.set({ localCam: new MediaStream([t]) })
  }

  async switchDevices() {
    if (this.rawMic) {
      this.rawMic.stop()
      this.rawMic = await getMic().catch(() => null)
      await this.applyAudioPipeline()
    }
    if (this.rawCam) {
      this.rawCam.stop()
      this.rawCam = await getCam().catch(() => null)
      await this.applyVideoPipeline()
    }
  }

  applyBitrate() {
    const s = settings.get()
    const n = Math.max(1, Object.keys(this.store.get().peers).length)
    const saver = s.dataSaver || this.lowBattery
    const base = saver ? 250 : s.videoQuality === 'high' ? 4000 : s.videoQuality === 'medium' ? 2200 : 600
    // mesh: everyone uploads one copy per friend, so share the upload between them
    let kbps = Math.max(saver ? 150 : 450, Math.round(base / Math.sqrt(n)))
    let scale = saver ? 2 : 1
    // 4 or more people: everyone sends a smaller picture (tiles are small anyway), saving data on both ends
    // and on the relay. 6 or more: smaller still.
    if (n + 1 >= 4) {
      kbps = Math.min(kbps, n + 1 >= 6 ? 250 : 400)
      scale = Math.max(scale, 2)
    }
    this.engine.setVideoBitrate(kbps, scale)
    this.engine.setRelayCap(s.relayQuality === 'same' ? null : s.relayQuality === 'medium' ? { kbps: 800, scale: 1 } : { kbps: 350, scale: 2 })
  }

  async shareScreen(on: boolean, hiFps = false) {
    if (on && (this.isListener() || appBlocked())) {
      toastEv(this.isListener() ? 'Only speakers can share their screen during a stage.' : "You can't share your screen right now", '🖥️')
      return
    }
    if (on) {
      try {
        const st = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: hiFps ? 60 : 30 }, audio: true })
        st.getVideoTracks()[0].onended = () => this.shareScreen(false)
        this.engine.setScreen(st)
        this.store.set({ localScreen: st })
        this.updateMe({ screenId: st.id })
      } catch {
        /* cancelled */
      }
    } else {
      this.store.get().localScreen?.getTracks().forEach((t) => t.stop())
      this.engine.setScreen(null)
      this.store.set({ localScreen: null })
      this.updateMe({ screenId: null })
    }
  }

  setHand(up: boolean) {
    this.updateMe({ hand: up ? Date.now() : null })
    if (up) {
      this.send('react', { emoji: '✋', from: this.meProfile.id, name: this.meProfile.display_name })
      sfx('hand')
    }
  }

  setPTT(down: boolean) {
    if (!settings.get().pushToTalk || this.store.get().mutedUntil) return
    if (down && (this.isListener() || appBlocked())) return
    this.store.set({ pttDown: down })
    this.setTrackEnabled('audio', down)
    this.updateMe({ mic: down })
  }

  // ---------- chat / reactions / sounds ----------
  async sendChat(text: string, kind: LocalMsg['kind'] = 'text', data?: string) {
    if (appBlocked()) {
      toastEv("You can't send messages right now", '🔇')
      return
    }
    if (!canSend()) return
    const m: LocalMsg = { id: uid(), thread: 'room:' + this.room.id, from: this.meProfile.id, name: this.meProfile.display_name, avatar: this.meProfile.avatar, bubble: this.meProfile.flair?.bubble, text, kind, data, ts: Date.now(), mine: true }
    await saveMsg(m)
    this.store.set((s) => ({ chat: [...s.chat, m].slice(-300) }))
    this.send('chat', m as unknown as Record<string, unknown>)
    chatXp()
    // text, GIFs and stickers are saved in the room's text chat (which also files the safety record);
    // photos only go to the people in the call, so the sender files the safety record for them
    if (kind === 'image' || this.room.is_call) sb.rpc('zt_log_room_chat', { p_room: this.room.id, p_text: text, p_kind: kind }).then(() => {}, () => {})
    else void sayRoom(this.room.id, m).then((why) => why && toastEv(why, '⚠️'))
  }
  /** a slash-command card everyone in the room sees */
  async sendCard(card: GameCard) {
    if (appBlocked()) {
      toastEv("You can't send messages right now", '🔇')
      return
    }
    const m: LocalMsg = { id: uid(), thread: 'room:' + this.room.id, from: this.meProfile.id, name: this.meProfile.display_name, avatar: this.meProfile.avatar, text: card.title + ': ' + card.text, kind: 'game', game: { ...card, by: this.meProfile.id, byName: this.meProfile.display_name }, ts: Date.now(), mine: true }
    await saveMsg(m)
    this.store.set((s) => ({ chat: [...s.chat, m].slice(-300) }))
    this.send('chat', m as unknown as Record<string, unknown>)
    if (this.room.is_call) sb.rpc('zt_log_room_chat', { p_room: this.room.id, p_text: m.text, p_kind: 'text' }).then(() => {}, () => {})
    else void sayRoom(this.room.id, m).then((why) => why && toastEv(why, '⚠️'))
  }
  /** a card only I see (bot replies) */
  localCard(card: GameCard) {
    const m: LocalMsg = { id: uid(), thread: 'room:' + this.room.id, from: this.meProfile.id, text: card.text, kind: 'game', game: card, ts: Date.now(), mine: true }
    this.store.set((s) => ({ chat: [...s.chat, m].slice(-300) }))
  }
  react(emoji: string) {
    this.addReaction(emoji, this.meProfile.id, this.meProfile.display_name)
    this.send('react', { emoji, from: this.meProfile.id, name: this.meProfile.display_name })
  }
  private addReaction(emoji: string, from: string, name: string) {
    const r: Reaction = { id: Date.now() + ':' + uid(), emoji, from, name, x: 10 + Math.random() * 80 }
    this.store.set((s) => ({ reactions: [...s.reactions, r].slice(-40) }))
  }
  playSound(id: string) {
    SOUNDBOARD[id]?.play()
    this.send('sound', { id })
  }

  // ---------- moderation ----------
  force(target: string, what: 'mute' | 'cam-off' | 'kick' | 'lower-hand' | 'role', extra: { role?: string } = {}) {
    sb.rpc('zt_room_force', { p_room: this.room.id, p_target: target, p_what: what, p_role: extra.role ?? null }).then(({ error }) => {
      if (error) window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: error.message, icon: '⚠️' } }))
    })
  }

  // ---------- live captions (Web Speech API) ----------
  setCaptions(on: boolean) {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!on) {
      try {
        this.recog?.stop()
      } catch {
        /* ignore */
      }
      this.recog = null
      return true
    }
    if (!SR) return false
    if (this.recog) return true // already listening: never run two recognizers
    const r = new SR()
    r.continuous = true
    r.interimResults = true
    r.lang = navigator.language || 'en-US'
    r.onresult = (e: any) => {
      if (!this.store.get().me?.mic) return
      const res = e.results[e.results.length - 1]
      const text = res[0].transcript
      this.send('caption', { from: this.meProfile.id, name: this.meProfile.display_name, text })
      this.store.set((s) => ({ captions: { ...s.captions, [this.meProfile.id]: { from: this.meProfile.id, name: 'You', text, at: Date.now() } } }))
    }
    r.onend = () => {
      if (this.recog === r) {
        try {
          r.start()
        } catch {
          /* ignore */
        }
      }
    }
    this.recog = r
    try {
      r.start()
    } catch {
      return false
    }
    return true
  }

  allStreamsForRecording() {
    const streams: MediaStream[] = []
    for (const m of Object.values(this.store.get().media)) streams.push(...m.streams.filter((s) => s.getAudioTracks().length))
    if (this.rawMic) streams.push(new MediaStream([this.rawMic]))
    return streams
  }
}

