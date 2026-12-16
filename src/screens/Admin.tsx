import AdminLinks from './AdminLinks'
import AdminCrashes from './AdminCrashes'
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { app, go, toast, copyText, refreshMe } from '../lib/app'
import { sb, type Profile } from '../lib/supabase'
import { CommandsAdmin } from './AdminCommands'
import { roles, can, loadRoles, topPosition, PERMS, EFFECTS, config, saveConfig, permsOf, type RoleDef, type AppConfig } from '../lib/roles'
import { Avatar, Name, RoleBadge, RoleArt, RoleBadges, Toggle, openProfile, timeAgo } from '../ui/kit'
import { ModPanel, restrictionOf } from '../ui/Moderation'
import { Tickets, BadgesAdmin, Transcripts, AuditLog, ShopAdmin, ROLE_ART_EXTRA } from './AdminExtra'
import { ScratchAdmin } from './AdminScratch'
import { BetaAdmin } from './AdminBeta'
import { Ico } from '../ui/icons'
import { SectionTabs } from '../ui/SectionTabs'

const BUILT_IN_ART = ['creator', 'admin', 'mod', 'support', 'developer', 'verified', 'streamer', 'vip', 'donor', 'tester', 'beta', 'member', 'newcomer'].map((k) => `/badges/${k}.png`).concat(ROLE_ART_EXTRA)

type Sec = 'overview' | 'users' | 'roles' | 'tickets' | 'badges' | 'transcripts' | 'audit' | 'shop' | 'scratch' | 'app' | 'beta' | 'services' | 'commands' | 'crashes' | 'links'

// Supabase / Vercel free-tier limits, for the usage bars
const DB_LIMIT = 500 * 1024 * 1024
const STORAGE_LIMIT = 1024 * 1024 * 1024

const fmtBytes = (b: number) => (b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB')
const fmtN = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n.toLocaleString())

const ADMIN_GROUPS: { id: string; label: string; ids: Sec[] }[] = [
  { id: 'people', label: '👥 People', ids: ['users', 'links', 'roles', 'tickets'] },
  { id: 'records', label: '📊 Stats & records', ids: ['overview', 'crashes', 'transcripts', 'audit'] },
  { id: 'economy', label: '🛍️ Economy', ids: ['shop', 'scratch', 'badges'] },
  { id: 'app', label: '🎛️ App', ids: ['app', 'commands', 'beta', 'services'] }
]

