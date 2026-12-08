import { useState } from 'react'
import { motion } from 'motion/react'
import { app } from '../lib/app'
import { checkPasscode, passcodeLength } from '../lib/passcode'
import { vibrate } from '../lib/sounds'

export default function LockScreen() {
  const [code, setCode] = useState('')
  const [bad, setBad] = useState(false)
  async function press(k: string) {
    if (k === '⌫') return setCode((c) => c.slice(0, -1))
    const len = passcodeLength()
    const next = (code + k).slice(0, len)
    setCode(next)
    if (next.length >= 4) {
      if (await checkPasscode(next)) {
        app.set({ locked: false })
      } else if (next.length >= len) {
        setBad(true)
        vibrate(200)
        setTimeout(() => {
          setBad(false)
          setCode('')
        }, 500)
      }
    }
  }
  return (
    <div className="lock">
      <div className="center">
        <img src="/icon-192.png" alt="" style={{ width: 80, borderRadius: 20 }} />
        <h2>Enter passcode</h2>
        <motion.div className="pin-dots" animate={bad ? { x: [0, -12, 12, -8, 8, 0] } : {}}>
          {Array.from({ length: passcodeLength() }, (_, i) => (
            <i key={i} className={i < code.length ? 'f' : ''} />
          ))}
        </motion.div>
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
            k ? (
              <button key={i} onClick={() => press(k)}>
                {k}
              </button>
            ) : (
              <span key={i} />
            )
          )}
        </div>
        <p className="tiny sub" style={{ marginTop: 18 }}>
          Forgot it? Clearing this site's data in your browser removes the lock (and the messages saved on this device).
        </p>
      </div>
    </div>
  )
}
