// Link previews in chats, rooms, the Feed and profiles. Tap to load; links are always plain to see.
import { useState } from 'react'
import { ExternalLink, Play, X } from 'lucide-react'
import { sb } from '../lib/supabase'
import { iconUrl } from '../lib/levels'
import { appLink, parseEmbed, splitLinks, type Embed as E } from '../lib/embed'

async function resolve(m: E): Promise<E | null> {
  const b = /bsky\.app\/profile\/([^/]+)/.exec(m.url)
  if (b) {
    const j = await fetch('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(b[1])).then((r) => r.json()).catch(() => null)
    return j?.did ? parseEmbed(m.url.replace(b[1], j.did)) : null
  }
  const { data } = await sb.functions.invoke('zt-social?go=' + encodeURIComponent(m.url), { method: 'GET' })
  const r = data?.url ? parseEmbed(data.url) : null
  return r && !r.resolve ? r : null
}

export function Embed({ url, label }: { url: string; label?: string }) {
  const m = parseEmbed(url)
  const [on, setOn] = useState<E | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'no'>('idle')
  if (!m) return null
  const load = async () => {
    if (!m.resolve) return setOn(m)
    setState('busy')
    const r = await resolve(m).catch(() => null)
    setState(r ? 'idle' : 'no')
    setOn(r)
  }
  return (
    <div className="embed" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div className="embed-bar">
        <span className="tagicon" style={{ background: m.color }}><img src={iconUrl(m.slug)} alt="" width={16} height={16} onError={(e) => (e.currentTarget.style.display = 'none')} /></span>
        <span className="grow ellipsis"><b>{label || `${m.name} ${m.what}`}</b></span>
        {m.card ? <a className="btn sm primary" href={appLink(m.url)} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} /> Open {m.what}</a>
          : on ? <button className="iconbtn sm" onClick={() => setOn(null)} aria-label="Close preview"><X size={15} /></button>
          : state === 'no' ? <span className="tiny">Open it instead</span>
          : <button className="btn sm" onClick={load} disabled={state === 'busy'} title={`Loads from ${m.name}`} aria-label={`Show this ${m.name} ${m.what}`}><Play size={13} /> {state === 'busy' ? 'Loading…' : 'Show'}</button>}
        {!m.card && <a className="iconbtn sm" href={appLink(m.url)} target="_blank" rel="noreferrer noopener" aria-label={`Open on ${m.name}`}><ExternalLink size={15} /></a>}
      </div>
      {on && (
        <div className={'embed-frame' + (on.ratio === '9 / 16' ? ' tall' : '')} style={on.height ? { height: on.height } : { aspectRatio: on.ratio }}>
          <iframe src={on.src} title={`${on.name} ${on.what}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms" />
        </div>
      )}
    </div>
  )
}

/** message text with tappable links, plus a preview for the first two we know how to show */
export function LinkText({ text }: { text: string }) {
  if (!/https?:\/\//i.test(text)) return <>{text}</>
  const parts = splitLinks(text)
  const embeds = [...new Set(parts.filter((p) => p.url && parseEmbed(p.url)).map((p) => p.url!))].slice(0, 2)
  return <>
    {parts.map((p, i) => p.url ? <a key={i} className="msg-link" href={appLink(p.url)} target="_blank" rel="noreferrer noopener nofollow" onClick={(e) => e.stopPropagation()}>{p.t}</a> : <span key={i}>{p.t}</span>)}
    {embeds.map((u) => <Embed key={u} url={u} />)}
  </>
}
