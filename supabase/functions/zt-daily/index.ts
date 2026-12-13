// zt-daily: today's quote and joke for the bots to say. Fetched once a day (UTC) from ZenQuotes and icanhazdadjoke
// (no user data is sent to either), checked against a word filter, and cached in zt_daily_lines. Signed-in users only.
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })
const BAD = /\b(kill|die|dead|death|sex|drunk|beer|wine|drug|hell|damn|gun|blood|suicide|hate|stupid|fat|ugly|wife|husband|divorce|nazi|war)\b/i
const clean = (s: unknown, max = 220) => (typeof s === 'string' && s.length > 3 && s.length <= max && !BAD.test(s) ? s.replace(/\s+/g, ' ').trim() : null)

async function fetchJson(url: string, headers: Record<string, string> = {}) {
  try { const r = await fetch(url, { headers: { 'user-agent': 'ZeeT daily lines', ...headers }, signal: AbortSignal.timeout(6000) }); return r.ok ? await r.json() : null } catch { return null }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await sb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'sign in' }, 401)
  const day = new Date().toISOString().slice(0, 10)
  const { data: have } = await sb.from('zt_daily_lines').select('day, quote, author, joke').eq('day', day).maybeSingle()
  if (have) return json(have)
  const zq = await fetchJson('https://zenquotes.io/api/today')
  let quote = clean(zq?.[0]?.q), author = quote ? clean(zq?.[0]?.a, 60) : null
  let joke: string | null = null
  for (let i = 0; i < 4 && !joke; i++) joke = clean((await fetchJson('https://icanhazdadjoke.com/', { accept: 'application/json' }))?.joke)
  if (!quote) author = null
  const row = { day, quote, author, joke }
  await sb.from('zt_daily_lines').upsert(row, { onConflict: 'day', ignoreDuplicates: true })
  return json(row)
})
