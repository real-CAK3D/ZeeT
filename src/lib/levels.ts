import type { Profile } from './supabase'

export const MODE_MULT: Record<string, number> = { workout: 2, study: 1.5, chill: 1, gaming: 1 }
export const streakMult = (s: number) => (s >= 30 ? 2 : s >= 14 ? 1.75 : s >= 7 ? 1.5 : s >= 3 ? 1.2 : 1)
export const STREAK_STEPS = [
  { days: 3, mult: 1.2 },
  { days: 7, mult: 1.5 },
  { days: 14, mult: 1.75 },
  { days: 30, mult: 2 }
]

export const QUESTS = [
  { id: 'checkin', icon: '👋', name: 'Show up', desc: 'Open ZeeT today, easy W', reward: 50, goal: 1, key: 'checked_in' },
  { id: 'workout15', icon: '💪', name: 'Get moving', desc: '15 min in a Workout room, no excuses', reward: 600, goal: 15, key: 'mins_workout' },
  { id: 'study30', icon: '📚', name: 'Lock in', desc: '30 min in a Study room, let him cook', reward: 500, goal: 30, key: 'mins_study' },
  { id: 'hangout20', icon: '🛋️', name: 'Hang out', desc: '20 min in any room', reward: 250, goal: 20, key: 'mins_any' },
  { id: 'chat10', icon: '💬', name: 'Yap sesh', desc: 'Send 10 messages', reward: 150, goal: 10, key: 'chat_xp' },
  { id: 'gift1', icon: '🎁', name: 'Generous', desc: 'Send a gift to the gang', reward: 100, goal: 1, key: 'gifts' },
  // unlocked by keeping a streak: one more every 2 days in a row
  { id: 'chat30', icon: '📣', name: 'Big yap', desc: 'Send 30 messages', reward: 350, goal: 30, key: 'chat_xp' },
  { id: 'hangout60', icon: '🛋️', name: 'Main character', desc: '60 min in any room', reward: 700, goal: 60, key: 'mins_any' },
  { id: 'workout30', icon: '🏋️', name: 'Beast mode', desc: '30 min in a Workout room', reward: 1000, goal: 30, key: 'mins_workout' },
  { id: 'study60', icon: '🧠', name: 'Big brain hour', desc: '60 min in a Study room', reward: 900, goal: 60, key: 'mins_study' },
  { id: 'gift3', icon: '💝', name: 'Spoil the gang', desc: 'Send 3 gifts', reward: 300, goal: 3, key: 'gifts' }
] as const
/** how many side quests you get today: 6, plus one for every 2 days of streak, up to all 11 (matches zt_quest_slots) */
export const questSlots = (streak: number) => Math.min(QUESTS.length, 6 + Math.floor(Math.max(0, streak || 0) / 2))

export const GIFTS: { id: string; emoji: string; name: string; cost: number }[] = [
  { id: 'rose', emoji: '🌹', name: 'Rose', cost: 100 },
  { id: 'heart', emoji: '💜', name: 'Heart', cost: 200 },
  { id: 'coffee', emoji: '☕', name: 'Coffee', cost: 250 },
  { id: 'star', emoji: '⭐', name: 'Gold star', cost: 400 },
  { id: 'pizza', emoji: '🍕', name: 'Pizza', cost: 500 },
  { id: 'teddy', emoji: '🧸', name: 'Teddy', cost: 600 },
  { id: 'fire', emoji: '🔥', name: 'On fire', cost: 750 },
  { id: 'cake', emoji: '🎂', name: 'Cake', cost: 800 },
  { id: 'trophy', emoji: '🏆', name: 'Trophy', cost: 1000 },
  { id: 'rocket', emoji: '🚀', name: 'Rocket', cost: 1500 },
  { id: 'crown', emoji: '👑', name: 'Crown', cost: 2500 },
  { id: 'diamond', emoji: '💎', name: 'Diamond', cost: 5000 },
  { id: 'unicorn', emoji: '🦄', name: 'Unicorn', cost: 10000 }
]
export const giftEmoji = (id: string) => GIFTS.find((g) => g.id === id)?.emoji || '🎁'

