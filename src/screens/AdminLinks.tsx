// Admin → Verify: people who put a code on their Instagram, Snapchat etc. Open the page, look for the code.
import { useEffect, useState } from 'react'
import { Check, ExternalLink, X } from 'lucide-react'
import { sb } from '../lib/supabase'
import { app, toast } from '../lib/app'
import { SOCIALS } from '../lib/levels'
import { timeAgo } from '../ui/kit'

type Row = { user_id: string; who: string; handle: string; platform: string; name: string; code: string; at: string }
export default function AdminLinks() {
  const meId = app.use((s) => s.userId)
  const [list, setList] = useState<Row[] | null>(null)
  const load = () => sb.rpc('zt_link_queue').then(({ data, error }) => { setList((data as Row[]) || []); if (error) toast("Couldn't load the list", '⚠️') })
  useEffect(() => { load() }, [])
  const decide = async (r: Row, ok: boolean) => {
    const { error } = await sb.rpc('zt_link_decide', { p_user: r.user_id, p_platform: r.platform, p_code: r.code, p_ok: ok })
    toast(error ? error.message : ok ? 'Verified' : 'Sent back', error ? '⚠️' : '✅')
    load()
  }
  if (!list) return <div className="card sub">Cooking…</div>
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="small sub">Open their page and look for the exact code in the bio (Snapchat: the display name). Only tap Verify if you see it yourself on that page. Screenshots don't count.</div>
      {!list.length && <div className="card">Nobody waiting. W.</div>}
      {list.map((r) => {
        const so = SOCIALS.find((x) => x.id === r.platform)
        return (
          <div key={r.user_id + r.platform} className="card col" style={{ gap: 6 }}>
            <div><b>{so?.name}</b> · {r.name} <span className="tiny sub">from {r.who} (@{r.handle}) · {timeAgo(r.at)}</span></div>
            <div>Look for <b style={{ fontFamily: 'monospace' }}>{r.code}</b></div>
            <div className="row wrap" style={{ gap: 6 }}>
              {so && <a className="btn sm" href={so.url(encodeURIComponent(r.name))} target="_blank" rel="noreferrer noopener"><ExternalLink size={13} /> Open page</a>}
              {r.user_id === meId ? <span className="tiny sub">Someone else has to check yours</span> : <>
                <button className="btn sm" onClick={() => decide(r, true)}><Check size={13} /> Verify</button>
                <button className="btn sm ghost" onClick={() => decide(r, false)}><X size={13} /> Not there</button>
              </>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
