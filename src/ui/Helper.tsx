// ZeeT Bot as the helper: his head pops up in a circle in the bottom-left corner, like the avatar,
// with a speech bubble. He says hi once a session, drops one tip the first time you open each page,
// and opens a little menu when you tap him. When he has nothing to say he ducks down and peeks.
// Other code can make him talk with helperSay() or window event 'zeet:buddy' (detail = a HelperLine).
import { useEffect, useRef, useState } from 'react'
import { openBrain } from '../lib/brain/client'
import { motion, AnimatePresence } from 'motion/react'
import { createStore } from '../lib/store'
import { app, toast } from '../lib/app'
import { settings } from '../lib/settings'
import { type Bot } from '../lib/commands'
import { tour, startTour } from './Tour'
import { help, setHelp } from './Help'
import { BotFace } from './BotFace'
import { chatter, dayLine, phrase, timeOfDay } from '../lib/brain/phrases'
import { dailyNow, loadDaily } from '../lib/brain/daily'

export type HelperAction = { label: string; run?: () => void; primary?: boolean }
export type HelperLine = { title?: string; text: string; actions?: HelperAction[]; ms?: number }

export const helper = createStore({ line: null as HelperLine | null })
export const helperSay = (line: HelperLine | null) => helper.set({ line })

const SEEN = 'zeet:buddy-tips'
const seenTips = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]') } catch { return [] } }
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
// you can drag him anywhere; where you leave him is saved on this device (px from the left and from the bottom)
type Pos = { x: number; y: number }
const POS = 'zeet:helper-pos'
const loadPos = (): Pos | null => { try { const p = JSON.parse(localStorage.getItem(POS) || 'null'); return p && typeof p.x === 'number' ? p : null } catch { return null } }
const clampPos = (p: Pos): Pos => ({ x: Math.min(Math.max(4, p.x), window.innerWidth - 70), y: Math.min(Math.max(4, p.y), window.innerHeight - 74) })

const TIPS: Record<string, string> = {
  home: 'This is home base. Your level, streak and aura live on your card up top.',
  rooms: 'Rooms are your hangouts. Owners can add doors to websites, other rooms or games.',
  chats: 'Type / in any chat to use my commands, like /hug or /rizz.',
  friends: 'Your gang lives here. Add people with their handle or gang code.',
  progress: 'Grind is where your levels, quests and badges stack up.',
  shop: 'Spend aura (and ZeeT Points for legendary drip) in the Swag shop, trade badges in the Drip market, or trade ZeeTCoin on the live ZSX in Stonks.',
  board: 'The board is for posts the whole gang can see.',
  settings: 'Change your look, your pic and your bot here. You can hide me here too.',
  admin: 'Staff tools. Be careful in here.',
}
const HI: Record<Bot['vibe'], string[]> = {
  hype: ["Yooo you're back! Let's gooo", "Wsg! Ready to cook?", "Ayy, the main character is here"],
  chill: ['Hey, good to see you', 'Sup. Take it easy', 'Welcome back'],
  savage: ['Oh, look who finally showed up', 'Took you long enough', 'Back again? Respect'],
  wholesome: ['Hiii! Missed you', "Hey friend, hope you're doing great", 'Yay, you came back!'],
}

/** types the bubble text out, a few letters at a time */
function TypeText({ text, onDone }: { text: string; onDone?: () => void }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const t = setInterval(() => setN((v) => Math.min(text.length, v + 2)), 22)
    return () => clearInterval(t)
  }, [text])
  const done = n >= text.length
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => onDone?.(), 700) // a beat of chatter after the last word
    return () => clearTimeout(t)
  }, [done]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>{text.slice(0, n)}<span style={{ opacity: 0 }}>{text.slice(n)}</span></>
}

