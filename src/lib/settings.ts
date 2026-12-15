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
  /** video quality when a call has to go through the relay (it has a monthly data budget) */
  relayQuality: 'low' | 'medium' | 'same'
  dataSaver: boolean
  /** keep the phone screen on while ZeeT is open */
  keepAwake: boolean
  batteryAuto: boolean
  joinMuted: boolean
  joinCamOff: boolean
  pushToTalk: boolean
  bgEffect: 'none' | 'blur' | 'strong-blur' | 'color'
  bgColor: string
  voiceFx: 'none' | 'robot' | 'radio' | 'cave' | 'alien'
  // notifications
  sounds: boolean
  /** soft clicks when you tap buttons */
  tapSounds?: boolean
  notifyFriends: boolean
  notifyDMs: boolean
  notifyEvents: boolean
  /** phone alerts for new messages in room chats (each room's bell decides too) */
  notifyRooms: boolean
  notifyCalls: boolean
  pushOn: boolean
  holoShine: boolean
  particles: boolean
  showBug: boolean
  /** my user id once the age check is done (saves asking the server each time) */
  ageOk: string
  heroStyle: string // the home card's colours: a HERO_STYLES id, or 'custom'
  /** a small moving effect on the home card (HERO_FX in ui/HeroFx) */
  heroFx?: string
  heroCustom: [string, string]
  heroFlow: boolean // the home card's gradient slowly moves
  particleColor: string // '' = theme colours, 'rainbow', or a hex
  accentCustom: [string, string] // ['', ''] = use the palette's own accents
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
  /** ZeeT Bot pops up in the corner with tips */
  buddy: boolean
  clickSparks: boolean
  /** which tap animation plays: one look, or 'mix' for a different one each tap */
  tapStyle?: 'sparks' | 'stars' | 'ring' | 'pop' | 'comet' | 'mix'
  /** the walking ZeeT Bot helper */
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
  relayQuality: 'low',
  dataSaver: false,
  keepAwake: true,
  batteryAuto: true,
  joinMuted: false,
  joinCamOff: false,
  pushToTalk: false,
  bgEffect: 'none',
  bgColor: '#1d1640',
  voiceFx: 'none',
  sounds: true,
  tapSounds: true,
  notifyFriends: true,
  notifyDMs: true,
  notifyEvents: true,
  notifyRooms: true,
  notifyCalls: true,
  pushOn: false,
  holoShine: true,
  particles: true,
  showBug: true,
  ageOk: '',
  dockColor: '',
  heroStyle: 'theme',
  heroCustom: ['#b026ff', '#ff2bd6'],
  heroFlow: true,
  particleColor: '',
  accentCustom: ['', ''],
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
  buddy: true,
  clickSparks: true,
  tapStyle: 'mix',
}

const persisted = saved<Settings>('settings', defaultSettings)
// one-time fix (v0.14): the old low-battery mode saved Data saver ON for good, which made every
// call after it 360p and blurry. Switch it back off once; people can still turn it on themselves.
const first = persisted.get()
if (first.dataSaver && !localStorage.getItem('zeet:ds-reset-14')) first.dataSaver = false
localStorage.setItem('zeet:ds-reset-14', '1')
export const settings = createStore<Settings>(first)
settings.subscribe(() => persisted.set(settings.get()))
