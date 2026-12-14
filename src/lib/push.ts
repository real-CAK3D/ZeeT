// Phone / desktop push notifications while ZeeT is closed: DMs, gang requests, room chat, calls and events.
// The server (zt-push edge function) holds the keys; we only store this device's subscription.
import { sb } from './supabase'
import { settings } from './settings'


export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}
async function reg() {
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))])
}
export async function currentSub() {
  if (!pushSupported()) return null
  const r = await reg()
  return r ? r.pushManager.getSubscription() : null
}
async function save(sub: PushSubscription) {
  const j = sub.toJSON()
  const s = settings.get()
  // server function: also takes this device over if another account used it before
  const { error } = await sb.rpc('zt_push_register', {
    p_endpoint: sub.endpoint,
    p_p256dh: j.keys!.p256dh,
    p_auth: j.keys!.auth,
    p_dms: s.notifyDMs,
    p_calls: s.notifyCalls,
    p_events: s.notifyEvents,
    p_rooms: s.notifyRooms
  })
  if (error) throw error
}

/** ask permission, subscribe this device and register it with ZeeT */
export async function enablePush() {
  if (!pushSupported()) throw new Error('This browser can’t do push notifications. On iPhone, add ZeeT to your Home Screen first.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Notifications are blocked for ZeeT in your browser settings')
  const r = await reg()
  if (!r) throw new Error('The app needs to finish installing first. Reload and try again.')
  const { data: key, error } = await sb.rpc('zt_push_public_key')
  if (error || !key) throw new Error('Push isn’t set up on the server yet')
  let sub = await r.pushManager.getSubscription()
  if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key as string) })
  await save(sub)
  settings.set({ pushOn: true })
}
export async function disablePush() {
  const sub = await currentSub()
  if (sub) {
    await sb.from('zt_push_subs').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe().catch(() => {})
  }
  settings.set({ pushOn: false })
}
/** keep the server's copy in step (right user, current DM / call choices) */
export async function syncPush() {
  if (!settings.get().pushOn || !pushSupported() || Notification.permission !== 'granted') return
  const sub = await currentSub()
  if (sub) await save(sub).catch(() => {})
}
let wired = false
/** tapping a notification while the app is already open */
export function wirePushClicks(open: (url: string) => void) {
  if (wired || !pushSupported()) return
  wired = true
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'zeet-open') open(e.data.url)
  })
}

/** Log out of this device: stop its phone notifications for this account first, then sign out. */
export async function signOutDevice(opts?: { scope?: 'global' | 'local' }) {
  try {
    const sub = await currentSub()
    if (sub) {
      await sb.from('zt_push_subs').delete().eq('endpoint', sub.endpoint)
      await sub.unsubscribe().catch(() => {})
    }
  } catch {
    /* still sign out */
  }
  settings.set({ pushOn: false })
  return sb.auth.signOut(opts)
}
