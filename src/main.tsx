import { createRoot } from 'react-dom/client'
import './styles.css'
import { applyTheme } from './lib/theme'
import { startUpdates } from './lib/updates'
import { startWakeLock } from './lib/wakelock'
import { installTapSounds } from './lib/sounds'
import App from './App'
import { LegalPage } from './ui/Legal'
import { Landing } from './ui/Landing'
import type { DocId } from './lib/legal'

applyTheme()
startUpdates()
// /terms, /privacy and /conduct are plain readable pages (no sign-in needed)
const doc = ({ '/terms': 'terms', '/privacy': 'privacy', '/conduct': 'conduct' } as Record<string, DocId>)[location.pathname.replace(/\/$/, '')]
// /home is the public landing page (what ZeeT is, then View app)
const landing = location.pathname.replace(/\/$/, '') === '/home'
// ZeeT is a video app: keep the phone screen on while it's open (not on the info pages)
if (!doc && !landing) { startWakeLock(); installTapSounds() }
createRoot(document.getElementById('root')!).render(doc ? <LegalPage id={doc} /> : landing ? <Landing /> : <App />)
