import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { app, go, toast } from '../lib/app'
import { APP_ROLES, appRank, sb, type AppRole, type Profile } from '../lib/supabase'
import { Avatar, Name, RoleBadge, openProfile, timeAgo } from '../ui/kit'

type Sec = 'overview' | 'users' | 'reports' | 'services'

// Supabase / Vercel free-tier limits, for the usage bars
const DB_LIMIT = 500 * 1024 * 1024
const STORAGE_LIMIT = 1024 * 1024 * 1024

const fmtBytes = (b: number) => (b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB')
const fmtN = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString())

export default function Admin() {
  const me = app.use((s) => s.me)!
  const rank = appRank(me.app_role)
  const secs: [Sec, string, number][] = [
    ['overview', '📊 Stats', 4],
    ['users', '👥 Users & badges', 3],
    ['reports', '🚩 Reports', 3],
    ['services', '🔑 Services & keys', 5]
  ]
  const mine = secs.filter((s) => rank >= s[2])
  const [sec, setSec] = useState<Sec>(mine[0][0])
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <button className="iconbtn" onClick={() => go('home')} aria-label="Back">
          ←
        </button>
        <h1 style={{ margin: 0 }}>Admin</h1>
        <RoleBadge role={me.app_role} />
      </div>
      <div className="tabs">
        {mine.map(([id, l]) => (
          <button key={id} className={'chip' + (sec === id ? ' on' : '')} onClick={() => setSec(id)}>
            {l}
          </button>
        ))}
      </div>
      <motion.div key={sec} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="col" style={{ gap: 12 }}>
        {sec === 'overview' && <Overview />}
        {sec === 'users' && <Users myRank={rank} />}
        {sec === 'reports' && <Reports />}
        {sec === 'services' && <Services />}
      </motion.div>
    </div>
  )
}

// ---------------- stats ----------------
type Stats = Record<string, any> & { daily: { day: string; callers: number; minutes: number; signups: number }[]; top_items: { item_id: string; n: number }[] }

