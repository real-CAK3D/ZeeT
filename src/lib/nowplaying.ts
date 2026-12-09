import { app, updateProfile, toast } from './app'
import { sb, type Listening } from './supabase'

// ================= my own connection keys (private, synced to my account) =================
type Keys = { steam_key?: string | null; spotify_client_id?: string | null }
const KEYS = 'zeet:keys'
export function myKeys(): Keys {
  try {
    return JSON.parse(localStorage.getItem(KEYS) || '{}')
  } catch {
    return {}
  }
}
/** pull my saved keys from the server (so they follow me to other devices) */
export async function loadMyKeys() {
  const uid = app.get().userId
  if (!uid) return
  const { data } = await sb.from('zt_user_secrets').select('steam_key,spotify_client_id').eq('user_id', uid).maybeSingle()
  if (data) localStorage.setItem(KEYS, JSON.stringify(data))
}
export async function saveMyKeys(patch: Keys) {
  const next = { ...myKeys(), ...patch }
  const { error } = await sb.from('zt_user_secrets').upsert({ user_id: app.get().userId, ...next, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message.includes('check') ? "That doesn't look like the right kind of key" : error.message)
  localStorage.setItem(KEYS, JSON.stringify(next))
}

// ================= Spotify (PKCE, runs entirely on the device) =================
const SHARED_SPOTIFY_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined
const SCOPES = 'user-read-currently-playing user-read-playback-state'
// must match the Redirect URI in the Spotify app exactly: https://zeetchat.vercel.app (no slash)
const redirect = () => location.origin
type Tok = { access: string; refresh: string; exp: number; cid?: string }
const TOK = 'zeet:spotify'

/** my own Spotify app's Client ID wins over the shared ZeeT one */
export const spotifyClientId = () => myKeys().spotify_client_id || SHARED_SPOTIFY_ID || ''
export const sharedSpotify = () => !!SHARED_SPOTIFY_ID
export const spotifyAvailable = () => !!spotifyClientId()
export const spotifyLinked = () => !!localStorage.getItem(TOK)

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export async function connectSpotify() {
  const cid = spotifyClientId()
  if (!cid) return toast('Add your Spotify Client ID first', '🎵')
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  localStorage.setItem('zeet:spotify-verifier', JSON.stringify({ verifier, cid }))
  const q = new URLSearchParams({ client_id: cid, response_type: 'code', redirect_uri: redirect(), scope: SCOPES, state: 'zeet-spotify', code_challenge_method: 'S256', code_challenge: challenge })
  location.href = 'https://accounts.spotify.com/authorize?' + q
}

/** called on boot: finishes the Spotify sign-in if we came back from it */
export async function finishSpotifyLogin() {
  const q = new URLSearchParams(location.search)
  const back = q.get('state') === 'zeet-spotify' || location.pathname === '/spotify-callback'
  if (!back) return
  const code = q.get('code')
  const denied = q.get('error')
  let saved: { verifier: string; cid: string } | null = null
  try {
    saved = JSON.parse(localStorage.getItem('zeet:spotify-verifier') || 'null')
  } catch {}
  history.replaceState(null, '', '/')
  localStorage.removeItem('zeet:spotify-verifier')
  if (denied) return toast(denied === 'access_denied' ? 'Spotify connect cancelled' : 'Spotify said no. Is your Spotify email added under User Management in the Spotify app?', '🎵')
  if (!code || !saved?.verifier) return
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: saved.cid, grant_type: 'authorization_code', code, redirect_uri: redirect(), code_verifier: saved.verifier })
  })
  if (!r.ok) return toast('Spotify sign-in failed. Check the Redirect URI in your Spotify app is exactly ' + redirect(), '🎵')
  saveTok(await r.json(), saved.cid)
  toast('Spotify connected, locked in. Your music shows on your profile.', '🎵')
}

function saveTok(j: any, cid?: string) {
  const old = getTok()
  localStorage.setItem(TOK, JSON.stringify({ access: j.access_token, refresh: j.refresh_token || old?.refresh, exp: Date.now() + (j.expires_in - 60) * 1000, cid: cid || old?.cid }))
}
function getTok(): Tok | null {
  try {
    return JSON.parse(localStorage.getItem(TOK) || 'null')
  } catch {
    return null
  }
}
async function accessToken() {
  const t = getTok()
  if (!t) return null
  if (Date.now() < t.exp) return t.access
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: t.cid || spotifyClientId(), grant_type: 'refresh_token', refresh_token: t.refresh })
  })
  if (!r.ok) {
    localStorage.removeItem(TOK)
    return null
  }
  saveTok(await r.json())
  return getTok()!.access
}
export function disconnectSpotify() {
  localStorage.removeItem(TOK)
  updateProfile({ listening: null })
}