export default function Admin() {
  const me = app.use((s) => s.me)!
  roles.use((s) => s.list)
  const secs: [Sec, string, string][] = [
    ['overview', '📊 Stats', 'view_stats'],
    ['crashes', '🐞 Crashes', 'view_stats'],
    ['links', '🔗 Verify', 'manage_reports'],
    ['users', '👥 Users', 'view_users'],
    ['roles', '🎖️ Roles', 'manage_roles'],
    ['tickets', '🛟 Tickets', 'view_reports'],
    ['badges', '🏅 Badges', 'manage_badges'],
    ['transcripts', '📜 Transcripts', 'view_transcripts'],
    ['audit', '🕵️ Audit log', 'view_audit'],
    ['shop', '🛍️ Swag shop items', 'manage_app'],
    ['scratch', '🎟️ Scratch & Lotto', 'manage_app'],
    ['app', '🎛️ App settings', 'manage_app'],
    ['commands', '🤖 Bot commands', 'manage_app'],
    ['beta', '🧪 Private beta', 'manage_app'],
    ['services', '🔑 Services & keys', 'manage_services']
  ]
  const mine = secs.filter((s) => can(me.roles, s[2]))
  const [sec, setSec] = useState<Sec>(mine[0]?.[0] || 'users')
  if (!mine.length) return <div className="card">You don't have any staff permissions.</div>
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row">
        <button className="iconbtn" onClick={() => go('home')} aria-label="Back">
          ←
        </button>
        <h1 style={{ margin: 0 }}>Admin</h1>
        <RoleBadge role={me.roles[0] || me.app_role} />
      </div>
      <SectionTabs
        value={sec}
        onChange={setSec}
        groups={ADMIN_GROUPS.map((g) => ({ id: g.id, label: g.label, items: mine.filter((m) => g.ids.includes(m[0])).map(([id, l]) => [id, l] as [Sec, string]) }))}
      />
      <motion.div key={sec} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="col" style={{ gap: 12 }}>
        {sec === 'overview' && <Overview />}
        {sec === 'crashes' && <AdminCrashes />}
        {sec === 'links' && <AdminLinks />}
        {sec === 'users' && <Users />}
        {sec === 'roles' && <Roles />}
        {sec === 'tickets' && <Tickets />}
        {sec === 'badges' && <BadgesAdmin />}
        {sec === 'transcripts' && <Transcripts />}
        {sec === 'audit' && <AuditLog />}
        {sec === 'shop' && <ShopAdmin />}
        {sec === 'scratch' && <ScratchAdmin />}
        {sec === 'app' && <AppSettings />}
        {sec === 'beta' && <BetaAdmin />}
        {sec === 'services' && <Services />}
        {sec === 'commands' && <CommandsAdmin />}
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
    ['🤝', fmtN(s.friendships) + ' gang links'],
    ['💬', fmtN(s.messages) + ' messages', `${s.mail_waiting} waiting for delivery`],
    ['📌', fmtN(s.posts) + ' board posts'],
    ['✨', fmtN(s.points_live) + ' aura held', `${fmtN(s.points_earned)} earned all time`],
    ['🛍️', fmtN(s.items_owned) + ' drip owned', `${fmtN(s.points_on_flair)} aura spent`],
    ['🎁', fmtN(s.gifts) + ' gifts'],
    ['🚩', fmtN(s.reports) + ' old reports', 'new ones are in Tickets']
  ]
  const maxMin = Math.max(1, ...s.daily.map((d) => d.minutes))
  const maxCallers = Math.max(1, ...s.daily.map((d) => d.callers))
  return (
    <>
      <div className="statgrid">
        {tiles.map(([ic, big, small]) => (
          <div key={big} className="stat">
            <span><Ico e={ic} /></span>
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
              {d.minutes > 0 && <span>{d.minutes >= 1000 ? Math.round(d.minutes / 1000) + 'K' : d.minutes}</span>}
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
        <div className="tiny sub">Direct calls are peer-to-peer and cost nothing. Only calls that need the relay count (below). Vercel hosting is the free Hobby plan.</div>
        <div className="row wrap">
          <a className="btn" href="https://supabase.com/dashboard/project/rmshsswlodfvdffnlqdy/settings/billing/usage" target="_blank" rel="noreferrer">Supabase usage ↗</a>
          <a className="btn" href="https://vercel.com/cak3ds-projects/zeet/usage" target="_blank" rel="noreferrer">Vercel usage ↗</a>
          <button className="btn ghost" onClick={load}><Ico e="🔄" /> Refresh</button>
        </div>
      </div>
      <RelayMeter />
      {s.top_items.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Most-owned drip</h3>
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

// ---------------- relay ----------------
type Relay = { month: number; cap: number; free: number; alerted: number; day_cap: number; over_today: number; users_today: number; daily: { day: string; bytes: number }[]; prev: { month: string; bytes: number }[] }

/** Call relay (Cloudflare TURN): the one part of calls that can cost money. Free up to 1,000 GB a month; ZeeT
 * stops the relay at 900 GB, and each person's relayed calls go voice-only after 2 GB in a day. The creators get
 * a phone alert at 50%, 75% and 90% of the 900 GB. */
function RelayMeter() {
  const [r, setR] = useState<Relay | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    sb.rpc('zt_admin_relay').then(({ data, error }) => (error ? setErr(error.message) : setR(data as Relay)))
  }, [])
  if (err) return <div className="card tiny sub">Relay numbers: {err}</div>
  if (!r) return null
  const now = new Date()
  const dayOfMonth = now.getUTCDate()
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate()
  // where the month ends up if the rest goes like the last 7 days
  const last7 = r.daily.slice(-7).reduce((a, d) => a + Number(d.bytes), 0) / 7
  const forecast = r.month + last7 * (daysInMonth - dayOfMonth)
  const maxDay = Math.max(1, ...r.daily.map((d) => Number(d.bytes)))
  const gb = (b: number) => (b / 1e9 < 10 ? (b / 1e9).toFixed(2) : Math.round(b / 1e9).toLocaleString()) + ' GB'
  return (
    <div className="card col">
      <h3 style={{ margin: 0 }}><Ico e="📡" /> Call relay this month</h3>
      <Usage label="Relay used" used={r.month} limit={r.cap} note={`Free up to ${gb(r.free)} a month (Cloudflare), then about $0.05 per GB. ZeeT stops the relay at ${gb(r.cap)} so it never costs money; calls that need it stop until next month.`} />
      <div className="row wrap" style={{ gap: 6 }}>
        {[50, 75, 90].map((l) => (
          <span key={l} className={'chip' + (r.alerted >= l ? ' on' : '')}>{r.alerted >= l ? <Ico e="🔔" /> : null} {l}% alert {r.alerted >= l ? 'sent' : 'not yet'}</span>
        ))}
      </div>
      <div className="small">
        On pace for <b>{gb(forecast)}</b> by the end of the month ({Math.round((forecast / r.cap) * 100)}% of the stop).
      </div>
      <div className="tiny sub">
        Today: {r.users_today} {r.users_today === 1 ? 'person' : 'people'} used the relay, {r.over_today} hit the {gb(r.day_cap)} daily limit (their relayed calls are voice-only until tomorrow).
      </div>
      <h3 style={{ margin: '6px 0 0' }}>Relay per day, last 14 days</h3>
      <div className="bars" style={{ height: 80 }}>
        {r.daily.map((d) => (
          <div key={d.day} title={`${d.day}: ${gb(Number(d.bytes))}`}>
            <i style={{ height: (Number(d.bytes) / maxDay) * 80 + '%', background: 'var(--accent2, var(--accent))' }} />
            <span>{new Date(d.day + 'T12:00').getDate()}</span>
          </div>
        ))}
      </div>
      {r.prev.length > 1 && (
        <div className="tiny sub">Past months: {r.prev.slice(1).map((m) => `${new Date(m.month + 'T12:00').toLocaleString(undefined, { month: 'short' })} ${gb(Number(m.bytes))}`).join(' · ')}</div>
      )}
    </div>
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
function Users() {
  const me = app.use((s) => s.me)!
  const list = roles.use((s) => s.list)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Profile[]>([])
  const [staffOnly, setStaffOnly] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [modOpen, setModOpen] = useState<string | null>(null)
  const manage = can(me.roles, 'manage_roles')
  const moderate = can(me.roles, 'moderate_users')
  const allp = permsOf(me.roles).has('all')
  const mine = topPosition(me.roles)
  async function load() {
    let req = sb.from('zt_profiles').select('*').order('last_seen', { ascending: false }).limit(50)
    const t = q.trim().replace(/[%,()]/g, '')
    if (t) req = req.or(`handle.ilike.%${t}%,display_name.ilike.%${t}%`)
    else if (staffOnly) req = req.neq('roles', '{}')
    const { data } = await req
    setRows((data as Profile[]) || [])
  }
  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [q, staffOnly])
  async function toggle(p: Profile, r: RoleDef, on: boolean) {
    const { error } = await sb.rpc('zt_give_role', { p_user: p.id, p_role: r.key, p_on: on })
    if (error) return toast(error.message, '⚠️')
    toast(on ? `${p.display_name} is now ${r.name} ${r.icon}` : `Took ${r.name} from ${p.display_name}`, '✅')
    if (p.id === me.id) refreshMe()
    load()
  }
  return (
    <div className="card col">
      <div className="row">
        <input className="in grow" placeholder="Search by name or @username" value={q} onChange={(e) => setQ(e.target.value)} />
        {!q && (
          <button className={'chip' + (staffOnly ? ' on' : '')} onClick={() => setStaffOnly(!staffOnly)}>
            With roles only
          </button>
        )}
      </div>
      <div className="tiny sub">
        {manage ? 'Tap “Roles” on someone to give or take roles. Like Discord, you can only hand out roles below your highest one, and only change people below you.' : 'You can look people up. Giving roles needs the Manage roles permission.'}
      </div>
      {rows.length === 0 && <div className="sub small">Nobody here yet.</div>}
      {rows.map((p) => {
        const editable = manage && (p.id === me.id || topPosition(p.roles) < mine)
        return (
          <div key={p.id} className="col" style={{ gap: 6, borderBottom: '1px solid var(--soft)', paddingBottom: 8 }}>
            <div className="row userrow">
              <button className="row grow" style={{ textAlign: 'left', gap: 10 }} onClick={() => openProfile(p.id)}>
                <Avatar emoji={p.avatar} color={p.color} url={p.avatar_url} size={38} />
                <div>
                  <b>
                    <Name p={p} />
                  </b>
                  <div className="tiny sub">
                    @{p.handle} · seen {timeAgo(p.last_seen)}
                    {p.has_login && <> · <Ico e="🔑" /></>}
                    {restrictionOf(p) === 'ban' ? <> · <Ico e="⛔" /> banned</> : restrictionOf(p) === 'timeout' ? <> · <Ico e="⏳" /> timeout</> : restrictionOf(p) === 'mute' ? <> · <Ico e="🔇" /> muted</> : ''}
                  </div>
                </div>
              </button>
              <span className="userrow-badges"><RoleBadges p={{ roles: p.roles }} size={30} /></span>
              {moderate && p.id !== me.id && (allp || topPosition(p.roles) < mine) && (
                <button className="btn sm ghost" onClick={() => setModOpen(modOpen === p.id ? null : p.id)} aria-label="Moderate">
                  <Ico e="🛡" />
                </button>
              )}
              {editable && (
                <button className="btn sm" onClick={() => setOpen(open === p.id ? null : p.id)}>
                  {open === p.id ? 'Done' : 'Roles'}
                </button>
              )}
            </div>
            {modOpen === p.id && <ModPanel p={p} onDone={load} />}
            {open === p.id && (
              <div className="row wrap" style={{ gap: 6 }}>
                {list
                  .filter((r) => r.position < mine)
                  .map((r) => {
                    const has = p.roles.includes(r.key)
                    return (
                      <button key={r.key} className={'chip rolechip' + (has ? ' on' : '')} style={{ ['--rc' as string]: r.color }} onClick={() => toggle(p, r, !has)}>
                        {has ? '✓ ' : '+ '}
                        {r.icon} {r.name}
                      </button>
                    )
                  })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------- roles (Discord-style hierarchy) ----------------
const blankRole = (pos: number): RoleDef => ({ id: '', key: '', name: '', icon: '⭐', image_url: null, color: '#a78bfa', position: pos, perms: [], show_badge: true, effect: 'glow', description: '', system: false })

function Roles() {
  const me = app.use((s) => s.me)!
  const list = roles.use((s) => s.list)
  const [edit, setEdit] = useState<RoleDef | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const mine = topPosition(me.roles)
  const allp = permsOf(me.roles).has('all')
  useEffect(() => {
    sb.from('zt_role_members')
      .select('role_id')
      .then(({ data }) => {
        const c: Record<string, number> = {}
        ;(data || []).forEach((m: { role_id: string }) => (c[m.role_id] = (c[m.role_id] || 0) + 1))
        setCounts(c)
      })
  }, [list])
  const canEdit = (r: RoleDef) => (r.system ? allp : r.position < mine)
  async function move(i: number, dir: -1 | 1) {
    const a = list[i],
      b = list[i + dir]
    if (!a || !b) return
    const { error } = await sb.rpc('zt_swap_roles', { p_a: a.id, p_b: b.id })
    if (error) return toast(error.message, '⚠️')
    await loadRoles()
  }
  if (edit) return <RoleEditor r={edit} allp={allp} onDone={() => (setEdit(null), loadRoles())} />
  const lowest = Math.min(...list.map((r) => r.position), mine)
  return (
    <div className="col">
      <div className="card small">
        Roles work like Discord: the higher a role is on this list, the more it can do. You can only edit, move and give out roles <b>below your highest role</b>. People show the badge art of every role they have, highest first.
      </div>
      <button className="btn primary" onClick={() => setEdit(blankRole(lowest - 1))}>
        ＋ New role
      </button>
      {list.map((r, i) => (
        <div key={r.id} className="rolerow" style={{ ['--rc' as string]: r.color }}>
          <span className="swatch" />
          <RoleArt role={r} size={40} />
          <div className="grow">
            <b style={{ color: r.color }}>{r.name}</b> {r.system && <span className="tiny sub">· top role</span>}
            <div className="tiny sub">
              {counts[r.id] || 0} {counts[r.id] === 1 ? 'person' : 'people'} ·{' '}
              {r.perms.includes('all') ? 'Everything' : r.perms.length ? r.perms.map((p) => PERMS.find((x) => x.id === p)?.label || p).join(', ') : 'Badge only'}
            </div>
          </div>
          {canEdit(r) && !r.system && (
            <>
              <button className="iconbtn" style={{ width: 32, height: 32 }} aria-label="Move up" disabled={!list[i - 1] || !canEdit(list[i - 1]) || list[i - 1].system} onClick={() => move(i, -1)}>
                ▲
              </button>
              <button className="iconbtn" style={{ width: 32, height: 32 }} aria-label="Move down" disabled={!list[i + 1]} onClick={() => move(i, 1)}>
                ▼
              </button>
            </>
          )}
          {canEdit(r) ? (
            <button className="btn sm" onClick={() => setEdit({ ...r })}>
              Edit
            </button>
          ) : (
            <span className="tiny sub"><Ico e="🔒" /></span>
          )}
        </div>
      ))}
    </div>
  )
}

function RoleEditor({ r, allp, onDone }: { r: RoleDef; allp: boolean; onDone: () => void }) {
  const me = app.use((s) => s.me)!
  const [f, setF] = useState<RoleDef>(r)
  const [busy, setBusy] = useState(false)
  const mineP = permsOf(me.roles)
  const set = (p: Partial<RoleDef>) => setF({ ...f, ...p })
  async function save() {
    setBusy(true)
    const { error } = await sb.rpc('zt_save_role', { p: { ...f, id: f.id || undefined } })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    toast(`Saved ${f.name}`, '✅')
    await refreshMe()
    onDone()
  }
  async function remove() {
    if (!confirm(`Delete the ${f.name} role? Everyone loses this badge.`)) return
    const { error } = await sb.rpc('zt_delete_role', { p_id: f.id })
    if (error) return toast(error.message, '⚠️')
    toast(`Deleted ${f.name}`, '🗑️')
    await refreshMe()
    onDone()
  }
  async function upload(file: File) {
    if (file.size > 1_500_000) return toast('Pick a picture under 1.5 MB', '⚠️')
    const path = `${me.id}/role-${Date.now()}.png`
    const { error } = await sb.storage.from('zeet-media').upload(path, file, { contentType: file.type || 'image/png' })
    if (error) return toast(error.message, '⚠️')
    set({ image_url: sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl })
  }
  return (
    <div className="card col">
      <div className="row">
        <button className="iconbtn" onClick={onDone} aria-label="Back">
          ←
        </button>
        <h3 style={{ margin: 0 }} className="grow">
          {r.id ? `Edit ${r.name}` : 'New role'}
        </h3>
      </div>
      <div className="row" style={{ gap: 14, alignItems: 'center' }}>
        <RoleArt role={f} size={84} />
        <div className="col" style={{ gap: 6 }}>
          <span className="rolebadge" style={{ ['--rc' as string]: f.color }}>
            {f.icon} {f.name || 'Role name'}
          </span>
          <span className="tiny sub">Preview</span>
        </div>
      </div>
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny sub">Name</span>
        <input className="in" maxLength={32} value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="row">
        <label className="col" style={{ gap: 4, width: 90 }}>
          <span className="tiny sub">Icon</span>
          <input className="in" maxLength={4} value={f.icon} onChange={(e) => set({ icon: e.target.value })} style={{ textAlign: 'center', fontSize: 20 }} />
        </label>
        <label className="col" style={{ gap: 4 }}>
          <span className="tiny sub">Color</span>
          <input type="color" value={f.color} onChange={(e) => set({ color: e.target.value })} style={{ width: 60, height: 42, border: 'none', background: 'none' }} />
        </label>
        <label className="col grow" style={{ gap: 4 }}>
          <span className="tiny sub">Animation</span>
          <select className="in" value={f.effect} onChange={(e) => set({ effect: e.target.value as RoleDef['effect'] })}>
            {EFFECTS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="col" style={{ gap: 4 }}>
        <span className="tiny sub">What it means (shown when someone taps the badge)</span>
        <input className="in" maxLength={140} value={f.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <div>
        <div className="tiny sub" style={{ marginBottom: 6 }}>
          Badge art
        </div>
        <div className="row wrap" style={{ gap: 6 }}>
          <button className={'chip' + (!f.image_url ? ' on' : '')} onClick={() => set({ image_url: null })}>
            None (icon only)
          </button>
          {BUILT_IN_ART.map((u) => (
            <button key={u} className={'iconbtn'} style={{ width: 48, height: 48, padding: 2, outline: f.image_url === u ? '2px solid var(--accent)' : 'none' }} onClick={() => set({ image_url: u })} aria-label={u.split('/').pop()}>
              <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </button>
          ))}
          <label className="btn sm" style={{ cursor: 'pointer' }}>
            <Ico e="⬆" /> Upload your own
            <input type="file" accept="image/png,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
        </div>
        <div className="tiny sub" style={{ marginTop: 4 }}>
          Best: a square PNG with a see-through background.
        </div>
      </div>
      <div className="setrow">
        <span className="grow">Show this badge on people's names and profiles</span>
        <Toggle on={f.show_badge} onChange={(v) => set({ show_badge: v })} />
      </div>
      {!f.system && (
        <div>
          <div className="tiny sub" style={{ marginBottom: 6 }}>
            Permissions {allp ? '' : '(you can only give ones you have)'}
          </div>
          <div className="permgrid">
            {PERMS.map((p) => {
              const allowed = allp || mineP.has(p.id)
              return (
                <label key={p.id} style={{ opacity: allowed ? 1 : 0.45 }}>
                  <input type="checkbox" disabled={!allowed} checked={f.perms.includes(p.id)} onChange={(e) => set({ perms: e.target.checked ? [...f.perms, p.id] : f.perms.filter((x) => x !== p.id) })} />
                  <span>
                    <b className="small">{p.label}</b>
                    <div className="tiny sub">{p.desc}</div>
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      )}
      <div className="row">
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
        {r.id && !r.system && (
          <button className="btn danger" onClick={remove}>
            Delete
          </button>
        )}
        <button className="btn primary grow" disabled={busy || !f.name.trim()} onClick={save}>
          {busy ? 'Saving…' : 'Save role'}
        </button>
      </div>
    </div>
  )
}

// ---------------- app settings ----------------
function AppSettings() {
  const me = app.use((s) => s.me)!
  const cur = config.use()
  const [f, setF] = useState<AppConfig>(cur)
  const [busy, setBusy] = useState(false)
  const feat = (k: keyof AppConfig['features'], label: string, desc: string) => (
    <div className="setrow">
      <div className="grow">
        <div style={{ fontWeight: 700 }}>{label}</div>
        <div className="tiny sub">{desc}</div>
      </div>
      <Toggle on={f.features[k]} onChange={(v) => setF({ ...f, features: { ...f.features, [k]: v } })} />
    </div>
  )
  async function save() {
    setBusy(true)
    try {
      await saveConfig(f, me.id)
      toast('App settings saved. Everyone gets them next time they open ZeeT.', '✅')
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy(false)
  }
  return (
    <div className="col">
      <div className="card col">
        <h3 style={{ margin: 0 }}><Ico e="📣" /> Announcement banner</h3>
        <div className="tiny sub">Shows at the top of everyone's screen.</div>
        <div className="setrow">
          <span className="grow">Show it</span>
          <Toggle on={f.announcement.on} onChange={(v) => setF({ ...f, announcement: { ...f.announcement, on: v } })} />
        </div>
        <textarea className="in" rows={2} maxLength={240} placeholder="e.g. Movie night Friday at 8 in the Chill room!" value={f.announcement.text} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, text: e.target.value } })} />
        <div className="row">
          <input type="color" value={f.announcement.color} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, color: e.target.value } })} style={{ width: 54, height: 40, border: 'none', background: 'none' }} aria-label="Banner color" />
          <input className="in grow" type="url" placeholder="Link (optional) https://…" value={f.announcement.link} onChange={(e) => setF({ ...f, announcement: { ...f.announcement, link: e.target.value } })} />
        </div>
      </div>
      <div className="card col">
        <h3 style={{ margin: 0 }}><Ico e="👋" /> Welcome screen</h3>
        <textarea className="in" rows={2} maxLength={200} value={f.welcome} onChange={(e) => setF({ ...f, welcome: e.target.value })} />
      </div>
      <div className="card col">
        <h3 style={{ margin: 0 }}><Ico e="🎛" /> Features</h3>
        {feat('shop', 'Swag shop', 'Let people spend aura on drip')}
        {feat('board', 'Board', 'The shared posts and polls wall')}
        {feat('nowplaying', 'Now playing', 'Music and game status on profiles')}
        {feat('tour', 'New-user tour', 'Walk new people through the app')}
        {feat('promo', 'Promotion rewards', 'Bonus Aura + badges when someone brings 3, 10 or 25 real people (friend link or their ZeeT Chat Discord invite). Off until you turn it on.')}
        {feat('newcomer_badge', 'Newcomer badge', 'A seedling badge for people who just joined')}
        <div className="setrow">
          <span className="grow">Votes needed for a community badge</span>
          <input className="in" type="number" min={1} max={100} style={{ width: 80 }} value={f.badge_votes} onChange={(e) => setF({ ...f, badge_votes: Math.max(1, Math.min(100, +e.target.value || 5)) })} />
        </div>
        <div className="setrow">
          <div className="grow">
            <span>Drip market fee (%)</span>
            <div className="tiny sub">Kept from each sale so aura doesn't pile up</div>
          </div>
          <input className="in" type="number" min={0} max={50} style={{ width: 80 }} value={f.market_fee} onChange={(e) => setF({ ...f, market_fee: Math.max(0, Math.min(50, Math.round(+e.target.value) || 0)) })} />
        </div>
        <div className="setrow">
          <div className="grow">
            <span>Daily W boost (×)</span>
            <div className="tiny sub">Multiplies the Daily W login reward (2K → 25K aura over 7 days). Raise it while people are testing the Swag shop, e.g. ×10</div>
          </div>
          <input className="in" type="number" min={0} max={100} step={0.5} style={{ width: 80 }} value={f.daily_reward_mult ?? 1} onChange={(e) => setF({ ...f, daily_reward_mult: e.target.value === '' ? 1 : Math.max(0, Math.min(100, +e.target.value)) })} />
        </div>
        <div className="setrow">
          <div className="grow">
            <span>Launch day</span>
            <div className="tiny sub">"Early user" badges like Day One count from this date. Blank = the first sign-up.</div>
          </div>
          <input className="in" type="date" value={f.launch_date} onChange={(e) => setF({ ...f, launch_date: e.target.value })} />
        </div>
        <div className="setrow">
          <span className="grow">Newcomer badge lasts (days)</span>
          <input className="in" type="number" min={1} max={60} style={{ width: 80 }} value={f.newcomer_days} onChange={(e) => setF({ ...f, newcomer_days: Math.max(1, Math.min(60, +e.target.value || 7)) })} />
        </div>
      </div>
      <button className="btn primary" disabled={busy} onClick={save}>
        {busy ? 'Saving…' : 'Save app settings'}
      </button>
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
        <Ico e="🔒" /> Only creators can see this page. Keys are stored in the ZeeT database behind creator-only access. For bank cards and main account passwords, use a password manager instead.
      </div>
      {due.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--warn)' }}>
          <Ico e="⏰" /> Needs attention: {due.map((d) => d.name).join(', ')}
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
        {show ? <Ico e="🙈" /> : <Ico e="👁" />}
      </button>
      <button
        className="iconbtn"
        style={{ width: 30, height: 30 }}
        aria-label="Copy"
        onClick={() => copyText(value)}
      >
        <Ico e="📋" />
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
          <Ico e="✏" /> Edit
        </button>
      </div>
      {s.key_value && (
        <div className="kv">
          <b style={{ fontFamily: 'inherit' }}>{s.key_label || 'Key'}</b>
          <span>{s.key_value}</span>
          <button className="iconbtn" style={{ width: 30, height: 30 }} aria-label="Copy" onClick={() => copyText(s.key_value!)}>
            <Ico e="📋" />
          </button>
        </div>
      )}
      {s.secret_value && <Secret label="Secret" value={s.secret_value} />}
      {s.login_hint && <div className="small"><Ico e="👤" /> {s.login_hint}</div>}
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
      {field('secret_value', 'Secret (hidden until you tap the eye)', 'password')}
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
