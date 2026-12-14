import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { app, toast, refreshMe } from '../lib/app'
import { uid, saveMsg, type LocalMsg } from '../lib/db'
import { sayRoom } from '../lib/roomchat'
import { sb } from '../lib/supabase'
import { item } from '../lib/shop'
import { sfx } from '../lib/sounds'
import { Sheet, confetti } from './kit'
import { Ico } from './icons'
import { Gift, Send, Sparkles } from 'lucide-react'
import LatticeLoader from '../fx/bits/LatticeLoader'

const Ball = lazy(() => import('../fx/bits/CrystalizedBall'))
const Laser = lazy(() => import('../fx/bits/LaserFlow')) as unknown as React.ComponentType<Record<string, unknown>>

// Checked ONCE. (It used to make a fresh WebGL context on every tap and keystroke; browsers only allow
// about 16, so after enough taps the oldest one, the ball's own, got killed and the ball vanished.)
let glOk: boolean | null = null
const canDrawBall = () => {
  if (glOk !== null) return glOk
  try {
    const c = document.createElement('canvas')
    const g = c.getContext('webgl2')
    glOk = !!g
    g?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    glOk = false
  }
  return glOk
}

// Ask: a yes/no question, a random answer (just for fun), which you can drop in the room chat.
// Daily spin: 3 a day, the server picks the prize (aura, or rarely the Crystal shards decoration).
const ANSWERS = [
  'No cap, yes', 'It is giving yes', 'Bet', 'Lowkey yes', 'Highkey yes', 'The stars say W', 'Signs point to yes', 'Absolutely, bestie',
  'Ask again after a snack', 'The vibes are unclear', 'Ball is buffering, try again', 'Too foggy rn, ask later',
  'Not today, bestie', 'Big no', 'That is a flop', 'Hmm, sus. No', 'The stars say L', 'Nah fam'
]
type Prize = { kind: 'aura' | 'item'; amount?: number; item?: string }

