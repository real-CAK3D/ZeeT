// The call engine is behind this interface so the peer-to-peer mesh can be
// swapped for an SFU (LiveKit) later without touching the UI.
export type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }

export interface CallEngine {
  /** start (or keep) a connection with a remote peer */
  connect(peerId: string): void
  disconnect(peerId: string): void
  handleSignal(from: string, sig: Signal): void
  setAudio(track: MediaStreamTrack | null): void
  setVideo(track: MediaStreamTrack | null): void
  setScreen(stream: MediaStream | null): void
  setVideoBitrate(maxKbps: number, scaleDown: number): void
  /** extra video cap for links that go through the relay, or null for none */
  setRelayCap(cap: { kbps: number; scale: number } | null): void
  relayedPeers(): string[]
  /** daily relay limit: no video on relayed links when I'm over (me) or they are (peers) */
  setVoiceOnly(me: boolean, peers?: Set<string>): void
  videoAllowed(peerId: string): boolean
  peers(): string[]
  stats(): Promise<Record<string, { rtt?: number; kbpsIn?: number; kbpsOut?: number; state: string; route?: 'direct' | 'relay'; net?: string; loss?: number; jitter?: number; res?: string; fps?: number }>>
  /** technical note about one link (route types and states, no addresses) */
  report(peerId: string): Promise<{ conn: string; inV: number; [k: string]: unknown } | null>
  close(): void
}

export type EngineEvents = {
  onStream: (peerId: string, stream: MediaStream) => void
  onStreamRemoved: (peerId: string, streamId: string) => void
  onState: (peerId: string, state: RTCPeerConnectionState) => void
  sendSignal: (to: string, sig: Signal) => void
}

import { hasRelay, iceServers, loadIce, reportRelay } from './ice'

/** test switch: localStorage 'zeet:forceRelay' = '1' sends every call through the relay */
const forceRelay = () => { try { return localStorage.getItem('zeet:forceRelay') === '1' } catch { return false } }

/** Start calls sharp: Chrome/Android otherwise begin video at ~300 kbps and take a while to climb,
 *  which looks blurry and foggy. These hints in the remote description set the starting bitrate. */
function sharpen(d: RTCSessionDescriptionInit): RTCSessionDescriptionInit {
  if (!d.sdp) return d
  const lines = d.sdp.split('\r\n')
  const video: string[] = []
  let inVideo = false
  for (const l of lines) {
    if (l.startsWith('m=')) inVideo = l.startsWith('m=video')
    const m = inVideo && /^a=rtpmap:(\d+) (VP8|VP9|H264|AV1)\//i.exec(l)
    if (m) video.push(m[1])
  }
  const out = lines.map((l) => {
    const m = /^a=fmtp:(\d+) (.*)$/.exec(l)
    if (m && video.includes(m[1]) && !l.includes('x-google-start-bitrate')) return l + ';x-google-start-bitrate=1800;x-google-min-bitrate=600'
    return l
  })
  return { ...d, sdp: out.join('\r\n') }
}

