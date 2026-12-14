import { lazy, Suspense, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { app, toast } from '../lib/app'
import { uid, saveMsg, type LocalMsg } from '../lib/db'
import { sayRoom } from '../lib/roomchat'
import { Sheet } from './kit'
import { Ico } from './icons'
import { Send, Sparkles } from 'lucide-react'
import LatticeLoader from '../fx/bits/LatticeLoader'

const Ball = lazy(() => import('../fx/bits/CrystalizedBall'))
const canDrawBall = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

// The Crystal Ball: ask it a yes/no question, it swirls, it answers. Just for fun (random), and you can drop the
// answer in the room chat. Tap the ball to stir it up.
const ANSWERS = [
  'No cap, yes', 'It is giving yes', 'Bet', 'Lowkey yes', 'Highkey yes', 'The stars say W', 'Signs point to yes', 'Absolutely, bestie',
  'Ask again after a snack', 'The vibes are unclear', 'Ball is buffering, try again', 'Too foggy rn, ask later',
  'Not today, bestie', 'Big no', 'That is a flop', 'Hmm, sus. No', 'The stars say L', 'Nah fam'
]

export default function CrystalBall({ open, onClose, roomId }: { open: boolean; onClose: () => void; roomId?: string }) {
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState<string | null>(null)
  const [thinking, setThinking] = useState(false)
  const [stir, setStir] = useState(0)
  const gl = open && canDrawBall()

  function ask() {
    const question = q.trim()
    if (!question || thinking) return
    setAsked(question)
    setAnswer(null)
    setThinking(true)
    setStir((n) => n + 1)
    setTimeout(() => {
      setAnswer(ANSWERS[Math.floor(Math.random() * ANSWERS.length)])
      setThinking(false)
    }, 2200)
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

  return (
    <Sheet open={open} onClose={onClose} title="Crystal ball">
      <div className="col" style={{ gap: 12, alignItems: 'stretch' }}>
        <div className="crystal-stage" onClick={() => setStir((n) => n + 1)}>
          {gl ? (
            <Suspense fallback={<div className="crystal-fallback" />}>
              <Ball preset="nebula" size={0.82} speed={thinking ? 2.4 : 1} hoverStrength={0.8} particleCount={9000} />
            </Suspense>
          ) : (
            <div className={'crystal-fallback' + (thinking ? ' spin' : '')} key={stir} />
          )}
          <AnimatePresence mode="wait">
            {answer && !thinking && (
              <motion.div key={answer + stir} className="crystal-answer" initial={{ opacity: 0, scale: 0.8, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
                {answer}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <div className="center" style={{ minHeight: 20 }}>
          {thinking ? (
            <LatticeLoader label="Reading the vibes" pattern="spiral" color="var(--accent)" showTimer={false} glow />
          ) : answer ? (
            <span className="tiny sub">You asked: "{asked}"</span>
          ) : (
            <span className="tiny sub">Ask a yes or no question. It's random, just for fun.</span>
          )}
        </div>
        <div className="row">
          <input className="in grow" placeholder="Will we win tonight?" value={q} maxLength={140} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask()} enterKeyHint="go" />
          <button className="btn primary" disabled={!q.trim() || thinking} onClick={ask} aria-label="Ask the crystal ball"><Ico i={Sparkles} /> Ask</button>
        </div>
        {roomId && answer && !thinking && (
          <button className="btn" onClick={share}><Ico i={Send} /> Drop it in the room chat</button>
        )}
      </div>
    </Sheet>
  )
}
