import { AnimatePresence, motion } from 'motion/react'
import { Sparkles, X } from 'lucide-react'
import { app } from '../lib/app'
import { applyUpdate, snooze, updates, installed } from '../lib/updates'
import { useNow } from './kit'
import { Ico } from './icons'

/** "update ready": a card in the middle of the screen with one big button.
 *  In a call it stays a small bar at the top instead, so it never gets in the way. */
export default function UpdateBanner() {
  const u = updates.use()
  const inCall = app.use((s) => !!s.activeRoom)
  const now = useNow(30000)
  // browser tabs update by themselves; only the home-screen app shows it
  const show = installed && u.ready && now >= u.snoozedUntil
  const ver = u.next ? `v${u.next.version}` : ''
  return (
    <AnimatePresence>
      {show && inCall && (
        <motion.div className="updbar" initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }} role="status">
          <span className="updbar-ic"><Ico i={Sparkles} /></span>
          <div className="grow" style={{ minWidth: 0 }}>
            <b>New ZeeT update ready</b>
            <div className="tiny">{ver ? ver + ' · ' : ''}update after your call</div>
          </div>
          <button className="iconbtn updbar-x" aria-label="Later" onClick={snooze}><Ico i={X} /></button>
        </motion.div>
      )}
      {show && !inCall && (
        <motion.div className="updmodal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label="Update ready">
          <motion.div className="updcard" initial={{ scale: 0.85, y: 30 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', damping: 22, stiffness: 300 }}>
            <span className="updcard-ic"><Ico i={Sparkles} size={34} /></span>
            <b className="updcard-t">New ZeeT update</b>
            <div className="sub small">{ver ? ver + ' just dropped. ' : ''}Fresh fixes and features. Takes a second.</div>
            <button className="btn primary updcard-go" onClick={applyUpdate}>Update now</button>
            <button className="updcard-later" onClick={snooze}>Later</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
