// Keep the screen on while ZeeT is open (Screen Wake Lock API). The browser drops the lock
// whenever the app is hidden, so we take it again when it comes back.
import { settings } from './settings'

let lock: WakeLockSentinel | null = null

async function grab() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || !settings.get().keepAwake || lock) return
  try {
    lock = await navigator.wakeLock.request('screen')
    lock.addEventListener('release', () => (lock = null))
  } catch {
    // low battery mode or not allowed yet: try again on the next tap
  }
}
function drop() {
  lock?.release().catch(() => {})
  lock = null
}

export function startWakeLock() {
  grab()
  document.addEventListener('visibilitychange', grab)
  // some browsers only allow it after the user has touched the page
  window.addEventListener('pointerdown', grab, { passive: true })
  let last = settings.get().keepAwake
  settings.subscribe(() => {
    const on = settings.get().keepAwake
    if (on === last) return
    last = on
    if (on) grab()
    else drop()
  })
}
