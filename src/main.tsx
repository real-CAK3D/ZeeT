import { createRoot } from 'react-dom/client'
import './styles.css'
import { applyTheme } from './lib/theme'
import App from './App'

applyTheme()
createRoot(document.getElementById('root')!).render(<App />)
