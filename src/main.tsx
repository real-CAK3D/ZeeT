import { createRoot } from 'react-dom/client'
import './styles.css'
import { applyTheme } from './lib/theme'
import { startUpdates } from './lib/updates'
import { startWakeLock } from './lib/wakelock'
import { installTapSounds } from './lib/sounds'
import App from './App'
import { LegalPage } from './ui/Legal'
import { Landing } from './ui/Landing'
import { startCrashReports } from './lib/crash'
import { CrashScreen } from './ui/CrashScreen'
import type { DocId } from './lib/legal'
import './ui/Drops' // remembers if the Android app has the home screen widget (?drop=1)
import './ui/ZeetNet' // remembers if this is the Android app (?net=1) before the address is tidied

applyTheme()
startCrashReports()
startUpdates()
// Parts of the app download when first opened. If a new version went live since this page loaded, the old part
// is gone from the server: reload once to get the new version instead of showing a broken screen.
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('zeet:chunk-reload') || 0)
  if (Date.now() - last < 30000) return // already tried just now: don't loop
  e.preventDefault()
  sessionStorage.setItem('zeet:chunk-reload', String(Date.now()))
  location.reload()
})
// /terms, /privacy and /conduct are plain readable pages (no sign-in needed)
const doc = ({ '/terms': 'terms', '/privacy': 'privacy', '/conduct': 'conduct' } as Record<string, DocId>)[location.pathname.replace(/\/$/, '')]
// /home is the public landing page (what ZeeT is, then View app)
const landing = location.pathname.replace(/\/$/, '') === '/home'
// ZeeT is a video app: keep the phone screen on while it's open (not on the info pages)
if (!doc && !landing) { startWakeLock(); installTapSounds() }
// badge pictures used to be kept for 30 days under one name, so fixed art never showed up
if ('caches' in window) caches.delete('zeet-badges').catch(() => {})
createRoot(document.getElementById('root')!).render(doc ? <LegalPage id={doc} /> : landing ? <Landing /> : <CrashScreen><App /></CrashScreen>)
