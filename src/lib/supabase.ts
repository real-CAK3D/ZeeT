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
}
export type Listening = { track: string; artist: string; art?: string; url?: string; at: number; source: 'spotify' | 'manual' }
export type Game = { title: string; platform: string; at: number; source: 'manual' | 'steam' }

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
  : 'https://zeet.vercel.app'
