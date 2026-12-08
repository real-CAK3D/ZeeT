import { createClient, type RealtimeChannel } from '@supabase/supabase-js'

// TheGarden project. The publishable key is safe in the browser; all access is
// guarded by row-level security on the zt_* tables.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://rmshsswlodfvdffnlqdy.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable__aWybeZVozOcTHsjHq9jGg_HrQXqSpU'

export const sb = createClient(URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'zeet-auth' },
  realtime: { params: { eventsPerSecond: 40 } }
})

export type Profile = {
  id: string
  handle: string
  display_name: string
  avatar: string
  color: string
  status_text: string
  playing: string
  friend_code: string
  birthday: string | null
  xp: number
  ghost: boolean
  join_sound: string
  last_seen: string
  listening: Listening | null
  game: Game | null
  steam_id: string | null
  show_listening: boolean
  show_game: boolean
  avatar_url: string | null
  header_url: string | null
  about: string
  pronouns: string
  gamertags: Record<string, string>
  socials: { id: string; handle: string }[]
  tags_public: boolean
  card_style: string
  points: number
  active_streak: number
  best_streak: number
  last_active_day: string | null
  mins_workout: number
  mins_study: number
  mins_gaming: number
  mins_chill: number
  msgs_sent: number
  gifts_sent: number
  gifts_received: number
  showcase: string[]
  flair: import('./shop').Flair
  flair_value: number
  points_earned: number
  app_role: AppRole | null
  has_login: boolean
  discord_id: string | null
}
export type AppRole = 'creator' | 'admin' | 'mod' | 'helper' | 'vip' | 'tester'
/** app-wide staff badges (separate from room roles) */
export const APP_ROLES: Record<AppRole, { icon: string; label: string; color: string; rank: number; desc: string }> = {
  creator: { icon: '👑', label: 'Creator', color: '#ffcf33', rank: 5, desc: 'Made ZeeT' },
  admin: { icon: '🛡️', label: 'Admin', color: '#ff4d6d', rank: 4, desc: 'Runs the app with the creators' },
  mod: { icon: '🔨', label: 'Moderator', color: '#4dabff', rank: 3, desc: 'Keeps ZeeT friendly' },
  helper: { icon: '🤝', label: 'Helper', color: '#34d399', rank: 2, desc: 'Helps new people find their way' },
  vip: { icon: '💎', label: 'VIP', color: '#c084fc', rank: 1, desc: 'Special friend of ZeeT' },
  tester: { icon: '🧪', label: 'Tester', color: '#a3e635', rank: 1, desc: 'Tries new features first' }
}
export const appRank = (r?: string | null) => (r && r in APP_ROLES ? APP_ROLES[r as AppRole].rank : 0)
export type Group = { id: string; code: string; name: string; emoji: string; owner_id: string; locked: boolean; created_at: string; role?: string }

/** upload an image to the zeet-media bucket under my folder, returns the public URL */
export async function uploadImage(userId: string, kind: 'avatar' | 'header', blob: Blob) {
  const path = `${userId}/${kind}-${Date.now()}.jpg`
  const { error } = await sb.storage.from('zeet-media').upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  return sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl
}
export type Listening = { track: string; artist: string; art?: string; url?: string; at: number; source: 'spotify' | 'manual' | 'discord' }
export type Game = { title: string; platform: string; at: number; source: 'manual' | 'steam' | 'discord' }

export type Room = {
  id: string
  code: string
  name: string
  emoji: string
  mode: 'chill' | 'study' | 'workout' | 'gaming'
  theme: string
  owner_id: string
  locked: boolean
  dropin: boolean
  join_deadline: string | null
  invite_expires_at: string | null
  invite_max_uses: number | null
  invite_uses: number
  rules: string
  created_at: string
  group_id: string | null
  group_default: boolean
}

export type Role = 'owner' | 'admin' | 'mod' | 'member'
export const roleRank = (r?: string | null) => (r === 'owner' ? 4 : r === 'admin' ? 3 : r === 'mod' ? 2 : r === 'member' ? 1 : 0)

/** Open a private realtime channel (RLS-checked). */
export async function privateChannel(topic: string, opts: Record<string, unknown> = {}): Promise<RealtimeChannel> {
  await sb.realtime.setAuth()
  return sb.channel(topic, { config: { private: true, ...opts } as never })
}

/** Fire-and-forget broadcast to someone's personal channel (nudges, DM pings, rings). */
export async function sendToUser(userId: string, event: string, payload: Record<string, unknown>) {
  const ch = await privateChannel('zt-user-' + userId)
  const anyCh = ch as unknown as { httpSend?: (e: string, p: unknown) => Promise<unknown> }
  try {
    if (anyCh.httpSend) {
      await anyCh.httpSend(event, payload)
    } else {
      await ch.send({ type: 'broadcast', event, payload })
    }
  } finally {
    sb.removeChannel(ch)
  }
}

export const APP_URL = typeof location !== 'undefined' && location.hostname !== 'localhost' && !location.hostname.startsWith('192.')
  ? location.origin
  : 'https://zeetchat.vercel.app'
