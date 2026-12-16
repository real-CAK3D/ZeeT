// Admin sections: support tickets, badges, transcripts and the staff audit log.
import { useEffect, useMemo, useState } from 'react'
import { app, toast } from '../lib/app'
import { sb, type Profile } from '../lib/supabase'
import { badgeCat, loadBadges, rarity, howToEarn, type Badge, type BadgeRule } from '../lib/badges'
import { BadgeImg } from '../ui/Badges'
import { TicketThread, STATUS, TIER_NAME, type Ticket } from '../ui/Support'
import { Sheet, Toggle, timeAgo } from '../ui/kit'
import { SHOP, SLOTS, TIERS, fmtPts, loadShopLive, shopLive } from '../lib/shop'
import { Ico, iconize } from '../ui/icons'

// ---------------- tickets ----------------
export function Tickets() {
  const [filter, setFilter] = useState<'active' | 'resolved' | 'closed' | 'all'>('active')
  const [list, setList] = useState<Ticket[] | null>(null)
  const [open, setOpen] = useState<Ticket | null>(null)
  const me = app.use((s) => s.me)!
  async function load() {
    let q = sb.from('zt_tickets').select('*').order('updated_at', { ascending: false }).limit(200)
    if (filter === 'active') q = q.in('status', ['open', 'claimed'])
    else if (filter !== 'all') q = q.eq('status', filter)
    const { data, error } = await q
    if (error) toast(error.message, '⚠️')
    setList((data as Ticket[]) || [])
    if (open) setOpen(((data as Ticket[]) || []).find((t) => t.id === open.id) || open)
  }
  useEffect(() => {
    load()
  }, [filter])
  return (
    <div className="col">
      <div className="card small">
        <Ico e="🛟" /> Tickets work like Discord support: claim one, reply, add staff-only notes, and escalate it up to the admins or the creators when it's above your pay grade. Reports about a staff member skip past them automatically.
      </div>
      <div className="seg">
        {(['active', 'resolved', 'closed', 'all'] as const).map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'active' ? 'Needs attention' : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      {!list && <div className="card sub">Loading tickets…</div>}
      {list && !list.length && <div className="card"><Ico e="🎉" /> Nothing here.</div>}
      {list?.map((t) => (
        <button key={t.id} className="card ticketrow" onClick={() => setOpen(t)}>
          <span><Ico e={t.kind === 'report' ? '🚩' : t.kind === 'bug' ? '🐞' : t.kind === 'appeal' ? '⚖️' : '🙋'} /></span>
          <span className="grow" style={{ minWidth: 0 }}>
            <b className="ellipsis" style={{ display: 'block' }}>
              {t.subject}
            </b>
            <span className="tiny sub">
              #{t.id} · {t.opener_name || 'deleted user'} · {TIER_NAME(t.tier)}
              {t.assignee_id === me.id && ' · yours'}
            </span>
          </span>
          <span className="tiny">{iconize(STATUS[t.status])}</span>
          <span className="tiny sub">{timeAgo(t.updated_at)}</span>
        </button>
      ))}
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={`Ticket #${open.id}`}>
          <TicketThread t={open} staff onChanged={load} />
        </Sheet>
      )}
    </div>
  )
}

// ---------------- badges ----------------
const ART = [
  'aura-farmer', 'certified-yapper', 'goated', 'locked-in', 'big-w', 'main-character', 'clutch', 'night-owl', 'vibe-master', 'day-one', 'side-quest',
  'certified-rizzler', 'no-cap', 'social-butterfly', 'legend', 'founder', 'og', 'gamer', 'community-hero', 'chill-mode', 'chill-zzz', 'afk-legend', 'fomo',
  'mvp', 'royalty', 'elite', 'menace', 'tryhard', 'gym-rat', 'study-mode', 'binge-watcher', 'grind-mode', 'touch-grass', 'retro-gamer', 'vr-explorer',
  'explorer', 'achievement-hunter', 'launch-crew', 'season-one', 'founding-crew', 'beta-pioneer', 'early-access', 'night-mode', 'event-exclusive',
  'holiday-special', 'halloween-run', 'winter-edition', 'summer-vibes', 'anniversary', 'giveaway-winner', 'collector', 'mythic', 'booster', 'hype', 'promoter', 'ambassador', 'butterfly',
  'admin-alt', 'moderator-alt', 'developer-alt', 'support-alt', 'vip-alt', 'beta-tester-alt', 'verified-alt', 'streamer-alt'
].map((k) => `/badges/c/${k}.png`)
export const ROLE_ART_EXTRA = ART.filter((a) => a.endsWith('-alt.png'))

