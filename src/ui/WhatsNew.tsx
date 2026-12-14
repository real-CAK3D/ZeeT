// "What's new": every release's new stuff, upgrades and fixes. Creators post them; everyone can read them anytime.
import { useEffect, useState } from 'react'
import { Sparkles, Wrench, TrendingUp, Plus, X, Pencil, Trash2, type LucideIcon } from 'lucide-react'
import { app, toast, go } from '../lib/app'
import { sb } from '../lib/supabase'
import { VERSION } from '../lib/updates'
import { busyClick } from './kit'

export type Update = { id: number; version: string; title: string; items: { k: 'new' | 'fix' | 'better'; t: string }[]; published_at: string }
const KIND: Record<Update['items'][number]['k'], { label: string; icon: LucideIcon; cls: string }> = {
  new: { label: 'New', icon: Sparkles, cls: 'new' },
  better: { label: 'Upgraded', icon: TrendingUp, cls: 'better' },
  fix: { label: 'Fixed', icon: Wrench, cls: 'fix' }
}
const SEEN = 'zeet:seen-update'
const cmpVer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0)
  return 0
}
export const openWhatsNew = () => {
  sessionStorage.setItem('zeet:settings-sec', 'news')
  go('settings')
  window.dispatchEvent(new CustomEvent('zeet:settings-sec', { detail: 'news' }))
}

let cache: { at: number; list: Update[] } | null = null
export async function loadUpdates(force = false): Promise<Update[]> {
  if (!force && cache && Date.now() - cache.at < 120000) return cache.list
  const { data } = await sb.from('zt_updates').select('*').order('published_at', { ascending: false }).limit(100)
  const list = ((data as Update[]) || []).sort((a, b) => cmpVer(b.version, a.version))
  cache = { at: Date.now(), list }
  return list
}

/** the full page (Settings → What's new) */
export function WhatsNew() {
  const me = app.use((s) => s.me)
  const creator = (me?.roles || []).includes('creator')
  const [list, setList] = useState<Update[] | null>(null)
  const [edit, setEdit] = useState<Partial<Update> | null>(null)
  const load = () => loadUpdates(true).then((l) => { setList(l); if (l[0]) localStorage.setItem(SEEN, l[0].version) }, () => setList([]))
  useEffect(() => { load() }, [])

  return (
    <div className="col whatsnew">
      <h2 style={{ margin: 0 }}>What's new</h2>
      <div className="sub small">Everything that dropped in ZeeT, newest first. You're on v{VERSION}.</div>
      {creator && !edit && (
        <button className="btn" onClick={() => setEdit({ version: VERSION, title: '', items: [{ k: 'new', t: '' }] })}><Plus size={16} /> Post an update</button>
      )}
      {creator && edit && <UpdateEditor u={edit} onDone={() => { setEdit(null); load() }} />}
      {list === null && <div className="sub">Cooking…</div>}
      {list?.length === 0 && <div className="empty">No updates yet, no cap.</div>}
      {list?.map((u) => (
        <div key={u.id} className={'card wn-card' + (u.version === VERSION ? ' current' : '')}>
          <div className="row between" style={{ gap: 8 }}>
            <div>
              <span className="wn-ver">v{u.version}</span>
              {u.version === VERSION && <span className="wn-you">you're here</span>}
              <div className="wn-title">{u.title}</div>
              <div className="sub tiny">{new Date(u.published_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
            </div>
            {creator && (
              <div className="row" style={{ gap: 4 }}>
                <button className="iconbtn" aria-label={'Edit v' + u.version} onClick={() => setEdit(u)}><Pencil size={15} /></button>
                <button className="iconbtn" aria-label={'Delete v' + u.version} onClick={busyClick(async () => {
                  if (!confirm('Remove v' + u.version + ' from What\'s new?')) return
                  const { error } = await sb.rpc('zt_update_delete', { p_id: u.id })
                  if (error) return toast(error.message, '⚠️')
                  load()
                })}><Trash2 size={15} /></button>
              </div>
            )}
          </div>
          <ul className="wn-items">
            {u.items.map((it, i) => {
              const K = KIND[it.k] || KIND.new
              return (
                <li key={i} className={'wn-item ' + K.cls}>
                  <span className="wn-kind"><K.icon size={12} /> {K.label}</span>
                  <span>{it.t}</span>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

function UpdateEditor({ u, onDone }: { u: Partial<Update>; onDone: () => void }) {
  const [version, setVersion] = useState(u.version || '')
  const [title, setTitle] = useState(u.title || '')
  const [items, setItems] = useState<Update['items']>(u.items?.length ? u.items : [{ k: 'new', t: '' }])
  return (
    <div className="card wn-edit">
      <div className="row" style={{ gap: 8 }}>
        <input className="in" style={{ width: 90 }} aria-label="Version" placeholder={VERSION} value={version} onChange={(e) => setVersion(e.target.value.replace(/[^0-9.]/g, ''))} />
        <input className="in grow" aria-label="Update title" placeholder="What's the big drop?" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {items.map((it, i) => (
        <div key={i} className="row" style={{ gap: 6, marginTop: 6 }}>
          <select className="in" style={{ width: 110 }} aria-label={'Type ' + (i + 1)} value={it.k} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, k: e.target.value as any } : x)))}>
            <option value="new">New</option><option value="better">Upgraded</option><option value="fix">Fixed</option>
          </select>
          <input className="in grow" aria-label={'Line ' + (i + 1)} placeholder="What changed?" maxLength={200} value={it.t} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, t: e.target.value } : x)))} />
          {items.length > 1 && <button className="iconbtn" aria-label="Remove line" onClick={() => setItems(items.filter((_, j) => j !== i))}><X size={15} /></button>}
        </div>
      ))}
      {items.length < 40 && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setItems([...items, { k: 'new', t: '' }])}><Plus size={14} /> Add a line</button>}
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn" onClick={onDone}>Cancel</button>
        <button className="btn primary grow" disabled={!version || title.trim().length < 2} onClick={busyClick(async () => {
          const { error } = await sb.rpc('zt_update_save', { p_version: version, p_title: title, p_items: items.filter((x) => x.t.trim()) })
          if (error) return toast(error.message, '⚠️')
          toast('Posted v' + version, '✨')
          onDone()
        })}>Post it</button>
      </div>
    </div>
  )
}

/** Home card: "ZeeT got an update" until you've looked at it */
export function WhatsNewCard() {
  const [u, setU] = useState<Update | null>(null)
  useEffect(() => {
    loadUpdates().then((l) => {
      const top = l[0]
      if (!top) return
      const seen = localStorage.getItem(SEEN)
      if (!seen || cmpVer(top.version, seen) > 0) setU(top)
    }, () => {})
  }, [])
  if (!u) return null
  const close = () => { localStorage.setItem(SEEN, u.version); setU(null) }
  return (
    <div className="card wn-news">
      <span className="wn-news-ico"><Sparkles size={20} /></span>
      <div className="grow" style={{ minWidth: 0 }}>
        <b>ZeeT just got an update</b>
        <div className="sub small ellipsis">v{u.version}: {u.title}</div>
      </div>
      <button className="btn sm primary" onClick={() => { close(); openWhatsNew() }}>See what's new</button>
      <button className="iconbtn" aria-label="Close" onClick={close}><X size={15} /></button>
    </div>
  )
}
