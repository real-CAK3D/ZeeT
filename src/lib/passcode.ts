// Optional per-device passcode. Stored only on this device as a salted PBKDF2 hash.
const KEY = 'zeet:passcode'
const LOCK_AFTER = 'zeet:lockAfter'

async function hash(code: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt as BufferSource, iterations: 150000, hash: 'SHA-256' }, base, 256)
  return btoa(String.fromCharCode(...new Uint8Array(bits)))
}

export function hasPasscode() {
  return !!localStorage.getItem(KEY)
}
export async function setPasscode(code: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const h = await hash(code, salt)
  localStorage.setItem(KEY, JSON.stringify({ s: btoa(String.fromCharCode(...salt)), h, n: code.length }))
}
/** how many digits the passcode has (older saved codes don't know: assume 6) */
export function passcodeLength() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}').n || 6
  } catch {
    return 6
  }
}
export function clearPasscode() {
  localStorage.removeItem(KEY)
}
export async function checkPasscode(code: string) {
  const raw = localStorage.getItem(KEY)
  if (!raw) return true
  const { s, h } = JSON.parse(raw)
  const salt = Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
  return (await hash(code, salt)) === h
}
/** minutes in background before re-locking (0 = every time) */
export function lockAfterMinutes() {
  return Number(localStorage.getItem(LOCK_AFTER) ?? '1')
}
export function setLockAfterMinutes(m: number) {
  localStorage.setItem(LOCK_AFTER, String(m))
}