const blankBadge: Badge = { key: '', name: '', art: ART[0], description: '', votable: true, votes_needed: null, max_supply: null, active: true, sort: 100, tradable: false, auto: null }

export function BadgesAdmin() {
  const cat = badgeCat.use()
  const [edit, setEdit] = useState<Badge | null>(null)
  const [give, setGive] = useState(false)
  const [q, setQ] = useState('')
  useEffect(() => {
    loadBadges()
  }, [])
  async function runRules() {
    const { data, error } = await sb.rpc('zt_run_badge_rules')
    if (error) return toast(error.message, '⚠️')
    toast(data ? `Handed out ${data} badge${data === 1 ? '' : 's'}` : 'Nobody new qualifies right now', '🏅')
    loadBadges()
  }
  const list = cat.list.filter((b) => !q || b.name.toLowerCase().includes(q.toLowerCase()))
  if (edit) return <BadgeEditor b={edit} onDone={() => (setEdit(null), loadBadges())} />
  return (
    <div className="col">
      <div className="card small">
        <Ico e="🏅" /> <b>Community</b> badges are voted onto people. <b>Limited</b> badges have a numbered run (#1 to #N) and can be traded for aura. Rules hand badges out by themselves every hour, to people who are really active (the app counts minutes open per day).
      </div>
      <div className="row wrap">
        <button className="btn primary" onClick={() => setEdit({ ...blankBadge })}>
          ＋ New badge
        </button>
        <button className="btn" onClick={() => setGive(true)}>
          <Ico e="🎁" /> Give / take a badge
        </button>
        <button className="btn ghost" onClick={runRules}>
          <Ico e="⚙" /> Run award rules now
        </button>
      </div>
      <input className="in" placeholder="Filter badges" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.map((b) => (
        <div key={b.key} className="card row" style={{ gap: 12, opacity: b.active ? 1 : 0.5 }}>
          <BadgeImg b={b} size={56} />
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{b.name}</b> <span className={'chip rarity tiny ' + rarity(b).cls}>{rarity(b).label}</span>
            <div className="tiny sub">
              {b.max_supply ? `${cat.issued[b.key] || 0}/${b.max_supply} handed out` : `${cat.issued[b.key] || 0} owned`}
              {b.tradable && ' · tradable'}
              {!b.active && ' · hidden'}
            </div>
            <div className="tiny sub ellipsis">{howToEarn(b)}</div>
          </div>
          <button className="btn sm" onClick={() => setEdit({ ...b })}>
            Edit
          </button>
        </div>
      ))}
      {give && <GiveBadge onClose={() => setGive(false)} />}
    </div>
  )
}