class Peer {
  pc: RTCPeerConnection
  makingOffer = false
  ignoreOffer = false
  audioSender: RTCRtpSender | null = null
  videoSender: RTCRtpSender | null = null
  screenSenders: RTCRtpSender[] = []
  lastBytes = 0
  lastSent = 0
  lastLost = 0
  lastGot = 0
  lastTs = 0
  /** this link goes through the relay (TURN) right now */
  relayed = false
  relayBytes = 0
  constructor(public id: string, public polite: boolean, private ev: EngineEvents) {
    this.pc = new RTCPeerConnection({ iceServers: iceServers(), bundlePolicy: 'max-bundle', iceTransportPolicy: forceRelay() ? 'relay' : 'all' })
    this.dog = window.setInterval(() => void this.watch(), 3000)
    this.pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true
        await this.pc.setLocalDescription()
        this.ev.sendSignal(this.id, { description: this.pc.localDescription!.toJSON() })
      } catch (e) {
        console.warn('negotiation', e)
      } finally {
        this.makingOffer = false
      }
    }
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        const t = candidate.type || 'x'
        this.localTypes[t] = (this.localTypes[t] || 0) + 1
        this.ev.sendSignal(this.id, { candidate: candidate.toJSON() })
      }
    }
    this.pc.onicecandidateerror = (e: any) => {
      if (this.iceErrors.length < 6) this.iceErrors.push(e.errorCode + ' ' + String(e.url || '').split('?')[0].replace(/:\d+$/, ''))
    }
    const seen = new Set<string>()
    this.pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track])
      if (!seen.has(stream.id)) {
        seen.add(stream.id)
        stream.onremovetrack = () => {
          if (stream.getTracks().length === 0) {
            seen.delete(stream.id)
            this.ev.onStreamRemoved(this.id, stream.id)
          }
        }
      }
      this.ev.onStream(this.id, stream)
    }
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState
      this.ev.onState(this.id, s)
      if (s === 'failed') this.pc.restartIce()
      // keep retrying while the link is down (one restart offer can get lost when the network switches)
      if ((s === 'failed' || s === 'disconnected') && !this.retry) {
        this.retry = window.setInterval(() => {
          const now = this.pc.connectionState
          if (now === 'connected' || now === 'closed') {
            clearInterval(this.retry)
            this.retry = 0
          } else if (now === 'failed' || now === 'disconnected') this.pc.restartIce()
        }, 6000)
      }
    }
  }
  retry = 0
  /** what kinds of routes each side found (for the call report; no addresses kept) */
  localTypes: Record<string, number> = {}
  remoteTypes: Record<string, number> = {}
  iceErrors: string[] = []
  signals = 0
  get kickCount() {
    return this.kicks
  }
  /** watchdog: a link that never comes up gets a fresh offer, then goes through the relay */
  private dog = 0
  private since = Date.now()
  private kicks = 0
  private async watch() {
    const s = this.pc.connectionState
    if (s === 'closed') return
    if (s === 'connected') {
      this.since = Date.now()
      this.kicks = 0
      return
    }
    // phones lose signalling messages (bad signal, the app went to the background for a moment), and then
    // nothing else ever retries: offer again. The impolite side goes first so the two don't keep colliding.
    const wait = (this.polite ? 12000 : 7000) + 4000 * Math.min(this.kicks, 3)
    if (Date.now() - this.since < wait) return
    this.since = Date.now()
    this.kicks++
    void loadIce() // for the next try, if the relay passwords never came
    try {
      // fresh relay passwords (they may have arrived after the call started), and relay-only from the 2nd try
      this.pc.setConfiguration({ ...this.pc.getConfiguration(), iceServers: iceServers(), iceTransportPolicy: forceRelay() || (this.kicks >= 2 && hasRelay) ? 'relay' : 'all' })
    } catch (e) {
      console.warn('ice config', e)
    }
    if (this.pc.signalingState === 'have-remote-offer') return
    try {
      this.makingOffer = true
      await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart: true }))
      this.ev.sendSignal(this.id, { description: this.pc.localDescription!.toJSON() })
    } catch (e) {
      console.warn('retry offer', e)
    } finally {
      this.makingOffer = false
    }
  }
  close() {
    clearInterval(this.retry)
    clearInterval(this.dog)
    this.pc.close()
  }
  async onSignal({ description, candidate }: Signal) {
    this.signals++
    if (candidate?.candidate) {
      const t = / typ (\w+)/.exec(candidate.candidate)?.[1] || 'x'
      this.remoteTypes[t] = (this.remoteTypes[t] || 0) + 1
    }
    try {
      if (description) {
        const collision = description.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable')
        this.ignoreOffer = !this.polite && collision
        if (this.ignoreOffer) return
        await this.pc.setRemoteDescription(sharpen(description))
        if (description.type === 'offer') {
          await this.pc.setLocalDescription()
          this.ev.sendSignal(this.id, { description: this.pc.localDescription!.toJSON() })
        }
      } else if (candidate) {
        try {
          await this.pc.addIceCandidate(candidate)
        } catch (e) {
          if (!this.ignoreOffer) console.warn('ice', e)
        }
      }
    } catch (e) {
      console.warn('signal', e)
    }
  }
}

