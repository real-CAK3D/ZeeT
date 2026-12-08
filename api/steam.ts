// Vercel serverless route: /api/steam?id=<steamid64>  or  /api/steam?resolve=<vanity name>
// Needs the STEAM_API_KEY environment variable (free key: https://steamcommunity.com/dev/apikey).
// The friend's Steam profile + "Game details" must be public for the game to show.
const json = (body: unknown, status = 200, maxAge = 30) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${maxAge}, s-maxage=${maxAge}` }
  })

async function steam(path: string, key: string) {
  const r = await fetch(`https://api.steampowered.com/${path}&key=${key}`, { signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error('steam ' + r.status)
  return (await r.json()) as any
}

export async function GET(request: Request) {
  const key = process.env.STEAM_API_KEY
  if (!key) return json({ error: 'Steam not configured' }, 503, 300)
  const url = new URL(request.url)
  try {
    const resolve = url.searchParams.get('resolve')
    if (resolve) {
      if (!/^[A-Za-z0-9_-]{2,64}$/.test(resolve)) return json({ error: 'bad name' }, 400)
      const j = await steam(`ISteamUser/ResolveVanityURL/v1/?vanityurl=${resolve}`, key)
      return json({ steamid: j?.response?.success === 1 ? j.response.steamid : null }, 200, 3600)
    }
    const id = url.searchParams.get('id') || ''
    if (!/^\d{17}$/.test(id)) return json({ error: 'bad id' }, 400)
    const j = await steam(`ISteamUser/GetPlayerSummaries/v2/?steamids=${id}`, key)
    const p = j?.response?.players?.[0]
    return json({ game: p?.gameextrainfo || null, persona: p?.personaname || null, state: p?.personastate ?? null })
  } catch {
    // never echo the upstream error: it can contain the request URL with the key
    return json({ error: 'Steam is not responding' }, 502, 15)
  }
}
