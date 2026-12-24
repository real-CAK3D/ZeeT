// The Form coach's voice: a natural-sounding voice (not the robotic default), counts that don't cut each other
// off, praise that changes up, and form tips that sound like a coach instead of turn-by-turn directions.

export type VoiceMode = 'coach' | 'count' | 'off'
const KEY = 'zeet:coach-voice'
export const loadVoiceMode = (): VoiceMode => {
  const v = localStorage.getItem(KEY)
  return v === '0' || v === 'off' ? 'off' : v === 'count' ? 'count' : 'coach'
}
export const saveVoiceMode = (m: VoiceMode) => localStorage.setItem(KEY, m)

let picked: SpeechSynthesisVoice | null | undefined
function voice(): SpeechSynthesisVoice | null {
  if (picked !== undefined && picked) return picked
  const all = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []
  if (!all.length) return null
  const en = all.filter((v) => /^en[-_]/i.test(v.lang))
  // the nicer voices first: neural / natural ones, then Google's, then the phone's own English voice
  const rank = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online/i.test(v.name) ? 0 : /google/i.test(v.name) ? 1 : /samantha|aria|jenny|ava|allison|zira/i.test(v.name) ? 2 : 3) * 2 + (/en[-_]US/i.test(v.lang) ? 0 : 1)
  picked = [...en].sort((a, b) => rank(a) - rank(b))[0] || all[0]
  return picked
}
if (typeof speechSynthesis !== 'undefined') speechSynthesis.addEventListener?.('voiceschanged', () => { picked = undefined })

/** say something. 'now' cuts off whatever is being said (counts), 'soon' waits its turn and is skipped if the queue is busy */
export function say(t: string, mode: VoiceMode, kind: 'count' | 'tip' | 'info' = 'info') {
  if (mode === 'off' || typeof speechSynthesis === 'undefined') return
  if (mode === 'count' && kind === 'tip') return
  const u = new SpeechSynthesisUtterance(t)
  const v = voice()
  if (v) { u.voice = v; u.lang = v.lang }
  u.rate = kind === 'count' ? 1.05 : 0.98
  u.pitch = 1.05
  u.volume = 1
  if (kind === 'count') speechSynthesis.cancel() // a count always lands on time
  else if (speechSynthesis.speaking && kind === 'tip') return // never stack nags
  speechSynthesis.speak(u)
}

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
export const PRAISE = ['Nice!', 'Looking strong', "That's clean", 'Smooth', 'Keep that up', 'Good rep', 'Yes!', 'Love that form']
export const praise = () => pick(PRAISE)
/** soften a form tip so it sounds like a coach, not a GPS */
export function coachTip(tip: string, times: number) {
  if (times <= 1) return pick(['Quick tip: ', 'Try this: ', '']) + tip.charAt(0).toLowerCase() + tip.slice(1)
  return pick(['Remember, ', 'Again, ', 'Focus on this: ']) + tip.charAt(0).toLowerCase() + tip.slice(1)
}
export const SLOW = ['Slow it down, control every rep', 'Easy, slow down a bit', 'Take your time, slower reps count more', 'Slow and controlled']
export const slowTip = () => pick(SLOW)
