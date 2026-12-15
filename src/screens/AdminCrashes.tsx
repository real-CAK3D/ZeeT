// Admin → Crashes: what broke on people's phones, newest first (migration 124).
import { useEffect, useState } from 'react'
import { Check, ChevronDown, Copy, RotateCcw } from 'lucide-react'
import { sb } from '../lib/supabase'
import { copyText, toast } from '../lib/app'
import { timeAgo } from '../ui/kit'

type Crash = { sig: string; message: string; stack: string | null; place: string | null; version: string | null; device: string | null; hits: number; people: number; fixed: boolean; first_at: string; last_at: string }
export default function AdminCrashes() {
  const [list, setList] = useState<Crash[] | null>(null)
  const [open, setOpen] = useState('')
  const load = () => sb.rpc('zt_crash_list').then(({ data, error }) => { setList((data as Crash[]) || []); if (error) toast("Couldn't load crashes", '⚠️') })
  useEffect(() => { load() }, [])
  if (!list) return <div className="card sub">Cooking…</div>
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="small sub">When ZeeT breaks on someone's phone it shows up here by itself. No names or chats, just the error. Kept 60 days. A fixed crash comes back if it happens on a newer version.</div>
      {!list.length && <div className="card">No crashes. W.</div>}
      {list.map((c) => (
        <div key={c.sig} className="card col" style={{ gap: 6, opacity: c.fixed ? 0.6 : 1 }}>
          <b style={{ overflowWrap: 'anywhere' }}>{c.message}</b>
          <div className="tiny sub">{c.hits}× · {c.people} {c.people === 1 ? 'person' : 'people'} · v{c.version} · {c.place} · {c.device} · {timeAgo(c.last_at)}</div>
          {open === c.sig && <pre className="tiny" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0, maxHeight: 260, overflow: 'auto' }}>{c.stack}</pre>}
          <div className="row wrap" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => setOpen(open === c.sig ? '' : c.sig)}><ChevronDown size={13} /> Details</button>
            <button className="btn sm" onClick={() => copyText(`${c.message}\nv${c.version} · ${c.place} · ${c.device}\n${c.stack}`, 'Crash copied')}><Copy size={13} /> Copy</button>
            <button className="btn sm" onClick={async () => { const { error } = await sb.rpc('zt_crash_fixed', { p_sig: c.sig, p_on: !c.fixed }); if (error) toast(error.message, '⚠️'); load() }}>
              {c.fixed ? <><RotateCcw size={13} /> Not fixed</> : <><Check size={13} /> Fixed</>}
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
