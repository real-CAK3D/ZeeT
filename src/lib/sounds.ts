import { settings } from './settings'

// Everything is synthesized with WebAudio: no audio files to download.
let ctx: AudioContext | null = null
export function audioCtx() {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, when = 0, slideTo?: number) {
  const c = audioCtx()
  const t = c.currentTime + when
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + dur + 0.05)
}

function noise(dur: number, vol = 0.2, when = 0, filterFreq = 3000, type: BiquadFilterType = 'lowpass') {
  const c = audioCtx()
  const t = c.currentTime + when
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = filterFreq
  const g = c.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(c.destination)
  src.start(t)
}

export const JOIN_SOUNDS: Record<string, { name: string; play: () => void }> = {
  pop: { name: 'Pop', play: () => tone(600, 0.12, 'sine', 0.25, 0, 900) },
  chime: { name: 'Chime', play: () => [523, 659, 784].forEach((f, i) => tone(f, 0.4, 'sine', 0.15, i * 0.08)) },
  bloop: { name: 'Bloop', play: () => tone(300, 0.25, 'triangle', 0.25, 0, 700) },
  coin: { name: 'Coin', play: () => { tone(988, 0.08, 'square', 0.1); tone(1319, 0.3, 'square', 0.1, 0.08) } },
  levelup: { name: 'Level up', play: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.15, 'square', 0.08, i * 0.07)) },
  whoosh: { name: 'Whoosh', play: () => noise(0.4, 0.25, 0, 1500, 'bandpass') },
  doorbell: { name: 'Doorbell', play: () => { tone(659, 0.5, 'sine', 0.2); tone(523, 0.7, 'sine', 0.2, 0.35) } },
  laser: { name: 'Laser', play: () => tone(1800, 0.3, 'sawtooth', 0.08, 0, 200) }
}

export const SOUNDBOARD: Record<string, { name: string; emoji: string; play: () => void }> = {
  airhorn: { name: 'Air horn', emoji: '📯', play: () => { for (let i = 0; i < 3; i++) { tone(440, 0.25, 'sawtooth', 0.12, i * 0.3); tone(554, 0.25, 'sawtooth', 0.1, i * 0.3) } } },
  rimshot: { name: 'Ba dum tss', emoji: '🥁', play: () => { tone(180, 0.12, 'sine', 0.4); tone(160, 0.12, 'sine', 0.4, 0.18); noise(0.5, 0.3, 0.36, 8000, 'highpass') } },
  applause: { name: 'Applause', emoji: '👏', play: () => { for (let i = 0; i < 24; i++) noise(0.08, 0.15, i * 0.07 + Math.random() * 0.04, 2500, 'bandpass') } },
  boing: { name: 'Boing', emoji: '🦘', play: () => tone(150, 0.6, 'sine', 0.3, 0, 600) },
  sad: { name: 'Sad trombone', emoji: '🎺', play: () => [392, 370, 349, 330].forEach((f, i) => tone(f, i === 3 ? 0.9 : 0.35, 'sawtooth', 0.08, i * 0.38, i === 3 ? 300 : undefined)) },
  drumroll: { name: 'Drumroll', emoji: '🪘', play: () => { for (let i = 0; i < 30; i++) noise(0.05, 0.2, i * 0.05, 600, 'lowpass'); noise(0.6, 0.35, 1.55, 9000, 'highpass') } },
  ding: { name: 'Correct!', emoji: '✅', play: () => { tone(880, 0.15, 'sine', 0.2); tone(1320, 0.4, 'sine', 0.2, 0.12) } },
  buzzer: { name: 'Wrong', emoji: '❌', play: () => tone(110, 0.7, 'square', 0.12) },
  crickets: { name: 'Crickets', emoji: '🦗', play: () => { for (let i = 0; i < 6; i++) tone(4200, 0.05, 'sine', 0.05, i * 0.25 + (i % 2) * 0.07) } },
  victory: { name: 'Victory', emoji: '🏆', play: () => [523, 523, 523, 659, 587, 659, 784].forEach((f, i) => tone(f, i === 6 ? 0.6 : 0.14, 'square', 0.08, [0, 0.15, 0.3, 0.45, 0.75, 0.9, 1.05][i])) }
}

export function playJoin(id?: string) {
  if (!settings.get().sounds) return
  ;(JOIN_SOUNDS[id || 'pop'] || JOIN_SOUNDS.pop).play()
}
export function sfx(kind: 'leave' | 'message' | 'knock' | 'hand' | 'nudge' | 'tick' | 'go' | 'done') {
  if (!settings.get().sounds) return
  switch (kind) {
    case 'leave': tone(500, 0.2, 'sine', 0.2, 0, 250); break
    case 'message': tone(880, 0.08, 'sine', 0.12); tone(1175, 0.12, 'sine', 0.1, 0.07); break
    case 'knock': [0, 0.15, 0.3].forEach((w) => tone(140, 0.08, 'triangle', 0.5, w)); break
    case 'hand': tone(700, 0.1, 'triangle', 0.15); tone(1050, 0.15, 'triangle', 0.15, 0.1); break
    case 'nudge': for (let i = 0; i < 4; i++) tone(90, 0.06, 'square', 0.15, i * 0.08); break
    case 'tick': tone(1200, 0.03, 'square', 0.05); break
    case 'go': tone(880, 0.5, 'square', 0.12); break
    case 'done': [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, 'triangle', 0.15, i * 0.12)); break
  }
}
export function vibrate(p: number | number[]) {
  try { navigator.vibrate?.(p) } catch { /* not supported */ }
}

/** phone ring: two-tone trill (incoming) or soft beeps (outgoing), loops until stopped */
export function ringLoop(kind: 'in' | 'out'): () => void {
  const play = () => {
    if (kind === 'in') {
      for (let i = 0; i < 6; i++) tone(i % 2 ? 660 : 880, 0.09, 'sine', 0.16, i * 0.1)
      vibrate([300, 150, 300])
    } else tone(440, 0.9, 'sine', 0.07)
  }
  play()
  const t = setInterval(play, kind === 'in' ? 2200 : 3000)
  return () => clearInterval(t)
}
