import { createRoot } from 'react-dom/client'
import './styles.css'
import { applyTheme } from './lib/theme'
import { startUpdates } from './lib/updates'
import App from './App'

applyTheme()
startUpdates()
createRoot(document.getElementById('root')!).render(<App />)
