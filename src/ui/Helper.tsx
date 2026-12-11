// ZeeT Bot as the helper: his head pops up in a circle in the bottom-left corner, like the avatar,
// with a speech bubble. He says hi once a session, drops one tip the first time you open each page,
// and opens a little menu when you tap him. When he has nothing to say he ducks down and peeks.
// Other code can make him talk with helperSay() or window event 'zeet:buddy' (detail = a HelperLine).
import { useEffect, useState } from 'react'
import { openBrain } from '../lib/brain/client'
import { motion, AnimatePresence } from 'motion/react'
import { createStore } from '../lib/store'
import { app, toast } from '../lib/app'
import { settings } from '../lib/settings'
import { myBot, type Bot } from '../lib/commands'
import { tour, startTour } from './Tour'
import { help, setHelp } from './Help'
import { BotFace } from './BotFace'

export type HelperAction = { label: string; run?: () => void; primary?: boolean }
export type HelperLine = { title?: string; text: string; actions?: HelperAction[]; ms?: number }

export const helper = createStore({ line: null as HelperLine | null })
export const helperSay = (line: HelperLine | null) => helper.set({ line })

const SEEN = 'zeet:buddy-tips'
const seenTips = (): string[] => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]') } catch { return [] } }
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

const TIPS: Record<string, string> = {
  home: 'This is home base. Your level, streak and aura live on your card up top.',
  rooms: 'Rooms are your hangouts. Owners can add doors to websites, other rooms or games.',
  chats: 'Type / in any chat to use my commands, like /hug or /rizz.',
  friends: 'Your gang lives here. Add people with their handle or gang code.',
  progress: 'Grind is where your levels, quests and badges stack up.',
  shop: 'Spend aura in the Swag shop. Prices are in ZeeT coins.',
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
  const [bot, setBot] = useState<Bot | null>(null)
  const [talking, setTalking] = useState(false)
  const show = on && !hidden && !tourOn && !helpOn && !inThread

  useEffect(() => { myBot().then(setBot).catch(() => {}) }, [])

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
      const name = bot?.name || 'ZeeT Bot'
      if (!localStorage.getItem('zeet:buddy-met')) {
        localStorage.setItem('zeet:buddy-met', '1')
        helperSay({
          title: `Wsg! I'm ${name}`,
          text: "I'll show you around, run your /commands and drop tips. Tap me any time.",
          actions: [{ label: 'Show me around', primary: true, run: startTour }, { label: 'Later' }],
        })
      } else helperSay({ text: pick(HI[bot?.vibe || 'hype']), ms: 4500 })
    }, 900)
    return () => clearTimeout(t)
  }, [show, bot])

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
    if (line?.actions?.length) return helperSay(null)
    helperSay({
      title: 'What do you need?',
      text: 'Pick one and I got you.',
      actions: [
        { label: 'Chat with me', primary: true, run: () => openBrain('zeet') },
        { label: 'Show me around', run: startTour },
        { label: "What's this page?", run: () => setTimeout(() => helperSay({ text: TIPS[app.get().tab] || 'Tap the ? and then anything on screen to see what it does.', ms: 7000 }), 50) },
        { label: 'Help mode', run: () => setHelp(true) },
        { label: 'My bot & commands', run: () => window.dispatchEvent(new CustomEvent('zeet:bot')) },
        { label: 'Hide for now', run: () => { settings.set({ buddy: false }); toast('Bring me back any time in Settings', '🤖') } },
      ],
    })
  }

  if (!show) return null
  return (
    <div className={'helper' + (line ? ' up' : '')} data-help-ui>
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
        aria-label={`${bot?.name || 'ZeeT Bot'}, tap for help`}
        onClick={menu}
        initial={{ y: 90 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 18 }}
      >
        <span className="helper-peek"><BotFace size={60} talking={!!line && talking} /></span>
      </motion.button>
    </div>
  )
}
