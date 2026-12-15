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
  presence?: import('./presence').Presence | null
  dm_from_rooms?: boolean
  map_avatar?: import('./mapavatar').MapAvatar | null
  playing: string
  friend_code: string
  birthday: string | null
  xp: number
  ghost: boolean
  join_sound: string
  last_seen: string
  /** last time ZeeT Bot saw them online on Discord (keeps the card live with the app closed) */
  presence_at?: string | null
  listening: Listening | null
  game: Game | null
  steam_id: string | null
  show_listening: boolean
  show_game: boolean
  /** live on Twitch / YouTube / TikTok… (from Discord or set by hand) */
  streaming?: Stream | null
  show_streaming?: boolean
  /** Discord apps this person said aren't games */
  np_ignore?: string[]
  avatar_url: string | null
  header_url: string | null
  about: string
  pronouns: string
  gamertags: Record<string, string>
  socials: { id: string; handle: string }[]
  /** platform -> how it was proven (server-written): discord, login, code, skin, staff or gang */
  verified?: Record<string, string>
  /** up to 4 links shown as previews on my profile */
  pins?: string[] | null
  /** an Exophase gamer card (lib/gamercard.ts): just the card number and username */
  gamercard?: { src: 'exophase'; id: string; user: string } | null
  /** up to 3 Exophase cards, each with a platform label */
  gamercards?: { src: 'exophase'; id: string; user: string; label?: string }[] | null
  /** show the ZeeT gamer card on my profile */
  zcard?: boolean
  tags_public: boolean
  card_style: string
  points: number
  /** ZeeT Points (levels + badges) and ZeeTCoin (the ZSX money) */
  zp?: number
  zc?: number | string
  zc_day?: string | null
  zc_day_aura?: number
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
  holo?: Partial<import('./holo').HoloTune>
  flair: import('./shop').Flair
  flair_value: number
  points_earned: number
  /** highest app role key (cached by the server) */
  app_role: string | null
  /** all app role keys, highest first (cached by the server); see lib/roles.ts */
  roles: string[]
  has_login: boolean
  muted_until?: string | null
  timeout_until?: string | null
  banned_at?: string | null
  invites_count?: number
  invited_by?: string | null
  reward_day?: string | null
  reward_step?: number
  discord_id: string | null
  /** discord_id came from a real Discord sign-in (Connect Discord) */
  discord_verified?: boolean
  discord_name?: string | null
  created_at: string
  /** which version of the Terms / Privacy / Code of Conduct they accepted */
  terms_version: string | null
}
export type Group = { id: string; code: string; name: string; emoji: string; owner_id: string; locked: boolean; created_at: string; role?: string }

/** upload an image to the zeet-media bucket under my folder, returns the public URL */
export async function uploadImage(userId: string, kind: 'avatar' | 'header' | 'vibe', blob: Blob) {
  const type = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg'
  const path = `${userId}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${type.split('/')[1].replace('jpeg', 'jpg')}`
  const { error } = await sb.storage.from('zeet-media').upload(path, blob, { contentType: type })
  if (error) throw error
  return sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl
}
export type Listening = { track: string; artist: string; art?: string; url?: string; at: number; source: 'spotify' | 'manual' | 'discord' }
export type Stream = { title: string; platform: string; url?: string; at: number; source: 'manual' | 'discord' | 'auto' }
/** at = when they started playing; detail = rich presence from Discord ("Competitive · Dust II") */
export type Game = { title: string; platform: string; at: number; source: 'manual' | 'steam' | 'discord'; detail?: string }

export type Room = {
  id: string
  is_call?: boolean
  /** a private sandbox room for checking this bot version */
  review_of?: number | null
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
  /** owner lets ZeeT Bot post this room in ZeeT Chat while people are in the call */
  share_live?: boolean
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
