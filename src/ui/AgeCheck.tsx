// Age check (migration 124). Asks for a birthday without hinting at the cut-off. The server keeps
// only "13-17" or "18+", never the date. Too young: no account, and this device can't just try again.
import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { app } from '../lib/app'
import { signOutDevice } from '../lib/push'
import { can } from '../lib/roles'
import { settings } from '../lib/settings'

const YOUNG = 'zeet:age-no'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad = (n: string) => n.padStart(2, '0')

export function AgeForm({ onOk, back }: { onOk: (born: string) => void; back?: () => void }) {
  const [m, setM] = useState('')
  const [d, setD] = useState('')
  const [y, setY] = useState('')
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [no, setNo] = useState(() => !!localStorage.getItem(YOUNG))
  const now = new Date().getFullYear()
  const valid = !!m && !!d && !!y && new Date(+y, +m - 1, +d).getDate() === +d && new Date(+y, +m - 1, +d) <= new Date()
  if (no) return (
    <div className="col" style={{ textAlign: 'center' }}>
      <h2 style={{ margin: 0 }}>You can't use ZeeT right now</h2>
      <p className="sub">Thanks for stopping by. You don't meet the age requirement in our Terms, so we can't make an account. We didn't save your birthday.</p>
      <p className="small sub">Typed it wrong? A parent or guardian can <a href="/home#help">get help here</a>.</p>
    </div>
  )
  const send = async () => {
    setBusy(true)
    setErr('')
    const born = `${y}-${pad(m)}-${pad(d)}`
    const { data, error } = await sb.rpc('zt_age_check', { p_born: born })
    setBusy(false)
    if (error) { setErr(error.message); setSure(false); return }
    if (data === 'young') { localStorage.setItem(YOUNG, '1'); setNo(true); if (app.get().me) location.reload(); return }
    onOk(born)
  }
  const pick = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { f(e.target.value); setSure(false) }
  return (
    <div className="col age-form">
      <h2 style={{ margin: 0 }}>When's your birthday?</h2>
      <div className="small sub">We use it to check your age, then throw the date away. We only keep an age group, and only you can see it.</div>
      <div className="row" style={{ gap: 6 }}>
        <select className="in grow" aria-label="Month" value={m} onChange={pick(setM)}><option value="">Month</option>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}</select>
        <select className="in" style={{ width: 76 }} aria-label="Day" value={d} onChange={pick(setD)}><option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
        <select className="in" style={{ width: 92 }} aria-label="Year" value={y} onChange={pick(setY)}><option value="">Year</option>{Array.from({ length: 100 }, (_, i) => <option key={i} value={now - i}>{now - i}</option>)}</select>
      </div>
      {err && <div className="small" style={{ color: 'var(--danger)' }}>{err}</div>}
      {sure && <div className="small">You said <b>{MONTHS[+m - 1]} {d}, {y}</b>. That right?</div>}
      <div className="row">
        {back && <button className="btn" onClick={back}>Back</button>}
        <button className="btn primary grow" disabled={!valid || busy} onClick={() => (sure ? send() : setSure(true))}>{busy ? 'Checking…' : sure ? "Yep, that's right" : 'Next'}</button>
      </div>
    </div>
  )
}

/** people who joined before the age check answer it once (the creators aren't asked) */
export function AgeGate() {
  const me = app.use((s) => s.me)
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    if (!me || me.banned_at || can(me.roles, 'all') || settings.get().ageOk === me.id) return
    sb.from('zt_ages').select('band').eq('user_id', me.id).maybeSingle().then(({ data, error }) => {
      if (error) return
      if (data) settings.set({ ageOk: me.id })
      else setAsk(true)
    })
  }, [me?.id, me?.roles?.length])
  if (!ask || !me || me.banned_at || can(me.roles, 'all')) return null
  return (
    <div className="sheet-wrap age-gate" role="dialog" aria-modal="true" aria-label="Age check">
      <div className="card" style={{ width: 'min(420px, 100%)' }}>
        <AgeForm onOk={() => { settings.set({ ageOk: me.id }); setAsk(false) }} />
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => signOutDevice().then(() => location.reload())}>Sign out</button>
      </div>
    </div>
  )
}

/** profile birthday: month + day only */
export function BirthdayPick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const [m, setM] = useState(value ? String(+value.slice(5, 7)) : '')
  const [d, setD] = useState(value ? String(+value.slice(8, 10)) : '')
  const save = (mm: string, dd: string) => {
    setM(mm); setD(dd)
    if (!mm && !dd) return onChange(null)
    if (mm && dd && new Date(2000, +mm - 1, +dd).getDate() === +dd) onChange(`2000-${pad(mm)}-${pad(dd)}`)
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      <select className="in" style={{ width: 'auto' }} aria-label="Birthday month" value={m} onChange={(e) => save(e.target.value, e.target.value ? d : '')}><option value="">None</option>{MONTHS.map((x, i) => <option key={x} value={i + 1}>{x.slice(0, 3)}</option>)}</select>
      {m && <select className="in" style={{ width: 'auto' }} aria-label="Birthday day" value={d} onChange={(e) => save(m, e.target.value)}><option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>}
    </span>
  )
}
