import { createStore, saved } from './store'

export type Settings = {
  palette: string
  style: string
  background: string
  modeThemes: boolean
  animations: boolean
  textScale: number
  // audio / video
  camId: string
  micId: string
  speakerId: string
  noiseSuppression: boolean
  echoCancellation: boolean
  autoGain: boolean
  mirrorSelf: boolean
  videoQuality: 'low' | 'medium' | 'high'
  dataSaver: boolean
  batteryAuto: boolean
  joinMuted: boolean
  joinCamOff: boolean
  pushToTalk: boolean
  bgEffect: 'none' | 'blur' | 'strong-blur' | 'color'
  bgColor: string
  voiceFx: 'none' | 'robot' | 'radio' | 'cave' | 'alien'
  // notifications
  sounds: boolean
  notifyFriends: boolean
  notifyDMs: boolean
  notifyEvents: boolean
  notifyCalls: boolean
  pushOn: boolean
  holoShine: boolean
  particles: boolean
  showBug: boolean
  dockColor: string // highlight for the open page in the dock; '' = theme accent
  // privacy
  disappearingDefault: number // seconds, 0 = off
  readReceipts: boolean
  // accessibility
  captions: boolean
  highContrast: boolean
  // layout + extras
  landingTab: string
  compact: boolean
  xpToasts: boolean
  roomSort: 'pinned' | 'name' | 'mode'
  roomsGroupedByMode: boolean
  showLevelsOnTiles: boolean
  showHelp: boolean
  clickSparks: boolean
}

export const defaultSettings: Settings = {
  palette: 'royal',
  style: 'rounded',
  background: 'blobs',
  modeThemes: true,
  animations: true,
  textScale: 1,
  camId: '',
  micId: '',
  speakerId: '',
  noiseSuppression: true,
  echoCancellation: true,
  autoGain: true,
  mirrorSelf: true,
  videoQuality: 'medium',
  dataSaver: false,
  batteryAuto: true,
  joinMuted: false,
  joinCamOff: false,
  pushToTalk: false,
  bgEffect: 'none',
  bgColor: '#1d1640',
  voiceFx: 'none',
  sounds: true,
  notifyFriends: true,
  notifyDMs: true,
  notifyEvents: true,
  notifyCalls: true,
  pushOn: false,
  holoShine: true,
  particles: true,
  showBug: true,
  dockColor: '',
  disappearingDefault: 0,
  readReceipts: true,
  captions: false,
  highContrast: false,
  landingTab: 'home',
  compact: false,
  xpToasts: true,
  roomSort: 'pinned',
  roomsGroupedByMode: false,
  showLevelsOnTiles: true,
  showHelp: true,
  clickSparks: true
}

const persisted = saved<Settings>('settings', defaultSettings)
export const settings = createStore<Settings>(persisted.get())
settings.subscribe(() => persisted.set(settings.get()))
