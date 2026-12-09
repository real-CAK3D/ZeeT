import { useEffect, useState } from 'react'
import { signOutDevice } from '../lib/push'
import { sb, type Profile } from '../lib/supabase'
import { app, toast } from '../lib/app'
import { useNow, timeAgo } from './kit'
import { Ico } from './icons'

export type Restriction = 'ban' | 'timeout' | 'mute' | null
type ModFields = Pick<Profile, 'banned_at' | 'timeout_until' | 'muted_until'>

/** what a person is currently restricted from (mirrors zt_restriction on the server) */
export function restrictionOf(p?: Partial<ModFields> | null): Restriction {
  if (!p) return null
  if (p.banned_at) return 'ban'
  if (p.timeout_until && Date.parse(p.timeout_until) > Date.now()) return 'timeout'
  if (p.muted_until && Date.parse(p.muted_until) > Date.now()) return 'mute'
  return null
}
const until = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }) : '')

function useMyReason() {
  const [r, setR] = useState<{ reason: string; by_name: string | null } | null>(null)
  useEffect(() => {
    sb.from('zt_mod_reasons').select('reason, by_name').eq('user_id', app.get().userId).maybeSingle().then(({ data }) => setR(data))
  }, [])
  return r
}

function Appeal() {
  const [text, setText] = useState('')
  const [sent, setSent] = useState(false)
  if (sent) return <div className="small sub"><Ico e="✅" /> Appeal sent. Staff will reply in Support.</div>
  return (
    <div className="col" style={{ gap: 6 }}>
      <textarea className="in" rows={3} placeholder="Think this was a mistake? Tell the staff why." value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
      <button
        className="btn"
        disabled={text.trim().length < 10}
        onClick={async () => {
          const { error } = await sb.rpc('zt_open_ticket', { p_kind: 'appeal', p_subject: 'Appeal', p_body: text.trim() })
          if (error) return toast(error.message, '⚠️')
          setSent(true)
        }}
      >
        Send appeal
      </button>
    </div>
  )
}

/** full-screen lock for banned accounts */
export function BannedScreen() {
  const r = useMyReason()
  return (
    <div className="center" style={{ minHeight: '100dvh', padding: 20, display: 'grid', placeItems: 'center' }}>
      <div className="card col" style={{ maxWidth: 420, gap: 12, textAlign: 'left' }}>
        <div style={{ fontSize: 48, textAlign: 'center' }}><Ico e="⛔" /></div>
        <h2 style={{ margin: 0, textAlign: 'center' }}>Your account is banned</h2>
        {r?.reason && (
          <div className="small">
            <b>Reason:</b> {r.reason}
          </div>
        )}
        <div className="small sub">You can't use ZeeT while banned. Your gang, rooms and messages are kept in case the ban is lifted.</div>
        <Appeal />
        <button className="btn ghost" onClick={() => signOutDevice().then(() => location.reload())}>
          Sign out
        </button>
      </div>
    </div>
  )
}

/** slim banner for muted / timed-out people */
export function RestrictionBanner({ me }: { me: ModFields }) {
  useNow(30000)
  const r = restrictionOf(me)
  const [open, setOpen] = useState(false)
  if (r !== 'mute' && r !== 'timeout') return null
  const end = r === 'timeout' ? me.timeout_until : me.muted_until
  return (
    <div className="card restrict-banner" data-restriction={r}>
      <div className="row">
        <span style={{ fontSize: 22 }}>{r === 'timeout' ? <Ico e="⏳" /> : <Ico e="🔇" />}</span>
        <div className="grow small">
          <b>{r === 'timeout' ? "You're in a timeout" : "You're muted"}</b> until {until(end)}.{' '}
          {r === 'timeout' ? "You can't send messages, post, join rooms, add to your gang or send gifts." : "You can't send messages or post, but you can still hang out."}
        </div>
        <button className="btn sm ghost" onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Appeal'}
        </button>
      </div>
      {open && <Appeal />}
    </div>
  )
}

const DURS: [number, string][] = [
  [10, '10 min'],
  [60, '1 hour'],
  [1440, '1 day'],
  [10080, '1 week']
]

/** staff panel: mute / timeout / ban someone ranked below you */
export function ModPanel({ p, onDone }: { p: Profile; onDone?: () => void }) {
  const [mins, setMins] = useState(60)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [cur, setCur] = useState<{ reason: string; by_name: string | null; at: string } | null>(null)
  useEffect(() => {
    sb.from('zt_mod_reasons').select('reason, by_name, at').eq('user_id', p.id).maybeSingle().then(({ data }) => setCur(data))
  }, [p.id])
  const r = restrictionOf(p)
  async function act(action: string) {
    if (action === 'ban' && !confirm(`Ban ${p.display_name}? They'll be locked out until unbanned.`)) return
    setBusy(true)
    const { error } = await sb.rpc('zt_app_moderate', { p_user: p.id, p_action: action, p_minutes: mins, p_reason: reason.trim() })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    toast(`Done: ${action} ${p.display_name}`, '🛡️')
    onDone?.()
  }
  return (
    <div className="col modpanel" style={{ gap: 8 }}>
      <div className="small">
        Now:{' '}
        <b>
          {r === 'ban' ? <><Ico e="⛔" /> Banned</> : r === 'timeout' ? <><Ico e="⏳" /> Timeout until {until(p.timeout_until)}</> : r === 'mute' ? <><Ico e="🔇" /> Muted until {until(p.muted_until)}</> : <><Ico e="✅" /> No restrictions</>}
        </b>
        {cur && r && (
          <span className="sub">
            {' '}
            · {cur.reason || 'no reason given'} ({cur.by_name}, {timeAgo(cur.at)})
          </span>
        )}
      </div>
      <input className="in" placeholder="Reason (they'll see this)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
      <div className="row wrap" style={{ gap: 6 }}>
        {DURS.map(([m, l]) => (
          <button key={m} className={'chip' + (mins === m ? ' on' : '')} onClick={() => setMins(m)}>
            {l}
          </button>
        ))}
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <button className="btn sm" disabled={busy} onClick={() => act('mute')}>
          <Ico e="🔇" /> Mute
        </button>
        <button className="btn sm" disabled={busy} onClick={() => act('timeout')}>
          <Ico e="⏳" /> Timeout
        </button>
        <button className="btn sm danger" disabled={busy} onClick={() => act('ban')}>
          <Ico e="⛔" /> Ban
        </button>
      </div>
      {r && (
        <div className="row wrap" style={{ gap: 6 }}>
          {p.muted_until && <button className="btn sm ghost" disabled={busy} onClick={() => act('unmute')}>Unmute</button>}
          {p.timeout_until && <button className="btn sm ghost" disabled={busy} onClick={() => act('untimeout')}>End timeout</button>}
          {p.banned_at && <button className="btn sm ghost" disabled={busy} onClick={() => act('unban')}>Unban</button>}
        </div>
      )}
    </div>
  )
}
