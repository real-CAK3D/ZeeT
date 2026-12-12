// The phone's back button goes back inside the app instead of closing it.
// Anything that can be closed (sheets, the Bot Room, cards, panels) registers itself with useBack while it's open.
// Back closes the newest one; with nothing open it goes to Home; on Home it asks for a second press before leaving.
import { useEffect, useRef } from 'react'
import { app } from './app'

type Entry = { id: number; close: () => void }
const stack: Entry[] = []
let seq = 0
let armed = false
let leaveAt = 0

function guard() {
  if (history.state?.zeet !== 'guard') history.pushState({ zeet: 'guard' }, '')
}

function onPop() {
  // first, close the newest thing that's open
  const top = stack[stack.length - 1]
  if (top) { guard(); top.close(); return }
  const s = app.get()
  if (s.tab === 'chats' && s.openDM) { guard(); app.set({ openDM: null }); return }
  if (s.tab !== 'home') { guard(); app.set({ tab: 'home' }); return }
  // already home: a second back within 2 seconds leaves the app
  if (Date.now() < leaveAt) { history.back(); return }
  leaveAt = Date.now() + 2000
  guard()
  window.dispatchEvent(new CustomEvent('zeet:toast', { detail: { text: 'Press back again to leave ZeeT', icon: '👋' } }))
}

/** call once at startup */
export function armBack() {
  if (armed) return
  armed = true
  guard()
  window.addEventListener('popstate', onPop)
}

/** while `open`, the back button runs `close` (newest first) */
export function useBack(open: boolean, close: () => void) {
  const fn = useRef(close)
  fn.current = close
  useEffect(() => {
    if (!open) return
    const e: Entry = { id: ++seq, close: () => fn.current() }
    stack.push(e)
    return () => { const i = stack.indexOf(e); if (i >= 0) stack.splice(i, 1) }
  }, [open])
}
