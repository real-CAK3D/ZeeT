import { app, updateProfile, toast, refreshMe } from './app'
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

/** ZeeT's own Spotify app is CAK3D's: Spotify only lets 5 named people into a dev app, so everyone
 *  else brings their own free Spotify app (Client ID), which always wins. */
const ownsSharedSpotify = () => app.get().me?.handle === 'cak3d'
export const spotifyClientId = () => myKeys().spotify_client_id || (ownsSharedSpotify() ? SHARED_SPOTIFY_ID : '') || ''
export const sharedSpotify = () => !!SHARED_SPOTIFY_ID && ownsSharedSpotify()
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

/** what ZeeT can see on this Steam profile right now */
export async function checkSteam(id: string): Promise<{ ok: boolean; persona?: string | null; game?: string | null; why?: string }> {
  const r = await steamFetch('id=' + id)
  if (!r) return { ok: false, why: 'No connection' }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) return { ok: false, why: r.status === 503 ? 'Add your Steam key first (step 3)' : j.error || 'Steam is not responding' }
  if (!j.persona) return { ok: false, why: 'Steam found no public profile with that ID. Check step 1 (Public profile)' }
  return { ok: true, persona: j.persona, game: j.game }
}

// ================= Connect Discord (verified sign-in) =================
// Signs in with Discord (identify only: your Discord ID and name). The zt-discord edge function
// checks the sign-in with Discord and saves the ID, so nobody can link someone else's account.
// The Redirect in the Discord Developer Portal (OAuth2) must be exactly <site>/discord.
export const DISCORD_APP = '1582169819631849506'
const DISCORD_STATE = 'zeet:discord-state'
const discordRedirect = () => location.origin + '/discord'
const DISCORD_LINKS = 'zeet:discord-links'
/** links: also ask which accounts they've proven on Discord, to verify socials and gamer tags */
export function connectDiscord(links?: boolean | unknown) {
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  localStorage.setItem(DISCORD_STATE, state)
  if (links === true) localStorage.setItem(DISCORD_LINKS, '1')
  else localStorage.removeItem(DISCORD_LINKS)
  const q = new URLSearchParams({ client_id: DISCORD_APP, response_type: 'token', redirect_uri: discordRedirect(), scope: links === true ? 'identify connections' : 'identify role_connections.write', state })
  location.href = 'https://discord.com/oauth2/authorize?' + q
}
type DiscordReturn = { token?: string; error?: string }
/** on boot, before anything else touches the URL: grab Discord's answer and clean the address bar */
export function takeDiscordReturn(): DiscordReturn | null {
  if (location.pathname !== '/discord') return null
  const h = new URLSearchParams(location.hash.slice(1) || location.search.slice(1))
  history.replaceState(null, '', '/')
  const want = localStorage.getItem(DISCORD_STATE)
  localStorage.removeItem(DISCORD_STATE)
  if (h.get('error')) return { error: h.get('error') === 'access_denied' ? 'Discord connect cancelled' : 'Discord said no. Try again.' }
  if (!want || h.get('state') !== want) return { error: "That Discord sign-in didn't come from this device. Try again from Settings." }
  const token = h.get('access_token')
  return token ? { token } : { error: 'Discord sent no sign-in. Try again.' }
}
/** after boot (signed in): hand the token to zt-discord to check and save */
export async function finishDiscordLogin(ret: DiscordReturn | null) {
  if (!ret) return
  if (ret.error || !ret.token) return toast(ret.error || 'Discord connect failed', '💬')
  if (!app.get().me) return toast('Sign in to ZeeT first, then connect Discord', '💬')
  const { data, error } = await sb.functions.invoke('zt-discord', { body: { access_token: ret.token } })
  if (error || !data?.id) {
    let msg = "We're cooked. Try again?"
    try { msg = (await (error as any)?.context?.json())?.error || msg } catch {}
    return toast(msg, '💬')
  }
  await refreshMe()
  if (localStorage.getItem(DISCORD_LINKS)) {
    localStorage.removeItem(DISCORD_LINKS)
    return (await import('../ui/Verify')).offerLinks(ret.token)
  }
  if (data.roles) toast('Your ZeeT level is on Discord now. Linked roles in ZeeT Chat can see it.', '🔗')
  toast(`Discord connected${data.name ? ' as ' + data.name : ''}. Bet. Join ZeeT Chat so ZeeT Bot can show your games.`, '🎮')
}
/** Discord opens /discord-roles when someone wants a role that needs ZeeT: send them through Connect Discord */
const ROLES_ASK = 'zeet:discord-roles'
export function takeRolesAsk() {
  if (location.pathname.replace(/\/$/, '') !== '/discord-roles') return
  history.replaceState(null, '', '/')
  sessionStorage.setItem(ROLES_ASK, '1')
}
export function finishRolesAsk() {
  if (!sessionStorage.getItem(ROLES_ASK) || !app.get().me) return
  sessionStorage.removeItem(ROLES_ASK)
  connectDiscord()
}
export async function disconnectDiscord() {
  const { error } = await sb.rpc('zt_discord_unlink')
  if (error) return toast("We're cooked. Try again?", '💬')
  await refreshMe()
  toast('Discord disconnected', '💬')
}

