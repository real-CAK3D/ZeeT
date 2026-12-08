// Vercel serverless route: /api/steam?id=<steamid64>  or  /api/steam?resolve=<vanity name>
// Needs the STEAM_API_KEY environment variable (free key: https://steamcommunity.com/dev/apikey).
// The friend's Steam profile + "Game details" must be public for the game to show.
export async function GET(request: Request) {
  const key = process.env.STEAM_API_KEY
  const url = new URL(request.url)
  const headers = { 'content-type': 'application/json', 'cache-control': 'public, max-age=30' }
  if (!key) return new Response(JSON.stringify({ error: 'Steam not configured' }), { status: 503, headers })
  const resolve = url.searchParams.get('resolve')
  if (resolve) {
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(resolve)) return new Response('{"error":"bad name"}', { status: 400, headers })
    const r = await fetch(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${resolve}`)
    const j: any = await r.json()
    return new Response(JSON.stringify({ steamid: j?.response?.success === 1 ? j.response.steamid : null }), { headers })
  }
  const id = url.searchParams.get('id') || ''
  if (!/^\d{17}$/.test(id)) return new Response('{"error":"bad id"}', { status: 400, headers })
  const r = await fetch(`https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${id}`)
  const j: any = await r.json()
  const p = j?.response?.players?.[0]
  return new Response(JSON.stringify({ game: p?.gameextrainfo || null, persona: p?.personaname || null, state: p?.personastate ?? null }), { headers })
}