export type Badge = { id: string; icon: string; name: string; desc: string; tier: 'bronze' | 'silver' | 'gold' | 'legend'; has: (p: Profile) => boolean; progress?: (p: Profile) => [number, number] }
const T = (tier: Badge['tier']) => tier
export const BADGES: Badge[] = [
  { id: 'first', icon: '🐣', name: 'Hatched', desc: 'Joined ZeeT', tier: T('bronze'), has: () => true },
  { id: 'gym1', icon: '🏃', name: 'Warm up', desc: '60 min of workouts', tier: T('bronze'), has: (p) => p.mins_workout >= 60, progress: (p) => [p.mins_workout, 60] },
  { id: 'gym2', icon: '🏋️', name: 'Gym rat', desc: '10 hours of workouts', tier: T('silver'), has: (p) => p.mins_workout >= 600, progress: (p) => [p.mins_workout, 600] },
  { id: 'gym3', icon: '🦾', name: 'Iron', desc: '50 hours of workouts', tier: T('gold'), has: (p) => p.mins_workout >= 3000, progress: (p) => [p.mins_workout, 3000] },
  { id: 'study1', icon: '📖', name: 'Bookworm', desc: '2 hours studying', tier: T('bronze'), has: (p) => p.mins_study >= 120, progress: (p) => [p.mins_study, 120] },
  { id: 'study2', icon: '🎓', name: 'Scholar', desc: '20 hours studying', tier: T('silver'), has: (p) => p.mins_study >= 1200, progress: (p) => [p.mins_study, 1200] },
  { id: 'study3', icon: '🧠', name: 'Big brain', desc: '100 hours studying, goated', tier: T('gold'), has: (p) => p.mins_study >= 6000, progress: (p) => [p.mins_study, 6000] },
  { id: 'game1', icon: '🎮', name: 'Player 2', desc: '5 hours gaming with the gang', tier: T('bronze'), has: (p) => p.mins_gaming >= 300, progress: (p) => [p.mins_gaming, 300] },
  { id: 'game2', icon: '🕹️', name: 'Squad up', desc: '50 hours gaming together', tier: T('silver'), has: (p) => p.mins_gaming >= 3000, progress: (p) => [p.mins_gaming, 3000] },
  { id: 'chill1', icon: '🛋️', name: 'Couch potato', desc: '10 hours chilling', tier: T('bronze'), has: (p) => p.mins_chill >= 600, progress: (p) => [p.mins_chill, 600] },
  { id: 'streak7', icon: '🔥', name: 'Locked in', desc: '7 day streak', tier: T('silver'), has: (p) => p.best_streak >= 7, progress: (p) => [p.best_streak, 7] },
  { id: 'streak30', icon: '☄️', name: 'Unstoppable', desc: '30 day streak', tier: T('gold'), has: (p) => p.best_streak >= 30, progress: (p) => [p.best_streak, 30] },
  { id: 'streak100', icon: '🌋', name: 'Legend', desc: '100 day streak', tier: T('legend'), has: (p) => p.best_streak >= 100, progress: (p) => [p.best_streak, 100] },
  { id: 'chat1', icon: '💬', name: 'Yapper', desc: '100 messages', tier: T('bronze'), has: (p) => p.msgs_sent >= 100, progress: (p) => [p.msgs_sent, 100] },
  { id: 'chat2', icon: '📣', name: 'Loudmouth', desc: '1,000 messages', tier: T('silver'), has: (p) => p.msgs_sent >= 1000, progress: (p) => [p.msgs_sent, 1000] },
  { id: 'gift1', icon: '🎁', name: 'Sweetheart', desc: 'Sent 5 gifts', tier: T('bronze'), has: (p) => p.gifts_sent >= 5, progress: (p) => [p.gifts_sent, 5] },
  { id: 'gift2', icon: '💝', name: 'Santa', desc: 'Sent 50 gifts', tier: T('gold'), has: (p) => p.gifts_sent >= 50, progress: (p) => [p.gifts_sent, 50] },
  { id: 'loved', icon: '🥰', name: 'Beloved', desc: 'Got 25 gifts', tier: T('silver'), has: (p) => p.gifts_received >= 25, progress: (p) => [p.gifts_received, 25] },
  { id: 'lvl10', icon: '🌟', name: 'Rising star', desc: 'Glow up to level 10', tier: T('silver'), has: (p) => p.xp >= 810, progress: (p) => [p.xp, 810] },
  { id: 'lvl25', icon: '👑', name: 'Royalty', desc: 'Glow up to level 25', tier: T('legend'), has: (p) => p.xp >= 5760, progress: (p) => [p.xp, 5760] }
]
export const TIER_COLOR = { bronze: '#cd7f32', silver: '#c0c7d1', gold: '#fbbf24', legend: '#e879f9' }

export const TITLES = ['Fresh spawn', 'Regular', 'Homie', 'Gang member', 'Day one', 'Main character', 'Legend', 'Goated', 'Mythic', 'ZeeT Royalty']
export const titleFor = (lvl: number) => TITLES[Math.min(TITLES.length - 1, Math.floor((lvl - 1) / 3))]

