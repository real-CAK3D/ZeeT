import { useEffect, useLayoutEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { createStore } from '../lib/store'
import { app, go } from '../lib/app'
import { config } from '../lib/roles'
import { confetti } from './kit'
import { iconize } from './icons'
import { Mascot } from './Mascot'

// The first-time walkthrough. New accounts get it once; anyone can replay it from help mode or Settings.
type Step = { target?: string; title: string; text: string; tab?: 'home' }
const PENDING = 'zeet:tour-pending'
const DONE = 'zeet:tour-done'

export const tour = createStore({ on: false, step: 0 })
export function startTour() {
  go('home')
  tour.set({ on: true, step: 0 })
}
/** called when a brand-new profile is made */
export function queueTour() {
  localStorage.setItem(PENDING, '1')
}

function steps(): Step[] {
  const name = app.get().me?.display_name || 'friend'
  const { shop, nowplaying } = config.get().features
  const list: (Step | false)[] = [
    { title: `Wsg ${name}! 👋`, text: "Welcome to ZeeT. Here's a one-minute tour of the good stuff. You can skip it any time." },
    { target: 'hero', tab: 'home', title: 'Your card', text: 'Your level, streak and aura live here. Hang out in rooms to earn XP. Workouts count 2× and studying 1.5×. Come back every day to stay locked in on your 🔥 streak.' },
    nowplaying && { target: 'np', tab: 'home', title: 'Now playing', text: 'Show your gang the game you’re playing or the song you’re listening to. Link Spotify, Steam or Discord and it updates by itself.' },
    { target: 'new-room', tab: 'home', title: 'Make a room', text: 'Rooms are where you video or voice chat. Pick study, workout, gaming or chill, then pull up with the gang by sharing the code or QR.' },
    { target: 'add-friend', tab: 'home', title: 'Add to gang', text: 'Swap friend codes or scan each other’s QR. Your gang shows up under “Who’s around” when they’re online.' },
    { target: 'nav-rooms', title: 'Rooms & groups', text: 'All your rooms and groups are here. Groups keep a few rooms together for the same crew.' },
    { target: 'nav-chats', title: 'Chats', text: 'Private messages with your gang: text, voice notes, photos.' },
    { target: 'nav-progress', title: 'Grind & side quests', text: 'Daily side quests, badges and your level. Finish side quests for bonus aura and glow up.' },
    shop && { target: 'nav-shop', title: 'Swag shop', text: 'Spend aura on name colours, avatar frames, effects and titles. The fancy drip costs a lot, so save up!' },
    { target: 'help', title: 'Stuck? Tap ❓', text: 'Turn on help mode and tap anything on screen to find out what it does. You can replay this tour from there too.' },
    { title: "You're all set, W! 🎉", text: 'Make a room or add someone to your gang to get started. Have fun!' }
  ]
  return list.filter(Boolean) as Step[]
}

function findTarget(id: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-help="${id}"]`))
  return all.find((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
  }) || null
}

export default function Tour() {
  const { on, step } = tour.use()
  const me = app.use((s) => s.me)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const list = on ? steps() : []
  const cur = list[step]

  // auto-start once for brand-new accounts
  useEffect(() => {
    if (me && localStorage.getItem(PENDING) && !localStorage.getItem(DONE)) {
      localStorage.removeItem(PENDING)
      setTimeout(startTour, 1200)
    }
  }, [me?.id])

  // follow the highlighted thing as the page moves
  useLayoutEffect(() => {
    if (!on || !cur) return
    if (cur.tab && app.get().tab !== cur.tab) go(cur.tab)
    let el: HTMLElement | null = null
    let scrolled = false
    const t = setInterval(() => {
      if (!cur.target) return setRect(null)
      el = findTarget(cur.target)
      if (!el) return setRect(null)
      if (!scrolled) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        scrolled = true
      }
      setRect(el.getBoundingClientRect())
    }, 120)
    return () => clearInterval(t)
  }, [on, step])

  useEffect(() => {
    if (!on) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(false)
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') back()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })

  function finish(done: boolean) {
    localStorage.setItem(DONE, '1')
    tour.set({ on: false, step: 0 })
    if (done) confetti({ count: 120 })
  }
  const next = () => (step + 1 >= list.length ? finish(true) : tour.set({ step: step + 1 }))
  const back = () => step > 0 && tour.set({ step: step - 1 })

  if (!on || !cur) return null
  const vw = innerWidth,
    vh = innerHeight
  const W = Math.min(340, vw - 24)
  const pad = 8
  const hole = rect && cur.target ? { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 } : null
  let left = (vw - W) / 2,
    top = vh / 2 - 110
  if (hole) {
    left = Math.min(Math.max(12, hole.left + hole.width / 2 - W / 2), vw - W - 12)
    const spaceBelow = vh - (hole.top + hole.height)
    top = spaceBelow > 230 ? hole.top + hole.height + 12 : Math.max(12, hole.top - 12 - 210)
  }
  return (
    <div className="tour" data-help-ui role="dialog" aria-modal="true" aria-label="ZeeT tour">
      {hole ? <div className="tourhole" style={hole} /> : <div className="tourdim" />}
      <AnimatePresence mode="wait">
        <motion.div key={step} className="tourcard" style={{ left, top, width: W }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div className="tour-bot">
              <Mascot
                size={58}
                pose={step === 0 ? 'wave' : step + 1 >= list.length ? 'cheer' : hole ? (hole.top + hole.height / 2 < top ? 'pointup' : 'point') : 'talk'}
                eyes={step + 1 >= list.length ? 'happy' : step === 0 ? 'happy' : 'normal'}
                flip={!!hole && hole.left + hole.width / 2 < left + 30}
              />
            </div>
            <div className="grow">
              <b style={{ fontSize: '1.1em' }}>{iconize(cur.title)}</b>
              <div className="small" style={{ marginTop: 6 }}>{iconize(cur.text)}</div>
            </div>
          </div>
          <div className="row between" style={{ marginTop: 14 }}>
            <div className="tourdots" aria-hidden>
              {list.map((_, i) => (
                <i key={i} className={i === step ? 'on' : ''} />
              ))}
            </div>
            <div className="row" style={{ gap: 6 }}>
              {step + 1 < list.length && (
                <button className="btn sm ghost" onClick={() => finish(false)}>
                  Skip
                </button>
              )}
              {step > 0 && (
                <button className="btn sm" onClick={back}>
                  Back
                </button>
              )}
              <button className="btn sm primary" onClick={next} autoFocus>
                {step + 1 >= list.length ? "Let's go!" : 'Next'}
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
