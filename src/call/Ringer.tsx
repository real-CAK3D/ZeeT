// Full-screen ring for 1:1 calls: incoming (answer / decline), outgoing (calling…, hang up),
// and after no answer a quick message box, like Messenger.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Phone, PhoneOff, Video, Send, RotateCw, X } from 'lucide-react'
import { ring, answerCall, declineCall, cancelCall, leaveNote, closeRing, callAgain } from '../lib/calls'
import { Avatar } from '../ui/kit'
import { Ico } from '../ui/icons'

const QUICK = ['Call me back when you can', 'Wya?', 'Hmu when you\'re free', 'It\'s nothing urgent', 'Lmk when you\'re on']

export function Ringer() {
  const r = ring.use((s) => s.r)
  const [note, setNote] = useState('')
  const over = r && (r.phase === 'noanswer' || r.phase === 'declined')
  // Esc closes the "no answer" box like every other sheet (it never hangs up or declines a live ring)
  useEffect(() => {
    if (!over) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRing() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [over])
  return createPortal(
    <AnimatePresence>
      {r && (
        <motion.div key={r.id} className="ringer" role="dialog" aria-label={r.dir === 'in' ? 'Incoming call' : 'Calling'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="ringer-card" initial={{ y: 40, scale: 0.92 }} animate={{ y: 0, scale: 1 }} exit={{ y: 40, scale: 0.92 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}>
            <div className={'ringer-face' + (r.phase === 'ringing' ? ' live' : '')}>
              <span className="ripple" />
              <span className="ripple r2" />
              <span className="ripple r3" />
              <Avatar emoji={r.peer.avatar} color={r.peer.color} size={104} url={r.peer.avatar_url} />
            </div>
            <h2 style={{ margin: '14px 0 2px' }}>{r.peer.display_name}</h2>
            <div className="sub small">
              {r.phase === 'connecting'
                ? 'Connecting…'
                : r.phase === 'noanswer'
                  ? 'No answer'
                  : r.phase === 'declined'
                    ? "Couldn't pick up rn"
                    : r.dir === 'in'
                      ? <><Ico i={r.video ? Video : Phone} /> {r.video ? 'Video' : 'Voice'} call incoming…</>
                      : <><Ico i={r.video ? Video : Phone} /> Calling<span className="dots"><i>.</i><i>.</i><i>.</i></span></>}
            </div>

            {r.dir === 'in' && r.phase === 'ringing' && (
              <div className="ringer-btns">
                <button className="ringbtn bad" onClick={declineCall} aria-label="Decline"><PhoneOff /></button>
                <button className="ringbtn good wiggle" onClick={answerCall} aria-label="Answer">{r.video ? <Video /> : <Phone />}</button>
              </div>
            )}
            {r.dir === 'out' && r.phase === 'ringing' && (
              <div className="ringer-btns">
                <button className="ringbtn bad" onClick={cancelCall} aria-label="Hang up"><PhoneOff /></button>
              </div>
            )}
            {over && (
              <div className="ringer-note">
                <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>Leave {r.peer.display_name.split(' ')[0]} a quick message</div>
                <div className="row wrap" style={{ gap: 6, justifyContent: 'center' }}>
                  {QUICK.map((q) => (
                    <button key={q} className="chip" onClick={() => leaveNote(q)}>{q}</button>
                  ))}
                </div>
                <form
                  className="row"
                  style={{ marginTop: 10 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    leaveNote(note)
                    setNote('')
                  }}
                >
                  <input className="in grow" placeholder="Type a message…" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Quick message" />
                  <button className="btn primary" disabled={!note.trim()} aria-label="Send"><Send size={18} /></button>
                </form>
                <div className="row" style={{ marginTop: 10, justifyContent: 'center' }}>
                  <button className="btn" onClick={callAgain}><RotateCw size={16} /> Call again</button>
                  <button className="btn" onClick={closeRing}><X size={16} /> Close</button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
