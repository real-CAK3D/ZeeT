// Open/close switch for the gang map. The map itself (Leaflet + avatar art) only loads when opened.
import { createStore } from './store'

export const gangMap = createStore({ open: false })
export const openGangMap = () => gangMap.set({ open: true })
