// Previews for linked socials on a profile card. Nothing loads from YouTube or Twitch until you tap,
// so just opening a card never tells those sites you looked.
import { useState } from 'react'
import { MonitorPlay as Youtube, Tv as Twitch, Play } from 'lucide-react'
import { sb } from '../lib/supabase'
import { socialHandle } from '../lib/levels'
import { parseEmbed } from '../lib/embed'
import { Embed } from './Embed'
import { Ico } from './icons'

type Vid = { id: string; title: string; at: string }

export function SocialPreviews({ socials, twitchTag }: { socials: { id: string; handle: string }[]; twitchTag?: string }) {
  const yt = socialHandle(socials.find((x) => x.id === 'youtube')?.handle || '')
  const tw = socialHandle(socials.find((x) => x.id === 'twitch')?.handle || twitchTag || '').toLowerCase()
  // these let us show a whole profile; the rest (Snapchat, X, Threads...) stay links
  const more = ([['tiktok', 'https://www.tiktok.com/@'], ['instagram', 'https://www.instagram.com/'], ['soundcloud', 'https://soundcloud.com/']] as const)
    .map(([id, base]) => { const h = socialHandle(socials.find((x) => x.id === id)?.handle || ''); return h && !/^https?:/.test(h) ? base + h : '' })
    .filter((u) => u && parseEmbed(u))
  if (!yt && !tw && !more.length) return null
  return (
    <div className="col" style={{ gap: 8, marginTop: 8 }}>
      {yt && <YouTubeBox handle={yt} />}
      {tw && /^[a-z0-9_]{3,25}$/.test(tw) && <TwitchBox login={tw} />}
      {more.map((u) => <Embed key={u} url={u} />)}
    </div>
  )
}

function YouTubeBox({ handle }: { handle: string }) {
  const [vids, setVids] = useState<Vid[] | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [play, setPlay] = useState<string | null>(null)
  const load = async () => {
    setState('loading')
    const { data, error } = await sb.functions.invoke('zt-social?yt=' + encodeURIComponent(handle), { method: 'GET' })
    if (error || !Array.isArray(data?.videos)) return setState('error')
    setVids(data.videos as Vid[])
    setState('idle')
  }
  if (!vids)
    return (
      <button className="btn sm social-btn" onClick={load} disabled={state === 'loading'}>
        <Ico i={Youtube} /> {state === 'loading' ? 'Loading…' : state === 'error' ? 'Couldn\'t load. Tap to retry' : 'Recent videos'}
        <span className="tiny sub" style={{ marginLeft: 'auto' }}>loads from YouTube</span>
      </button>
    )
  if (!vids.length) return <div className="tiny sub"><Ico i={Youtube} /> No public videos on @{handle}</div>
  return (
    <div>
      <div className="label"><Ico i={Youtube} /> Recent videos</div>
      {play && (
        <div className="social-embed">
          <iframe src={`https://www.youtube-nocookie.com/embed/${play}?autoplay=1`} title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
        </div>
      )}
      <div className="yt-grid">
        {vids.map((v) => (
          <button key={v.id} className="yt-tile" onClick={() => setPlay(v.id)} title={v.title}>
            <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" />
            <span className="yt-play"><Play size={14} /></span>
            <span className="yt-title">{v.title}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function TwitchBox({ login }: { login: string }) {
  const [on, setOn] = useState(false)
  if (!on)
    return (
      <button className="btn sm social-btn" onClick={() => setOn(true)}>
        <Ico i={Twitch} /> Twitch stream
        <span className="tiny sub" style={{ marginLeft: 'auto' }}>loads from Twitch</span>
      </button>
    )
  return (
    <div>
      <div className="label"><Ico i={Twitch} /> twitch.tv/{login}</div>
      <div className="social-embed">
        <iframe src={`https://player.twitch.tv/?channel=${login}&parent=${location.hostname}&muted=true`} title="Twitch stream" allowFullScreen />
      </div>
      <div className="tiny sub">Offline? It shows their last stream or nothing.</div>
    </div>
  )
}
