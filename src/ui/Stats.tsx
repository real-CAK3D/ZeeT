// "My stats": time in rooms, activity heatmap, mix by mode, top rooms, lifetime counters.
// Plain SVG charts coloured from the theme (--accent / --accent2), animated with motion.
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { sb, type Profile } from '../lib/supabase'
import { app } from '../lib/app'
import { PointsCounter } from './kit'
import { ChartPie } from 'lucide-react'
import { Ico } from './icons'

type Day = { day: string; mins_workout: number; mins_study: number; mins_any: number; chat_xp: number; gifts: number }
type Att = { room_id: string; day: string; seconds: number }

const iso = (d: Date) => d.toISOString().slice(0, 10)
const fmtMins = (m: number) => (m >= 120 ? `${Math.round(m / 6) / 10}h` : `${m}m`)

export function StatsPanel({ me }: { me: Profile }) {
  const rooms = app.use((s) => s.rooms)
  const [days, setDays] = useState<Day[] | null>(null)
  const [att, setAtt] = useState<Att[]>([])
  const [range, setRange] = useState<14 | 30>(14)
  useEffect(() => {
    const since = iso(new Date(Date.now() - 120 * 86400e3))
    sb.from('zt_daily').select('day,mins_workout,mins_study,mins_any,chat_xp,gifts').eq('user_id', me.id).gte('day', since).order('day').then(({ data }) => setDays((data as Day[]) || []))
    sb.from('zt_attendance').select('room_id,day,seconds').eq('user_id', me.id).gte('day', since).then(({ data }) => setAtt((data as Att[]) || []))
  }, [me.id])

  const byDay = useMemo(() => Object.fromEntries((days || []).map((d) => [d.day, d])), [days])
  const lastN = useMemo(() => {
    const out: (Day & { label: string })[] = []
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400e3)
      const k = iso(d)
      const v = byDay[k] || { day: k, mins_workout: 0, mins_study: 0, mins_any: 0, chat_xp: 0, gifts: 0 }
      out.push({ ...v, label: String(d.getDate()) })
    }
    return out
  }, [byDay, range])

  const topRooms = useMemo(() => {
    const t: Record<string, number> = {}
    for (const a of att) t[a.room_id] = (t[a.room_id] || 0) + a.seconds
    return Object.entries(t)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, secs]) => ({ id, mins: Math.round(secs / 60), room: rooms.find((r) => r.id === id) }))
  }, [att, rooms])

  const weekMins = lastN.slice(-7).reduce((a, d) => a + d.mins_any, 0)
  const activeDays = (days || []).filter((d) => d.mins_any > 0 || d.chat_xp > 0).length
  const mix = [
    { k: 'Workout', v: me.mins_workout, c: 'var(--accent)' },
    { k: 'Study', v: me.mins_study, c: 'var(--accent2)' },
    { k: 'Gaming', v: me.mins_gaming, c: 'color-mix(in srgb, var(--accent) 55%, var(--text))' },
    { k: 'Chill', v: me.mins_chill, c: 'color-mix(in srgb, var(--accent2) 45%, var(--bg, #000))' }
  ]

  return (
    <div className="col stats" style={{ gap: 12 }}>
      <div className="stat-tiles">
        <Tile label="This week" value={weekMins} suffix=" min" />
        <Tile label="Active days" value={activeDays} hint="last 4 months" />
        <Tile label="Messages" value={me.msgs_sent} />
        <Tile label="Gifts sent" value={me.gifts_sent} />
        <Tile label="Gifts got" value={me.gifts_received} />
        <Tile label="Best streak" value={me.best_streak} suffix="d" />
        <Tile label="Aura earned" value={me.points_earned} coin />
        <Tile label="Gang invited" value={me.invites_count || 0} />
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}><Ico e="⏱" /> Time in rooms</h3>
          <div className="seg">
            {([14, 30] as const).map((r) => (
              <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
                {r}d
              </button>
            ))}
          </div>
        </div>
        {days === null ? <div className="small sub">Loading…</div> : <StackedBars data={lastN} />}
        <div className="row wrap tiny sub" style={{ gap: 12, marginTop: 6 }}>
          <span><i className="dot" style={{ background: 'var(--accent)' }} /> Workout</span>
          <span><i className="dot" style={{ background: 'var(--accent2)' }} /> Study</span>
          <span><i className="dot" style={{ background: 'color-mix(in srgb, var(--text) 35%, transparent)' }} /> Other</span>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}><Ico e="🗓" /> Activity, last 16 weeks</h3>
        <Heatmap byDay={byDay} />
      </div>

      <div className="stat-two">
        <div className="card">
          <h3 style={{ marginTop: 0 }}><Ico i={ChartPie} /> Your mix</h3>
          <Donut parts={mix} />
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}><Ico e="🏠" /> Top rooms</h3>
          {topRooms.length === 0 && <div className="small sub">Hang out in a room to see this.</div>}
          {topRooms.map((r, i) => (
            <div key={r.id} className="col" style={{ gap: 2, marginBottom: 8 }}>
              <div className="row between small">
                <span className="ellipsis">{r.room ? `${r.room.emoji} ${r.room.name}` : 'A room you left'}</span>
                <b>{fmtMins(r.mins)}</b>
              </div>
              <div className="hbar">
                <motion.i initial={{ width: 0 }} animate={{ width: (r.mins / Math.max(1, topRooms[0].mins)) * 100 + '%' }} transition={{ delay: i * 0.06, duration: 0.6 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Tile({ label, value, suffix, hint, coin }: { label: string; value: number; suffix?: string; hint?: string; coin?: boolean }) {
  return (
    <div className="stat-tile">
      <b>
        {coin && <><Ico e="🪙" /> </>}
        <PointsCounter value={value || 0} />
        {suffix}
      </b>
      <span>{label}</span>
      {hint && <i>{hint}</i>}
    </div>
  )
}

function StackedBars({ data }: { data: (Day & { label: string })[] }) {
  const W = 320,
    H = 120,
    pad = 14
  const max = Math.max(30, ...data.map((d) => d.mins_any))
  const bw = (W - 4) / data.length
  const [tip, setTip] = useState<number | null>(null)
  return (
    <svg viewBox={`0 0 ${W} ${H + pad}`} className="chart" role="img" aria-label="Minutes in rooms per day">
      {[0.5, 1].map((f) => (
        <line key={f} x1={0} x2={W} y1={H - H * f * 0.92} y2={H - H * f * 0.92} className="grid" />
      ))}
      {data.map((d, i) => {
        const other = Math.max(0, d.mins_any - d.mins_workout - d.mins_study)
        const seg = [
          { v: d.mins_workout, c: 'var(--accent)' },
          { v: d.mins_study, c: 'var(--accent2)' },
          { v: other, c: 'color-mix(in srgb, var(--text) 35%, transparent)' }
        ]
        let y = H
        const x = 2 + i * bw
        return (
          <g key={d.day} onPointerEnter={() => setTip(i)} onPointerLeave={() => setTip(null)}>
            <rect x={x} y={0} width={bw} height={H} fill="transparent" />
            {seg.map((s, j) => {
              const h = (s.v / max) * H * 0.92
              y -= h
              return h > 0 ? <motion.rect key={j} x={x + bw * 0.15} width={bw * 0.7} rx={2} fill={s.c} initial={{ y: H, height: 0 }} animate={{ y, height: h }} transition={{ delay: i * 0.015, duration: 0.5 }} /> : null
            })}
            {(data.length <= 14 || i % 3 === 0) && (
              <text x={x + bw / 2} y={H + 11} className="lbl" textAnchor="middle">
                {d.label}
              </text>
            )}
          </g>
        )
      })}
      {tip !== null && (
        <g pointerEvents="none">
          <rect x={Math.min(W - 92, Math.max(0, 2 + tip * bw - 40))} y={2} width={92} height={20} rx={6} className="tipbox" />
          <text x={Math.min(W - 46, Math.max(46, 2 + tip * bw + 6))} y={16} className="tiptxt" textAnchor="middle">
            {fmtMins(data[tip].mins_any)} · {new Date(data[tip].day + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' })}
          </text>
        </g>
      )}
    </svg>
  )
}

function Heatmap({ byDay }: { byDay: Record<string, Day> }) {
  const weeks = 16
  const today = new Date()
  const start = new Date(today.getTime() - (weeks * 7 - 1 + today.getDay()) * 86400e3)
  const cells: { k: string; v: number; x: number; y: number; future: boolean }[] = []
  let max = 1
  for (let i = 0; i < weeks * 7 + today.getDay() + 1; i++) {
    const d = new Date(start.getTime() + i * 86400e3)
    const k = iso(d)
    const v = (byDay[k]?.mins_any || 0) + (byDay[k]?.chat_xp || 0)
    max = Math.max(max, v)
    cells.push({ k, v, x: Math.floor(i / 7), y: d.getDay(), future: d > today })
  }
  const s = 13
  return (
    <svg viewBox={`0 0 ${(weeks + 1) * s + 2} ${7 * s + 2}`} className="chart heat" role="img" aria-label="Days you were active">
      {cells.map((c) => {
        const f = c.v === 0 ? 0 : 0.25 + 0.75 * Math.min(1, c.v / max)
        return (
          <rect key={c.k} x={c.x * s + 1} y={c.y * s + 1} width={s - 3} height={s - 3} rx={2.5} opacity={c.future ? 0.15 : 1} fill={f === 0 ? 'color-mix(in srgb, var(--text) 10%, transparent)' : `color-mix(in srgb, var(--accent) ${Math.round(f * 100)}%, transparent)`}>
            <title>{`${c.k}: ${c.v} active`}</title>
          </rect>
        )
      })}
    </svg>
  )
}

function Donut({ parts }: { parts: { k: string; v: number; c: string }[] }) {
  const total = parts.reduce((a, p) => a + p.v, 0)
  const R = 42,
    C = 2 * Math.PI * R
  let off = 0
  return (
    <div className="row" style={{ gap: 14, alignItems: 'center' }}>
      <svg viewBox="0 0 110 110" className="chart" style={{ width: 120, flex: '0 0 auto' }} role="img" aria-label="Time by room type">
        <circle cx={55} cy={55} r={R} fill="none" stroke="color-mix(in srgb, var(--text) 10%, transparent)" strokeWidth={14} />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.v / total) * C
            const el = (
              <motion.circle key={p.k} cx={55} cy={55} r={R} fill="none" stroke={p.c} strokeWidth={14} strokeDasharray={`${len} ${C - len}`} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: -off }} transition={{ duration: 0.8 }} transform="rotate(-90 55 55)" />
            )
            off += len
            return el
          })}
        <text x={55} y={53} textAnchor="middle" className="donut-big">
          {fmtMins(total)}
        </text>
        <text x={55} y={68} textAnchor="middle" className="lbl">
          all time
        </text>
      </svg>
      <div className="col" style={{ gap: 4 }}>
        {parts.map((p) => (
          <div key={p.k} className="small row" style={{ gap: 6 }}>
            <i className="dot" style={{ background: p.c }} />
            {p.k} <b>{total ? Math.round((p.v / total) * 100) : 0}%</b>
          </div>
        ))}
      </div>
    </div>
  )
}
