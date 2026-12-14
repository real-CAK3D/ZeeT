// The command board: commands people made with their own bots, shared so others can add them.
// Every post waits for staff to check it before anyone else sees it.
import { useEffect, useState } from 'react'
import { Check, Plus, Send, ShieldCheck, Terminal, X } from 'lucide-react'
import { toast } from '../lib/app'
import { customCommands, dropCustomCache, myBot, type CustomCmd } from '../lib/commands'
import { boardAdd, boardList, boardPost, boardReview, boardStaff, type BoardCmd } from '../lib/brain/client'
import { Ico } from './icons'
import { Sheet, busyClick } from './kit'

type Tab = 'board' | 'post' | 'review'
const STATUS: Record<BoardCmd['status'], string> = { pending: 'Waiting for a check', approved: 'On the board', rejected: 'Not approved', retired: 'Taken down' }

export function CmdBoardHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const o = () => setOpen(true)
    window.addEventListener('zeet:cmd-board', o)
    return () => window.removeEventListener('zeet:cmd-board', o)
  }, [])
  return <Sheet open={open} onClose={() => setOpen(false)} title="Command board">{open && <Board />}</Sheet>
}

function Board() {
  const [tab, setTab] = useState<Tab>('board')
  const [staff, setStaff] = useState(false)
  const [unlocked, setUnlocked] = useState<boolean | null>(null)
  const [list, setList] = useState<BoardCmd[] | null>(null)
  const [mine, setMine] = useState<BoardCmd[]>([])
  const [cmds, setCmds] = useState<CustomCmd[]>([])
  const [pick, setPick] = useState('')
  const [about, setAbout] = useState('')
  const [notes, setNotes] = useState<Record<number, string>>({})
  const load = () => {
    setList(null)
    boardList(tab === 'review' ? 'review' : 'board').then(setList, (e) => { toast((e as Error).message, '⚠️'); setList([]) })
    if (tab === 'post') boardList('mine').then(setMine, () => {})
  }
  useEffect(() => { boardStaff().then(setStaff); myBot().then((b) => setUnlocked(!b.locked), () => setUnlocked(false)); customCommands(true).then((c) => setCmds(c.filter((x) => x.mine)), () => {}) }, [])
  useEffect(load, [tab])

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="sub small" style={{ lineHeight: 1.45 }}>Commands your gang and everyone else made for their own bots. Add one and <b>your</b> bot can run it. Staff check every post before it shows up here.</div>
      <div className="row" style={{ gap: 6 }} role="tablist">
        <button role="tab" aria-selected={tab === 'board'} className={'chip' + (tab === 'board' ? ' on' : '')} onClick={() => setTab('board')}><Ico i={Terminal} /> Browse</button>
        <button role="tab" aria-selected={tab === 'post'} className={'chip' + (tab === 'post' ? ' on' : '')} onClick={() => setTab('post')}><Ico i={Send} /> Share yours</button>
        {staff && <button role="tab" aria-selected={tab === 'review'} className={'chip' + (tab === 'review' ? ' on' : '')} onClick={() => setTab('review')}><Ico i={ShieldCheck} /> Check</button>}
      </div>

      {tab === 'board' && (
        list === null ? <div className="sub">Cooking up the board…</div>
          : list.length === 0 ? <div className="sub">Nothing on the board yet. Be the first: share a command you made.</div>
          : list.map((c) => (
            <div key={c.id} className="cmdboard-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <b>/{c.name}</b> <span className="sub small">by {c.by} · added {c.adds}x</span>
                {c.about && <div className="small">{c.about}</div>}
                <div className="sub small"><code>{c.template}</code></div>
              </div>
              {c.have ? <span className="sub small"><Ico i={Check} /> Yours</span>
                : <button className="btn small" disabled={unlocked === false} title={unlocked === false ? 'Unlock your own bot first' : undefined} onClick={busyClick(async () => {
                  try { await boardAdd(c.id); dropCustomCache(); toast(`/${c.name} added to your bot`, '✨'); load() } catch (e) { toast((e as Error).message, '⚠️') }
                })}><Ico i={Plus} /> Add</button>}
              {staff && <button className="iconbtn" aria-label={'Take down /' + c.name} title="Take it down (staff)" onClick={busyClick(async () => { if (!confirm(`Take /${c.name} off the board?`)) return; try { await boardReview(c.id, 'retired'); load() } catch (e) { toast((e as Error).message, '⚠️') } })}><Ico i={X} /></button>}
            </div>
          ))
      )}
      {tab === 'board' && unlocked === false && <div className="sub small">Unlock your own bot (Bot Room key in the Swag shop) to add commands.</div>}

      {tab === 'post' && (
        <>
          {unlocked === false ? <div className="sub">Unlock your own bot first. Then make a command and share it here.</div>
            : cmds.length === 0 ? <div className="sub">You haven’t made any commands yet. Open your bot (type <b>/bot</b>) and make one.</div>
            : (
              <>
                <label className="slbl">Which command?</label>
                <div className="row wrap" style={{ gap: 6 }}>
                  {cmds.map((c) => <button key={c.name} className={'chip' + (pick === c.name ? ' on' : '')} onClick={() => setPick(c.name)}>/{c.name}</button>)}
                </div>
                {pick && <div className="sub small"><code>{cmds.find((c) => c.name === pick)?.template}</code></div>}
                <label className="slbl">What it does (optional)</label>
                <input className="in" maxLength={120} placeholder="Slaps your friend with a random fish" value={about} onChange={(e) => setAbout(e.target.value)} />
                <button className="btn primary" disabled={!pick} onClick={busyClick(async () => {
                  try { await boardPost(pick, about); toast('Sent! Staff will check it soon', '📨'); setPick(''); setAbout(''); load() } catch (e) { toast((e as Error).message, '⚠️') }
                })}>Send it for a check</button>
                <div className="sub tiny">Keep it kind. No private info, no mean stuff about real people. Staff can take things down later too.</div>
              </>
            )}
          {mine.length > 0 && <label className="slbl">What you shared</label>}
          {mine.map((c) => (
            <div key={c.id} className="cmdboard-row">
              <div className="grow"><b>/{c.name}</b> <span className={'cmdboard-status ' + c.status}>{STATUS[c.status]}</span>{c.note && <div className="sub small">{c.note}</div>}</div>
              {c.status === 'approved' && <span className="sub small">added {c.adds}x</span>}
            </div>
          ))}
        </>
      )}

      {tab === 'review' && staff && (
        list === null ? <div className="sub">Cooking…</div>
          : list.length === 0 ? <div className="sub">Nothing waiting. W.</div>
          : list.map((c) => (
            <div key={c.id} className="cmdboard-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <b>/{c.name}</b> <span className="sub small">by {c.by} (@{c.handle})</span>
                {c.about && <div className="small">{c.about}</div>}
                <div className="small"><code>{c.template}</code></div>
                <input className="in" style={{ marginTop: 6 }} placeholder="Note to them (optional)" maxLength={200} value={notes[c.id] || ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />
              </div>
              <div className="col" style={{ gap: 6 }}>
                <button className="btn small" onClick={busyClick(async () => { try { await boardReview(c.id, 'approved', notes[c.id]); toast('Approved', '✅'); load() } catch (e) { toast((e as Error).message, '⚠️') } })}><Ico i={Check} /> OK</button>
                <button className="btn small ghost danger" onClick={busyClick(async () => { try { await boardReview(c.id, 'rejected', notes[c.id]); toast('Passed on it', '🚫'); load() } catch (e) { toast((e as Error).message, '⚠️') } })}><Ico i={X} /> No</button>
              </div>
            </div>
          ))
      )}
    </div>
  )
}
