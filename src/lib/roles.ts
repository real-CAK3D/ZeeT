import { sb } from './supabase'
import { createStore } from './store'

// ---------- Discord-style roles (zt_roles) ----------
export type RoleDef = {
  id: string
  key: string
  name: string
  icon: string
  image_url: string | null
  color: string
  position: number
  perms: string[]
  show_badge: boolean
  effect: 'none' | 'glow' | 'pulse' | 'shine' | 'rainbow'
  description: string
  system: boolean
}

export const PERMS: { id: string; label: string; desc: string }[] = [
  { id: 'view_stats', label: 'View stats', desc: 'See app numbers, charts and service usage' },
  { id: 'view_users', label: 'View users', desc: 'Search everyone and see their roles' },
  { id: 'manage_roles', label: 'Manage roles', desc: 'Make, edit and give out roles below their own' },
  { id: 'view_reports', label: 'View reports', desc: 'Read reports people send in' },
  { id: 'manage_reports', label: 'Handle reports', desc: 'Clear reports once dealt with' },
  { id: 'manage_app', label: 'Manage the app', desc: 'Announcements, welcome text and feature switches' },
  { id: 'manage_badges', label: 'Manage badges', desc: 'Make badges, set limited runs and rules, give and take them' },
  { id: 'view_transcripts', label: 'Read transcripts', desc: 'Search the saved chat history and download daily transcripts (every search is logged)' },
  { id: 'manage_services', label: 'Services & keys', desc: 'See and edit the API keys and service logins' },
  { id: 'moderate_users', label: 'Mute, timeout & ban', desc: 'Restrict people ranked below you across the whole app (logged)' },
  { id: 'view_audit', label: 'Staff audit log', desc: 'See what every staff member did, including transcript searches' }
]
export const EFFECTS: { id: RoleDef['effect']; label: string }[] = [
  { id: 'none', label: 'Still' },
  { id: 'glow', label: 'Glow' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'shine', label: 'Shine' },
  { id: 'rainbow', label: 'Rainbow' }
]

export const roles = createStore({ list: [] as RoleDef[], loaded: false })

export async function loadRoles() {
  const { data } = await sb.from('zt_roles').select('*').order('position', { ascending: false })
  if (data) roles.set({ list: data as RoleDef[], loaded: true })
}
export const roleByKey = (k?: string | null) => (k ? roles.get().list.find((r) => r.key === k) : undefined)

/** a person's roles, highest first, only the ones that show a badge */
export function badgesOf(keys?: string[] | null) {
  const list = roles.get().list
  return (keys || []).map((k) => list.find((r) => r.key === k)).filter((r): r is RoleDef => !!r && r.show_badge).sort((a, b) => b.position - a.position)
}

/** what my roles let me do */
export function permsOf(keys?: string[] | null) {
  const s = new Set<string>()
  for (const r of roles.get().list) if (keys?.includes(r.key)) r.perms.forEach((p) => s.add(p))
  return s
}
export const can = (keys: string[] | null | undefined, perm: string) => {
  const p = permsOf(keys)
  return p.has('all') || p.has(perm)
}
export const isStaff = (keys?: string[] | null) => {
  const p = permsOf(keys)
  return p.has('all') || PERMS.some((x) => p.has(x.id))
}
export const topPosition = (keys?: string[] | null) => Math.max(0, ...roles.get().list.filter((r) => keys?.includes(r.key)).map((r) => r.position))

// ---------- app-wide settings (zt_app_config) ----------
export type AppConfig = {
  announcement: { on: boolean; text: string; color: string; link: string }
  welcome: string
  features: { shop: boolean; board: boolean; nowplaying: boolean; tour: boolean; newcomer_badge: boolean; /** bonus Aura + badges for bringing real people (migration 122) */ promo: boolean }
  newcomer_days: number
  launch_date: string
  badge_votes: number
  market_fee: number
  daily_reward_mult: number
  /** private beta: first `cap` testers, then `days` days from when it filled up (see migration 036) */
  beta?: { on: boolean; cap: number; days: number; filled_at: string | null }
}
export const DEFAULT_CONFIG: AppConfig = {
  announcement: { on: false, text: '', color: '#b026ff', link: '' },
  welcome: 'Video and voice hangouts for you and your friends: study, work out, game, or just chill.',
  features: { shop: true, board: true, nowplaying: true, tour: true, newcomer_badge: true, promo: false },
  newcomer_days: 7,
  launch_date: '',
  badge_votes: 5,
  market_fee: 5,
  daily_reward_mult: 1
}
export const config = createStore<AppConfig>(DEFAULT_CONFIG)

export async function loadConfig() {
  const { data } = await sb.from('zt_app_config').select('data').eq('id', 1).maybeSingle()
  if (data?.data) {
    const d = data.data as Partial<AppConfig>
    config.set({ ...DEFAULT_CONFIG, ...d, announcement: { ...DEFAULT_CONFIG.announcement, ...d.announcement }, features: { ...DEFAULT_CONFIG.features, ...d.features } })
  }
}
export async function saveConfig(next: AppConfig, userId: string) {
  const { error } = await sb.from('zt_app_config').update({ data: next, updated_at: new Date().toISOString(), updated_by: userId }).eq('id', 1)
  if (error) throw error
  config.set(next)
}