export function Helper({ hidden }: { hidden?: boolean }) {
  const on = settings.use((s) => s.buddy !== false)
  const tab = app.use((s) => s.tab)
  const inThread = app.use((s) => s.tab === 'chats' && !!s.openDM)
  const tourOn = tour.use((s) => s.on)
  const helpOn = help.use((s) => s.on)
  const line = helper.use((s) => s.line)
  const [talking, setTalking] = useState(false)
  const [pos, setPos] = useState<Pos | null>(() => { const p = loadPos(); return p && clampPos(p) })
  const drag = useRef<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null)
  const dragged = useRef(false)
  useEffect(() => { const r = () => setPos((p) => p && clampPos(p)); window.addEventListener('resize', r); return () => window.removeEventListener('resize', r) }, [])
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    drag.current = { sx: e.clientX, sy: e.clientY, x: r.left, y: window.innerHeight - r.bottom, moved: false }
    dragged.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 8) return
    d.moved = true
    setPos(clampPos({ x: d.x + dx, y: d.y - dy }))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) { dragged.current = true; setPos((p) => { if (p) localStorage.setItem(POS, JSON.stringify(p)); return p }) }
  }
  const high = !!pos && pos.y > window.innerHeight / 2, right = !!pos && pos.x > window.innerWidth / 2
  const show = on && !hidden && !tourOn && !helpOn && !inThread


  // other parts of the app can make him talk
  useEffect(() => {
    const h = (e: Event) => helperSay((e as CustomEvent).detail as HelperLine)
    window.addEventListener('zeet:buddy', h)
    return () => window.removeEventListener('zeet:buddy', h)
  }, [])

  // hello, once a session
  useEffect(() => {
    if (!show || sessionStorage.getItem('zeet:buddy-hi')) return
    const t = setTimeout(() => {
      sessionStorage.setItem('zeet:buddy-hi', '1')
      const name = 'ZeeT Bot'
      if (!localStorage.getItem('zeet:buddy-met')) {
        localStorage.setItem('zeet:buddy-met', '1')
        helperSay({
          title: `Wsg! I'm ${name}`,
          text: "I'll show you around, run your /commands and drop tips. Tap me any time.",
          actions: [{ label: 'Show me around', primary: true, run: startTour }, { label: 'Later' }],
        })
      } else {
        // a different hello every day: time of day, the day itself, today's joke or quote, or a classic
        const d = dailyNow(), roll = Math.random()
        const text = roll < 0.3 ? phrase(timeOfDay()) : roll < 0.45 ? dayLine() : roll < 0.62 && d.joke ? 'Joke of the day: ' + d.joke : roll < 0.78 && d.quote ? `Today’s quote: “${d.quote}”${d.author ? ` (${d.author})` : ''}` : pick(HI.hype)
        helperSay({ text, ms: Math.min(9000, 3000 + text.length * 45) })
      }
    }, 900)
    return () => clearTimeout(t)
  }, [show])

  // now and then he says something on his own (sass, jokes, facts, today's quote), a few times a session at most
  useEffect(() => {
    if (!show) return
    loadDaily().catch(() => {})
    let n = 0
    const t = setInterval(() => {
      if (helper.get().line || n >= 4 || document.hidden || Math.random() < 0.4) return
      n++; helperSay({ text: chatter(dailyNow()), ms: 7000 })
    }, 4 * 60e3)
    return () => clearInterval(t)
  }, [show])

  // a tip the first time you open each page (waits until he's done talking)
  useEffect(() => {
    if (!show || !TIPS[tab] || seenTips().includes(tab)) return
    let t: ReturnType<typeof setTimeout>
    const tryTip = () => {
      if (helper.get().line) return (t = setTimeout(tryTip, 3000))
      localStorage.setItem(SEEN, JSON.stringify([...seenTips(), tab]))
      helperSay({ text: TIPS[tab], ms: 7000 })
    }
    t = setTimeout(tryTip, 1800)
    return () => clearTimeout(t)
  }, [tab, show])

  // lines without buttons close by themselves; lines with buttons wait longer
  useEffect(() => {
    if (!line) return
    setTalking(true)
    const wait = line.actions?.length ? 20000 : line.ms ?? Math.min(9000, 2500 + line.text.length * 45)
    const t = setTimeout(() => helper.get().line === line && helperSay(null), wait)
    return () => clearTimeout(t)
  }, [line])

  const menu = () => {
    if (dragged.current) { dragged.current = false; return }
    if (line?.actions?.length) return helperSay(null)
    helperSay({
      title: 'What do you need?',
      text: 'Pick one and I got you.',
      actions: [
        { label: 'Chat with me', primary: true, run: () => openBrain('zeet') },
        { label: 'Say something', run: () => setTimeout(() => helperSay({ text: chatter(dailyNow()), ms: 8000 }), 50) },
        { label: 'Show me around', run: startTour },
        ...(pos ? [{ label: 'Put me back in my corner', run: () => { localStorage.removeItem(POS); setPos(null) } }] : []),
        { label: "What's this page?", run: () => setTimeout(() => helperSay({ text: TIPS[app.get().tab] || 'Tap the ? and then anything on screen to see what it does.', ms: 7000 }), 50) },
        { label: 'Help mode', run: () => setHelp(true) },
        { label: 'My bot & commands', run: () => window.dispatchEvent(new CustomEvent('zeet:bot')) },
        { label: 'Hide for now', run: () => { settings.set({ buddy: false }); toast('Bring me back any time in Settings', '🤖') } },
      ],
    })
  }

  if (!show) return null
  return (
    <div className={'helper' + (line ? ' up' : '') + (pos ? ' moved' : '') + (high ? ' high' : '') + (right ? ' right' : '')} data-help-ui style={pos ? (right ? { left: 'auto', right: Math.max(4, window.innerWidth - pos.x - 60), bottom: pos.y } : { left: pos.x, bottom: pos.y }) : undefined}>
      <AnimatePresence>
        {line && (
          <motion.div key={line.text} className="helper-bubble" role="status" initial={{ opacity: 0, scale: 0.85, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9, y: 6 }} transition={{ type: 'spring', stiffness: 420, damping: 26 }}>
            {line.title && <b className="helper-title">{line.title}</b>}
            <div className="helper-text"><TypeText text={line.text} onDone={() => setTalking(false)} /></div>
            {!!line.actions?.length && (
              <div className="helper-actions">
                {line.actions.map((a) => (
                  <button key={a.label} className={'btn small' + (a.primary ? ' primary' : '')} onClick={() => { helperSay(null); a.run?.() }}>{a.label}</button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <motion.button
        className="helper-me"
        aria-label="ZeeT Bot, tap for help"
        onClick={menu}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        title="Tap for help, or drag me somewhere else"
        initial={{ y: 90 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 18 }}
      >
        <span className="helper-peek"><BotFace size={60} talking={!!line && talking} /></span>
      </motion.button>
    </div>
  )
}
