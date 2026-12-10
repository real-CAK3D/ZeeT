// zt-gif: GIF search for ZeeT chats, through KLIPY (Tenor's API shut down June 30, 2026; GIPHY is paid).
// The KLIPY app key lives in the creators' keys vault (zt_admin_services, name starting "KLIPY"), so it never
// reaches the browser. Signed-in users only. content_filter=high keeps it kid-safe. Results cached 30 min per query.
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })

type Gif = { id: string; url: string; preview: string; w: number; h: number }
const cache = new Map<string, { at: number; gifs: Gif[] }>()
let keyCache: { at: number; key: string | null } = { at: 0, key: null }

async function appKey() {
  if (Date.now() - keyCache.at < 5 * 60 * 1000) return keyCache.key
  const { data } = await sb.from('zt_admin_services').select('key_value').ilike('name', 'KLIPY%').limit(1).maybeSingle()
  keyCache = { at: Date.now(), key: (data?.key_value || '').trim() || null }
  return keyCache.key
}

// KLIPY's docs don't spell out the item fields, so pick sizes defensively: file.<size>.<format>.url
type Any = Record<string, unknown>
const obj = (v: unknown): Any | null => (v && typeof v === 'object' ? (v as Any) : null)
function media(file: Any | null, sizes: string[]) {
  for (const s of sizes) {
    const sz = obj(file?.[s])
    for (const f of ['gif', 'webp']) {
      const m = obj(sz?.[f])
      if (m && typeof m.url === 'string') return { url: m.url as string, w: Number(m.width) || 0, h: Number(m.height) || 0 }
    }
  }
  return null
}
function parse(body: unknown): Gif[] {
  const d = obj(obj(body)?.data)
  const list = (Array.isArray(d?.data) ? d!.data : Array.isArray(obj(body)?.data) ? obj(body)!.data : []) as unknown[]
  const out: Gif[] = []
  for (const it of list) {
    const o = obj(it)
    if (!o || o.type === 'ad') continue
    const file = obj(o.file) || obj(o.files)
    const big = media(file, ['md', 'hd', 'sm'])
    const small = media(file, ['sm', 'xs', 'md']) || big
    if (!big || !small) continue
    if (!big.url.startsWith('https://') || !small.url.startsWith('https://')) continue
    out.push({ id: String(o.id ?? o.slug ?? big.url), url: big.url, preview: small.url, w: big.w, h: big.h })
  }
  return out
}

async function hash(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('zeet-gif:' + s))
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await sb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'sign in' }, 401)

  let q = ''
  try { q = String((await req.json())?.q || '') } catch { q = new URL(req.url).searchParams.get('q') || '' }
  q = q.trim().toLowerCase().slice(0, 60)

  const hit = cache.get(q)
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return json({ gifs: hit.gifs })

  const key = await appKey()
  if (!key) return json({ gifs: [], error: 'nokey' })
  const cid = await hash(u.user.id)
  const params = new URLSearchParams({ page: '1', per_page: '24', customer_id: cid, locale: 'us', content_filter: 'high', format_filter: 'gif,webp' })
  if (q) params.set('q', q)
  const url = `https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${q ? 'search' : 'trending'}?${params}`
  try {
    const r = await fetch(url)
    if (!r.ok) return json({ gifs: [], error: r.status === 429 ? 'Too many GIF searches right now. Try again soon' : 'GIF search failed (' + r.status + ')' })
    const gifs = parse(await r.json())
    cache.set(q, { at: Date.now(), gifs })
    if (cache.size > 300) cache.delete(cache.keys().next().value!)
    return json({ gifs })
  } catch (e) {
    return json({ gifs: [], error: 'GIF search failed' }, 502)
  }
})
