import { AnimatePresence, motion } from 'motion/react'
import { app } from '../lib/app'
import { applyUpdate, snooze, updates, installed } from '../lib/updates'
import { useNow } from './kit'
import { Ico } from './icons'

export default function UpdateBanner() {
  const u = updates.use()
  const inCall = app.use((s) => !!s.activeRoom)
  const now = useNow(30000)
  // browser tabs update by themselves; only the home-screen app shows the banner
  const show = installed && u.ready && now >= u.snoozedUntil
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="updbar" initial={{ y: -80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -80, opacity: 0 }} role="status">
          <span className="updbar-ic"><Ico e="✨" /></span>
          <div className="grow" style={{ minWidth: 0 }}>
            <b>New ZeeT update ready</b>
            <div className="tiny">
              {u.next ? `v${u.next.version} · build ${u.next.build}` : 'Fresh fixes and features, fire'}
              {inCall ? ' · update after your call' : ''}
            </div>
          </div>
          {!inCall && (
            <button className="btn sm updbar-go" onClick={applyUpdate}>
              Update now
            </button>
          )}
          <button className="iconbtn updbar-x" aria-label="Later" onClick={snooze}>
            ✕
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
