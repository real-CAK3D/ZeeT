// zt-turn: relay (TURN) servers for calls and Bot Room voice.
// Phones on mobile data, and Android phones on the same Wi-Fi, often can't reach each other directly, so
// the video has to go through a relay. We use Cloudflare's TURN service. Its key ID and API token live in the
// creators' keys vault (zt_admin_services row "Cloudflare TURN"), so they never reach the browser: this function
// trades them for short-lived relay passwords. Signed-in users only. No key yet, or this month's relay use is
// past 900 GB (zt_relay_usage, reported by the phones) = empty list, so calls only connect directly.
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })

const TTL = 2 * 3600 // short, so the 900 GB stop takes effect within a couple of hours
let cache: { at: number; servers: unknown[] } = { at: 0, servers: [] }
let keyCache: { at: number; id: string; token: string } = { at: 0, id: '', token: '' }

async function keys() {
  if (Date.now() - keyCache.at < 5 * 60 * 1000) return keyCache
  const { data } = await sb.from('zt_admin_services').select('key_value, secret_value').ilike('name', 'Cloudflare TURN%').limit(1).maybeSingle()
  keyCache = { at: Date.now(), id: (data?.key_value || '').trim(), token: (data?.secret_value || '').trim() }
  return keyCache
}

async function relay(): Promise<{ servers: unknown[]; error?: string }> {
  // one set of passwords is shared for 30 minutes (each lasts 2 hours)
  if (cache.servers.length && Date.now() - cache.at < 30 * 60 * 1000) return { servers: cache.servers }
  const k = await keys()
  if (!k.id || !k.token) return { servers: [], error: 'nokey' }
  const base = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(k.id)}/credentials`
  const opt = { method: 'POST', headers: { authorization: `Bearer ${k.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: TTL }) }
  let r = await fetch(`${base}/generate-ice-servers`, opt)
  if (r.status === 404) r = await fetch(`${base}/generate`, opt) // older endpoint
  if (!r.ok) return { servers: [], error: `cloudflare ${r.status}` }
  const body = await r.json()
  const raw = Array.isArray(body?.iceServers) ? body.iceServers : body?.iceServers ? [body.iceServers] : []
  // keep only turn: entries that browsers accept (Cloudflare also lists a port-53 one some browsers block)
  const servers = raw
    .map((s: { urls: string | string[]; username?: string; credential?: string }) => ({ ...s, urls: (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => !/:53\b/.test(u)) }))
    .filter((s: { urls: string[] }) => s.urls.length)
  cache = { at: Date.now(), servers }
  return { servers }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /i, '')
  const { data: u } = await sb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'signin' }, 401)
  try {
    // monthly budget: past 900 GB the relay pauses (Cloudflare's free allowance is 1,000 GB), so we never pay
    const { data: use } = await sb.rpc('zt_relay_month')
    if (use && Number(use.bytes) >= Number(use.cap)) return json({ iceServers: [], ttl: 3600, error: 'cap' })
    const { servers, error } = await relay()
    return json({ iceServers: servers, ttl: TTL, error })
  } catch (e) {
    return json({ iceServers: [], error: String(e) })
  }
})