export class P2PEngine implements CallEngine {
  private map = new Map<string, Peer>()
  private audio: MediaStreamTrack | null = null
  private video: MediaStreamTrack | null = null
  private screen: MediaStream | null = null
  private local = new MediaStream()
  private bitrate = { kbps: 600, scale: 1 }
  /** video cap for links that go through the relay (kbps, scale), or null for no extra cap */
  private relayCap: { kbps: number; scale: number } | null = { kbps: 350, scale: 2 }
  private relayTimer = 0
  constructor(private myId: string, private ev: EngineEvents) {
    this.relayTimer = window.setInterval(() => void this.checkRelay(), 10_000)
  }
  /** for tests: check relay state now */
  checkRelayNow() {
    return this.checkRelay()
  }
  setRelayCap(cap: { kbps: number; scale: number } | null) {
    this.relayCap = cap
    this.applyBitrate()
  }
  /** daily relay limit: on a relayed link, send no video when I'm over my limit (me) or they're over theirs
   * (peers). Voice keeps going. Direct links are free, so they keep video. */
  private voiceMe = false
  private voicePeers = new Set<string>()
  setVoiceOnly(me: boolean, peers?: Set<string>) {
    const same = me === this.voiceMe && (!peers || (peers.size === this.voicePeers.size && [...peers].every((p) => this.voicePeers.has(p))))
    this.voiceMe = me
    if (peers) this.voicePeers = peers
    if (!same) this.applyBitrate()
  }
  /** is this link sending video right now (false = voice-only because of the relay limit) */
  videoAllowed(peerId: string) {
    const p = this.map.get(peerId)
    return !(p?.relayed && (this.voiceMe || this.voicePeers.has(peerId)))
  }
  /** which links are relayed, how many bytes they moved (for the monthly cap), and turn their video down */
  private async checkRelay() {
    let changed = false
    for (const p of this.map.values()) {
      if (p.pc.connectionState !== 'connected') continue
      try {
        const r = await p.pc.getStats()
        const byId = new Map<string, any>()
        r.forEach((s: any) => byId.set(s.id, s))
        let pair: any = null
        r.forEach((s: any) => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = byId.get(s.selectedCandidatePairId) })
        if (!pair) r.forEach((s: any) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s })
        if (!pair) continue
        const relayed = byId.get(pair.localCandidateId)?.candidateType === 'relay' || byId.get(pair.remoteCandidateId)?.candidateType === 'relay'
        const bytes = (pair.bytesSent || 0) + (pair.bytesReceived || 0)
        if (relayed && bytes > p.relayBytes) reportRelay(bytes - p.relayBytes)
        p.relayBytes = bytes
        if (relayed !== p.relayed) { p.relayed = relayed; changed = true }
      } catch { /* closed meanwhile */ }
    }
    if (changed) this.applyBitrate()
  }
  /** links currently going through the relay */
  /** a short technical note about one link, for when it never shows video (route types only, no IP addresses) */
  async report(peerId: string) {
    const p = this.map.get(peerId)
    if (!p) return null
    let pair = '', inV = 0, outV = 0, codec = ''
    try {
      const r = await p.pc.getStats()
      const by = new Map<string, any>()
      r.forEach((s: any) => by.set(s.id, s))
      r.forEach((s: any) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) {
          const c = by.get(s.selectedCandidatePairId)
          if (c) pair = (by.get(c.localCandidateId)?.candidateType || '?') + '/' + (by.get(c.localCandidateId)?.protocol || '?') + ' -> ' + (by.get(c.remoteCandidateId)?.candidateType || '?')
        }
        if (s.type === 'inbound-rtp' && s.kind === 'video') {
          inV += s.bytesReceived || 0
          codec = by.get(s.codecId)?.mimeType || codec
        }
        if (s.type === 'outbound-rtp' && s.kind === 'video') outV += s.bytesSent || 0
      })
    } catch {
      /* stats not available */
    }
    const cfg = p.pc.getConfiguration()
    return {
      conn: p.pc.connectionState,
      ice: p.pc.iceConnectionState,
      gather: p.pc.iceGatheringState,
      sig: p.pc.signalingState,
      polite: p.polite,
      policy: cfg.iceTransportPolicy,
      relay: hasRelay,
      servers: (cfg.iceServers || []).length,
      local: p.localTypes,
      remote: p.remoteTypes,
      errors: p.iceErrors,
      signals: p.signals,
      kicks: p.kickCount,
      pair,
      inV,
      outV,
      codec,
      recv: p.pc.getReceivers().map((r) => r.track.kind + ':' + r.track.readyState + (r.track.muted ? ':muted' : '')),
      send: p.pc.getSenders().map((s) => (s.track ? s.track.kind + ':' + s.track.readyState : 'none'))
    }
  }
  relayedPeers() {
    return [...this.map.values()].filter((p) => p.relayed).map((p) => p.id)
  }

  private ensure(id: string) {
    let p = this.map.get(id)
    if (!p) {
      p = new Peer(id, this.myId < id, this.ev)
      this.map.set(id, p)
      if (this.audio) p.audioSender = p.pc.addTrack(this.audio, this.local)
      if (this.video) p.videoSender = p.pc.addTrack(this.video, this.local)
      if (this.screen) p.screenSenders = this.screen.getTracks().map((t) => p!.pc.addTrack(t, this.screen!))
      // nothing to send yet: still open a data channel so negotiation starts and we receive their media
      if (!this.audio && !this.video && !this.screen && this.myId > id) p.pc.createDataChannel('zeet')
    }
    return p
  }
  connect(peerId: string) {
    this.ensure(peerId)
  }
  disconnect(peerId: string) {
    const p = this.map.get(peerId)
    if (p) {
      p.close()
      this.map.delete(peerId)
    }
  }
  handleSignal(from: string, sig: Signal) {
    // Only a fresh offer may create a peer: stray answers/candidates from someone who already
    // left (or is in another breakout group) must not resurrect a connection.
    const p = sig.description?.type === 'offer' ? this.ensure(from) : this.map.get(from)
    p?.onSignal(sig)
  }
  private swap(kind: 'audio' | 'video', track: MediaStreamTrack | null) {
    const old = kind === 'audio' ? this.audio : this.video
    if (old) this.local.removeTrack(old)
    if (track) this.local.addTrack(track)
    if (kind === 'audio') this.audio = track
    else this.video = track
    for (const p of this.map.values()) {
      const key = kind === 'audio' ? 'audioSender' : 'videoSender'
      const sender = p[key]
      if (sender) {
        sender.replaceTrack(track)
      } else if (track) {
        p[key] = p.pc.addTrack(track, this.local)
      }
    }
    if (kind === 'video') this.applyBitrate()
  }
  setAudio(track: MediaStreamTrack | null) {
    this.swap('audio', track)
  }
  setVideo(track: MediaStreamTrack | null) {
    this.swap('video', track)
  }
  setScreen(stream: MediaStream | null) {
    for (const p of this.map.values()) {
      p.screenSenders.forEach((s) => p.pc.removeTrack(s))
      p.screenSenders = []
      if (stream) p.screenSenders = stream.getTracks().map((t) => p.pc.addTrack(t, stream))
    }
    this.screen = stream
  }
  setVideoBitrate(kbps: number, scale: number) {
    this.bitrate = { kbps, scale }
    this.applyBitrate()
  }
  private applyBitrate() {
    for (const [id, p] of this.map) {
      const s = p.videoSender
      if (!s || !s.track) continue
      const params = s.getParameters()
      if (!params.encodings || !params.encodings.length) params.encodings = [{}]
      const cap = p.relayed ? this.relayCap : null
      params.encodings[0].active = this.videoAllowed(id)
      params.encodings[0].maxBitrate = (cap ? Math.min(cap.kbps, this.bitrate.kbps) : this.bitrate.kbps) * 1000
      params.encodings[0].scaleResolutionDownBy = cap ? Math.max(cap.scale, this.bitrate.scale) : this.bitrate.scale
      params.encodings[0].maxFramerate = 30
      params.encodings[0].priority = 'high'
      params.encodings[0].networkPriority = 'high'
      ;(params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference = 'maintain-resolution'
      s.setParameters(params).catch(() => {})
    }
  }
  peers() {
    return [...this.map.keys()]
  }
  async stats() {
    const out: Record<string, { rtt?: number; kbpsIn?: number; kbpsOut?: number; state: string; route?: 'direct' | 'relay'; net?: string; loss?: number; jitter?: number; res?: string; fps?: number }> = {}
    for (const [id, p] of this.map) {
      const r = await p.pc.getStats()
      const by = new Map<string, any>()
      r.forEach((s: any) => by.set(s.id, s))
      let rtt: number | undefined, pair: any = null
      let bytes = 0, sent = 0, lost = 0, got = 0, jit: number | undefined, res: string | undefined, fps: number | undefined
      r.forEach((s: any) => {
        if (s.type === 'transport' && s.selectedCandidatePairId) pair = by.get(s.selectedCandidatePairId)
        if (s.type === 'inbound-rtp') {
          bytes += s.bytesReceived || 0
          lost += s.packetsLost || 0
          got += s.packetsReceived || 0
          if (s.kind === 'audio' && s.jitter != null) jit = s.jitter * 1000
          if (s.kind === 'video' && s.frameWidth) { res = `${s.frameWidth}x${s.frameHeight}`; fps = s.framesPerSecond }
        }
        if (s.type === 'outbound-rtp') sent += s.bytesSent || 0
      })
      if (!pair) r.forEach((s: any) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s })
      if (pair?.currentRoundTripTime != null) rtt = pair.currentRoundTripTime * 1000
      const lc = pair && by.get(pair.localCandidateId), rc = pair && by.get(pair.remoteCandidateId)
      const route: 'direct' | 'relay' | undefined = pair ? (lc?.candidateType === 'relay' || rc?.candidateType === 'relay' ? 'relay' : 'direct') : undefined
      const net = lc?.networkType && lc.networkType !== 'unknown' ? lc.networkType : undefined
      const now = performance.now()
      const dt = p.lastTs ? now - p.lastTs : 0
      const kbpsIn = dt ? ((bytes - p.lastBytes) * 8) / dt : undefined
      const kbpsOut = dt ? ((sent - p.lastSent) * 8) / dt : undefined
      const dLost = lost - p.lastLost, dGot = got - p.lastGot
      const loss = dt && dLost + dGot > 0 ? Math.max(0, (dLost / (dLost + dGot)) * 100) : undefined
      p.lastBytes = bytes; p.lastSent = sent; p.lastLost = lost; p.lastGot = got
      p.lastTs = now
      out[id] = { rtt, kbpsIn, kbpsOut, state: p.pc.connectionState, route, net, loss, jitter: jit, res, fps }
    }
    return out
  }
  close() {
    clearInterval(this.relayTimer)
    for (const p of this.map.values()) p.close()
    this.map.clear()
  }
}
