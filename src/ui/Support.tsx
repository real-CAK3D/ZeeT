// Discord-style support: report someone, ask for help, appeal; staff reply, claim, escalate to admins / creators.
import { useEffect, useRef, useState } from 'react'
import { app, toast, sendToUserLive } from '../lib/app'
import { sb, type Profile } from '../lib/supabase'
import { db } from '../lib/db'
import { Sheet, timeAgo, openProfile } from './kit'
import { can } from '../lib/roles'
import { ModPanel } from './Moderation'
import { openBugReport } from './BugReport'
import { Ico, iconize } from './icons'

export type Ticket = {
  id: number
  kind: 'report' | 'help' | 'appeal' | 'bug' | 'other'
  subject: string
  status: 'open' | 'claimed' | 'resolved' | 'closed'
  tier: number
  opener_id: string | null
  opener_name: string | null
  target_id: string | null
  target_name: string | null
  assignee_id: string | null
  evidence: { messages?: { from: string; text: string; ts: number }[]; room_id?: string; bug?: Record<string, unknown> & { screenshot?: string | null; errors?: string[] } } | null
  created_at: string
  updated_at: string
}
type Msg = { id: number; ticket_id: number; author_id: string | null; author_name: string | null; body: string; internal: boolean; system: boolean; created_at: string }

export const KINDS: { id: Ticket['kind']; label: string }[] = [
  { id: 'help', label: '🙋 I need help' },
  { id: 'report', label: '🚩 Report someone' },
  { id: 'bug', label: '🐞 Something is broken' },
  { id: 'appeal', label: '⚖️ Appeal a decision' },
  { id: 'other', label: '💬 Something else' }
]
export const REASONS = ['Harassment or bullying', 'Racism or hate', 'Threats or violence', 'Sexual content', 'Spam or scams', 'Pretending to be someone', 'Something else']
export const TIER_NAME = (t: number) => (t >= 100 ? 'Creators' : t >= 90 ? 'Admins' : 'Support team')
export const STATUS: Record<Ticket['status'], string> = { open: '🟡 Waiting', claimed: '🔵 Being handled', resolved: '🟢 Resolved', closed: '⚫ Closed' }

export async function openTicket(kind: Ticket['kind'], subject: string, body: string, target?: string | null, evidence?: unknown) {
  const { data, error } = await sb.rpc('zt_open_ticket', { p_kind: kind, p_subject: subject, p_body: body, p_target: target || null, p_evidence: evidence ?? null })
  if (error) throw error
  return data as number
}

/** recent DMs with someone, from this device, to attach as proof */
async function dmEvidence(uid: string) {
  const rows = await db.msgs.where('thread').equals('dm:' + uid).toArray()
  return rows
    .sort((a, b) => a.ts - b.ts)
    .slice(-30)
    .map((m) => ({ from: m.mine ? 'me' : uid, text: m.kind === 'text' ? m.text : `[${m.kind}]`, ts: m.ts }))
}

