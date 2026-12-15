// zt-verify: proves a social or gamer tag really belongs to the signed-in ZeeT account.
//  discord   : Discord tells us which accounts this person has linked and proven there
//  chesscom  : their code is in the Location box of their public Chess.com profile
//  minecraft : they're wearing the ZeeT skin made from their code
//  battlenet : a normal Battle.net sign-in (only when BATTLENET_ID and BATTLENET_SECRET are set)
// Sign-in tokens are used once and never saved.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { decode } from 'npm:fast-png@6.2.0'

const ZEET_DISCORD_APP = '1582169819631849506'
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })
const UA = { 'user-agent': 'ZeeT (zeetchat.vercel.app)' }
const get = (u: string, headers: Record<string, string> = {}) => fetch(u, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(10000) })

// Discord's name for a service -> ours
const MAP: Record<string, string> = {
  tiktok: 'tiktok', youtube: 'youtube', twitch: 'twitch', twitter: 'x', spotify: 'spotify', github: 'github', bluesky: 'bluesky', domain: 'website',
  playstation: 'psn', xbox: 'xbox', steam: 'steam', epicgames: 'epic', roblox: 'roblox'
}
async function youtubeName(id: string) {
  // Discord gives the channel's title; profiles need the @handle
  if (!/^UC[\w-]{22}$/.test(id)) return id
  const h = await get('https://www.youtube.com/channel/' + id, { 'accept-language': 'en' }).then((r) => r.text()).catch(() => '')
  return /"vanityChannelUrl":"https?:\/\/www\.youtube\.com\/@([^"\/]+)"/.exec(h)?.[1] || id
}
async function discordLinks(token: string) {
  if (!/^[\w.-]{20,200}$/.test(token)) throw new Error('bad token')
  const auth = { authorization: 'Bearer ' + token }
  const r = await get('https://discord.com/api/v10/oauth2/@me', auth)
  if (!r.ok) throw new Error("That Discord sign-in ran out. Tap Verify with Discord again.")
  const info = await r.json()
  if (info?.application?.id !== ZEET_DISCORD_APP || !info?.user?.id) throw new Error('That sign-in was not for ZeeT.')
  const c = await get('https://discord.com/api/v10/users/@me/connections', auth)
  if (!c.ok) throw new Error("Discord didn't share your linked accounts. Try again.")
  const out: { platform: string; name: string; ext: string; show: string }[] = [{ platform: 'discord', name: info.user.username, ext: info.user.id, show: info.user.username }]
  for (const x of (await c.json()) as { id: string; name: string; type: string; verified: boolean; revoked?: boolean }[]) {
    const platform = MAP[x.type]
    if (!platform || !x.verified || x.revoked || !x.name || out.some((o) => o.platform === platform)) continue
    out.push({ platform, name: platform === 'spotify' ? x.id : x.name, ext: x.id, show: x.name })
  }
  return out
}

