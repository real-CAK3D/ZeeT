// Keeps ZeeT on the newest deploy: checks for updates, alerts the user, and installs
// on its own when the app is in the background (never in the middle of a call).
import { registerSW } from 'virtual:pwa-register'
import { createStore } from './store'
import { app, toast } from './app'

export const VERSION = __APP_VERSION__
export const BUILD = __APP_BUILD__
export const COMMIT = __APP_COMMIT__
/** opened from the home screen (installed app), not a normal browser tab */
export const installed =
  typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as any).standalone === true)

export const versionLabel = (v = VERSION, b = BUILD) => `v${v} · build ${b}`

type Next = { version: string; build: string }
export const updates = createStore({
  ready: false, // a newer build is downloaded and waiting
  next: null as Next | null,
  snoozedUntil: 0,
  checking: false,
  lastCheck: 0
})

const CHECK_EVERY = 10 * 60 * 1000
let reg: ServiceWorkerRegistration | undefined
let updateSW: ((reload?: boolean) => Promise<void>) | undefined

async function fetchLatest(): Promise<Next | null> {
  try {
    const r = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' })
    if (!r.ok) return null
    const j = await r.json()
    return j?.build ? { version: j.version, build: String(j.build) } : null
  } catch {
    return null
  }
}

/** Ask the server whether a newer build exists. Returns true when one is waiting. */
export async function checkForUpdate(manual = false) {
  updates.set({ checking: true })
  const latest = await fetchLatest()
  const newer = !!latest && latest.build > BUILD
  if (newer) {
    updates.set({ next: latest })
    await reg?.update().catch(() => {})
    // Without a service worker (or if it is slow), a reload still gets the new build.
    if (!reg) updates.set({ ready: true })
  }
  updates.set({ checking: false, lastCheck: Date.now() })
  if (manual) toast(newer ? `Update found: v${latest!.version}` : `You're on the newest version (${versionLabel()}), no cap`, newer ? '✨' : '✅')
  return newer
}

export async function applyUpdate() {
  localStorage.setItem('zeet:updating', '1')
  if (updateSW && reg?.waiting) await updateSW(true)
  else location.reload()
}

// ---------- browser tabs: update quietly, no banner ----------
let silentTimer: ReturnType<typeof setTimeout> | undefined
function busyTyping() {
  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !!el.value
}
function trySilentUpdate() {
  clearTimeout(silentTimer)
  if (installed || !updates.get().ready) return
  if (app.get().activeRoom || busyTyping() || document.querySelector('.sheet')) {
    silentTimer = setTimeout(trySilentUpdate, 15000) // try again soon
    return
  }
  applyUpdate()
}

// ---------- the app icon badge (home-screen apps): unread messages, or a dot for an update ----------
let lastBadge = ''
let notifiedBuild = ''
function syncAppBadge() {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  if (!nav.setAppBadge) return
  const unread = Object.values(app.get().unread || {}).reduce((a, b) => a + (b || 0), 0)
  const ready = installed && updates.get().ready
  const key = unread > 0 ? 'n' + unread : ready ? 'dot' : 'none'
  if (key === lastBadge) return
  lastBadge = key
  const p = unread > 0 ? nav.setAppBadge(unread) : ready ? nav.setAppBadge() : nav.clearAppBadge?.()
  p?.catch(() => {})
  // tell an installed app in the background that an update is waiting
  const next = updates.get().next
  if (ready && document.hidden && next && notifiedBuild !== next.build && 'Notification' in window && Notification.permission === 'granted') {
    notifiedBuild = next.build
    try {
      new Notification('ZeeT update ready', { body: `v${next.version} is ready. Open ZeeT to update.`, icon: '/icon-192.png', tag: 'zeet-update' })
    } catch {}
  }
}

export const snooze = () => updates.set({ snoozedUntil: Date.now() + 30 * 60 * 1000 })

// Install quietly when the user comes back after the app sat in the background for a while
// (not on every quick app switch, which would wipe a half-typed message), and never in a call.
let hiddenAt = 0
function maybeAutoApply() {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now()
    return
  }
  const away = hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000
  hiddenAt = 0
  if (away && updates.get().ready && !app.get().activeRoom) applyUpdate()
}

export function startUpdates() {
  // "What's new" after an update landed
  const last = localStorage.getItem('zeet:lastBuild')
  if (last && last !== BUILD) setTimeout(() => toast(`ZeeT updated to ${versionLabel()}, glow up`, '🎉'), 1500)
  localStorage.setItem('zeet:lastBuild', BUILD)
  localStorage.removeItem('zeet:updating')

  if ('serviceWorker' in navigator) {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updates.set({ ready: true })
        if (!updates.get().next) fetchLatest().then((n) => n && updates.set({ next: n }))
      },
      onRegisteredSW(_url, r) {
        reg = r
      }
    })
  }

  updates.subscribe(() => {
    syncAppBadge()
    if (updates.get().ready) trySilentUpdate()
  })
  app.subscribe(syncAppBadge)
  syncAppBadge()

  setTimeout(() => checkForUpdate(), 15000)
  setInterval(() => checkForUpdate(), CHECK_EVERY)
  document.addEventListener('visibilitychange', () => {
    maybeAutoApply()
    if (document.visibilityState === 'visible' && Date.now() - updates.get().lastCheck > 60000) checkForUpdate()
  })
  // Leaving a call is a good moment to offer the waiting update again.
  let wasInCall = false
  app.subscribe(() => {
    const inCall = !!app.get().activeRoom
    if (wasInCall && !inCall && updates.get().ready) updates.set({ snoozedUntil: 0 })
    wasInCall = inCall
  })
}
