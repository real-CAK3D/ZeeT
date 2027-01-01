// Chat backup (v0.61). DMs live on the phone; this keeps a locked copy so a new phone can get them back.
// A random key locks everything (AES-256-GCM) on this device before upload. That key is stored on the server
// only after being locked with the person's backup password (PBKDF2), so the server can't read any of it.
// Every phone writes its own folder and a restore merges them all: a DM is delivered to ONE of your phones,
// so two phones each hold part of a chat and must never overwrite each other. Layout: 148_chat_backup.sql.
import { sb } from './supabase'
import { db, owner, uid, type LocalMsg } from './db'
import { createStore } from './store'
import { settings } from './settings'

const BUCKET = 'zt-backup'
const ITER = 600_000
const MEDIA_CAP = 50 * 1024 * 1024 // photos stop here; the server refuses everything at 60, so messages always fit
const FILE_CAP = 5.5 * 1024 * 1024
const INLINE = 2000 // "data" shorter than this (GIF links, ZeeT stickers) stays inside the message
const EVERY = 15 * 60_000

type Row = { user_id: string; id: string; salt: string; iter: number; wrapped: string; bytes: number; created_at: string; updated_at: string | null }
/** what this device remembers: the key (can't be read back out of the browser), its folder, and what's uploaded */
type Local = { id: string; key: CryptoKey; dev: string; hashes: Record<string, string>; gone: Record<string, number>; trash?: string[] }
type Packed = LocalMsg & { med?: 1 }
type Meta = { at: number; gone: Record<string, number> }

export const backup = createStore({
  ready: false,
  row: null as Row | null,
  /** this device has the key: it backs up by itself */
  on: false,
  busy: '' as '' | 'backup' | 'restore' | 'setup' | 'off',
  progress: '',
  full: false,
  error: '',
  sheet: '' as '' | 'setup' | 'restore' | 'password'
})

// ---------- locking ----------
const enc = new TextEncoder()
const dec = new TextDecoder()
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('')

async function passKey(password: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function lock(key: CryptoKey, plain: Uint8Array, name: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, key, plain as BufferSource))
  const out = new Uint8Array(12 + c.length)
  out.set(iv)
  out.set(c, 12)
  return out
}
async function unlock(key: CryptoKey, b: Uint8Array, name: string) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: enc.encode(name) }, key, b.slice(12)))
}
const dataKey = (raw: Uint8Array) => crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])

async function wrap(raw: Uint8Array, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return { salt: b64(salt), iter: ITER, wrapped: b64(await lock(await passKey(password, salt, ITER), raw, 'zeet-backup-key')) }
}
async function unwrap(row: Row, password: string) {
  try {
    return await unlock(await passKey(password, unb64(row.salt), row.iter), unb64(row.wrapped), 'zeet-backup-key')
  } catch {
    throw new Error("That's not the backup password")
  }
}