let idle = 0
async function pollSpotify() {
  const me = app.get().me
  if (!me || !spotifyLinked() || !me.show_listening) return
  const at = await accessToken()
  if (!at) return
  const r = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers: { Authorization: 'Bearer ' + at } })
  let next: Listening | null = null
  if (r.status === 200) {
    const j = await r.json()
    if (j?.is_playing && j.item) {
      const it = j.item
      next = {
        track: it.name,
        artist: (it.artists || it.show ? (it.artists || []).map((a: any) => a.name).join(', ') || it.show?.name : '') || '',
        art: it.album?.images?.[it.album.images.length - 1]?.url || it.images?.[0]?.url,
        url: it.external_urls?.spotify,
        at: Date.now(),
        source: 'spotify'
      }
    }
  }
  const cur = me.listening
  if (next) {
    idle = 0
    if (!cur || cur.track !== next.track || cur.artist !== next.artist) updateProfile({ listening: next })
  } else if (cur?.source === 'spotify' && ++idle >= 2) {
    updateProfile({ listening: null })
  }
}

// ================= Steam (the ZeeT server route, using my own key if I added one) =================
function steamFetch(q: string) {
  const k = myKeys().steam_key
  return fetch('/api/steam?' + q, k ? { headers: { 'x-steam-key': k } } : undefined).catch(() => null)
}
export async function resolveSteam(input: string): Promise<string | null> {
  const s = input.trim()
  const m = s.match(/(\d{17})/)
  if (m) return m[1]
  const vanity = s.replace(/\/$/, '').split('/').pop() || ''
  const r = await steamFetch('resolve=' + encodeURIComponent(vanity))
  if (!r?.ok) return null
  return (await r.json()).steamid || null
}
let steamGame: string | null = null
async function pollSteam() {
  const me = app.get().me
  if (!me?.steam_id || !me.show_game) return
  const r = await steamFetch('id=' + me.steam_id)
  if (!r?.ok) return
  const j = await r.json()
  steamGame = j.game || null
  const cur = me.game
  if (j.game) {
    if (!cur || cur.title !== j.game) updateProfile({ game: { title: j.game, platform: 'Steam', at: Date.now(), source: 'steam' } })
  } else if (cur?.source === 'steam') {
    updateProfile({ game: null })
  }
}

// ================= Discord (via Lanyard): Xbox, PlayStation, PC games, Spotify =================
// Works for anyone in the Lanyard Discord server (discord.gg/lanyard) with their
// Xbox / PlayStation accounts connected in Discord and "Display on profile" on.
const DISCORD_PLATFORM: Record<string, string> = { xbox: 'Xbox', ps4: 'PlayStation', ps5: 'PlayStation', desktop: 'PC', samsung: 'Mobile', ios: 'Mobile', android: 'Mobile', embedded: 'PC' }
export type LanyardCheck = { ok: boolean; why?: string; game?: string; platform?: string; song?: string }
export async function checkDiscord(id: string): Promise<LanyardCheck> {
  const r = await fetch('https://api.lanyard.rest/v1/users/' + id).catch(() => null)
  if (!r) return { ok: false, why: "Couldn't reach Lanyard" }
  const j = await r.json().catch(() => null)
  if (!j?.success) return { ok: false, why: j?.error?.message || 'Not monitored yet: join discord.gg/lanyard with this Discord account first' }
  const d = j.data
  const act = (d.activities || []).find((a: any) => a.type === 0)
  return {
    ok: true,
    game: act?.name,
    platform: act ? DISCORD_PLATFORM[act.platform || 'desktop'] || 'PC' : undefined,
    song: d.listening_to_spotify && d.spotify ? `${d.spotify.song} · ${d.spotify.artist}` : undefined
  }
}
let discordIdle = 0
async function pollDiscord() {
  const me = app.get().me
  if (!me?.discord_id || (!me.show_game && !me.show_listening)) return
  const r = await fetch('https://api.lanyard.rest/v1/users/' + me.discord_id).catch(() => null)
  const j = r?.ok ? await r.json().catch(() => null) : null
  if (!j?.success) return
  const d = j.data
  const patch: { game?: any; listening?: any } = {}

  // game: Steam (if it sees one) wins; a hand-set game stays for 20 minutes
  const act = (d.activities || []).find((a: any) => a.type === 0)
  const cur = me.game
  const manualFresh = cur?.source === 'manual' && Date.now() - cur.at < 20 * 60 * 1000
  if (me.show_game && !steamGame && !manualFresh) {
    if (act) {
      const platform = DISCORD_PLATFORM[act.platform || 'desktop'] || 'PC'
      if (!cur || cur.title !== act.name || cur.platform !== platform) patch.game = { title: act.name, platform, at: Date.now(), source: 'discord' }
    } else if (cur?.source === 'discord') patch.game = null
  }

  // music: only when Spotify isn't linked directly
  if (me.show_listening && !spotifyLinked()) {
    const sp = d.listening_to_spotify ? d.spotify : null
    const lc = me.listening
    if (sp) {
      discordIdle = 0
      if (!lc || lc.track !== sp.song || lc.artist !== sp.artist)
        patch.listening = { track: sp.song, artist: sp.artist, art: sp.album_art_url, url: sp.track_id ? 'https://open.spotify.com/track/' + sp.track_id : undefined, at: Date.now(), source: 'discord' } as Listening
    } else if (lc?.source === 'discord' && ++discordIdle >= 2) patch.listening = null
  }
  if (Object.keys(patch).length) updateProfile(patch)
}

