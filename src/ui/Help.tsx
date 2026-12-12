import { useEffect, useState } from 'react'
import { useBack } from '../lib/back'
import { motion, AnimatePresence } from 'motion/react'
import { createStore } from '../lib/store'
import { helpFor, HELP, type HelpEntry } from '../lib/help'
import { config } from '../lib/roles'
import { startTour } from './Tour'
import { Ico, iconize } from './icons'
import { openBugReport } from './BugReport'
import { BotFace } from './BotFace'
import { settings } from '../lib/settings'

type Bubble = HelpEntry & { x: number; y: number; w: number; h: number }
export const help = createStore({ on: false, bubble: null as Bubble | null })

export function setHelp(on: boolean) {
  help.set({ on, bubble: null })
  document.documentElement.classList.toggle('helpmode', on)
}

/** the floating ❓ button */
export function HelpButton({ inCall }: { inCall?: boolean }) {
  const on = help.use((s) => s.on)
  return (
    <button
      className={'helpfab' + (on ? ' on' : '') + (inCall ? ' incall' : '')}
      data-help-ui
      data-help="help"
      aria-label={on ? 'Turn off help mode' : 'Help: tap anything to learn what it does'}
      onClick={() => setHelp(!on)}
    >
      {on ? <Ico e="✖" /> : '?'}
    </button>
  )
}

/** listens for taps while help mode is on and explains what was tapped */
export function HelpBubble() {
  const { on, bubble } = help.use()
  useBack(on, () => setHelp(false))
  useEffect(() => {
    if (!on) return
    const eat = (e: Event) => {
      const t = e.target as Element
      if (!t?.closest || t.closest('[data-help-ui], .dock-help, [data-dock-menu]')) return
      // only stop it reaching the app: cancelling touchstart would also cancel the click we want
      e.stopPropagation()
    }
    const click = (e: MouseEvent) => {
      const t = e.target as Element
      if (!t?.closest || t.closest('[data-help-ui], .dock-help, [data-dock-menu]')) return
      e.preventDefault()
      e.stopPropagation()
      const host = (t.closest('[data-help]') || t.closest('button, a, input, select, textarea, label, [role="button"], [role="switch"]') || t) as HTMLElement
      const r = host.getBoundingClientRect()
      const entry = helpFor(t) || { title: 'Nothing to explain here', text: 'Try tapping a button, a tab or a box. Tap ❓ again to leave help mode.' }
      help.set({ bubble: { ...entry, x: r.left, y: r.top, w: r.width, h: r.height } })
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setHelp(false)
    // capture phase on the document runs before React's own handlers, so taps don't "do" anything
    for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup']) document.addEventListener(ev, eat, { capture: true, passive: false })
    document.addEventListener('click', click, true)
    window.addEventListener('keydown', key, true)
    return () => {
      for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'pointerup', 'mouseup']) document.removeEventListener(ev, eat, true)
      document.removeEventListener('click', click, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [on])

  const tourOn = config.use((c) => c.features.tour)
  const vw = typeof innerWidth === 'number' ? innerWidth : 400
  const vh = typeof innerHeight === 'number' ? innerHeight : 800
  const W = Math.min(320, vw - 24)
  let left = 12,
    top = 80,
    below = true
  if (bubble) {
    left = Math.min(Math.max(12, bubble.x + bubble.w / 2 - W / 2), vw - W - 12)
    below = bubble.y + bubble.h + 190 < vh || bubble.y < 200
    top = below ? Math.min(bubble.y + bubble.h + 10, vh - 200) : Math.max(12, bubble.y - 10)
  }
  return (
    <>
      <AnimatePresence>
        {on && !bubble && (
          <motion.div className="helphint" data-help-ui initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }}>
            <b><Ico e="❓" /> Help mode</b> · tap anything to see what it does
            {tourOn && (
              <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => (setHelp(false), startTour())}>
                Take the tour
              </button>
            )}
            {settings.get().showBug !== false && (
              <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => (setHelp(false), openBugReport())}>
                <Ico e="🐞" /> Report a bug
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {bubble && (
          <>
            <motion.div className="helpring" data-help-ui style={{ left: bubble.x - 4, top: bubble.y - 4, width: bubble.w + 8, height: bubble.h + 8 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.div
              key={bubble.title + bubble.x + bubble.y}
              className="helpbubble"
              data-help-ui
              role="dialog"
              aria-live="polite"
              style={{ left, top, width: W, transform: below ? undefined : 'translateY(-100%)' }}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
            >
              <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                <div className="tour-bot"><BotFace size={40} /></div>
                <div className="grow">
                  <b>{iconize(bubble.title)}</b>
                  <div className="small" style={{ marginTop: 4 }}>{iconize(bubble.text)}</div>
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
                <button className="btn sm ghost" onClick={() => setHelp(false)}>
                  Done
                </button>
                <button className="btn sm primary" onClick={() => help.set({ bubble: null })}>
                  Got it
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

/** the app-wide announcement (set by staff in Admin → App settings) */
export function Announcement() {
  const a = config.use((c) => c.announcement)
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('zeet:ann-hidden') || '')
  if (!a.on || !a.text.trim() || hidden === a.text) return null
  const body = (
    <>
      <Ico e="📣" /> <span className="grow">{a.text}</span>
    </>
  )
  return (
    <div className="announce row" style={{ ['--ac' as string]: a.color }} data-help="announce">
      {a.link ? (
        <a className="row grow" href={a.link} target="_blank" rel="noreferrer" style={{ color: 'inherit', gap: 8 }}>
          {body} <Ico e="↗" />
        </a>
      ) : (
        <span className="row grow" style={{ gap: 8 }}>{body}</span>
      )}
      <button
        className="iconbtn"
        style={{ width: 30, height: 30 }}
        aria-label="Hide announcement"
        onClick={() => {
          sessionStorage.setItem('zeet:ann-hidden', a.text)
          setHidden(a.text)
        }}
      >
        ✕
      </button>
    </div>
  )
}

HELP.announce = { title: 'Announcement', text: 'News from the ZeeT team. Tap ✕ to hide it.' }
