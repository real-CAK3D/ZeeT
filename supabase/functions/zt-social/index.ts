// zt-social: recent YouTube uploads for a profile's linked channel, no API key needed.
// The app calls it (signed in) only when someone taps "Recent videos" on a profile card.
// Results are cached for 6 hours in zt_social_cache so a popular profile doesn't hammer YouTube.
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; ZeeTChat/1.0)', 'accept-language': 'en' }

function unescape(s: string) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

async function channelId(handle: string): Promise<string | null> {
  if (/^UC[\w-]{22}$/.test(handle)) return handle
  const r = await fetch(`https://www.youtube.com/@${encodeURIComponent(handle)}`, { headers: UA })
  if (!r.ok) return null
  const html = await r.text()
  const m = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(html) || /"externalId":"(UC[\w-]{22})"/.exec(html) || /"channelId":"(UC[\w-]{22})"/.exec(html)
  return m ? m[1] : null
}

async function uploads(id: string) {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: UA })
  if (!r.ok) return []
  const xml = await r.text()
  const out: { id: string; title: string; at: string }[] = []
  for (const e of xml.split('<entry>').slice(1, 7)) {
    const vid = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(e)?.[1]
    const title = /<title>([\s\S]*?)<\/title>/.exec(e)?.[1]
    const at = /<published>([^<]+)<\/published>/.exec(e)?.[1]
    if (vid && title) out.push({ id: vid, title: unescape(title).slice(0, 140), at: at || '' })
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  // signed-in ZeeT users only
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /, '')
  const { data: u } = await sb.auth.getUser(jwt)
  if (!u?.user) return json({ error: 'sign in' }, 401)

  const url = new URL(req.url)
  // short share links (vm.tiktok.com/...): find the real address. Only these sites, and only a few hops.
  const go = url.searchParams.get('go')
  if (go) {
    const OK = /^(vm\.tiktok\.com|vt\.tiktok\.com|www\.tiktok\.com|on\.soundcloud\.com|soundcloud\.com|spotify\.link|spotify\.app\.link|open\.spotify\.com|fb\.watch|www\.facebook\.com|m\.facebook\.com|pin\.it|api\.pinterest\.com|www\.pinterest\.com)$/
    try {
      let at = new URL(go)
      for (let i = 0; i < 6; i++) {
        if (at.protocol !== 'https:' || !OK.test(at.hostname)) return json({ error: 'not a share link' }, 400)
        const r = await fetch(at, { redirect: 'manual', headers: UA, signal: AbortSignal.timeout(8000) })
        await r.body?.cancel()
        const next = r.headers.get('location')
        if (!next) break
        at = new URL(next, at)
        // a login wall still carries the real page
        if (/login/.test(at.pathname) && at.searchParams.get('next')) at = new URL(at.searchParams.get('next')!)
      }
      if (!OK.test(at.hostname)) return json({ error: 'not a share link' }, 400)
      return json({ url: at.href })
    } catch { return json({ error: "Couldn't open that link" }, 400) }
  }
  const raw = (url.searchParams.get('yt') || '').trim()
  const handle = raw.replace(/^https?:\/\/(www\.)?youtube\.com\//, '').replace(/^@/, '').replace(/^channel\//, '').replace(/[/?#].*$/, '')
  if (!/^[\w.-]{1,100}$/.test(handle)) return json({ error: 'bad handle' }, 400)

  const key = 'yt:' + handle.toLowerCase()
  const { data: hit } = await sb.from('zt_social_cache').select('data, at').eq('key', key).maybeSingle()
  if (hit && Date.now() - Date.parse(hit.at) < 6 * 3600 * 1000) return json(hit.data)

  try {
    const id = await channelId(handle)
    const data = { channel: id, videos: id ? await uploads(id) : [] }
    await sb.from('zt_social_cache').upsert({ key, data, at: new Date().toISOString() })
    return json(data)
  } catch (e) {
    return json({ error: String(e).slice(0, 200), videos: [] }, 502)
  }
})
