// Crash reports (migration 124): tells the team when ZeeT breaks on someone's phone.
// Sends the error, where it happened in the code, the open tab, version and a short device name.
// Never chats, names, links' secrets or what you typed. Staff see them in Admin → Crashes.
import { sb } from './supabase'
import { app } from './app'

declare const __APP_VERSION__: string
const KEY = 'zeet:crash-queue'
const seen = new Map<string, number>()
let sent = 0

/** take out anything that could be personal: link queries, long codes, emails, numbers */
export const scrub = (s: string) => s
  .replace(/(https?:\/\/[^\s)?#]+)[?#][^\s):]*/g, '$1')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
  .replace(/eyJ[\w.-]+/g, '[token]')
  .replace(/\b[0-9a-f]{8}-[0-9a-f-]{20,}\b/gi, '[id]')
  .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[code]')
  .replace(/\/(j|f|g)\/[A-Za-z0-9_]+/g, '/$1/[code]')
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36).padStart(6, '0') }
export const device = (ua = navigator.userAgent) => {
  const os = /Android ([\d.]+)/.exec(ua)?.[0] || (/iPhone|iPad/.test(ua) ? 'iOS ' + (/OS (\d+)/.exec(ua)?.[1] || '') : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Other')
  const br = /(Edg|SamsungBrowser|OPR|Firefox|CriOS|Chrome|Version)\/(\d+)/.exec(ua)
  return `${os} · ${br ? br[1].replace('Version', 'Safari').replace('Edg', 'Edge') + ' ' + br[2] : 'browser'} · ${innerWidth}x${innerHeight}${matchMedia('(display-mode: standalone)').matches ? ' · installed' : ''}`
}
// noise that isn't ZeeT breaking
const IGNORE = /ResizeObserver loop|^Script error\.?$|AbortError|NotAllowedError|Load failed$|Failed to fetch$|NetworkError|chrome-extension:|moz-extension:/

export function reportCrash(err: unknown, kind = '') {
  try {
    const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err)?.slice(0, 300) || 'Unknown')
    const message = scrub(`${kind ? kind + ': ' : ''}${e.name !== 'Error' ? e.name + ': ' : ''}${e.message}`).slice(0, 400)
    const stack = scrub(String(e.stack || '')).slice(0, 4000)
    if (!e.message || IGNORE.test(e.message) || IGNORE.test(e.name) || /extension:\/\//.test(stack)) return
    // same message + same first code line = same crash (file names change each build, so leave their hash out)
    const top = (stack.split('\n').find((l) => /\.(js|tsx?)/.test(l)) || '').replace(/-[\w-]{8}\.js.*/, '')
    const sig = hash(message.replace(/\d+/g, '#') + top)
    if (sent >= 20 || Date.now() - (seen.get(sig) || 0) < 60000) return
    seen.set(sig, Date.now())
    sent++
    const q = JSON.parse(localStorage.getItem(KEY) || '[]') as unknown[]
    q.push({ sig, message, stack, place: location.pathname === '/' ? app.get().tab : location.pathname.split('/')[1], version: __APP_VERSION__, device: device() })
    localStorage.setItem(KEY, JSON.stringify(q.slice(-10)))
    flushCrashes()
  } catch { /* reporting must never break the app */ }
}
let flushing = false
export async function flushCrashes() {
  if (flushing) return
  flushing = true
  try {
    const { data } = await sb.auth.getSession()
    if (!data.session) return // keep it until they're signed in
    for (;;) {
      const q = JSON.parse(localStorage.getItem(KEY) || '[]') as unknown[]
      if (!q.length) break
      const { error } = await sb.rpc('zt_crash', { p: q[0] })
      if (error) break
      localStorage.setItem(KEY, JSON.stringify((JSON.parse(localStorage.getItem(KEY) || '[]') as unknown[]).slice(1)))
    }
  } catch { /* offline: try next time */ } finally { flushing = false }
}
export function startCrashReports() {
  window.addEventListener('error', (e) => e.error && reportCrash(e.error))
  window.addEventListener('unhandledrejection', (e) => reportCrash(e.reason, 'promise'))
  window.addEventListener('online', flushCrashes)
  setTimeout(flushCrashes, 8000)
}