function Overview() {
  const [s, setS] = useState<Stats | null>(null)
  const [err, setErr] = useState('')
  const load = () =>
    sb.rpc('zt_admin_stats').then(({ data, error }) => {
      if (error) setErr(error.message)
      else setS(data as Stats)
    })
  useEffect(() => {
    load()
  }, [])
  if (err) return <div className="card" style={{ color: 'var(--danger)' }}>{err}</div>
  if (!s) return <div className="card sub">Loading stats…</div>
  const tiles: [string, string, string?][] = [
    ['👥', fmtN(s.users) + ' users', `${s.with_login} with a password`],
    ['🆕', `${s.new_1d} today`, `${s.new_7d} this week`],
    ['🟢', `${s.active_1d} active today`, `${s.active_7d} this week`],
    ['📞', fmtN(s.call_min_1d) + ' call min today', `${fmtN(s.call_min_7d)} this week · ${fmtN(s.call_min_all)} all time`],
    ['🏠', fmtN(s.rooms) + ' rooms', `${s.groups} groups`],
    ['🤝', fmtN(s.friendships) + ' friendships'],
    ['💬', fmtN(s.messages) + ' messages', `${s.mail_waiting} waiting for delivery`],
    ['📌', fmtN(s.posts) + ' board posts'],
    ['🪙', fmtN(s.points_live) + ' points held', `${fmtN(s.points_earned)} earned all time`],
    ['🛍️', fmtN(s.items_owned) + ' flair owned', `${fmtN(s.points_on_flair)} points spent`],
    ['🎁', fmtN(s.gifts) + ' gifts'],
    ['🚩', fmtN(s.reports) + ' reports']
  ]
  const maxMin = Math.max(1, ...s.daily.map((d) => d.minutes))
  const maxCallers = Math.max(1, ...s.daily.map((d) => d.callers))
  return (
    <>
      <div className="statgrid">
        {tiles.map(([ic, big, small]) => (
          <div key={big} className="stat">
            <span>{ic}</span>
            <b>{big}</b>
            {small && <div className="tiny sub">{small}</div>}
          </div>
        ))}
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Call minutes, last 14 days</h3>
        <div className="bars">
          {s.daily.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.minutes} min, ${d.callers} people, ${d.signups} new`}>
              {d.minutes > 0 && <span>{d.minutes}</span>}
              <i style={{ height: (d.minutes / maxMin) * 80 + '%' }} />
              <span>{new Date(d.day + 'T12:00').getDate()}</span>
            </div>
          ))}
        </div>
        <h3>People in calls per day</h3>
        <div className="bars" style={{ height: 70 }}>
          {s.daily.map((d) => (
            <div key={d.day} title={`${d.day}: ${d.callers} people`}>
              <i style={{ height: (d.callers / maxCallers) * 80 + '%', background: 'var(--accent)' }} />
            </div>
          ))}
        </div>
      </div>
      <div className="card col">
        <h3 style={{ margin: 0 }}>Service usage (free tiers)</h3>
        <Usage label="ZeeT tables" used={s.zeet_db_bytes} limit={DB_LIMIT} note="Supabase database, 500 MB free (shared with TheGarden apps)" />
        <Usage label="Whole database" used={s.db_bytes} limit={DB_LIMIT} note="Everything in TheGarden project" />
        <Usage label="Photos & media" used={s.media_bytes} limit={STORAGE_LIMIT} note={`${s.media_files} files · Supabase storage, 1 GB free`} />
        <div className="tiny sub">Calls are peer-to-peer, so video doesn't use server bandwidth. Vercel hosting is the free Hobby plan.</div>
        <div className="row wrap">
          <a className="btn" href="https://supabase.com/dashboard/project/rmshsswlodfvdffnlqdy/settings/billing/usage" target="_blank" rel="noreferrer">Supabase usage ↗</a>
          <a className="btn" href="https://vercel.com/cak3ds-projects/zeet/usage" target="_blank" rel="noreferrer">Vercel usage ↗</a>
          <button className="btn ghost" onClick={load}>🔄 Refresh</button>
        </div>
      </div>
      {s.top_items.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Most-owned flair</h3>
          {s.top_items.map((t) => (
            <div key={t.item_id} className="setrow">
              <span className="grow">{t.item_id}</span>
              <b>{t.n}</b>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Usage({ label, used, limit, note }: { label: string; used: number; limit: number; note: string }) {
  const pct = Math.min(100, (used / limit) * 100)
  const color = pct > 85 ? 'var(--danger)' : pct > 60 ? 'var(--warn)' : 'var(--accent)'
  return (
    <div>
      <div className="row">
        <b className="grow">{label}</b>
        <span className="small">
          {fmtBytes(used)} / {fmtBytes(limit)} ({pct.toFixed(1)}%)
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 8, background: 'var(--soft)', overflow: 'hidden', margin: '4px 0' }}>
        <div style={{ width: pct + '%', height: '100%', background: color }} />
      </div>
      <div className="tiny sub">{note}</div>
    </div>
  )
}

// ---------------- users ----------------
function Users({ myRank }: { myRank: number }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Profile[]>([])
  const [staffOnly, setStaffOnly] = useState(true)
  async function load() {
    let req = sb.from('zt_profiles').select('*').order('last_seen', { ascending: false }).limit(50)
    const t = q.trim().replace(/[%,()]/g, '')
    if (t) req = req.or(`handle.ilike.%${t}%,display_name.ilike.%${t}%`)
    else if (staffOnly) req = req.not('app_role', 'is', null)
    const { data } = await req
    setRows((data as Profile[]) || [])
  }
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [q, staffOnly])
  async function setRole(p: Profile, role: string) {
    const { error } = await sb.rpc('zt_set_app_role', { p_user: p.id, p_role: role || null })
    if (error) return toast(error.message, '⚠️')
    toast(role ? `${p.display_name} is now ${APP_ROLES[role as AppRole].label}` : `Removed ${p.display_name}'s badge`, '✅')
    load()
  }
  const giveable = (Object.keys(APP_ROLES) as AppRole[]).filter((r) => r !== 'creator' && APP_ROLES[r].rank < myRank)
  return (
    <div className="card col">
      <div className="row">
        <input className="in grow" placeholder="Search by name or @username" value={q} onChange={(e) => setQ(e.target.value)} />
        {!q && (
          <button className={'chip' + (staffOnly ? ' on' : '')} onClick={() => setStaffOnly(!staffOnly)}>
            Badged only
          </button>
        )}
      </div>
      <div className="tiny sub">
        Badges: {(Object.keys(APP_ROLES) as AppRole[]).map((r) => `${APP_ROLES[r].icon} ${APP_ROLES[r].label}`).join(' · ')}.{' '}
        {myRank >= 4 ? 'You can give badges below your own level.' : 'Admins and creators can give badges.'}
      </div>
      {rows.length === 0 && <div className="sub small">Nobody here yet.</div>}
      {rows.map((p) => {
        const theirs = appRank(p.app_role)
        const canEdit = myRank >= 4 && theirs < myRank
        return (
          <div key={p.id} className="setrow">
            <button className="row grow" style={{ textAlign: 'left', gap: 10 }} onClick={() => openProfile(p.id)}>
              <Avatar emoji={p.avatar} color={p.color} url={p.avatar_url} size={38} />
              <div>
                <b>
                  <Name p={p} />
                </b>
                <div className="tiny sub">
                  @{p.handle} · seen {timeAgo(p.last_seen)}
                  {p.has_login ? ' · 🔑' : ''}
                </div>
              </div>
            </button>
            {canEdit ? (
              <select className="in" style={{ width: 'auto' }} value={p.app_role || ''} onChange={(e) => setRole(p, e.target.value)}>
                <option value="">No badge</option>
                {giveable.map((r) => (
                  <option key={r} value={r}>
                    {APP_ROLES[r].icon} {APP_ROLES[r].label}
                  </option>
                ))}
              </select>
            ) : (
              p.app_role && <RoleBadge role={p.app_role} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------- reports ----------------
type Report = { id: number; reporter_id: string; target_id: string | null; room_id: string | null; reason: string; created_at: string }

function Reports() {
  const [rows, setRows] = useState<Report[] | null>(null)
  const [people, setPeople] = useState<Record<string, Profile>>({})
  async function load() {
    const { data } = await sb.from('zt_reports').select('*').order('created_at', { ascending: false }).limit(100)
    const list = (data as Report[]) || []
    setRows(list)
    const ids = [...new Set(list.flatMap((r) => [r.reporter_id, r.target_id]).filter(Boolean))] as string[]
    if (ids.length) {
      const { data: ps } = await sb.from('zt_profiles').select('*').in('id', ids)
      setPeople(Object.fromEntries(((ps as Profile[]) || []).map((p) => [p.id, p])))
    }
  }
  useEffect(() => {
    load()
  }, [])
  async function dismiss(id: number) {
    const { error } = await sb.from('zt_reports').delete().eq('id', id)
    if (error) return toast(error.message, '⚠️')
    setRows((r) => r?.filter((x) => x.id !== id) || null)
  }
  if (!rows) return <div className="card sub">Loading reports…</div>
  if (!rows.length) return <div className="card">🎉 No reports. Everyone's being nice.</div>
  const who = (id: string | null) => (id && people[id] ? <Name p={people[id]} /> : <span className="sub">someone</span>)
  return (
    <div className="col">
      {rows.map((r) => (
        <div key={r.id} className="card col" style={{ gap: 6 }}>
          <div className="small">
            <b>{who(r.reporter_id)}</b> reported {r.target_id ? <b>{who(r.target_id)}</b> : 'a room'} · {timeAgo(r.created_at)}
          </div>
          <div>{r.reason}</div>
          <div className="row">
            {r.target_id && (
              <button className="btn" onClick={() => openProfile(r.target_id!)}>
                View profile
              </button>
            )}
            <button className="btn ghost" onClick={() => dismiss(r.id)}>
              ✓ Handled, clear it
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------- services & keys (creators only) ----------------
type Service = {
  id?: number
  name: string
  category: string | null
  site_url: string | null
  dashboard_url: string | null
  login_hint: string | null
  key_label: string | null
  key_value: string | null
  secret_value: string | null
  renews_on: string | null
  cost: string | null
  notes: string | null
  sort: number
}
const blank: Service = { name: '', category: '', site_url: '', dashboard_url: '', login_hint: '', key_label: '', key_value: '', secret_value: '', renews_on: null, cost: '', notes: '', sort: 50 }

function renewState(d: string | null) {
  if (!d) return null
  const days = Math.ceil((new Date(d + 'T12:00').getTime() - Date.now()) / 864e5)
  if (days < 0) return { cls: 'renew-late', text: `Expired ${-days} day${days === -1 ? '' : 's'} ago` }
  if (days <= 30) return { cls: 'renew-soon', text: `Renews in ${days} day${days === 1 ? '' : 's'}` }
  return { cls: 'sub', text: `Renews ${new Date(d + 'T12:00').toLocaleDateString()}` }
}

function Services() {
  const [rows, setRows] = useState<Service[] | null>(null)
  const [edit, setEdit] = useState<Service | null>(null)
  async function load() {
    const { data, error } = await sb.from('zt_admin_services').select('*').order('sort').order('name')
    if (error) toast(error.message, '⚠️')
    setRows((data as Service[]) || [])
  }
  useEffect(() => {
    load()
  }, [])
  async function save(s: Service) {
    const clean = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v === '' ? null : v])) as Service
    const { id, ...body } = clean
    const req = id
      ? sb.from('zt_admin_services').update({ ...body, updated_at: new Date().toISOString(), updated_by: app.get().userId }).eq('id', id)
      : sb.from('zt_admin_services').insert({ ...body, updated_by: app.get().userId })
    const { error } = await req
    if (error) return toast(error.message, '⚠️')
    setEdit(null)
    toast('Saved', '✅')
    load()
  }
  async function remove(s: Service) {
    if (!s.id || !confirm(`Remove ${s.name} from the list?`)) return
    const { error } = await sb.from('zt_admin_services').delete().eq('id', s.id)
    if (error) return toast(error.message, '⚠️')
    setEdit(null)
    load()
  }
  if (!rows) return <div className="card sub">Loading…</div>
  const due = rows.filter((r) => ['renew-late', 'renew-soon'].includes(renewState(r.renews_on)?.cls || ''))
  return (
    <>
      <div className="card small">
        🔒 Only creators can see this page. Keys are stored in the ZeeT database behind creator-only access. For bank cards and main account passwords, use a password manager instead.
      </div>
      {due.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--warn)' }}>
          ⏰ Needs attention: {due.map((d) => d.name).join(', ')}
        </div>
      )}
      {edit ? (
        <ServiceForm s={edit} onSave={save} onCancel={() => setEdit(null)} onDelete={() => remove(edit)} />
      ) : (
        <button className="btn primary" onClick={() => setEdit({ ...blank })}>
          ＋ Add a service
        </button>
      )}
      {rows.map((s) => (
        <ServiceCard key={s.id} s={s} onEdit={() => setEdit({ ...s })} />
      ))}
    </>
  )
}

function Secret({ label, value }: { label: string; value: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="kv">
      <b style={{ fontFamily: 'inherit' }}>{label}</b>
      <span>{show ? value : '•'.repeat(Math.min(24, value.length))}</span>
      <button className="iconbtn" style={{ width: 30, height: 30 }} onClick={() => setShow(!show)} aria-label={show ? 'Hide' : 'Show'}>
        {show ? '🙈' : '👁️'}
      </button>
      <button
        className="iconbtn"
        style={{ width: 30, height: 30 }}
        aria-label="Copy"
        onClick={() => navigator.clipboard.writeText(value).then(() => toast('Copied', '📋'))}
      >
        📋
      </button>
    </div>
  )
}

function ServiceCard({ s, onEdit }: { s: Service; onEdit: () => void }) {
  const r = renewState(s.renews_on)
  return (
    <div className="card svc col" style={{ gap: 8 }}>
      <div className="row">
        <div className="grow">
          <b style={{ fontSize: '1.1em' }}>{s.name}</b>
          <div className="tiny sub">
            {[s.category, s.cost].filter(Boolean).join(' · ')}
            {r && <span className={r.cls}> · {r.text}</span>}
          </div>
        </div>
        <button className="btn ghost" onClick={onEdit}>
          ✏️ Edit
        </button>
      </div>
      {s.key_value && (
        <div className="kv">
          <b style={{ fontFamily: 'inherit' }}>{s.key_label || 'Key'}</b>
          <span>{s.key_value}</span>
          <button className="iconbtn" style={{ width: 30, height: 30 }} aria-label="Copy" onClick={() => navigator.clipboard.writeText(s.key_value!).then(() => toast('Copied', '📋'))}>
            📋
          </button>
        </div>
      )}
      {s.secret_value && <Secret label="Secret" value={s.secret_value} />}
      {s.login_hint && <div className="small">👤 {s.login_hint}</div>}
      {s.notes && <div className="small sub">{s.notes}</div>}
      <div className="row wrap">
        {s.dashboard_url && (
          <a className="btn primary" href={s.dashboard_url} target="_blank" rel="noreferrer">
            Open dashboard ↗
          </a>
        )}
        {s.site_url && (
          <a className="btn" href={s.site_url} target="_blank" rel="noreferrer">
            Website ↗
          </a>
        )}
      </div>
    </div>
  )
}

function ServiceForm({ s, onSave, onCancel, onDelete }: { s: Service; onSave: (s: Service) => void; onCancel: () => void; onDelete: () => void }) {
  const [f, setF] = useState<Service>(s)
  const field = (k: keyof Service, label: string, type = 'text', ph = '') => (
    <label className="col" style={{ gap: 4 }}>
      <span className="tiny sub">{label}</span>
      <input className="in" type={type} placeholder={ph} value={(f[k] as string | null) ?? ''} onChange={(e) => setF({ ...f, [k]: type === 'number' ? +e.target.value : e.target.value })} autoComplete="off" />
    </label>
  )
  return (
    <div className="card col">
      <h3 style={{ margin: 0 }}>{s.id ? 'Edit ' + s.name : 'New service'}</h3>
      {field('name', 'Name')}
      {field('category', 'What it does', 'text', 'Hosting, now playing…')}
      {field('dashboard_url', 'Dashboard / login link', 'url', 'https://')}
      {field('site_url', 'Website', 'url', 'https://')}
      {field('login_hint', 'Which account logs in', 'text', 'e.g. the GitHub account, not the password')}
      <div className="row">
        <div className="grow">{field('key_label', 'Key name', 'text', 'Client ID')}</div>
        <div className="grow">{field('key_value', 'Key (shown)')}</div>
      </div>
      {field('secret_value', 'Secret (hidden until you tap 👁️)', 'password')}
      <div className="row">
        <div className="grow">{field('renews_on', 'Renews / expires on', 'date')}</div>
        <div className="grow">{field('cost', 'Cost', 'text', 'Free, $5/mo…')}</div>
      </div>
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny sub">Notes</span>
        <textarea className="in" rows={3} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      </label>
      {field('sort', 'Order (lower shows first)', 'number')}
      <div className="row">
        <button className="btn" onClick={onCancel}>
          Cancel
        </button>
        {s.id && (
          <button className="btn danger" onClick={onDelete}>
            Remove
          </button>
        )}
        <button className="btn primary grow" disabled={!f.name.trim()} onClick={() => onSave(f)}>
          Save
        </button>
      </div>
    </div>
  )
}
