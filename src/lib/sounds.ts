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
export type Sfx = 'leave' | 'message' | 'knock' | 'hand' | 'nudge' | 'tick' | 'go' | 'done' | 'tap' | 'coin' | 'coins' | 'robot' | 'levelup' | 'whoosh' | 'sparkle' | 'oops' | 'claim'
export function sfx(kind: Sfx) {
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
    // a soft, short tap for buttons (quiet on purpose)
    case 'tap': tone(1900, 0.018, 'sine', 0.035, 0, 1400); break
    // aura / points landing
    case 'coin': tone(1319, 0.06, 'square', 0.05); tone(1976, 0.2, 'square', 0.05, 0.06); break
    case 'coins': for (let i = 0; i < 6; i++) { tone(1319 + i * 110, 0.06, 'square', 0.035, i * 0.07); tone(1976 + i * 140, 0.12, 'sine', 0.03, i * 0.07 + 0.04) } break
    case 'claim': [659, 988, 1319].forEach((f, i) => tone(f, 0.14, 'triangle', 0.09, i * 0.07)); tone(2637, 0.3, 'sine', 0.03, 0.22); break
    // little robot bleeps and boops, different every time
    case 'robot': { const n = 3 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) { const f = 300 + Math.random() * 900; tone(f, 0.05 + Math.random() * 0.05, Math.random() < 0.5 ? 'square' : 'triangle', 0.035, i * 0.075, Math.random() < 0.4 ? f * (0.6 + Math.random()) : undefined) } break }
    case 'levelup': [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'square', 0.06, i * 0.08)); tone(1568, 0.6, 'triangle', 0.08, 0.42); break
    case 'whoosh': noise(0.35, 0.09, 0, 1800, 'bandpass'); break
    case 'sparkle': for (let i = 0; i < 5; i++) tone(2200 + Math.random() * 1600, 0.12, 'sine', 0.03, i * 0.06); break
    case 'oops': tone(330, 0.12, 'triangle', 0.08, 0, 260); tone(247, 0.18, 'triangle', 0.07, 0.11, 200); break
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

// ---------- Bot Room sounds (v0.29): your own on/off switch, remembered on this device
let roomOn = localStorage.getItem('zeet:room-sound') !== '0'
export const roomSound = { get: () => roomOn, set: (on: boolean) => { roomOn = on; localStorage.setItem('zeet:room-sound', on ? '1' : '0'); if (on) audioCtx() } }
export type RoomSfx = 'chirp' | 'click' | 'purr' | 'punch' | 'bubbles' | 'boot' | 'tune' | 'door' | 'swish' | 'twinkle' | 'pop' | 'coin' | 'snore' | 'pour' | 'strum' | 'beep' | 'hop' | 'bark' | 'hiss' | 'tweet' | 'zap' | 'squeak' | 'sad' | 'robot'
export function roomSfx(kind: RoomSfx) {
  if (!roomOn) return
  try {
    switch (kind) {
      // the bot talking: a few little robot blips
      case 'chirp': { const n = 3 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) tone(500 + Math.random() * 700, 0.06, 'square', 0.035, i * 0.075) ; break }
      case 'click': tone(1600, 0.025, 'square', 0.06); tone(900, 0.03, 'square', 0.04, 0.03); break
      case 'purr': for (let i = 0; i < 14; i++) tone(46 + (i % 2) * 6, 0.11, 'sawtooth', 0.05, i * 0.1); break
      case 'bark': [0, 0.28].forEach((d) => { tone(420, 0.09, 'square', 0.06, d, 220); noise(0.06, 0.08, d, 1400) }); break
      case 'hiss': noise(0.9, 0.08, 0, 5000); break
      case 'tweet': for (let i = 0; i < 4; i++) tone(2600 + Math.random() * 900, 0.07, 'sine', 0.05, i * 0.11, 3600); break
      case 'robot': { const n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) { const f = 320 + Math.random() * 800; tone(f, 0.05 + Math.random() * 0.05, Math.random() < 0.5 ? 'square' : 'triangle', 0.03, i * 0.08, Math.random() < 0.4 ? f * (0.6 + Math.random()) : undefined) } break }
      case 'zap': tone(1800, 0.12, 'sawtooth', 0.04, 0, 300); break
      case 'squeak': [0, 0.16].forEach((d) => tone(900, 0.08, 'sine', 0.06, d, 1500)); break
      case 'sad': tone(440, 0.35, 'triangle', 0.06, 0, 300); tone(330, 0.5, 'triangle', 0.05, 0.3, 220); break
      case 'punch': noise(0.12, 0.35, 0, 400); tone(90, 0.12, 'sine', 0.3, 0, 50); break
      case 'bubbles': for (let i = 0; i < 7; i++) tone(500 + Math.random() * 500, 0.07, 'sine', 0.06, i * 0.09 + Math.random() * 0.04, 1200); break
      case 'boot': [262, 392, 523, 784].forEach((f, i) => tone(f, 0.18, 'triangle', 0.08, i * 0.11)); tone(1047, 0.5, 'sine', 0.06, 0.45); break
      // the record player: a little original tune
      case 'tune': [523, 659, 784, 659, 587, 698, 880, 698, 523, 659, 784, 1047].forEach((f, i) => { tone(f, 0.22, 'triangle', 0.06, i * 0.25); if (i % 4 === 0) tone(f / 4, 0.45, 'sine', 0.08, i * 0.25) }); break
      case 'door': tone(220, 0.15, 'triangle', 0.15); noise(0.25, 0.08, 0.05, 900); tone(160, 0.2, 'triangle', 0.12, 0.25); break
      case 'swish': noise(0.25, 0.12, 0, 2500, 'bandpass'); break
      case 'twinkle': [1319, 1568, 1976, 2637].forEach((f, i) => tone(f, 0.25, 'sine', 0.04, i * 0.12)); break
      case 'pop': tone(500, 0.08, 'sine', 0.12, 0, 900); break
      case 'coin': tone(988, 0.08, 'square', 0.07); tone(1319, 0.25, 'square', 0.07, 0.08); break
      case 'snore': tone(110, 0.9, 'sawtooth', 0.025, 0, 70); break
      case 'pour': noise(0.7, 0.06, 0, 1800, 'bandpass'); break
      case 'strum': [196, 247, 294, 392].forEach((f, i) => tone(f, 0.8, 'triangle', 0.06, i * 0.03)); break
      case 'beep': tone(880, 0.06, 'square', 0.05); tone(1320, 0.08, 'square', 0.05, 0.08); break
      case 'hop': tone(300, 0.12, 'sine', 0.08, 0, 600); break
    }
  } catch { /* no audio here */ }
}

/** soft tap sounds on buttons, chips and tabs (Settings → Sounds → Tap sounds) */
export function installTapSounds() {
  let last = 0
  document.addEventListener('pointerdown', (e) => {
    const st = settings.get()
    if (!st.sounds || st.tapSounds === false) return
    const el = (e.target as HTMLElement | null)?.closest?.('button, [role="button"], [role="tab"], a, label.chip, summary')
    if (!el || (el as HTMLButtonElement).disabled) return
    const now = performance.now(); if (now - last < 60) return; last = now
    sfx('tap')
  }, { capture: true, passive: true })
}