export function ReportSheet({ target, onClose }: { target: Pick<Profile, 'id' | 'display_name' | 'handle'>; onClose: () => void }) {
  const [reason, setReason] = useState(REASONS[0])
  const [text, setText] = useState('')
  const [attach, setAttach] = useState(true)
  const [busy, setBusy] = useState(false)
  async function send() {
    setBusy(true)
    try {
      const messages = attach ? await dmEvidence(target.id) : []
      await openTicket('report', `${reason}: ${target.display_name}`, text.trim() || reason, target.id, messages.length ? { messages } : null)
      toast('Report sent. Staff will look at it, and you can follow it in Settings → Support.', '🛡️')
      onClose()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy(false)
  }
  return (
    <Sheet open onClose={onClose} title={`Report ${target.display_name}`}>
      <div className="col">
        <div className="tiny sub">Reports go to the ZeeT staff team, never to the person you report. Reports about staff go straight to the people above them.</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {REASONS.map((r) => (
            <button key={r} className={'chip' + (reason === r ? ' on' : '')} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
        <textarea className="in" rows={3} maxLength={2000} placeholder="What happened? (optional)" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="row small" style={{ gap: 8 }}>
          <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
          Attach our recent messages from this device as proof
        </label>
        <button className="btn danger" disabled={busy} onClick={send}>
          {busy ? 'Sending…' : 'Send report'}
        </button>
      </div>
    </Sheet>
  )
}

/** the conversation on one ticket, for the person who opened it or for staff */
export function TicketThread({ t, staff, onChanged }: { t: Ticket; staff: boolean; onChanged?: () => void }) {
  const me = app.use((s) => s.me)!
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [note, setNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const modId = staff && can(me.roles, 'moderate_users') ? t.target_id || (t.kind === 'appeal' ? t.opener_id : null) : null
  const [modP, setModP] = useState<Profile | null>(null)
  const openMod = async () => {
    if (modP) return setModP(null)
    const { data } = await sb.from('zt_profiles').select('*').eq('id', modId!).maybeSingle()
    if (data) setModP(data as Profile)
  }
  const load = () =>
    sb
      .from('zt_ticket_msgs')
      .select('*')
      .eq('ticket_id', t.id)
      .order('id')
      .then(({ data }) => {
        setMsgs((data as Msg[]) || [])
        setTimeout(() => end.current?.scrollIntoView({ block: 'nearest' }), 50)
      })
  useEffect(() => {
    load()
    const f = (e: Event) => (e as CustomEvent).detail?.id === t.id && load()
    window.addEventListener('zeet:ticket', f)
    return () => window.removeEventListener('zeet:ticket', f)
  }, [t.id])
  async function reply() {
    if (!text.trim()) return
    setBusy(true)
    const { error } = await sb.rpc('zt_ticket_reply', { p_id: t.id, p_body: text.trim(), p_internal: staff && note })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    setText('')
    // let the other side know
    if (staff && !note && t.opener_id) sendToUserLive(t.opener_id, 'ticket', { id: t.id }).catch(() => {})
    load()
    onChanged?.()
  }
  async function act(a: string) {
    if (a === 'escalate' && !confirm(`Send this to the ${TIER_NAME(t.tier >= 90 ? 100 : 90).toLowerCase()}?`)) return
    const { error } = await sb.rpc('zt_ticket_action', { p_id: t.id, p_action: a })
    if (error) return toast(error.message, '⚠️')
    if (t.opener_id && a !== 'claim' && t.opener_id !== me.id) sendToUserLive(t.opener_id, 'ticket', { id: t.id }).catch(() => {})
    load()
    onChanged?.()
  }
  const closed = t.status === 'closed'
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="small">
        <b>{t.subject}</b>
        <div className="tiny sub">
          #{t.id} · {iconize(STATUS[t.status])} · with {TIER_NAME(t.tier)} · opened {timeAgo(t.created_at)} ago
          {staff && t.opener_name && <> · by {t.opener_name}</>}
        </div>
        {staff && t.target_id && (
          <button className="btn sm" style={{ marginTop: 6 }} onClick={() => openProfile(t.target_id!)}>
            <Ico e="👤" /> {t.target_name || 'Reported person'}
          </button>
        )}
        {modId && modId !== me.id && (
          <button className="btn sm ghost" style={{ marginTop: 6, marginLeft: 6 }} onClick={openMod}>
            <Ico e="🛡" /> {modP ? 'Hide' : t.kind === 'appeal' ? 'Review restriction' : 'Mute / timeout / ban'}
          </button>
        )}
        {modP && <ModPanel p={modP} onDone={() => setModP(null)} />}
      </div>
      {staff && t.evidence?.messages?.length ? (
        <details className="card tiny">
          <summary><Ico e="📎" /> {t.evidence.messages.length} attached messages</summary>
          <div className="col" style={{ gap: 4, marginTop: 6 }}>
            {t.evidence.messages.map((m, i) => (
              <div key={i}>
                <span className="sub">{new Date(m.ts).toLocaleString()} </span>
                <b>{m.from === 'me' ? t.opener_name || 'Reporter' : t.target_name || 'Them'}:</b> {m.text}
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {staff && t.evidence?.bug ? (
        <details className="card tiny" open>
          <summary><Ico e="🐞" /> Bug details (attached automatically)</summary>
          <div className="col" style={{ gap: 2, marginTop: 6 }}>
            {Object.entries(t.evidence.bug)
              .filter(([k, v]) => k !== 'screenshot' && k !== 'errors' && v !== null && v !== '' && v !== false)
              .map(([k, v]) => (
                <div key={k}>
                  <span className="sub">{k.replace(/_/g, ' ')}:</span> {String(v)}
                </div>
              ))}
            {!!t.evidence.bug.errors?.length && (
              <div>
                <span className="sub">recent errors:</span>
                <pre className="bug-errors">{t.evidence.bug.errors.join(String.fromCharCode(10))}</pre>
              </div>
            )}
            {t.evidence.bug.screenshot && (
              <a href={t.evidence.bug.screenshot} target="_blank" rel="noreferrer">
                <img src={t.evidence.bug.screenshot} alt="Screenshot" style={{ maxWidth: '100%', borderRadius: 10, marginTop: 4 }} />
              </a>
            )}
          </div>
        </details>
      ) : null}
      <div className="tthread">
        {msgs.map((m) =>
          m.system ? (
            <div key={m.id} className="tsys tiny">
              {m.body} · {timeAgo(m.created_at)}
            </div>
          ) : (
            <div key={m.id} className={'tmsg' + (m.author_id === me.id ? ' mine' : '') + (m.internal ? ' note' : '')}>
              <div className="tiny sub">
                {m.internal && <><Ico e="🔒" /> Staff note · </>}
                {m.author_id === t.opener_id ? m.author_name : staff ? m.author_name : 'ZeeT staff'} · {timeAgo(m.created_at)}
              </div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
            </div>
          )
        )}
        <div ref={end} />
      </div>
      {(!closed || staff) && (
        <div className="col" style={{ gap: 6 }}>
          <textarea className="in" rows={2} maxLength={4000} placeholder={staff ? (note ? 'Private note for staff…' : 'Reply to them…') : 'Add a message…'} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row wrap" style={{ gap: 6 }}>
            {staff && (
              <label className="row tiny" style={{ gap: 6 }}>
                <input type="checkbox" checked={note} onChange={(e) => setNote(e.target.checked)} /> Staff-only note
              </label>
            )}
            <button className="btn primary sm grow" disabled={busy || !text.trim()} onClick={reply}>
              Send
            </button>
          </div>
        </div>
      )}
      <div className="row wrap" style={{ gap: 6 }}>
        {staff ? (
          <>
            {t.assignee_id !== me.id && !closed && (
              <button className="btn sm" onClick={() => act('claim')}>
                <Ico e="✋" /> Claim
              </button>
            )}
            {t.tier < 100 && !closed && (
              <button className="btn sm" onClick={() => act('escalate')}>
                <Ico e="⬆" /> Escalate to {TIER_NAME(t.tier >= 90 ? 100 : 90)}
              </button>
            )}
            {t.status !== 'resolved' && !closed && (
              <button className="btn sm" onClick={() => act('resolve')}>
                <Ico e="✅" /> Resolve
              </button>
            )}
            {!closed ? (
              <button className="btn sm ghost" onClick={() => act('close')}>
                Close
              </button>
            ) : (
              <button className="btn sm ghost" onClick={() => act('reopen')}>
                Reopen
              </button>
            )}
          </>
        ) : (
          !closed && (
            <button className="btn sm ghost" onClick={() => act('close')}>
              Close this ticket
            </button>
          )
        )}
      </div>
    </div>
  )
}

/** Settings → Support: contact staff and follow my tickets */
export function SupportCenter() {
  const me = app.use((s) => s.me)!
  const [list, setList] = useState<Ticket[] | null>(null)
  const [open, setOpen] = useState<Ticket | null>(null)
  const [kind, setKind] = useState<Ticket['kind']>('help')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () =>
    sb
      .from('zt_tickets')
      .select('*')
      .eq('opener_id', me.id)
      .order('updated_at', { ascending: false })
      .then(({ data }) => setList((data as Ticket[]) || []))
  useEffect(() => {
    load()
  }, [])
  async function send() {
    setBusy(true)
    try {
      await openTicket(kind, subject.trim(), body.trim())
      toast('Sent! Staff usually reply within a day. You will get a ping here.', '📨')
      setSubject('')
      setBody('')
      load()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy(false)
  }
  return (
    <div className="col">
      <div className="col">
        <button className="btn wrapbtn" onClick={openBugReport}><Ico e="🐞" /> <span>Report a bug <span className="tiny sub">adds the app version and a screenshot</span></span></button>
        <h3 style={{ margin: 0 }}><Ico e="🛟" /> Contact the ZeeT team</h3>
        <div className="tiny sub">Messages go to support, moderators and admins. If they can't sort it, they pass it up to the creators. To report a person, you can also tap <Ico e="🚩" /> Report on their profile.</div>
        <div className="row wrap" style={{ gap: 6 }}>
          {KINDS.map((k) => (
            <button key={k.id} className={'chip' + (kind === k.id ? ' on' : '')} onClick={() => setKind(k.id)}>
              {iconize(k.label)}
            </button>
          ))}
        </div>
        <input className="in" maxLength={120} placeholder="Short title" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <textarea className="in" rows={4} maxLength={4000} placeholder="Tell us what's going on" value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn primary" disabled={busy || !subject.trim() || !body.trim()} onClick={send}>
          {busy ? 'Sending…' : 'Send to staff'}
        </button>
      </div>
      <div className="label">My tickets</div>
      {!list && <div className="card sub">Loading…</div>}
      {list && !list.length && <div className="card sub">No tickets yet.</div>}
      {list?.map((t) => (
        <button key={t.id} className="card ticketrow" onClick={() => setOpen(t)}>
          <b className="grow ellipsis">{t.subject}</b>
          <span className="tiny">{iconize(STATUS[t.status])}</span>
          <span className="tiny sub">{timeAgo(t.updated_at)}</span>
        </button>
      ))}
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={`Ticket #${open.id}`}>
          <TicketThread t={open} staff={false} onChanged={load} />
        </Sheet>
      )}
    </div>
  )
}