// ================= Discord: Xbox, PlayStation, PC games, Spotify =================
// ZeeT Bot (in the ZeeT Chat server) is the main way: it writes these straight to the card, app open or not.
// Lanyard is only a quiet backup for someone ZeeT Bot can't see who happens to be in Lanyard's server, with their
// Xbox / PlayStation accounts connected in Discord and "Display on profile" on.
const DISCORD_PLATFORM: Record<string, string> = { xbox: 'Xbox', ps4: 'PlayStation', ps5: 'PlayStation', desktop: 'PC', samsung: 'Mobile', ios: 'Mobile', android: 'Mobile', embedded: 'PC' }
export type DiscordCheck = { ok: boolean; why?: string; game?: string; platform?: string; song?: string }
/** ZeeT Bot saw this account online in the last few minutes? (it only sees ZeeT Chat members) */
const seenLately = (at?: string | null) => !!at && Date.now() - Date.parse(at) < 3 * 60e3
export async function checkDiscord(): Promise<DiscordCheck> {
  const me = app.get().me
  if (!me?.discord_id) return { ok: false }
  const { data } = await sb.from('zt_profiles').select('presence_at, game, listening').eq('id', me.id).maybeSingle()
  if (seenLately(data?.presence_at)) {
    const g = data!.game as any, l = data!.listening as any
    return { ok: true, game: g?.title, platform: g?.platform, song: l?.track ? `${l.track} · ${l.artist}` : undefined }
  }
  return checkLanyard(me.discord_id)
}
async function checkLanyard(id: string): Promise<DiscordCheck> {
  const r = await fetch('https://api.lanyard.rest/v1/users/' + id).catch(() => null)
  if (!r) return { ok: false, why: 'offline' }
  const j = await r.json().catch(() => null)
  if (!j?.success) return { ok: false, why: 'not seen' }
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
  if (!me?.discord_id || (!me.show_game && !me.show_listening && me.show_streaming === false)) return
  // ZeeT Bot has them: it already keeps the card live, so nobody else gets asked
  const { data: seen } = await sb.from('zt_profiles').select('presence_at').eq('id', me.id).maybeSingle()
  if (seenLately(seen?.presence_at)) return
  const r = await fetch('https://api.lanyard.rest/v1/users/' + me.discord_id).catch(() => null)
  const j = r?.ok ? await r.json().catch(() => null) : null
  if (!j?.success) return
  const d = j.data
  const patch: { game?: any; listening?: any; streaming?: any } = {}

  // game: Steam (if it sees one) wins; a hand-set game stays for 20 minutes
  // skip Discord apps you said aren't games (like a work timer)
  const ignore = new Set((me.np_ignore || []).map((x) => x.toLowerCase()))
  const act = (d.activities || []).find((a: any) => a.type === 0 && !ignore.has(String(a.name).toLowerCase()) && !ignore.has(String(a.application_id)))
  const cur = me.game
  const manualFresh = cur?.source === 'manual' && Date.now() - cur.at < 20 * 60 * 1000
  if (me.show_game && !steamGame && !manualFresh) {
    if (act) {
      const platform = DISCORD_PLATFORM[act.platform || 'desktop'] || 'PC'
      // rich presence: what they're doing in the game, and when they started (Discord's own start time if it has one)
      const detail = [act.details, act.state].filter((x: unknown) => typeof x === 'string' && x).join(' · ').slice(0, 80) || undefined
      const started = Number(act.timestamps?.start) || 0
      const same = cur && cur.title === act.name && cur.platform === platform
      const at = started > 0 && started <= Date.now() ? started : same ? cur!.at : Date.now()
      if (!same || cur!.detail !== detail || (started && cur!.at !== at)) patch.game = { title: act.name, platform, at, source: 'discord', ...(detail ? { detail } : {}) }
    } else if (cur?.source === 'discord') patch.game = null
  }

  // streaming: Discord's "Streaming" activity (Twitch / YouTube link)
  if (me.show_streaming !== false) {
    const st = (d.activities || []).find((a: any) => a.type === 1)
    const cs = me.streaming
    if (st) {
      const url = typeof st.url === 'string' && st.url.startsWith('https://') ? st.url : undefined
      const platform = /youtube/i.test(url || st.name) ? 'YouTube' : /twitch/i.test(url || st.name) ? 'Twitch' : st.name || 'Live'
      const title = String(st.details || st.state || 'Live now').slice(0, 120)
      if (!cs || cs.title !== title || cs.url !== url) patch.streaming = { title, platform, url, at: Date.now(), source: 'discord' }
    } else if (cs?.source === 'discord') patch.streaming = null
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

export const STREAM_PLATFORMS = ['Twitch', 'YouTube', 'TikTok', 'Kick', 'Other']
export const PLATFORMS = ['PC', 'Steam', 'PlayStation', 'Xbox', 'Nintendo Switch', 'Mobile', 'Roblox', 'Epic Games', 'Battle.net', 'VR', 'Browser', 'Other']
export const PLATFORM_ICON: Record<string, string> = {
  PC: '🖥️', Steam: '🚂', PlayStation: '🎮', Xbox: '❎', 'Nintendo Switch': '🍄', Mobile: '📱', Roblox: '🧱', 'Epic Games': '⚡', 'Battle.net': '⚔️', VR: '🥽', Browser: '🌐', Other: '🕹️'
}
export { GAMES } from './games'