let started = false
export function startNowPlaying() {
  if (started) return
  started = true
  loadMyKeys().finally(() => {
    pollSpotify()
    pollSteam().finally(pollDiscord)
  })
  setInterval(() => !document.hidden && pollSpotify(), 25000)
  setInterval(() => !document.hidden && pollSteam(), 60000)
  setInterval(() => !document.hidden && pollDiscord(), 30000)
}

export const PLATFORMS = ['PC', 'Steam', 'PlayStation', 'Xbox', 'Nintendo Switch', 'Mobile', 'Roblox', 'Epic Games', 'Battle.net', 'VR', 'Browser', 'Other']
export const PLATFORM_ICON: Record<string, string> = {
  PC: '🖥️', Steam: '🚂', PlayStation: '🎮', Xbox: '❎', 'Nintendo Switch': '🍄', Mobile: '📱', Roblox: '🧱', 'Epic Games': '⚡', 'Battle.net': '⚔️', VR: '🥽', Browser: '🌐', Other: '🕹️'
}
export const GAMES = [
  'Fortnite', 'Minecraft', 'Roblox', 'Call of Duty: Warzone', 'Call of Duty: Black Ops 6', 'Apex Legends', 'Valorant', 'League of Legends', 'Counter-Strike 2', 'Overwatch 2',
  'Rocket League', 'Grand Theft Auto V', 'GTA Online', 'Grand Theft Auto VI', 'Red Dead Redemption 2', 'EA Sports FC 25', 'NBA 2K25', 'Madden NFL 25', 'Among Us', 'Fall Guys',
  'Genshin Impact', 'Honkai: Star Rail', 'Zenless Zone Zero', 'Marvel Rivals', 'Destiny 2', 'Halo Infinite', 'Elden Ring', 'Elden Ring Nightreign', 'Baldur\'s Gate 3', 'Cyberpunk 2077',
  'The Legend of Zelda: Tears of the Kingdom', 'Mario Kart 8 Deluxe', 'Mario Kart World', 'Super Smash Bros. Ultimate', 'Animal Crossing: New Horizons', 'Pokémon Scarlet & Violet', 'Pokémon Legends: Z-A', 'Splatoon 3', 'Super Mario Bros. Wonder',
  'Stardew Valley', 'Terraria', 'Valheim', 'Palworld', 'Lethal Company', 'Phasmophobia', 'Dead by Daylight', 'Sea of Thieves', 'Helldivers 2', 'Rainbow Six Siege',
  'PUBG: Battlegrounds', 'Dota 2', 'Team Fortress 2', 'Rust', 'ARK: Survival Ascended', 'Sons of the Forest', 'The Sims 4', 'Hogwarts Legacy', 'Spider-Man 2', 'God of War Ragnarök',
  'Ghost of Tsushima', 'Ghost of Yōtei', 'The Last of Us Part II', 'Horizon Forbidden West', 'Astro Bot', 'Gran Turismo 7', 'Forza Horizon 5', 'Starfield', 'Skyrim', 'Fallout 4',
  'Fallout 76', 'Diablo IV', 'World of Warcraft', 'Hearthstone', 'Path of Exile 2', 'Final Fantasy XIV', 'Final Fantasy VII Rebirth', 'Monster Hunter Wilds', 'Street Fighter 6', 'Tekken 8',
  'Mortal Kombat 1', 'Brawl Stars', 'Clash Royale', 'Clash of Clans', 'Pokémon GO', 'Candy Crush', 'Subway Surfers', 'Geometry Dash', 'Chess.com', 'Wordle',
  'Hollow Knight: Silksong', 'Hades II', 'Balatro', 'Celeste', 'Cuphead', 'It Takes Two', 'Split Fiction', 'Overcooked 2', 'Jackbox Party Pack', 'Gang Beasts',
  'Beat Saber', 'Gorilla Tag', 'VRChat', 'Rec Room', 'Satisfactory', 'Factorio', 'Cities: Skylines II', 'Civilization VII', 'Age of Empires IV', 'Battlefield 6',
  'Deadlock', 'The Finals', 'Delta Force', 'Escape from Tarkov', 'Warframe', 'No Man\'s Sky', 'Deep Rock Galactic', 'R.E.P.O.', 'Peak', 'Schedule I'
].sort((a, b) => a.localeCompare(b))
