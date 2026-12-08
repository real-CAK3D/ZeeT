import { app, updateProfile, toast } from './app'
import type { Listening } from './supabase'

// ================= Spotify (PKCE, runs entirely on the device) =================
const SPOTIFY_ID = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined
const SCOPES = 'user-read-currently-playing user-read-playback-state'
const redirect = () => location.origin + '/spotify-callback'
type Tok = { access: string; refresh: string; exp: number }
const TOK = 'zeet:spotify'

export const spotifyAvailable = () => !!SPOTIFY_ID
export const spotifyLinked = () => !!localStorage.getItem(TOK)

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export async function connectSpotify() {
  if (!SPOTIFY_ID) return toast('Spotify is not set up yet (needs a Spotify app ID)', '🎵')
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  localStorage.setItem('zeet:spotify-verifier', verifier)
  const q = new URLSearchParams({ client_id: SPOTIFY_ID, response_type: 'code', redirect_uri: redirect(), scope: SCOPES, code_challenge_method: 'S256', code_challenge: challenge })
  location.href = 'https://accounts.spotify.com/authorize?' + q
}

/** called on boot: finishes the Spotify sign-in if we came back from it */
export async function finishSpotifyLogin() {
  if (location.pathname !== '/spotify-callback') return
  const code = new URLSearchParams(location.search).get('code')
  const verifier = localStorage.getItem('zeet:spotify-verifier')
  history.replaceState(null, '', '/')
  if (!code || !verifier || !SPOTIFY_ID) return
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: SPOTIFY_ID, grant_type: 'authorization_code', code, redirect_uri: redirect(), code_verifier: verifier })
  })
  localStorage.removeItem('zeet:spotify-verifier')
  if (!r.ok) return toast('Spotify sign-in failed', '🎵')
  const j = await r.json()
  saveTok(j)
  toast('Spotify connected! Your music shows on your profile.', '🎵')
}

function saveTok(j: any) {
  const old = getTok()
  localStorage.setItem(TOK, JSON.stringify({ access: j.access_token, refresh: j.refresh_token || old?.refresh, exp: Date.now() + (j.expires_in - 60) * 1000 }))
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
    body: new URLSearchParams({ client_id: SPOTIFY_ID!, grant_type: 'refresh_token', refresh_token: t.refresh })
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

// ================= Steam (server route holds the API key) =================
export async function resolveSteam(input: string): Promise<string | null> {
  const s = input.trim()
  const m = s.match(/(\d{17})/)
  if (m) return m[1]
  const vanity = s.replace(/\/$/, '').split('/').pop() || ''
  const r = await fetch('/api/steam?resolve=' + encodeURIComponent(vanity)).catch(() => null)
  if (!r?.ok) return null
  return (await r.json()).steamid || null
}
async function pollSteam() {
  const me = app.get().me
  if (!me?.steam_id || !me.show_game) return
  const r = await fetch('/api/steam?id=' + me.steam_id).catch(() => null)
  if (!r?.ok) return
  const j = await r.json()
  const cur = me.game
  if (j.game) {
    if (!cur || cur.title !== j.game) updateProfile({ game: { title: j.game, platform: 'Steam', at: Date.now(), source: 'steam' } })
  } else if (cur?.source === 'steam') {
    updateProfile({ game: null })
  }
}

export function startNowPlaying() {
  pollSpotify()
  pollSteam()
  setInterval(() => !document.hidden && pollSpotify(), 25000)
  setInterval(() => !document.hidden && pollSteam(), 60000)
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