/** text -> shrunk (when the browser can) -> locked. First byte says if it was shrunk. */
async function pack(key: CryptoKey, text: string, name: string) {
  let body: Uint8Array = enc.encode(text)
  let z = 0
  if ('CompressionStream' in window) {
    body = new Uint8Array(await new Response(new Blob([body as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
    z = 1
  }
  const flagged = new Uint8Array(body.length + 1)
  flagged[0] = z
  flagged.set(body, 1)
  return lock(key, flagged, name)
}
async function unpack(key: CryptoKey, b: Uint8Array, name: string) {
  const p = await unlock(key, b, name)
  if (!p[0]) return dec.decode(p.slice(1))
  return new Response(new Blob([p.slice(1) as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}

/** why a backup password isn't OK, or '' */
export function weakPassword(p: string) {
  const s = p.trim()
  if (s.length < 8) return 'Use at least 8 characters'
  if (/^\d+$/.test(s)) return 'Add some letters, numbers only is too easy to guess'
  if (new Set(s.toLowerCase()).size < 4) return 'Mix it up a little more'
  return ''
}
/** like k7mq-x2fp-9wtd-h4rn (no look-alike letters) */
export function makePassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'
  let s = ''
  while (s.replace(/-/g, '').length < 16) {
    const b = crypto.getRandomValues(new Uint8Array(1))[0]
    if (b >= 248) continue // keep every letter equally likely
    if (s.replace(/-/g, '').length % 4 === 0 && s) s += '-'
    s += abc[b % 31]
  }
  return s
}

// ---------- this device ----------
const kvKey = () => 'backup:' + owner.id
const local = async () => ((await db.kv.get(kvKey()))?.v as Local | undefined) || null
const saveLocal = (l: Local) => db.kv.put({ k: kvKey(), v: l })
const newLocal = (id: string, key: CryptoKey): Local => ({ id, key, dev: uid(), hashes: {}, gone: {} })

/** my own DMs worth keeping: not disappearing ones, and not another account's that used this device */
async function mineOnly() {
  const me = owner.id
  let shared = false
  await db.msgs.filter((m) => !m.own && !!m.mine && m.from !== me).limit(1).each(() => { shared = true })
  return (m: LocalMsg) => m.thread.startsWith('dm:') && !m.expiresAt && !m.ttl && (m.own ? m.own === me : !shared)
}

// ---------- files ----------
const bucket = () => sb.storage.from(BUCKET)
async function list(path: string) {
  const out: { name: string; size: number; folder: boolean }[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket().list(path, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw error
    out.push(...data.map((f) => ({ name: f.name, size: Number(f.metadata?.size) || 0, folder: !f.id })))
    if (data.length < 1000) return out
  }
}
async function put(name: string, bytes: Uint8Array) {
  const { error } = await bucket().upload(owner.id + '/' + name, new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), { upsert: true, contentType: 'application/octet-stream', cacheControl: '0' })
  if (error) throw error
}
async function get(name: string) {
  const { data, error } = await bucket().download(owner.id + '/' + name)
  if (error) throw error
  return new Uint8Array(await data.arrayBuffer())
}
async function allFiles() {
  const devs = (await list(owner.id + '/d')).filter((f) => f.folder)
  const text = (await Promise.all(devs.map(async (d) => (await list(`${owner.id}/d/${d.name}`)).map((f) => ({ name: `d/${d.name}/${f.name}`, size: f.size }))))).flat()
  const media = (await list(owner.id + '/m')).map((f) => ({ name: 'm/' + f.name, size: f.size }))
  return { text, media }
}
async function wipeFiles() {
  const { text, media } = await allFiles()
  const names = [...text, ...media].map((f) => owner.id + '/' + f.name)
  for (let i = 0; i < names.length; i += 100) {
    const { error } = await bucket().remove(names.slice(i, i + 100))
    if (error) throw error
  }
}

// ---------- state ----------
async function fetchRow() {
  const { data, error } = await sb.from('zt_backups').select('*').maybeSingle()
  if (error) throw error
  return data as Row | null
}
/** does this account have a backup, and does this device hold its key? */
export async function checkBackup() {
  const row = await fetchRow()
  let l = await local()
  // turned off or started over on another phone: this key is no use anymore
  if (l && l.id !== row?.id) {
    await db.kv.delete(kvKey())
    l = null
  }
  backup.set({ ready: true, row, on: !!l })
  return { row, l }
}

/** one job at a time, across tabs too */
async function job<T>(busy: 'backup' | 'restore' | 'setup' | 'off', fn: () => Promise<T>): Promise<T | undefined> {
  if (backup.get().busy) return
  backup.set({ busy, error: '', progress: '' })
  try {
    if (!navigator.locks) return await fn()
    return await navigator.locks.request('zeet-backup', { ifAvailable: busy === 'backup' }, (lk) => (lk ? fn() : undefined)) as T | undefined
  } catch (e: any) {
    if (busy === 'backup') backup.set({ error: e?.message || 'Backup failed' })
    throw e
  } finally {
    backup.set({ busy: '', progress: '' })
  }
}

// ---------- turn on / off ----------
export async function setupBackup(password: string) {
  await job('setup', async () => {
    if (await fetchRow()) {
      await checkBackup()
      throw new Error('You already have a backup. Unlock it first')
    }
    const raw = crypto.getRandomValues(new Uint8Array(32))
    const { data, error } = await sb.from('zt_backups').insert(await wrap(raw, password)).select().single()
    if (error) throw error
    await wipeFiles() // leftovers from an older backup can't be opened with the new key
    await saveLocal(newLocal(data.id, await dataKey(raw)))
    backup.set({ row: data as Row, on: true })
  })
  await runBackup()
}
export async function changePassword(current: string, next: string) {
  await job('setup', async () => {
    const row = await fetchRow()
    if (!row) throw new Error('No backup to change')
    const w = await wrap(await unwrap(row, current), next)
    const { data, error } = await sb.from('zt_backups').update(w).eq('user_id', owner.id).eq('id', row.id).select().single()
    if (error) throw error
    backup.set({ row: data as Row })
  })
}
/** delete the whole backup. The messages on this phone stay. */
export async function removeBackup() {
  await job('off', async () => {
    await wipeFiles()
    const { error } = await sb.from('zt_backups').delete().eq('user_id', owner.id)
    if (error) throw error
    await db.kv.delete(kvKey())
    backup.set({ row: null, on: false, full: false })
  })
}

// ---------- back up ----------
let dirty = true
let lastRun = 0
export async function runBackup() {
  await job('backup', async () => {
    const { row, l } = await checkBackup()
    if (!row || !l) return
    dirty = false
    lastRun = Date.now()
    try {
      await upload(row, l)
    } catch (e) {
      dirty = true
      throw e
    }
  })
}
async function upload(row: Row, l: Local) {
  const ok = await mineOnly()
  const months: Record<string, Packed[]> = {}
  const media: { id: string; ts: number }[] = []
  await db.msgs.where('thread').startsWith('dm:').each((m) => {
    if (!ok(m)) return
    const { data, need, own: _own, ...rest } = m
    const p: Packed = rest
    if (data && data.length <= INLINE) p.data = data
    else if (data || need) p.med = 1
    if (data && data.length > INLINE) media.push({ id: m.id, ts: m.ts })
    ;(months[new Date(m.ts).toISOString().slice(0, 7)] ||= []).push(p)
  })
  // messages first, only the months that changed
  let changed = false
  const names = Object.keys(months)
  for (const mo of new Set([...names, ...Object.keys(l.hashes)])) {
    const text = JSON.stringify((months[mo] || []).sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1)))
    const h = await hex(text)
    if (l.hashes[mo] === h) continue
    const name = `d/${l.dev}/${mo}.bin`
    if (months[mo]) {
      await put(name, await pack(l.key, text, name))
      l.hashes[mo] = h
    } else {
      const { error } = await bucket().remove([owner.id + '/' + name])
      if (error) throw error
      delete l.hashes[mo]
    }
    changed = true
    await saveLocal(l)
  }
  if (changed || !row.updated_at) {
    const name = `d/${l.dev}/meta.bin`
    await put(name, await pack(l.key, JSON.stringify({ at: Date.now(), gone: l.gone } satisfies Meta), name))
  }
  // photos from chats deleted here. If another phone still has the chat, its next backup puts them back.
  if (l.trash?.length) {
    const names = await Promise.all(l.trash.map(async (id) => `${owner.id}/m/${await hex(id)}.bin`))
    for (let i = 0; i < names.length; i += 100) {
      const { error } = await bucket().remove(names.slice(i, i + 100))
      if (error) throw error
    }
    l.trash = []
    await saveLocal(l)
  }
  // then photos and voice notes, newest first, each one once
  const files = await allFiles()
  let bytes = [...files.text, ...files.media].reduce((n, f) => n + f.size, 0)
  const have = new Set(files.media.map((f) => f.name))
  let full = false
  if (!settings.get().dataSaver) {
    media.sort((a, b) => b.ts - a.ts)
    let i = 0
    for (const { id } of media) {
      i++
      const name = `m/${await hex(id)}.bin`
      if (have.has(name)) continue
      const m = await db.msgs.get(id)
      if (!m?.data) continue
      const b = await pack(l.key, m.data, name)
      if (b.length > FILE_CAP) continue
      if (bytes + b.length > MEDIA_CAP) {
        full = true
        break
      }
      backup.set({ progress: `Photos and voice notes: ${i} of ${media.length}` })
      await put(name, b)
      bytes += b.length
    }
  }
  const { data, error } = await sb.from('zt_backups').update({ bytes, updated_at: new Date().toISOString() }).eq('user_id', owner.id).eq('id', row.id).select().maybeSingle()
  if (error) throw error
  if (data) backup.set({ row: data as Row, full })
}

// ---------- restore ----------
/** open the backup on this device and bring every message back. Returns how many were added. */
export async function restoreBackup(password: string) {
  const added = await job('restore', async () => {
    const row = await fetchRow()
    if (!row) throw new Error('No backup found on this account')
    backup.set({ progress: 'Unlocking…' })
    const key = await dataKey(await unwrap(row, password))
    const { text } = await allFiles()
    const metas: Record<string, Meta> = {}
    for (const f of text.filter((x) => x.name.endsWith('/meta.bin'))) metas[f.name.split('/')[1]] = JSON.parse(await unpack(key, await get(f.name), f.name))
    // a chat deleted on one phone stays deleted, unless another phone still had it afterwards
    const gone = (dev: string, m: Packed) => Object.entries(metas).some(([d, x]) => d !== dev && (x.gone[m.thread] || 0) >= m.ts && x.gone[m.thread] > (metas[dev]?.at || 0))
    const all = new Map<string, Packed>()
    const parts = text.filter((x) => !x.name.endsWith('/meta.bin'))
    let i = 0
    for (const f of parts) {
      backup.set({ progress: `Messages: ${++i} of ${parts.length}` })
      const dev = f.name.split('/')[1]
      for (const m of JSON.parse(await unpack(key, await get(f.name), f.name)) as Packed[]) {
        if (gone(dev, m)) continue
        const old = all.get(m.id)
        all.set(m.id, old ? { ...old, ...m, readAt: m.readAt || old.readAt, reactions: { ...old.reactions, ...m.reactions } } : m)
      }
    }
    let n = 0
    const put: LocalMsg[] = []
    const here = new Set(await db.msgs.toCollection().primaryKeys())
    for (const { med, ...m } of all.values()) {
      if (here.has(m.id)) continue
      n++
      put.push({ ...m, own: owner.id, ...(med ? { need: 1 as const } : {}) })
    }
    for (let k = 0; k < put.length; k += 500) await db.msgs.bulkPut(put.slice(k, k + 500))
    window.dispatchEvent(new CustomEvent('zeet:msgs'))
    // only now is this phone "in": a restore that broke off half way asks for the password again
    await saveLocal(newLocal(row.id, key))
    backup.set({ row, on: true })
    return n
  })
  // photos can take a while: they keep loading in the background
  fetchMedia().then(() => runBackup()).catch(() => {})
  return added || 0
}
let fetching = false
/** photos and voice notes still to come after a restore, newest first (picks up where it stopped) */
async function fetchMedia() {
  if (fetching || settings.get().dataSaver) return
  const l = await local()
  if (!l) return
  fetching = true
  try {
    const want = (await db.msgs.filter((m) => !!m.need && m.own === owner.id).toArray()).sort((a, b) => b.ts - a.ts)
    if (!want.length) return
    const have = new Set((await list(owner.id + '/m')).map((f) => 'm/' + f.name))
    let i = 0
    for (const m of want) {
      const name = `m/${await hex(m.id)}.bin`
      // never made it into the backup (too big, or it was full)
      if (!have.has(name)) {
        await db.msgs.update(m.id, { need: undefined, lost: 1 })
        continue
      }
      await db.msgs.update(m.id, { data: await unpack(l.key, await get(name), name), need: undefined })
      if (++i % 8 === 0) window.dispatchEvent(new CustomEvent('zeet:msgs'))
    }
    window.dispatchEvent(new CustomEvent('zeet:msgs'))
  } finally {
    fetching = false
  }
}

// ---------- things the rest of the app calls ----------
/** a chat was deleted here: don't let a restore bring it back from an older phone */
export async function chatDeleted(thread: string, media: string[] = []) {
  const l = await local()
  if (!l) return
  l.gone[thread] = Date.now()
  l.trash = [...(l.trash || []), ...media]
  await saveLocal(l)
  dirty = true
}
/** "Clear messages on this device": the backup keeps what it has, so this device starts a fresh folder */
export async function deviceCleared() {
  const l = await local()
  if (l) await saveLocal({ ...l, dev: uid(), hashes: {}, gone: {}, trash: [] })
}

let started = false
export async function startBackup() {
  if (started) return
  started = true
  window.addEventListener('zeet:msgs', () => { dirty = true })
  const tick = (gap: number) => {
    if (backup.get().on && dirty && navigator.onLine && Date.now() - lastRun > gap) runBackup().catch(() => {})
  }
  // leaving the app is the best moment: that's when a phone gets lost
  document.addEventListener('visibilitychange', () => { if (document.hidden) tick(60_000) })
  setInterval(() => tick(EVERY), 60_000)
  try {
    const { l } = await checkBackup()
    if (l) setTimeout(() => { fetchMedia().catch(() => {}).then(() => tick(0)) }, 20_000)
  } catch {
    /* offline: the next open checks again */
  }
}
