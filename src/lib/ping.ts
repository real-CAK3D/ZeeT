// Ping checks: how fast your gang's app answers you, and how fast your connection to ZeeT is.
// A ping only goes to someone in your gang; their app answers by itself unless they're in ghost mode or blocked you.
import { sb } from './supabase'
import { app, sendToUserLive } from './app'

const waiting = new Map<string, (t: number) => void>()
/** called by the personal channel when a 'pong' arrives */
export function gotPong(p: { pid?: string }) {
  const f = p?.pid && waiting.get(p.pid)
  if (f) { waiting.delete(p.pid!); f(performance.now()) }
}
/** called by the personal channel when a 'ping' arrives: answer gang only, never while ghost */
export function gotPing(p: { from?: string; pid?: string }) {
  const s = app.get()
  if (!p?.from || !p.pid || s.me?.ghost || s.blocked.includes(p.from)) return
  if (!s.friends.some((f) => f.status === 'accepted' && f.profile.id === p.from)) return
  void sendToUserLive(p.from, 'pong', { pid: p.pid })
}

const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] }
export type PingResult = { best: number; median: number; jitter: number; tries: number; lost: number } | null
function summarize(ms: number[], tries: number): PingResult {
  if (!ms.length) return null
  const jit = ms.length > 1 ? ms.slice(1).reduce((s, v, i) => s + Math.abs(v - ms[i]), 0) / (ms.length - 1) : 0
  return { best: Math.round(Math.min(...ms)), median: Math.round(median(ms)), jitter: Math.round(jit), tries, lost: tries - ms.length }
}

/** app-to-app round trip through ZeeT's live channel (both people need ZeeT open) */
export async function pingUser(uid: string, tries = 4): Promise<PingResult> {
  const ms: number[] = []
  for (let i = 0; i < tries; i++) {
    const pid = Math.random().toString(36).slice(2, 10)
    const t0 = performance.now()
    const t = await new Promise<number | null>((res) => {
      const to = setTimeout(() => { waiting.delete(pid); res(null) }, 4000)
      waiting.set(pid, (t1) => { clearTimeout(to); res(t1 - t0) })
      sendToUserLive(uid, 'ping', { pid }).catch(() => { clearTimeout(to); waiting.delete(pid); res(null) })
    })
    if (t != null) ms.push(t)
    else if (i === 0) break // didn't answer at all: don't keep waiting
  }
  // the first ping also opens the channel, so leave it out when we have more
  return summarize(ms.length > 2 ? ms.slice(1) : ms, ms.length > 2 ? tries - 1 : tries)
}

async function timeIt(n: number, f: () => Promise<unknown>) {
  const ms: number[] = []
  for (let i = 0; i < n; i++) {
    const t0 = performance.now()
    try { await f(); ms.push(performance.now() - t0) } catch { /* lost */ }
  }
  return summarize(ms, n)
}

export type NetReport = {
  online: boolean
  type?: string
  speed?: string
  site: PingResult
  server: PingResult
  live: PingResult
}
/** checks the 3 things ZeeT needs: the website, the database server, and the live channel (chat/calls) */
export async function netCheck(): Promise<NetReport> {
  const c = (navigator as Navigator & { connection?: { type?: string; effectiveType?: string; downlink?: number } }).connection
  const site = await timeIt(4, async () => { const r = await fetch('/version.json?ping=' + Math.random(), { cache: 'no-store' }); if (!r.ok) throw 0 })
  const server = await timeIt(4, async () => { const { error } = await sb.from('zt_updates').select('version').limit(1); if (error) throw error })
  const me = app.get().userId
  const live = me ? await pingSelf(me) : null
  return {
    online: navigator.onLine,
    type: c?.type && c.type !== 'unknown' ? (c.type === 'cellular' ? 'Cell data' : c.type === 'wifi' ? 'Wi-Fi' : c.type) : undefined,
    speed: c?.downlink ? `${c.downlink} Mbps (${(c.effectiveType || '').toUpperCase()})` : c?.effectiveType?.toUpperCase(),
    site, server, live
  }
}
/** a pong to yourself: there and back through the live channel */
async function pingSelf(me: string) {
  return timeIt(4, () => new Promise<void>((res, rej) => {
    const pid = Math.random().toString(36).slice(2, 10)
    const to = setTimeout(() => { waiting.delete(pid); rej(0) }, 4000)
    waiting.set(pid, () => { clearTimeout(to); res() })
    sendToUserLive(me, 'pong', { pid }).catch(rej)
  }))
}

/** plain words for a ping time */
export function pingWord(ms?: number | null) {
  if (ms == null) return { word: 'No answer', tone: 'bad' as const }
  if (ms < 80) return { word: 'Bussin', tone: 'good' as const }
  if (ms < 200) return { word: 'Solid', tone: 'good' as const }
  if (ms < 450) return { word: 'Mid', tone: 'ok' as const }
  return { word: 'Laggy', tone: 'bad' as const }
}
