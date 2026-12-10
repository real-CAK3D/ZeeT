// Phone contacts. The list stays on this device (Dexie). Only a hash of each number's last
// 10 digits is sent, to find people on ZeeT who chose "Let people find me by my number".
// Calls through the phone use tel: links; they can't earn aura (ZeeT can't see them), ZeeT calls can.
import { db } from './db'
import { sb } from './supabase'

export type Contact = { name: string; tels: string[]; hashes: string[] }
export type Match = { hash: string; id: string; handle: string; name: string; avatar: string; color: string; code: string; friend: boolean }

export const digits = (t: string) => t.replace(/\D/g, '').slice(-10)

export async function phoneHash(tel: string): Promise<string | null> {
  const d = digits(tel)
  if (d.length < 7) return null
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('zeet-phone:' + d))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Android Chrome can open the phone's contact picker; elsewhere people import a .vcf file */
export const canPick = () => 'contacts' in navigator && 'ContactsManager' in window

type PickerContact = { name?: string[]; tel?: string[] }
export async function pickContacts(): Promise<{ name: string; tels: string[] }[]> {
  const nav = navigator as unknown as { contacts: { select: (p: string[], o: { multiple: boolean }) => Promise<PickerContact[]> } }
  const got = await nav.contacts.select(['name', 'tel'], { multiple: true })
  return got.map((c) => ({ name: c.name?.[0] || c.tel?.[0] || 'Contact', tels: (c.tel || []).slice(0, 5) })).filter((c) => c.tels.length)
}

/** a .vcf export (iPhone: Contacts → select → Share; Google Contacts → Export) */
export function parseVcf(text: string): { name: string; tels: string[] }[] {
  const out: { name: string; tels: string[] }[] = []
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  for (const card of unfolded.split(/BEGIN:VCARD/i).slice(1)) {
    const fn = /^FN(?:;[^:]*)?:(.*)$/im.exec(card)?.[1]?.trim()
    const n = /^N(?:;[^:]*)?:(.*)$/im.exec(card)?.[1]?.split(';').filter(Boolean).reverse().join(' ').trim()
    const tels = [...card.matchAll(/^TEL(?:;[^:]*)?:(.*)$/gim)].map((m) => m[1].trim()).filter((t) => digits(t).length >= 7)
    if (tels.length) out.push({ name: (fn || n || tels[0]).slice(0, 60), tels: tels.slice(0, 5) })
    if (out.length >= 2000) break
  }
  return out
}

export async function saveContacts(list: { name: string; tels: string[] }[]): Promise<Contact[]> {
  const byKey = new Map<string, Contact>()
  for (const c of await loadContacts()) byKey.set(c.name + '|' + c.tels.map(digits).join(','), c)
  for (const c of list) {
    const hashes = (await Promise.all(c.tels.map(phoneHash))).filter((h): h is string => !!h)
    byKey.set(c.name + '|' + c.tels.map(digits).join(','), { name: c.name, tels: c.tels, hashes })
  }
  const all = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 2000)
  await db.kv.put({ k: 'contacts', v: all })
  return all
}
export async function loadContacts(): Promise<Contact[]> {
  const row = await db.kv.get('contacts')
  return Array.isArray(row?.v) ? (row!.v as Contact[]) : []
}
export async function forgetContacts() {
  await db.kv.delete('contacts')
}

/** find which contacts are on ZeeT (500 numbers per request) */
export async function matchContacts(list: Contact[]): Promise<Record<string, Match>> {
  const hashes = [...new Set(list.flatMap((c) => c.hashes))]
  const out: Record<string, Match> = {}
  for (let i = 0; i < hashes.length; i += 500) {
    const { data, error } = await sb.rpc('zt_contacts_match', { p_hashes: hashes.slice(i, i + 500) })
    if (error) throw error
    for (const m of (data as Match[]) || []) out[m.hash] = m
  }
  return out
}

/** my number: hashed here, only the hash is stored */
export async function setMyPhone(tel: string | null, findable = true) {
  const h = tel ? await phoneHash(tel) : null
  if (tel && !h) throw new Error('That number looks too short')
  const { error } = await sb.rpc('zt_phone_set', { p_hash: h, p_findable: findable })
  if (error) throw error
}
export async function myPhoneOn(): Promise<boolean> {
  const { data } = await sb.from('zt_phone_ids').select('findable').maybeSingle()
  return !!data?.findable
}