// platforms for gamertags; slug = simpleicons.org icon name
export const TAG_PLATFORMS: { id: string; name: string; slug: string; emoji?: string; color: string; placeholder: string; link?: (t: string) => string }[] = [
  { id: 'psn', name: 'PlayStation', slug: 'playstation', color: '#0070d1', placeholder: 'PSN ID', link: (t) => `https://psnprofiles.com/${encodeURIComponent(t)}` },
  { id: 'xbox', name: 'Xbox', slug: '', emoji: '❎', color: '#107c10', placeholder: 'Gamertag', link: (t) => `https://www.xbox.com/play/user/${encodeURIComponent(t)}` },
  { id: 'steam', name: 'Steam', slug: 'steam', color: '#1b2838', placeholder: 'Steam name or link' },
  { id: 'switch', name: 'Nintendo Switch', slug: '', emoji: '🕹️', color: '#e60012', placeholder: 'SW-1234-5678-9012' },
  { id: 'epic', name: 'Epic Games', slug: 'epicgames', color: '#313131', placeholder: 'Epic name' },
  { id: 'riot', name: 'Riot ID', slug: 'riotgames', color: '#d32936', placeholder: 'Name#TAG' },
  { id: 'battlenet', name: 'Battle.net', slug: 'battledotnet', color: '#148eff', placeholder: 'Name#1234' },
  { id: 'activision', name: 'Activision', slug: 'activision', color: '#222', placeholder: 'Name#1234567' },
  { id: 'ea', name: 'EA', slug: 'ea', color: '#ff4747', placeholder: 'EA ID' },
  { id: 'ubisoft', name: 'Ubisoft', slug: 'ubisoft', color: '#0070ff', placeholder: 'Ubisoft name' },
  { id: 'roblox', name: 'Roblox', slug: 'roblox', color: '#444', placeholder: 'Username', link: (t) => `https://www.roblox.com/search/users?keyword=${encodeURIComponent(t)}` },
  { id: 'minecraft', name: 'Minecraft', slug: '', emoji: '⛏️', color: '#62b47a', placeholder: 'Java/Bedrock name' },
  { id: 'discord', name: 'Discord', slug: 'discord', color: '#5865f2', placeholder: 'username' },
  { id: 'twitch', name: 'Twitch', slug: 'twitch', color: '#9146ff', placeholder: 'channel', link: (t) => `https://twitch.tv/${encodeURIComponent(t)}` },
  { id: 'chesscom', name: 'Chess.com', slug: 'chessdotcom', color: '#81b64c', placeholder: 'username', link: (t) => `https://www.chess.com/member/${encodeURIComponent(t)}` }
]

export const SOCIALS: { id: string; name: string; slug: string; color: string; url: (h: string) => string }[] = [
  { id: 'instagram', name: 'Instagram', slug: 'instagram', color: '#e1306c', url: (h) => `https://instagram.com/${h}` },
  { id: 'tiktok', name: 'TikTok', slug: 'tiktok', color: '#111', url: (h) => `https://tiktok.com/@${h}` },
  { id: 'youtube', name: 'YouTube', slug: 'youtube', color: '#ff0000', url: (h) => `https://youtube.com/${/^UC[\w-]{22}$/.test(h) ? 'channel/' : '@'}${h}` },
  { id: 'twitch', name: 'Twitch', slug: 'twitch', color: '#9146ff', url: (h) => `https://twitch.tv/${h}` },
  { id: 'x', name: 'X', slug: 'x', color: '#111', url: (h) => `https://x.com/${h}` },
  { id: 'snapchat', name: 'Snapchat', slug: 'snapchat', color: '#fffc00', url: (h) => `https://snapchat.com/add/${h}` },
  { id: 'spotify', name: 'Spotify', slug: 'spotify', color: '#1db954', url: (h) => (h.startsWith('http') ? h : `https://open.spotify.com/user/${h}`) },
  { id: 'soundcloud', name: 'SoundCloud', slug: 'soundcloud', color: '#ff5500', url: (h) => `https://soundcloud.com/${h}` },
  { id: 'github', name: 'GitHub', slug: 'github', color: '#333', url: (h) => `https://github.com/${h}` },
  { id: 'threads', name: 'Threads', slug: 'threads', color: '#111', url: (h) => `https://threads.net/@${h}` },
  { id: 'bluesky', name: 'Bluesky', slug: 'bluesky', color: '#0085ff', url: (h) => `https://bsky.app/profile/${h}` },
  { id: 'pinterest', name: 'Pinterest', slug: 'pinterest', color: '#e60023', url: (h) => `https://pinterest.com/${h}` },
  { id: 'website', name: 'Website', slug: '', color: '#6366f1', url: (h) => (h.startsWith('http') ? h : `https://${h}`) }
]
/** what people type into a social box, cleaned up: "@name", " name ", or a pasted profile link all become "name" */
export function socialHandle(raw: string) {
  let h = (raw || '').trim()
  if (/^https?:\/\//i.test(h)) {
    try {
      const u = new URL(h)
      const parts = u.pathname.split('/').filter(Boolean)
      // keep full links for sites people paste whole (websites, Spotify); for the rest take the last part of the path
      if (!/instagram|tiktok|youtube|twitch|x\.com|twitter|snapchat|soundcloud|github|threads|bsky|pinterest/i.test(u.hostname)) return h
      h = parts[parts.length - 1] || ''
    } catch { return h }
  }
  return h.replace(/^@+/, '').replace(/\s+/g, '')
}
export const iconUrl = (slug: string) => (slug ? `https://cdn.simpleicons.org/${slug}/white` : '')

export const CARD_STYLES = [
  { id: 'default', name: 'Classic' },
  { id: 'holo', name: 'Holographic', level: 5 },
  { id: 'neon', name: 'Neon glow', level: 3 },
  { id: 'gold', name: 'Gold trim', level: 10 },
  { id: 'galaxy', name: 'Galaxy', level: 15 }
]
