// Turns a link into something we can play or show inside ZeeT. Nothing loads until you tap it
// (ui/Embed.tsx), so just seeing a message never tells TikTok, Meta or anyone else you looked.
export type Embed = { id: string; name: string; what: string; color: string; slug: string; src: string; url: string; ratio?: string; height?: number; resolve?: boolean; card?: boolean }

// On Android, open social links in that app (right on the profile or post) instead of the website.
// If the app isn't installed, the phone falls back to the normal link.
const APPS: [RegExp, string][] = [
  [/(^|\.)tiktok\.com$/, 'com.zhiliaoapp.musically'], [/(^|\.)instagram\.com$/, 'com.instagram.android'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'com.google.android.youtube'],
  [/(^|\.)(x|twitter)\.com$/, 'com.twitter.android'], [/(^|\.)twitch\.tv$/, 'tv.twitch.android.app'], [/^open\.spotify\.com$/, 'com.spotify.music'],
  [/(^|\.)snapchat\.com$/, 'com.snapchat.android'], [/(^|\.)facebook\.com$/, 'com.facebook.katana'], [/(^|\.)threads\.(net|com)$/, 'com.instagram.barcelona']
]
export function appLink(url: string) {
  if (!/Android/i.test(navigator.userAgent)) return url
  try {
    const u = new URL(url)
    const pkg = APPS.find(([r]) => r.test(u.hostname.toLowerCase()))?.[1]
    if (!pkg || u.protocol !== 'https:') return url
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=${pkg};S.browser_fallback_url=${encodeURIComponent(url)};end`
  } catch { return url }
}

const P: Record<string, [name: string, color: string, slug: string]> = {
  youtube: ['YouTube', '#ff0000', 'youtube'], twitch: ['Twitch', '#9146ff', 'twitch'], tiktok: ['TikTok', '#111', 'tiktok'], spotify: ['Spotify', '#1db954', 'spotify'],
  soundcloud: ['SoundCloud', '#ff5500', 'soundcloud'], bandlab: ['BandLab', '#f12c18', 'bandlab'], instagram: ['Instagram', '#e1306c', 'instagram'], facebook: ['Facebook', '#0866ff', 'facebook'],
  threads: ['Threads', '#111', 'threads'], x: ['X', '#111', 'x'], bluesky: ['Bluesky', '#0085ff', 'bluesky'], pinterest: ['Pinterest', '#e60023', 'pinterest'], vimeo: ['Vimeo', '#1ab7ea', 'vimeo'],
  applemusic: ['Apple Music', '#fa243c', 'applemusic'], deezer: ['Deezer', '#a238ff', 'deezer'], kick: ['Kick', '#137a08', 'kick'], streamable: ['Streamable', '#0f90fa', 'streamable'], reddit: ['Reddit', '#ff4500', 'reddit']
}
const mk = (id: string, what: string, url: string, src: string, o: Partial<Embed> = {}): Embed => ({ id, name: P[id][0], color: P[id][1], slug: P[id][2], what, url, src, ratio: o.height ? undefined : '16 / 9', ...o })
const e = encodeURIComponent
const TALL = { ratio: '9 / 16' }

export function parseEmbed(raw: string): Embed | null {
  let u: URL
  try { u = new URL(raw) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const h = u.hostname.toLowerCase().replace(/^(www|m|mobile|web)\./, '')
  const s = u.pathname.split('/').filter(Boolean)
  const url = u.href
  const is = (d: string) => h === d || h.endsWith('.' + d)
  const YT = /^[\w-]{11}$/
  // short share links: the real address is looked up when you tap
  if (['vm.tiktok.com', 'vt.tiktok.com', 'on.soundcloud.com', 'spotify.link', 'fb.watch', 'pin.it'].includes(h) || (is('tiktok.com') && s[0] === 't') || (is('facebook.com') && s[0] === 'share')) {
    const id = /tiktok/.test(h) ? 'tiktok' : /sound/.test(h) ? 'soundcloud' : /spotify/.test(h) ? 'spotify' : h === 'pin.it' ? 'pinterest' : 'facebook'
    return mk(id, 'post', url, '', { resolve: true })
  }
  if (h === 'youtu.be' && YT.test(s[0] || '')) return mk('youtube', 'video', url, `https://www.youtube-nocookie.com/embed/${s[0]}?autoplay=1`)
  if (is('youtube.com')) {
    const v = s[0] === 'watch' ? u.searchParams.get('v') || '' : ['shorts', 'live', 'embed'].includes(s[0]) ? s[1] || '' : ''
    if (YT.test(v)) return mk('youtube', s[0] === 'shorts' ? 'short' : 'video', url, `https://www.youtube-nocookie.com/embed/${v}?autoplay=1`, s[0] === 'shorts' ? TALL : {})
    const l = u.searchParams.get('list') || ''
    if (s[0] === 'playlist' && /^[\w-]{10,60}$/.test(l)) return mk('youtube', 'playlist', url, `https://www.youtube-nocookie.com/embed/videoseries?list=${l}`)
    return null
  }
  if (is('twitch.tv')) {
    const p = '&parent=' + location.hostname
    const clip = h === 'clips.twitch.tv' ? s[0] : s[1] === 'clip' ? s[2] : ''
    if (clip && /^[\w-]{5,120}$/.test(clip)) return mk('twitch', 'clip', url, `https://clips.twitch.tv/embed?clip=${clip}${p}&autoplay=true`)
    if (s[0] === 'videos' && /^\d+$/.test(s[1] || '')) return mk('twitch', 'video', url, `https://player.twitch.tv/?video=${s[1]}${p}`)
    if (s.length === 1 && /^\w{3,25}$/.test(s[0])) return mk('twitch', 'stream', url, `https://player.twitch.tv/?channel=${s[0]}${p}&muted=true`)
    return null
  }
  if (is('tiktok.com')) {
    const i = s.findIndex((x) => x === 'video' || x === 'photo')
    if (i > 0 && /^\d{8,25}$/.test(s[i + 1] || '')) return mk('tiktok', 'video', url, `https://www.tiktok.com/player/v1/${s[i + 1]}?autoplay=1&rel=0`, TALL)
    if (s.length === 1 && /^@[\w.]{2,24}$/.test(s[0])) return mk('tiktok', 'profile', url, '', { card: true }) // TikTok blocks profile previews inside other apps ("ratelimit"), so just open it
    return null
  }
  if (h === 'open.spotify.com') {
    const t = s[0]?.startsWith('intl-') ? s.slice(1) : s
    if (['track', 'album', 'playlist', 'artist', 'episode', 'show'].includes(t[0]) && /^\w{15,30}$/.test(t[1] || '')) return mk('spotify', t[0] === 'track' ? 'song' : t[0], url, `https://open.spotify.com/embed/${t[0]}/${t[1]}`, { height: ['track', 'episode'].includes(t[0]) ? 152 : 352 })
    return null
  }
  if (h === 'soundcloud.com' && s.length && !['discover', 'search', 'you', 'upload', 'stream'].includes(s[0])) return mk('soundcloud', s[1] === 'sets' ? 'playlist' : s.length === 1 ? 'profile' : 'track', url, `https://w.soundcloud.com/player/?url=${e('https://soundcloud.com/' + s.join('/'))}&auto_play=true&visual=false&show_comments=false`, { height: s.length === 1 || s[1] === 'sets' ? 340 : 166 })
  if (is('bandlab.com')) {
    const id = [u.searchParams.get('revId'), u.searchParams.get('id'), ...s.slice().reverse()].map((x) => /[0-9a-f]{8}-?([0-9a-f]{4}-?){3}[0-9a-f]{12}/i.exec(x || '')?.[0]).find(Boolean)
    return id ? mk('bandlab', 'track', url, `https://www.bandlab.com/embed/?id=${id}`, { height: 320 }) : null
  }
  if (is('instagram.com')) {
    const i = s.findIndex((x) => ['p', 'reel', 'reels', 'tv'].includes(x))
    if (i >= 0 && /^[\w-]{5,40}$/.test(s[i + 1] || '')) return mk('instagram', s[i] === 'p' ? 'post' : 'reel', url, `https://www.instagram.com/${s[i] === 'p' ? 'p' : 'reel'}/${s[i + 1]}/embed/`, { height: 560 })
    if (s.length === 1 && /^[\w.]{1,30}$/.test(s[0])) return mk('instagram', 'profile', url, `https://www.instagram.com/${s[0]}/embed/`, { height: 440 })
    return null
  }
  if (is('facebook.com')) {
    const clean = new URL('https://www.facebook.com' + u.pathname)
    for (const k of ['v', 'story_fbid', 'id', 'fbid']) if (u.searchParams.get(k)) clean.searchParams.set(k, u.searchParams.get(k)!)
    if (s.includes('videos') || s[0] === 'watch' || s[0] === 'reel') return mk('facebook', s[0] === 'reel' ? 'reel' : 'video', url, `https://www.facebook.com/plugins/video.php?href=${e(clean.href)}&show_text=false`, s[0] === 'reel' ? TALL : {})
    if (s.includes('posts') || ['permalink.php', 'story.php', 'photo', 'photo.php'].includes(s[0])) return mk('facebook', 'post', url, `https://www.facebook.com/plugins/post.php?href=${e(clean.href)}&show_text=true`, { height: 480 })
    return null
  }
  if ((is('threads.net') || is('threads.com')) && s[1] === 'post' && /^[\w-]+$/.test(s[2] || '')) return mk('threads', 'post', url, `https://www.threads.net/${e(s[0]).replace('%40', '@')}/post/${s[2]}/embed`, { height: 480 })
  if ((is('x.com') || is('twitter.com')) && s[1] === 'status' && /^\d+$/.test(s[2] || '')) return mk('x', 'post', url, `https://platform.twitter.com/embed/Tweet.html?id=${s[2]}&dnt=true&theme=dark`, { height: 480 })
  if (h === 'bsky.app' && s[0] === 'profile' && s[2] === 'post' && /^\w+$/.test(s[3] || '')) return mk('bluesky', 'post', url, s[1].startsWith('did:') ? `https://embed.bsky.app/embed/${s[1]}/app.bsky.feed.post/${s[3]}` : '', { height: 420, resolve: !s[1].startsWith('did:') })
  if (/(^|\.)pinterest\.[a-z.]{2,6}$/.test(h) && s[0] === 'pin') { const id = /(\d{6,})$/.exec(s[1] || '')?.[1]; return id ? mk('pinterest', 'pin', url, `https://assets.pinterest.com/ext/embed.html?id=${id}`, { height: 520 }) : null }
  if (is('vimeo.com') && /^\d+$/.test(s[s.length - 1] || '')) return mk('vimeo', 'video', url, `https://player.vimeo.com/video/${s[s.length - 1]}?autoplay=1&dnt=1`)
  if (h === 'music.apple.com' && ['album', 'playlist', 'song', 'music-video'].includes(s[1])) return mk('applemusic', s[1], url, `https://embed.music.apple.com${u.pathname}${/^\d+$/.test(u.searchParams.get('i') || '') ? '?i=' + u.searchParams.get('i') : ''}`, { height: u.searchParams.get('i') || s[1] === 'song' ? 175 : 450 })
  if (is('deezer.com')) { const i = s.findIndex((x) => ['track', 'album', 'playlist'].includes(x)); return i >= 0 && /^\d+$/.test(s[i + 1] || '') ? mk('deezer', s[i], url, `https://widget.deezer.com/widget/dark/${s[i]}/${s[i + 1]}`, { height: s[i] === 'track' ? 150 : 300 }) : null }
  if (h === 'kick.com' && s.length === 1 && /^[\w-]{3,30}$/.test(s[0])) return mk('kick', 'stream', url, `https://player.kick.com/${s[0]}?muted=true`)
  if (h === 'streamable.com' && s.length === 1 && /^\w{3,10}$/.test(s[0])) return mk('streamable', 'video', url, `https://streamable.com/e/${s[0]}?autoplay=1`)
  if (is('reddit.com') && s[0] === 'r' && s[2] === 'comments' && /^\w+$/.test(s[3] || '')) return mk('reddit', 'post', url, `https://embed.reddit.com/r/${e(s[1])}/comments/${s[3]}/?theme=dark`, { height: 440 })
  return null
}

const LINK = /https?:\/\/[^\s<>"'`]+/gi
/** "look https://x.y/z!" -> [text, link, text]; trailing punctuation stays text */
export function splitLinks(text: string): { t: string; url?: string }[] {
  const out: { t: string; url?: string }[] = []
  let at = 0
  for (const m of text.matchAll(LINK)) {
    let l = m[0].replace(/[.,!?;:*~]+$/, '')
    if (l.endsWith(')') && !l.includes('(')) l = l.slice(0, -1)
    try { new URL(l) } catch { continue }
    if (m.index > at) out.push({ t: text.slice(at, m.index) })
    out.push({ t: l, url: l })
    at = m.index + l.length
  }
  if (at < text.length) out.push({ t: text.slice(at) })
  return out
}
