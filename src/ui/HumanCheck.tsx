// "Are you human?" check for sign-up: tap every tile that shows the asked-for icon.
// Randomised every time, needs a real person-speed pace, and a hidden field bots tend to fill.
import { useMemo, useRef, useState } from 'react'
import { Cat, Dog, Rocket, Star, Heart, Music, Pizza, Ghost, Crown, Gamepad2, type LucideIcon } from 'lucide-react'
import { Ico } from './icons'

const SET: [LucideIcon, string][] = [
  [Cat, 'cats'], [Dog, 'dogs'], [Rocket, 'rockets'], [Star, 'stars'], [Heart, 'hearts'],
  [Music, 'music notes'], [Pizza, 'pizzas'], [Ghost, 'ghosts'], [Crown, 'crowns'], [Gamepad2, 'controllers']
]

function makePuzzle() {
  const pick = [...SET].sort(() => Math.random() - 0.5)
  const target = pick[0]
  const others = pick.slice(1, 5)
  const n = 3 + Math.floor(Math.random() * 2) // 3 or 4 right answers
  const tiles = [...Array(n).fill(target), ...Array.from({ length: 9 - n }, () => others[Math.floor(Math.random() * others.length)])]
    .sort(() => Math.random() - 0.5)
    .map((t, i) => ({ i, icon: t[0], ok: t === target, spin: Math.round(Math.random() * 50 - 25) }))
  return { target, tiles }
}

export function HumanCheck({ onPass }: { onPass: () => void }) {
  const [round, setRound] = useState(0)
  const puzzle = useMemo(makePuzzle, [round])
  const [picked, setPicked] = useState<number[]>([])
  const [msg, setMsg] = useState('')
  const [passed, setPassed] = useState(false)
  const shown = useRef(Date.now())
  const trap = useRef<HTMLInputElement>(null)

  function check() {
    const right = puzzle.tiles.filter((t) => t.ok).map((t) => t.i).sort().join()
    const mine = [...picked].sort().join()
    const tooFast = Date.now() - shown.current < 1200
    if (right === mine && !tooFast && !trap.current?.value) {
      setPassed(true)
      setMsg('')
      onPass()
    } else {
      setMsg(tooFast ? 'Slow down a sec and try again.' : "Not quite. Here's a new one.")
      setPicked([])
      setRound((r) => r + 1)
      shown.current = Date.now()
    }
  }

  if (passed) return <div className="human ok"><Ico e="✅" /> You're human, bet.</div>
  return (
    <div className="human">
      <div className="small"><b>Quick human check:</b> tap every one of the <b>{puzzle.target[1]}</b></div>
      <div className="human-grid">
        {puzzle.tiles.map((t) => {
          const on = picked.includes(t.i)
          return (
            <button
              key={round + '-' + t.i}
              type="button"
              className={'human-tile' + (on ? ' on' : '')}
              aria-pressed={on}
              aria-label={'Tile ' + (t.i + 1)}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== t.i) : [...p, t.i]))}
            >
              <Ico i={t.icon} size={30} style={{ transform: `rotate(${t.spin}deg)` }} />
            </button>
          )
        })}
      </div>
      <input ref={trap} className="human-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" />
      {msg && <div className="tiny" style={{ color: 'var(--danger)' }}>{msg}</div>}
      <button type="button" className="btn block" disabled={!picked.length} onClick={check}>Check</button>
    </div>
  )
}