function BadgeEditor({ b, onDone }: { b: Badge; onDone: () => void }) {
  const me = app.use((s) => s.me)!
  const [f, setF] = useState<Badge>(b)
  const [busy, setBusy] = useState(false)
  const isNew = !b.key
  const set = (p: Partial<Badge>) => setF({ ...f, ...p })
  const rule = f.auto
  const setRule = (r: BadgeRule | null) => set({ auto: r })
  const num = (v: string) => (v === '' ? undefined : Math.max(0, Math.round(+v)))
  async function save() {
    setBusy(true)
    const key = isNew ? f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) : f.key
    const { error } = await sb.rpc('zt_save_badge', { p: { ...f, key } })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    toast('Badge saved', '✅')
    onDone()
  }
  async function remove() {
    if (!confirm(`Delete ${f.name}? Everyone who has it loses it, and it can't be undone.`)) return
    const { error } = await sb.rpc('zt_delete_badge', { p_key: f.key })
    if (error) return toast(error.message, '⚠️')
    onDone()
  }
  async function upload(file: File) {
    if (file.size > 1_500_000) return toast('Pick a picture under 1.5 MB', '⚠️')
    const path = `${me.id}/badge-${Date.now()}.png`
    const { error } = await sb.storage.from('zeet-media').upload(path, file, { contentType: file.type || 'image/png' })
    if (error) return toast(error.message, '⚠️')
    set({ art: sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl })
  }
  return (
    <div className="card col">
      <div className="row">
        <BadgeImg b={f} size={96} />
        <div className="grow col" style={{ gap: 6 }}>
          <input className="in" placeholder="Badge name" maxLength={40} value={f.name} onChange={(e) => set({ name: e.target.value })} />
          <input className="in" placeholder="Short description" maxLength={200} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        </div>
      </div>
      <details>
        <summary className="small"><Ico e="🖼" /> Pick the picture</summary>
        <div className="artpick">
          {ART.map((a) => (
            <button key={a} className={f.art === a ? 'on' : ''} onClick={() => set({ art: a })} aria-label={a.split('/').pop()}>
              <img src={a} alt="" width={48} height={48} loading="lazy" />
            </button>
          ))}
        </div>
        <label className="btn sm" style={{ marginTop: 8 }}>
          <Ico e="⬆" /> Upload your own (square PNG, transparent background)
          <input type="file" accept="image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      </details>
      <div className="setrow">
        <div className="grow">
          <b>Community can vote it</b>
          <div className="tiny sub">Lands on someone once enough people vote for it</div>
        </div>
        <Toggle on={f.votable} onChange={(v) => set({ votable: v })} />
      </div>
      {f.votable && (
        <div className="setrow">
          <span className="grow">Votes needed (blank = app default)</span>
          <input className="in" type="number" min={1} max={1000} style={{ width: 90 }} value={f.votes_needed ?? ''} onChange={(e) => set({ votes_needed: num(e.target.value) ?? null })} />
        </div>
      )}
      <div className="setrow">
        <div className="grow">
          <b>Limited run</b>
          <div className="tiny sub">Only this many will ever exist, numbered #1, #2…</div>
        </div>
        <Toggle on={f.max_supply != null} onChange={(v) => set({ max_supply: v ? 10 : null })} />
      </div>
      {f.max_supply != null && (
        <div className="setrow">
          <span className="grow">How many</span>
          <input className="in" type="number" min={1} style={{ width: 110 }} value={f.max_supply} onChange={(e) => set({ max_supply: num(e.target.value) || 1 })} />
        </div>
      )}
      <div className="setrow">
        <div className="grow">
          <b>Tradable</b>
          <div className="tiny sub">Owners can sell it on the Drip market for aura</div>
        </div>
        <Toggle on={f.tradable} onChange={(v) => set({ tradable: v })} />
      </div>
      <div className="card col" style={{ gap: 8 }}>
        <b><Ico e="⚙" /> Hand it out automatically</b>
        <select className="in" value={rule?.type || ''} onChange={(e) => {
          const t = e.target.value
          setRule(
            t === 'early' ? { type: 'early', days: 7, min_days: 3, min_minutes: 60 }
            : t === 'window' ? { type: 'window', from: new Date().toISOString().slice(0, 10), to: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), min_days: 3 }
            : t === 'age' ? { type: 'age', days: 365, min_days: 30 }
            : t === 'collector' ? { type: 'collector', count: 10 }
            : t === 'active' ? { type: 'active', min_days: 30, min_minutes: 600 }
            : null
          )
        }}>
          <option value="">No: staff give it out</option>
          <option value="early">Early users (first X days after launch)</option>
          <option value="window">Active during dates (seasonal / events)</option>
          <option value="age">Account age (anniversaries)</option>
          <option value="collector">Owns enough badges</option>
          <option value="active">Long-time regulars</option>
        </select>
        {rule && 'days' in rule && (
          <label className="setrow">
            <span className="grow">{rule.type === 'early' ? 'Joined within this many days of launch' : 'Account at least this many days old'}</span>
            <input className="in" type="number" min={1} style={{ width: 90 }} value={rule.days} onChange={(e) => setRule({ ...rule, days: num(e.target.value) || 1 })} />
          </label>
        )}
        {rule?.type === 'window' && (
          <div className="row">
            <input className="in grow" type="date" value={rule.from} onChange={(e) => setRule({ ...rule, from: e.target.value })} aria-label="From" />
            <input className="in grow" type="date" value={rule.to} onChange={(e) => setRule({ ...rule, to: e.target.value })} aria-label="To" />
          </div>
        )}
        {rule && 'min_days' in rule && (
          <label className="setrow">
            <span className="grow">Active on at least this many days</span>
            <input className="in" type="number" min={0} style={{ width: 90 }} value={rule.min_days ?? ''} onChange={(e) => setRule({ ...rule, min_days: num(e.target.value) })} />
          </label>
        )}
        {rule && (rule.type === 'early' || rule.type === 'active') && (
          <label className="setrow">
            <span className="grow">At least this many minutes in the app, total</span>
            <input className="in" type="number" min={0} style={{ width: 90 }} value={rule.min_minutes ?? ''} onChange={(e) => setRule({ ...rule, min_minutes: num(e.target.value) })} />
          </label>
        )}
        {rule?.type === 'collector' && (
          <label className="setrow">
            <span className="grow">Badges owned</span>
            <input className="in" type="number" min={1} style={{ width: 90 }} value={rule.count} onChange={(e) => setRule({ ...rule, count: num(e.target.value) || 1 })} />
          </label>
        )}
        <div className="tiny sub">{howToEarn(f)}</div>
      </div>
      <div className="setrow">
        <span className="grow">Show it in the app</span>
        <Toggle on={f.active} onChange={(v) => set({ active: v })} />
      </div>
      <div className="setrow">
        <span className="grow">Order (lower shows first)</span>
        <input className="in" type="number" style={{ width: 90 }} value={f.sort} onChange={(e) => set({ sort: Math.round(+e.target.value) || 0 })} />
      </div>
      <div className="row">
        <button className="btn" onClick={onDone}>
          Cancel
        </button>
        {!isNew && (
          <button className="btn danger" onClick={remove}>
            Delete
          </button>
        )}
        <button className="btn primary grow" disabled={busy || !f.name.trim()} onClick={save}>
          {busy ? 'Saving…' : 'Save badge'}
        </button>
      </div>
    </div>
  )
}