export default function CrystalBall({ open, onClose, roomId, start = 'ask' }: { open: boolean; onClose: () => void; roomId?: string; start?: 'ask' | 'spin' }) {
  const [mode, setMode] = useState<'ask' | 'spin'>(start)
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)
  const [left, setLeft] = useState<number | null>(null)
  const [prize, setPrize] = useState<Prize | null>(null)
  const [spins, setSpins] = useState(0)
  // taps and swipes on the ball spin it faster for a bit
  const [boost, setBoost] = useState(1)
  const boostRef = useRef(1)
  const drag = useRef<{ x: number; y: number; t: number } | null>(null)
  const gl = open && canDrawBall()

  useEffect(() => {
    if (open) setMode(start)
  }, [open, start])
  useEffect(() => {
    if (!open) return
    sb.rpc('zt_ball_left').then(({ data }) => typeof data === 'number' && setLeft(Math.max(0, data)))
  }, [open])
  useEffect(() => {
    if (boost <= 1.02) return
    const t = setTimeout(() => {
      const next = boostRef.current > 1.02 ? 1 + (boostRef.current - 1) * 0.86 : 1
      boostRef.current = next
      setBoost(next)
    }, 90)
    return () => clearTimeout(t)
  }, [boost])
  const kick = (n: number) => {
    boostRef.current = Math.min(9, boostRef.current + n)
    setBoost(boostRef.current)
  }

  function ask() {
    const question = q.trim()
    if (!question || thinking) return
    setAsked(question)
    setAnswer(null)
    setThinking(true)
    kick(3)
    setTimeout(() => {
      setAnswer(ANSWERS[Math.floor(Math.random() * ANSWERS.length)])
      setThinking(false)
    }, 2200)
  }
  async function spin() {
    if (thinking || left === 0) return
    setPrize(null)
    setThinking(true)
    kick(7)
    sfx('tick')
    const [{ data, error }] = await Promise.all([sb.rpc('zt_ball_spin'), new Promise((r) => setTimeout(r, 2400))])
    setThinking(false)
    if (error || !data) return toast('The ball glitched, try again', '⚠️')
    setLeft(data.left)
    if (!data.ok) return toast('No spins left today. Come back tomorrow', '🔮')
    setPrize(data as Prize)
    setSpins((n) => n + 1)
    sfx('done')
    if (data.kind === 'item' || (data.amount || 0) >= 1000) confetti({ count: 90 })
    refreshMe()
  }
  async function share() {
    const me = app.get().me
    if (!roomId || !me || !answer) return
    const m: LocalMsg = { id: uid(), thread: 'room:' + roomId, from: me.id, name: me.display_name, avatar: me.avatar, text: `Crystal ball: "${asked}" ${answer}`, kind: 'game', game: { title: 'Crystal ball', text: `"${asked.slice(0, 140)}"\n${answer}`, icon: 'sparkles', byName: me.display_name }, ts: Date.now(), mine: true }
    await saveMsg(m)
    const why = await sayRoom(roomId, m)
    if (why) return toast(why, '⚠️')
    toast('Dropped in the room chat', '🔮')
    onClose()
  }

  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now() }
    kick(1.2)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const now = performance.now()
    const v = Math.hypot(e.clientX - d.x, e.clientY - d.y) / Math.max(8, now - d.t)
    if (v > 0.3) kick(Math.min(1.5, v * 0.5))
    drag.current = { x: e.clientX, y: e.clientY, t: now }
  }
  const prizeText = prize?.kind === 'item' ? `${item(prize.item)?.name || 'A rare drop'}!` : prize ? `+${(prize.amount || 0).toLocaleString()} Aura` : ''

  return (
    <Sheet open={open} onClose={onClose} title="Crystal ball">
      <div className="col" style={{ gap: 12, alignItems: 'stretch' }}>
        <div className="seg crystal-tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'ask'} className={mode === 'ask' ? 'on' : ''} onClick={() => setMode('ask')}><Ico i={Sparkles} /> Ask</button>
          <button role="tab" aria-selected={mode === 'spin'} className={mode === 'spin' ? 'on' : ''} onClick={() => setMode('spin')}><Ico i={Gift} /> Daily spin{left !== null ? ` · ${left} left` : ''}</button>
        </div>
        <div className="crystal-stage" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
          {mode === 'spin' && prize && gl && (
            <Suspense fallback={null}>
              <div className="crystal-laser" key={spins}>
                <Laser color={prize.kind === 'item' ? '#31d8ff' : '#b44dff'} surfaceLevel={0.82} beamPosition={0.5} intensity={1.4} fog={0.15} mouseInteraction={false} />
              </div>
            </Suspense>
          )}
          {gl ? (
            <Suspense fallback={<div className="crystal-fallback" />}>
              <Ball preset="nebula" size={0.78} speed={boost} dustSpeed={boost > 1.05 ? boost : undefined} hoverStrength={0.9} particleCount={9000} />
            </Suspense>
          ) : (
            <div className={'crystal-fallback' + (thinking || boost > 1.5 ? ' spin' : '')} />
          )}
          <AnimatePresence mode="wait">
            {mode === 'ask' && answer && !thinking && (
              <motion.div key={'a' + answer + asked} className="crystal-answer" initial={{ opacity: 0, scale: 0.8, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
                {answer}
              </motion.div>
            )}
            {mode === 'spin' && prize && !thinking && (
              <motion.div key={'p' + spins} className="crystal-answer prize" initial={{ opacity: 0, scale: 0.4, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
                {prizeText}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="center" style={{ minHeight: 20 }}>
          {thinking ? (
            <LatticeLoader label={mode === 'spin' ? 'Spinning' : 'Reading the vibes'} pattern="spiral" color="var(--accent)" showTimer={false} glow />
          ) : mode === 'ask' ? (
            <span className="tiny sub">{answer ? `You asked: "${asked}"` : "Ask a yes or no question. It's random, just for fun. Tap or swipe the ball to stir it."}</span>
          ) : prize?.kind === 'item' ? (
            <span className="tiny sub">It's in your Swag shop stuff now. Put it on from Decorations.</span>
          ) : (
            <span className="tiny sub">3 free spins a day for Aura, plus a rare drop you can only get here. Swipe the ball to hype it up.</span>
          )}
        </div>
        {mode === 'ask' ? (
          <>
            <div className="row">
              <input className="in grow" placeholder="Will we win tonight?" value={q} maxLength={140} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} enterKeyHint="go" />
              <button className="btn primary" disabled={!q.trim() || thinking} onClick={ask} aria-label="Ask the crystal ball"><Ico i={Sparkles} /> Ask</button>
            </div>
            {roomId && answer && !thinking && (
              <button className="btn" onClick={share}><Ico i={Send} /> Drop it in the room chat</button>
            )}
          </>
        ) : (
          <button className="btn primary big" disabled={thinking || left === 0 || left === null} onClick={spin} aria-label="Spin the crystal ball">
            <Ico i={Gift} /> {left === 0 ? 'Out of spins, back tomorrow' : `Spin (${left ?? '…'} left today)`}
          </button>
        )}
      </div>
    </Sheet>
  )
}
