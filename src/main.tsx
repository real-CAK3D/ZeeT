import { createRoot } from 'react-dom/client'
import './styles.css'
import { applyTheme } from './lib/theme'
import { startUpdates } from './lib/updates'
import App from './App'
import { LegalPage } from './ui/Legal'
import type { DocId } from './lib/legal'

applyTheme()
startUpdates()
// /terms, /privacy and /conduct are plain readable pages (no sign-in needed)
const doc = ({ '/terms': 'terms', '/privacy': 'privacy', '/conduct': 'conduct' } as Record<string, DocId>)[location.pathname.replace(/\/$/, '')]
createRoot(document.getElementById('root')!).render(doc ? <LegalPage id={doc} /> : <App />)
