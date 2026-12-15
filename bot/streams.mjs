// ZeeT Bot: who's live on YouTube, Twitch or TikTok? Every 3 minutes, only for accounts people proved are
// theirs and only if they let ZeeT show it. Reads public pages; if a site can't be read, nothing changes.
const UA = { 'user-agent': 'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0 Safari/537.36', 'accept-language': 'en' }
const get = async (u) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(r.status); return r.text() }

// each returns { title, platform, url } when live, null when not, and throws when we can't tell
export const CHECK = {
  async youtube(ch) {
    if (!/^UC[\w-]{22}$/.test(ch)) return null
    const t = await get(`https://www.youtube.com/channel/${ch}/live`)
    if (!/"isLive":true/.test(t) || /"isUpcoming":true/.test(t)) return null
    const id = /"currentVideoEndpoint":.{0,600}?"videoId":"([\w-]{11})"/s.exec(t)?.[1]
    if (!id) throw new Error('youtube: no video id')
    const o = JSON.parse(await get(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`))
    return { title: o.title, platform: 'YouTube', url: `https://www.youtube.com/watch?v=${id}` }
  },
  async twitch(login) {
    if (!/^\w{3,25}$/.test(login)) return null
    const up = await get('https://decapi.me/twitch/uptime/' + login)
    if (/offline/i.test(up)) return null
    if (!/\d+ (second|minute|hour|day|week)/.test(up)) throw new Error('twitch: ' + up.slice(0, 40))
    return { title: (await get('https://decapi.me/twitch/title/' + login)).trim() || 'Live now', platform: 'Twitch', url: 'https://www.twitch.tv/' + login }
  },
  async tiktok(name) {
    if (!/^[\w.]{2,24}$/.test(name)) return null
    const m = /<script id="SIGI_STATE"[^>]*>(.*?)<\/script>/s.exec(await get(`https://www.tiktok.com/@${name}/live`))
    if (!m) throw new Error('tiktok: no data')
    const i = JSON.parse(m[1]).LiveRoom?.liveRoomUserInfo
    if (i?.liveRoom?.status !== 2) return null
    return { title: i.liveRoom.title || 'Live now', platform: 'TikTok', url: `https://www.tiktok.com/@${name}/live` }
  }
}
export function setupStreams({ rpc, log }) {
  let busy = false
  async function sweep() {
    if (busy) return
    busy = true
    try {
      for (const t of (await rpc('zt_bot_live_targets', {})) || []) {
        let live = null, unsure = false
        for (const p of ['twitch', 'youtube', 'tiktok']) {
          if (!t.at[p] || live) continue
          try { live = await CHECK[p](String(t.at[p]).replace(/^@/, '')) } catch (e) { unsure = true; log('! live check', p, e.message) }
        }
        if (live || !unsure) await rpc('zt_bot_live_set', { p_user: t.id, p_live: live })
        await new Promise((r) => setTimeout(r, 1000))
      }
    } catch (e) { log('! streams', e.message) } finally { busy = false }
  }
  return () => { sweep(); setInterval(sweep, 3 * 60000) }
}
