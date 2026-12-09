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
  peers(): string[]
  stats(): Promise<Record<string, { rtt?: number; kbpsIn?: number; state: string }>>
  close(): void
}

export type EngineEvents = {
  onStream: (peerId: string, stream: MediaStream) => void
  onStreamRemoved: (peerId: string, streamId: string) => void
  onState: (peerId: string, state: RTCPeerConnectionState) => void
  sendSignal: (to: string, sig: Signal) => void
}

const ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
]
// Optional TURN relay (needed on some strict mobile / school networks)
if (import.meta.env.VITE_TURN_URL) {
  ICE.push({ urls: String(import.meta.env.VITE_TURN_URL).split(','), username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS })
}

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
  lastTs = 0
  constructor(public id: string, public polite: boolean, private ev: EngineEvents) {
    this.pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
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
      if (candidate) this.ev.sendSignal(this.id, { candidate: candidate.toJSON() })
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
  close() {
    clearInterval(this.retry)
    this.pc.close()
  }
  async onSignal({ description, candidate }: Signal) {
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
  constructor(private myId: string, private ev: EngineEvents) {}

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
    for (const p of this.map.values()) {
      const s = p.videoSender
      if (!s || !s.track) continue
      const params = s.getParameters()
      if (!params.encodings || !params.encodings.length) params.encodings = [{}]
      params.encodings[0].maxBitrate = this.bitrate.kbps * 1000
      params.encodings[0].scaleResolutionDownBy = this.bitrate.scale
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
    const out: Record<string, { rtt?: number; kbpsIn?: number; state: string }> = {}
    for (const [id, p] of this.map) {
      const r = await p.pc.getStats()
      let rtt: number | undefined
      let bytes = 0
      r.forEach((s: any) => {
        if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.currentRoundTripTime != null) rtt = s.currentRoundTripTime * 1000
        if (s.type === 'inbound-rtp') bytes += s.bytesReceived || 0
      })
      const now = performance.now()
      const kbpsIn = p.lastTs ? ((bytes - p.lastBytes) * 8) / (now - p.lastTs) : undefined
      p.lastBytes = bytes
      p.lastTs = now
      out[id] = { rtt, kbpsIn, state: p.pc.connectionState }
    }
    return out
  }
  close() {
    for (const p of this.map.values()) p.close()
    this.map.clear()
  }
}