const PALETTE = [[255, 255, 255], [255, 209, 102], [255, 95, 176], [46, 230, 197]]
async function shirt(code: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)))
  return Array.from({ length: 16 }, (_, i) => PALETTE[(h[i >> 2] >> ((i % 4) * 2)) & 3])
}
async function wearing(name: string, code: string) {
  const p = await get('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(name))
  if (p.status === 404 || p.status === 204) throw new Error("There's no Minecraft Java account with that name.")
  if (!p.ok) throw new Error("Minecraft isn't answering rn. Try again in a minute.")
  const who = await p.json()
  const s = await get('https://sessionserver.mojang.com/session/minecraft/profile/' + who.id)
  if (!s.ok) throw new Error('Minecraft is catching up. Wait a minute and try again.')
  const tex = (await s.json()).properties?.find((x: { name: string }) => x.name === 'textures')?.value
  const url = tex && JSON.parse(atob(tex)).textures?.SKIN?.url
  const id = /^https?:\/\/textures\.minecraft\.net\/texture\/([0-9a-f]+)$/.exec(url || '')?.[1]
  if (!id) return null
  const img = decode(new Uint8Array(await (await get('https://textures.minecraft.net/texture/' + id)).arrayBuffer()))
  if (img.width !== 64 || img.height !== 64) return null
  const px = (x: number, y: number) => {
    const i = y * 64 + x
    if (img.palette) return img.palette[img.data[i]]
    return [0, 1, 2].map((c) => img.data[i * img.channels + c])
  }
  const want = await shirt(code)
  const ok = want.every((c, i) => { const q = px(20 + (i % 8), 24 + (i >> 3)); return q && c.every((v, k) => Math.abs(v - q[k]) < 14) })
  return ok ? { name: who.name as string, id: who.id as string } : null
}

const BN = { id: Deno.env.get('BATTLENET_ID') || '', secret: Deno.env.get('BATTLENET_SECRET') || '', back: 'https://zeetchat.vercel.app/link/battlenet' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const { data: u } = await sb.auth.getUser((req.headers.get('authorization') || '').replace(/^Bearer /, ''))
  if (!u?.user) return json({ error: 'sign in' }, 401)
  const me = u.user.id
  const { data: prof } = await sb.from('zt_profiles').select('banned_at').eq('id', me).maybeSingle()
  if (!prof || prof.banned_at) return json({ error: 'not allowed' }, 403)
  const b = await req.json().catch(() => ({}))
  const save = async (platform: string, name: string, ext: string, method: string) => {
    const { error } = await sb.rpc('zt_link_save', { p_user: me, p_platform: platform, p_name: name, p_ext: ext, p_method: method })
    if (error) { console.error(platform, error.message); throw new Error("We're cooked. Try again?") }
  }
  try {
    if (b.do === 'ways') return json({ battlenet: !!(BN.id && BN.secret) })
    if (b.do === 'discord') {
      const links = await discordLinks(String(b.token || ''))
      if (!Array.isArray(b.picks)) return json({ links: links.map(({ platform, show }) => ({ platform, name: show })) })
      const done: string[] = []
      for (const l of links) if (b.picks.includes(l.platform)) { await save(l.platform, l.platform === 'youtube' ? await youtubeName(l.ext) : l.name, l.ext, 'discord'); done.push(l.platform) }
      return json({ done })
    }
    if (b.do === 'check') {
      const { data: c } = await sb.from('zt_link_checks').select('*').eq('user_id', me).eq('platform', String(b.platform)).maybeSingle()
      if (!c) return json({ error: 'Get a code first' }, 400)
      if (c.platform === 'chesscom') {
        const r = await get('https://api.chess.com/pub/player/' + encodeURIComponent(c.name.toLowerCase()))
        if (r.status === 404) return json({ error: "There's no Chess.com account with that name." }, 400)
        if (!r.ok) return json({ error: "Chess.com isn't answering rn. Try again in a minute." }, 400)
        const p = await r.json()
        if (!String(p.location || '').toUpperCase().includes(c.code)) return json({ error: `${c.code} isn't in your Location yet. Chess.com can take a while to update, so try again later.` }, 400)
        await save('chesscom', String(p.url || '').split('/').pop() || c.name, String(p.player_id), 'code')
        return json({ done: ['chesscom'] })
      }
      if (c.platform === 'minecraft') {
        const w = await wearing(c.name, c.code)
        if (!w) return json({ error: `${c.name} isn't wearing the ZeeT skin yet. It can take a minute or two to show up.` }, 400)
        await save('minecraft', w.name, w.id, 'skin')
        return json({ done: ['minecraft'] })
      }
      return json({ error: 'Staff check that one' }, 400)
    }
    if (b.do === 'battlenet') {
      if (!BN.id || !BN.secret) return json({ error: "Battle.net sign-in isn't set up yet" }, 400)
      if (!b.code) return json({ url: 'https://oauth.battle.net/authorize?' + new URLSearchParams({ client_id: BN.id, response_type: 'code', scope: 'openid', redirect_uri: BN.back, state: String(b.state || '').slice(0, 80) }) })
      const t = await fetch('https://oauth.battle.net/token', { method: 'POST', headers: { ...UA, authorization: 'Basic ' + btoa(BN.id + ':' + BN.secret), 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: String(b.code), redirect_uri: BN.back }) })
      if (!t.ok) return json({ error: "Battle.net didn't accept that sign-in. Try again." }, 400)
      const i = await (await get('https://oauth.battle.net/userinfo', { authorization: 'Bearer ' + (await t.json()).access_token })).json()
      const tag = i.battletag || i.battle_tag
      if (!tag || !i.sub) return json({ error: "Battle.net didn't send a BattleTag." }, 400)
      await save('battlenet', tag, String(i.sub), 'login')
      return json({ done: ['battlenet'] })
    }
    return json({ error: 'unknown' }, 400)
  } catch (e) {
    return json({ error: (e as Error).name === 'TimeoutError' ? 'That site is slow rn. Try again.' : (e as Error).message }, 400)
  }
})
