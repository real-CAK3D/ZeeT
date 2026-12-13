// Voice in the Bot Room: the gang can talk out loud instead of typing.
// Peer to peer through the same engine as calls (src/call/engine.ts). The offers and answers travel over the
// room's private presence channel, so only people allowed in the room can connect. Nothing is recorded or saved.
// Each voice is measured (how loud, right now) so the speaker's bot can move its mouth.
import { P2PEngine, type Signal } from '../../call/engine'
import { loadIce } from '../../call/ice'

type Chan = { send: (m: { type: 'broadcast'; event: string; payload: unknown }) => unknown }

export class RoomVoice {
  /** how loud each person is right now, 0..1, by user id (you included) */
  levels: Record<string, number> = {}
  private eng: P2PEngine
  private mic: MediaStream | null = null
  private muted = false
  private ctx: AudioContext
  private meters = new Map<string, { an: AnalyserNode; buf: Uint8Array<ArrayBuffer>; src: MediaStreamAudioSourceNode }>()
  private audios = new Map<string, HTMLAudioElement>()
  private raf = 0
  private peers = new Set<string>()
  constructor(private me: string, private ch: Chan, private onChange: () => void) {
    this.ctx = new AudioContext()
    this.eng = new P2PEngine(me, {
      onStream: (id, stream) => this.hear(id, stream),
      onStreamRemoved: (id) => this.drop(id),
      onState: (id, st) => { if (st === 'failed' || st === 'closed') this.drop(id) },
      sendSignal: (to, sig) => this.ch.send({ type: 'broadcast', event: 'vsig', payload: { to, from: this.me, sig } }),
    })
    const tick = () => { this.measure(); this.raf = requestAnimationFrame(tick) }
    this.raf = requestAnimationFrame(tick)
  }
  /** turn your mic on and join voice. Throws if the browser or the person says no. */
  async start() {
    const ice = loadIce()
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    void this.ctx.resume()
    const tr = this.mic.getAudioTracks()[0]
    this.eng.setAudio(tr)
    this.meter(this.me, this.mic)
    await ice
    this.ch.send({ type: 'broadcast', event: 'vjoin', payload: { id: this.me } })
    this.onChange()
  }
  get live() { return !!this.mic }
  get isMuted() { return this.muted }
  setMuted(m: boolean) {
    this.muted = m
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = !m))
    this.onChange()
  }
  /** someone said they're in voice (or answered us): connect to them */
  joined(id: string) {
    if (id === this.me || !this.mic) return
    if (!this.peers.has(id)) { this.peers.add(id); this.eng.connect(id) }
  }
  /** a new person joined voice: say hi back so they connect to us too */
  hello(id: string) {
    if (id === this.me || !this.mic) return
    this.joined(id)
    this.ch.send({ type: 'broadcast', event: 'vhere', payload: { id: this.me, to: id } })
  }
  signal(from: string, to: string, sig: Signal) {
    if (to !== this.me || from === this.me || !this.mic) return
    this.peers.add(from)
    this.eng.handleSignal(from, sig)
  }
  /** they left the room or voice */
  gone(id: string) { if (this.peers.has(id)) { this.peers.delete(id); this.eng.disconnect(id); this.drop(id) } }
  /** who you can hear right now */
  talkers() { return [...this.audios.keys()] }
  stop() {
    if (this.mic) this.ch.send({ type: 'broadcast', event: 'vleave', payload: { id: this.me } })
    this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null
    for (const id of [...this.peers]) this.gone(id)
    this.meters.forEach((m) => m.src.disconnect()); this.meters.clear()
    this.levels = {}
    this.onChange()
  }
  close() { this.stop(); cancelAnimationFrame(this.raf); this.eng.close(); void this.ctx.close() }

  private hear(id: string, stream: MediaStream) {
    let a = this.audios.get(id)
    if (!a) { a = new Audio(); a.autoplay = true; this.audios.set(id, a) }
    a.srcObject = stream
    a.play().catch(() => {})
    this.meter(id, stream)
    this.onChange()
  }
  private drop(id: string) {
    const a = this.audios.get(id); if (a) { a.pause(); a.srcObject = null; this.audios.delete(id) }
    const m = this.meters.get(id); if (m) { m.src.disconnect(); this.meters.delete(id) }
    delete this.levels[id]
    this.onChange()
  }
  private meter(id: string, stream: MediaStream) {
    if (!stream.getAudioTracks().length) return
    this.meters.get(id)?.src.disconnect()
    const src = this.ctx.createMediaStreamSource(stream)
    const an = this.ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.3
    src.connect(an)
    this.meters.set(id, { an, src, buf: new Uint8Array(new ArrayBuffer(an.fftSize)) })
  }
  private measure() {
    for (const [id, m] of this.meters) {
      if (id === this.me && this.muted) { this.levels[id] = 0; continue }
      m.an.getByteTimeDomainData(m.buf)
      let s = 0
      for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; s += v * v }
      const rms = Math.sqrt(s / m.buf.length)
      // a quiet room sits near 0.01; normal talking is 0.05-0.2
      const lvl = Math.max(0, Math.min(1, (rms - 0.015) * 7))
      const was = this.levels[id] || 0
      this.levels[id] = lvl > was ? lvl : was * 0.82
    }
  }
}
