// A small moving effect on your home card (sparkles, snow, embers...). Only you see it. More unlock as you glow up.
// Pure CSS particles, so it costs next to nothing; it sits still when the phone asks for less motion.
import { useMemo } from 'react'
import { app } from '../lib/app'
import { settings } from '../lib/settings'
import { levelFor } from '../lib/theme'
import { sfx } from '../lib/sounds'

export type HeroFxId = 'none' | 'sparkle' | 'snow' | 'hearts' | 'bubbles' | 'embers' | 'aurora' | 'matrix' | 'confetti'
export const HERO_FX: { id: HeroFxId; name: string; level: number }[] = [
  { id: 'none', name: 'None', level: 1 },
  { id: 'sparkle', name: 'Sparkles', level: 1 },
  { id: 'snow', name: 'Snow', level: 2 },
  { id: 'hearts', name: 'Hearts', level: 3 },
  { id: 'bubbles', name: 'Bubbles', level: 4 },
  { id: 'embers', name: 'Embers', level: 6 },
  { id: 'aurora', name: 'Aurora', level: 8 },
  { id: 'matrix', name: 'Code rain', level: 10 },
  { id: 'confetti', name: 'Confetti', level: 12 }
]

const COUNT: Record<HeroFxId, number> = { none: 0, sparkle: 18, snow: 26, hearts: 12, bubbles: 14, embers: 18, aurora: 0, matrix: 14, confetti: 24 }
const GLYPH: Partial<Record<HeroFxId, string>> = { hearts: '♥', matrix: '01ZEET' }
const CONF = ['#facc15', '#22d3ee', '#f472b6', '#a3e635', '#fb923c', '#a78bfa']

/** the effect layer itself: goes inside the card, behind the text */
export function HeroFx({ fx }: { fx?: HeroFxId }) {
  const id = fx || 'none'
  const bits = useMemo(() => {
    const r = (a: number, b: number) => a + Math.random() * (b - a)
    return Array.from({ length: COUNT[id] }, (_, i) => ({
      left: r(0, 100), top: r(0, 100), size: r(0.6, 1.4), delay: -r(0, 8), dur: r(4, 9),
      glyph: id === 'matrix' ? Array.from({ length: 6 }, () => GLYPH.matrix![Math.floor(Math.random() * 6)]).join('\n') : GLYPH[id],
      color: CONF[i % CONF.length]
    }))
  }, [id])
  if (id === 'none') return null
  return (
    <div className={'herofx herofx-' + id} aria-hidden>
      {id === 'aurora' && <><i className="herofx-band a" /><i className="herofx-band b" /></>}
      {bits.map((b, i) => (
        <i key={i} style={{ left: b.left + '%', top: id === 'sparkle' ? b.top + '%' : undefined, ['--s' as string]: b.size, animationDelay: b.delay + 's', animationDuration: b.dur + 's', ['--c' as string]: b.color }}>{b.glyph}</i>
      ))}
    </div>
  )
}

/** the picker: locked ones say what level opens them */
export function HeroFxPicker() {
  const me = app.use((s) => s.me)
  const cur = settings.use((s) => s.heroFx || 'none')
  const lvl = levelFor(me?.xp || 0)
  return (
    <div className="herofx-pick">
      {HERO_FX.map((f) => {
        const locked = lvl < f.level
        return (
          <button key={f.id} className={'chip' + (cur === f.id ? ' on' : '')} disabled={locked} aria-pressed={cur === f.id} onClick={() => { sfx('tick'); settings.set({ heroFx: f.id }) }} title={locked ? `Unlocks at level ${f.level}` : f.name}>
            {f.name}{locked ? ` · Lv ${f.level}` : ''}
          </button>
        )
      })}
    </div>
  )
}
