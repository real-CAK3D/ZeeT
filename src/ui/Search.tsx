// Search people, rooms and messages. DMs are only on this phone, so they're searched right here and
// nothing you type about them leaves it. Room chat also asks the server, for rooms you're in.
import { useEffect, useRef, useState } from 'react'
import { DoorOpen, MessageCircle, Search as SearchIcon } from 'lucide-react'
import { sb, type Profile, type Room } from '../lib/supabase'
import { app, go } from '../lib/app'
import { db } from '../lib/db'
import { Avatar, Sheet, openProfile, timeAgo } from './kit'

type Hit = { id: string; thread: string; text: string; ts: number; name: string }
export const openSearch = () => window.dispatchEvent(new CustomEvent('zeet:search'))
export function SearchButton() {
  return <button className="iconbtn" onClick={openSearch} aria-label="Search" title="Search"><SearchIcon size={20} /></button>
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
export function SearchHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const o = () => setOpen(true)
    window.addEventListener('zeet:search', o)
    return () => window.removeEventListener('zeet:search', o)
  }, [])
  return open ? <SearchSheet onClose={() => setOpen(false)} /> : null
}

function SearchSheet({ onClose }: { onClose: () => void }) {
  const friends = app.use((s) => s.friends)
  const rooms = app.use((s) => s.rooms)
  const me = app.use((s) => s.me)!
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [other, setOther] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const run = useRef(0)
  const t = norm(q.trim().replace(/^@/, ''))
  const gang = t ? friends.filter((f) => f.status === 'accepted' && (norm(f.profile.display_name).includes(t) || f.profile.handle.includes(t))).slice(0, 8) : []
  const myRooms = t ? rooms.filter((r) => norm(r.name).includes(t)).slice(0, 8) : []

  useEffect(() => {
    const n = ++run.current
    setOther(null)
    if (t.length < 2) { setHits([]); setBusy(false); return }
    setBusy(true)
    const timer = setTimeout(async () => {
      const now = Date.now()
      const local = await db.msgs.orderBy('ts').reverse().filter((m) => m.kind === 'text' && !!m.text && !(m.expiresAt && m.expiresAt < now) && norm(m.text).includes(t)).limit(40).toArray().catch(() => [])
      const ids = rooms.map((r) => r.id)
      const like = '%' + q.trim().replace(/[\\%_]/g, '\\$&') + '%'
      const [remote, person] = await Promise.all([
        ids.length ? sb.from('zt_room_msgs').select('client_id,room_id,name,text,created_at').in('room_id', ids).eq('kind', 'text').ilike('text', like).order('created_at', { ascending: false }).limit(30) : { data: [] },
        /^[a-z0-9_]{3,20}$/.test(t) ? sb.from('zt_profiles').select('*').eq('handle', t).is('banned_at', null).maybeSingle() : { data: null }
      ])
      if (n !== run.current) return
      const all = new Map<string, Hit>()
      for (const m of local) all.set(m.id, { id: m.id, thread: m.thread, text: m.text, ts: m.ts, name: m.mine ? 'You' : m.name || '' })
      for (const m of (remote.data || []) as { client_id: string; room_id: string; name: string; text: string; created_at: string }[])
        if (!all.has(m.client_id)) all.set(m.client_id, { id: m.client_id, thread: 'room:' + m.room_id, text: m.text, ts: Date.parse(m.created_at), name: m.name })
      // only threads that still open: your rooms, and DMs
      setHits([...all.values()].filter((h) => h.thread.startsWith('dm:') || rooms.some((r) => 'room:' + r.id === h.thread)).sort((a, b) => b.ts - a.ts).slice(0, 40))
      const p = person.data as Profile | null
      setOther(p && p.id !== me.id && !friends.some((f) => f.profile.id === p.id) ? p : null)
      setBusy(false)
    }, 250)
    return () => clearTimeout(timer)
  }, [t])

  const openRoom = (r: Room) => { onClose(); window.dispatchEvent(new CustomEvent('zeet:open-room', { detail: r })) }
  const openHit = (h: Hit) => {
    if (h.thread.startsWith('dm:')) { onClose(); const id = h.thread.slice(3); go('chats'); app.set((s) => ({ openDM: id, unread: { ...s.unread, [id]: 0 } })) }
    else { const r = rooms.find((x) => 'room:' + x.id === h.thread); if (r) openRoom(r) }
  }
  const where = (h: Hit) => h.thread.startsWith('dm:') ? 'DM · ' + (friends.find((f) => f.profile.id === h.thread.slice(3))?.profile.display_name || 'someone') : rooms.find((r) => 'room:' + r.id === h.thread)?.name || 'Room'
  const snip = (s: string) => { const i = Math.max(0, norm(s).indexOf(t) - 30); return (i ? '…' : '') + s.slice(i, i + 110) }
  const person = (p: Profile, tag?: string) => (
    <button key={p.id} className="card tap row search-row" onClick={() => { onClose(); openProfile(p.id) }}>
      <Avatar emoji={p.avatar} color={p.color} size={34} url={p.avatar_url} flair={p.flair} />
      <span className="grow ellipsis"><b>{p.display_name}</b> <span className="tiny sub">@{p.handle}{tag ? ' · ' + tag : ''}</span></span>
    </button>
  )
  return (
    <Sheet open onClose={onClose} title="Search">
      <input className="in" type="search" autoFocus placeholder="People, rooms or messages" aria-label="Search ZeeT" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="col" style={{ gap: 8, marginTop: 12 }} aria-live="polite">
        {!t && <div className="small sub">Your gang and rooms by name, your chats by words, or anyone by their exact @username. DMs are searched on this phone only.</div>}
        {(gang.length > 0 || other) && <h3 className="search-h">People</h3>}
        {gang.map((f) => person(f.profile))}
        {other && person(other, 'not in your gang')}
        {myRooms.length > 0 && <h3 className="search-h">Rooms</h3>}
        {myRooms.map((r) => (
          <button key={r.id} className="card tap row search-row" onClick={() => openRoom(r)}><DoorOpen size={18} /> <span className="grow ellipsis"><b>{r.name}</b></span></button>
        ))}
        {hits.length > 0 && <h3 className="search-h">Messages</h3>}
        {hits.map((h) => (
          <button key={h.id} className="card tap row search-row" onClick={() => openHit(h)}>
            <MessageCircle size={18} />
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="tiny sub">{where(h)} · {h.name} · {timeAgo(h.ts)}</span>
              <span className="search-text">{snip(h.text)}</span>
            </span>
          </button>
        ))}
        {t.length > 1 && !busy && !gang.length && !other && !myRooms.length && !hits.length && <div className="sub">Nothing for "{q.trim()}".</div>}
      </div>
    </Sheet>
  )
}