function GiveBadge({ onClose }: { onClose: () => void }) {
  const cat = badgeCat.use((s) => s.list)
  const [q, setQ] = useState('')
  const [people, setPeople] = useState<Profile[]>([])
  const [who, setWho] = useState<Profile | null>(null)
  const [has, setHas] = useState<Set<string>>(new Set())
  useEffect(() => {
    const t = setTimeout(async () => {
      if (q.trim().length < 2) return setPeople([])
      const s = q.trim().replace(/^@/, '').replace(/[%,()*]/g, '')
      const { data } = await sb.from('zt_profiles').select('*').or(`handle.ilike.%${s}%,display_name.ilike.%${s}%`).limit(10)
      setPeople((data as Profile[]) || [])
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  const loadHas = (p: Profile) => sb.from('zt_user_badges').select('badge_key').eq('user_id', p.id).then(({ data }) => setHas(new Set((data || []).map((r) => r.badge_key))))
  async function toggle(b: Badge) {
    if (!who) return
    const on = !has.has(b.key)
    const { data, error } = await sb.rpc('zt_give_badge', { p_user: who.id, p_key: b.key, p_on: on })
    if (error) return toast(error.message, '⚠️')
    const msg: Record<string, string> = { awarded: `Gave ${b.name}`, removed: `Took ${b.name}`, sold_out: `${b.name} is sold out`, has: 'They already have it', inactive: 'That badge is hidden' }
    toast(msg[data as string] || String(data), '🏅')
    loadHas(who)
    loadBadges()
  }
  return (
    <Sheet open onClose={onClose} title="Give or take a badge">
      {!who ? (
        <div className="col">
          <input className="in" autoFocus placeholder="Search by name or @username" value={q} onChange={(e) => setQ(e.target.value)} />
          {people.map((p) => (
            <button key={p.id} className="card row" onClick={() => (setWho(p), loadHas(p))}>
              <b>{p.display_name}</b> <span className="sub">@{p.handle}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="col">
          <div className="row between">
            <b>
              {who.display_name} <span className="sub">@{who.handle}</span>
            </b>
            <button className="btn sm ghost" onClick={() => setWho(null)}>
              Change
            </button>
          </div>
          <div className="votegrid">
            {cat.map((b) => (
              <button key={b.key} className={'votecell' + (has.has(b.key) ? ' on' : '')} onClick={() => toggle(b)}>
                <BadgeImg b={b} size={56} dim={!has.has(b.key)} />
                <span className="tiny">{b.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  )
}

// ---------------- transcripts ----------------
type LogRow = { id: number; at: string; channel: 'dm' | 'room' | 'botroom'; place_name: string; from_name: string; to_name: string | null; kind: string; body: string }
type Day = { day: string; msg_count: number; built_at: string }

export function Transcripts() {
  const [text, setText] = useState('')
  const [user, setUser] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [channel, setChannel] = useState('')
  const [rows, setRows] = useState<LogRow[] | null>(null)
  const [days, setDays] = useState<Day[]>([])
  const [busy, setBusy] = useState(false)
  const loadDays = () => sb.from('zt_transcripts').select('day,msg_count,built_at').order('day', { ascending: false }).limit(90).then(({ data }) => setDays((data as Day[]) || []))
  useEffect(() => {
    loadDays()
  }, [])
  async function search() {
    setBusy(true)
    const { data, error } = await sb.rpc('zt_search_chat', {
      p_text: text.trim() || null,
      p_user: user.trim().replace(/^@/, '') || null,
      p_from: from ? new Date(from).toISOString() : null,
      p_to: to ? new Date(to).toISOString() : null,
      p_channel: channel || null,
      p_limit: 500
    })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    setRows((data as LogRow[]) || [])
  }
  async function download(day: string) {
    const { data, error } = await sb.rpc('zt_get_transcript', { p_day: day })
    if (error || !data) return toast(error?.message || 'Not built yet', '⚠️')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data as string], { type: 'text/markdown' }))
    a.download = `zeet-transcript-${day}.md`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  async function buildToday() {
    const day = new Date().toISOString().slice(0, 10)
    const { error } = await sb.rpc('zt_build_transcript', { p_day: day })
    if (error) return toast(error.message, '⚠️')
    toast(`Rebuilt ${day}`, '📝')
    loadDays()
  }
  const grouped = useMemo(() => rows, [rows])
  return (
    <div className="col">
      <div className="card small" style={{ borderColor: 'var(--warn)' }}>
        <Ico e="🔒" /> Chat history is kept for 90 days so staff can check reports and abuse, as the Privacy Policy explains. Only use it for that. <b>Every search and download is written to the staff audit log</b>, which the creators can see.
      </div>
      <div className="card col">
        <h3 style={{ margin: 0 }}><Ico e="🔎" /> Search messages</h3>
        <input className="in" placeholder="Words in the message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        <input className="in" placeholder="Person (name or @username, sender or receiver)" value={user} onChange={(e) => setUser(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
        <div className="row wrap">
          <label className="col grow tiny sub" style={{ gap: 4, flexBasis: 150 }}>
            From
            <input className="in" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="col grow tiny sub" style={{ gap: 4, flexBasis: 150 }}>
            To
            <input className="in" type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="col tiny sub" style={{ gap: 4 }}>
            Where
            <select className="in" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="">Everywhere</option>
              <option value="dm">Direct messages</option>
              <option value="room">Rooms</option>
              <option value="botroom">Bot Rooms</option>
            </select>
          </label>
        </div>
        <button className="btn primary" disabled={busy} onClick={search}>
          {busy ? 'Searching…' : 'Search'}
        </button>
      </div>
      {grouped && (
        <div className="card col" style={{ gap: 6 }}>
          <b>
            {grouped.length} message{grouped.length === 1 ? '' : 's'}
            {grouped.length === 500 && ' (showing the newest 500)'}
          </b>
          {grouped.map((r) => (
            <div key={r.id} className="logrow small">
              <span className="tiny sub">{new Date(r.at).toLocaleString()}</span>
              <span className="tiny sub">{r.place_name}</span>
              <span>
                <b>{r.from_name}</b>
                {r.to_name && <span className="sub"> → {r.to_name}</span>}: {r.body}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="card col">
        <div className="row between">
          <h3 style={{ margin: 0 }}><Ico e="📄" /> Daily transcripts (.md)</h3>
          <button className="btn sm ghost" onClick={buildToday}>
            Rebuild today
          </button>
        </div>
        <div className="tiny sub">One Markdown file per day (UTC), rebuilt automatically every 12 hours (midnight and noon UTC).</div>
        {!days.length && <div className="sub small">No transcripts yet.</div>}
        {days.map((d) => (
          <div key={d.day} className="setrow">
            <span className="grow">
              <b>{d.day}</b> <span className="tiny sub">· {d.msg_count} messages · built {timeAgo(d.built_at)} ago</span>
            </span>
            <button className="btn sm" onClick={() => download(d.day)}>
              <Ico e="⬇" /> .md
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------- staff audit log (creators) ----------------
type Audit = { id: number; at: string; actor_name: string | null; action: string; detail: Record<string, unknown> }
const ACTIONS: Record<string, string> = {
  'transcript.search': '🔎 searched transcripts',
  'transcript.download': '⬇️ downloaded a transcript',
  'transcript.build': '📝 rebuilt a transcript',
  'badge.give': '🏅 gave a badge',
  'badge.take': '➖ took a badge',
  'badge.save': '✏️ edited a badge',
  'badge.delete': '🗑️ deleted a badge',
  'badge.rules_run': '⚙️ ran badge rules',
  'ticket.claim': '✋ claimed a ticket',
  'ticket.escalate': '⬆️ escalated a ticket',
  'ticket.resolve': '✅ resolved a ticket',
  'ticket.close': '⚫ closed a ticket',
  'ticket.reopen': '↩️ reopened a ticket'
}
export function AuditLog() {
  const [rows, setRows] = useState<Audit[] | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => {
    sb.from('zt_staff_audit')
      .select('*')
      .order('at', { ascending: false })
      .limit(300)
      .then(({ data, error }) => {
        if (error) toast(error.message, '⚠️')
        setRows((data as Audit[]) || [])
      })
  }, [])
  const list = (rows || []).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="col">
      <div className="card small"><Ico e="🕵" /> Everything staff do with special powers: transcript searches and downloads, badges, tickets. Kept for a year. Only creators can see this.</div>
      <input className="in" placeholder="Filter by person, action or detail" value={q} onChange={(e) => setQ(e.target.value)} />
      {!rows && <div className="card sub">Loading…</div>}
      <div className="card col" style={{ gap: 6 }}>
        {rows && !list.length && <div className="sub">Nothing yet.</div>}
        {list.map((r) => (
          <div key={r.id} className="logrow small">
            <span className="tiny sub">{new Date(r.at).toLocaleString()}</span>
            <span>
              <b>{r.actor_name || 'system'}</b> {iconize(ACTIONS[r.action] || r.action)}
            </span>
            <span className="tiny sub" style={{ wordBreak: 'break-word' }}>
              {Object.entries(r.detail || {})
                .filter(([, v]) => v != null && v !== '')
                .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
                .join(' · ')}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------- shop items: on/off + price ----------------
export function ShopAdmin() {
  const off = shopLive.use((x) => x.off)
  const [busy, setBusy] = useState('')
  const [, bump] = useState(0)
  const set = async (id: string, patch: { p_active?: boolean; p_price?: number }) => {
    setBusy(id)
    const { error } = await sb.rpc('zt_set_shop_item', { p_id: id, ...patch })
    setBusy('')
    if (error) return toast(error.message, '⚠️')
    await loadShopLive()
    bump((n) => n + 1)
  }
  const onCount = SHOP.filter((i) => !off.has(i.id)).length
  return (
    <div className="stack">
      <div className="card small">
        <b>{onCount}</b> of {SHOP.length} items are for sale. Turning one off hides it from the Swag shop; anyone who already bought it keeps it.
        Price changes apply straight away. Every change is written to the audit log.
      </div>
      {SLOTS.map((sl) => (
        <div key={sl.id} className="card">
          <div className="label"><Ico e={sl.icon} /> {sl.name}</div>
          {SHOP.filter((i) => i.slot === sl.id).sort((a, b) => a.price - b.price).map((it) => (
            <div key={it.id} className={'row shoprow' + (off.has(it.id) ? ' off' : '')} style={{ gap: 10 }}>
              <span className="shopdot" style={{ background: it.v || 'var(--soft)' }}>{!it.v && (it.glyphs?.[0] || '')}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <b className="small">{it.name}</b>
                <div className="tiny" style={{ color: TIERS[it.tier].color }}>{TIERS[it.tier].name}{it.req_streak ? ` · needs ${it.req_streak}-day streak` : ''}</div>
              </div>
              <button
                className="btn sm"
                disabled={busy === it.id}
                onClick={() => {
                  const v = prompt(`New price for ${it.name} (aura)`, String(it.price))
                  const n = Math.round(Number(String(v || '').replace(/[^0-9]/g, '')))
                  if (v != null && n > 0 && n !== it.price) set(it.id, { p_price: n })
                }}
              >
                <Ico e="✨" /> {fmtPts(it.price)}
              </button>
              <Toggle on={!off.has(it.id)} onChange={(v) => set(it.id, { p_active: v })} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
