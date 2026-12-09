// Admin → Private beta: see who's testing, change the spots/days, or end the beta early.
// (Help requests from the landing page arrive as creator-only tickets in Admin → Tickets.)
import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { app, toast } from '../lib/app'
import { config, saveConfig } from '../lib/roles'
import { Ico } from '../ui/icons'

type Status = { beta: boolean; open: boolean; testers?: number; cap?: number; ends?: string }

export function BetaAdmin() {
  const cfg = config.use()
  const me = app.use((s) => s.me)!
  const b = cfg.beta || { on: true, cap: 5, days: 5, filled_at: null }
  const [st, setSt] = useState<Status | null>(null)
  const [cap, setCap] = useState(b.cap)
  const [days, setDays] = useState(b.days)
  const [testers, setTesters] = useState<{ display_name: string; handle: string; created_at: string }[]>([])
  const refresh = () => {
    sb.rpc('zt_beta_status').then(({ data }) => setSt(data))
    sb.from('zt_profiles')
      .select('display_name, handle, created_at, roles')
      .eq('is_test', false)
      .order('created_at')
      .limit(50)
      .then(({ data }) => setTesters(((data || []) as { display_name: string; handle: string; created_at: string; roles: string[] | null }[]).filter((p) => !(p.roles || []).includes('creator'))))
  }
  useEffect(refresh, [cfg.beta?.filled_at, cfg.beta?.on])
  const save = async (next: Partial<typeof b>) => {
    try {
      await saveConfig({ ...cfg, beta: { ...b, ...next } }, me.id)
      toast('Saved. Bet.', '🧪')
      refresh()
    } catch (e) {
      toast((e as Error).message, '⚠️')
    }
  }
  const label = !b.on ? 'Beta is off: open to everyone' : !st?.beta ? 'Beta finished: open to everyone' : st.open ? `Open: ${(st.cap || 0) - (st.testers || 0)} spot(s) left` : 'Full: sign-ups closed'
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="card col" style={{ gap: 6 }}>
        <b><Ico e="🧪" /> Private beta</b>
        <div className="small sub">
          The first <b>{b.cap}</b> people to sign up (creators don't count) are the testers and get the <b>Beta Tester</b> and <b>Day One</b> badges. When they're all in, a <b>{b.days}-day</b> clock starts. Nobody else can make an account until it runs out. Then ZeeT is open to everyone.
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className={'chip' + (st?.beta ? ' on' : '')}>{label}</span>
          {st?.ends && <span className="chip">Ends {new Date(st.ends).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
        </div>
      </div>
      <div className="card col" style={{ gap: 8 }}>
        <b>Testers ({testers.length})</b>
        {testers.length === 0 ? (
          <div className="small sub">Nobody yet. Send Zayne's friends the link.</div>
        ) : (
          testers.map((t) => (
            <div key={t.handle} className="row small">
              <span className="grow">{t.display_name} <span className="sub">@{t.handle}</span></span>
              <span className="tiny sub">{new Date(t.created_at).toLocaleDateString()}</span>
            </div>
          ))
        )}
      </div>
      <div className="card col" style={{ gap: 8 }}>
        <label className="row between small">Tester spots <input className="in" type="number" min={1} max={100} value={cap} onChange={(e) => setCap(Number(e.target.value))} style={{ width: 90 }} /></label>
        <label className="row between small">Days before it opens <input className="in" type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 90 }} /></label>
        <div className="row wrap">
          <button className="btn primary" onClick={() => save({ cap: Math.max(1, cap), days: Math.max(1, days) })}>Save</button>
          {b.on ? (
            <button className="btn" onClick={() => confirm('End the beta now and open ZeeT to everyone?') && save({ on: false })}>End beta now</button>
          ) : (
            <button className="btn" onClick={() => confirm('Turn the beta back on? New sign-ups stop once the spots are full.') && save({ on: true, filled_at: null })}>Turn beta on</button>
          )}
        </div>
      </div>
    </div>
  )
}
