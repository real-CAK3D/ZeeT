// zt-discord: finishes "Connect Discord". The app signs in with Discord (identify scope only) and
// sends us the short-lived Discord access token. We ask Discord who it belongs to, check it was
// made for ZeeT's own Discord app, and save that Discord ID on the signed-in ZeeT profile.
// No Discord secret is needed, and the token is never stored.
import { createClient } from 'npm:@supabase/supabase-js@2'

const ZEET_DISCORD_APP = '1582169819631849506'
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await sb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'sign in' }, 401)

  const body = await req.json().catch(() => ({}))
  const token = typeof body.access_token === 'string' ? body.access_token : ''
  if (!/^[\w.-]{20,200}$/.test(token)) return json({ error: 'bad token' }, 400)

  // who is this token for, and which app made it?
  const r = await fetch('https://discord.com/api/v10/oauth2/@me', { headers: { authorization: 'Bearer ' + token } })
  if (!r.ok) return json({ error: "Discord didn't accept that sign-in. Try again." }, 400)
  const info = await r.json()
  if (info?.application?.id !== ZEET_DISCORD_APP) return json({ error: 'That sign-in was not for ZeeT.' }, 400)
  const d = info?.user
  if (!d?.id || !/^[0-9]{17,20}$/.test(d.id)) return json({ error: 'No Discord account in that sign-in.' }, 400)
  const name = String(d.global_name || d.username || '').slice(0, 64) || null

  // one ZeeT account per Discord account: take it off any other profile first
  await sb.from('zt_profiles').update({ discord_id: null, discord_verified: false, discord_name: null, presence_at: null }).eq('discord_id', d.id).neq('id', u.user.id)
  const { error } = await sb.from('zt_profiles').update({ discord_id: d.id, discord_verified: true, discord_name: name }).eq('id', u.user.id)
  if (error) return json({ error: "We're cooked. Try again?" }, 500)
  return json({ id: d.id, name })
})
