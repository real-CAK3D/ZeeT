// "My bot runs my rooms" switch, the bot game builder, and the creator review queue (inside the bot sheet).
import { useEffect, useState } from 'react'
import { Brain, Shuffle, Split, Dices, Trash2, Check, X, Plus, BadgeCheck, Circle, type LucideIcon } from 'lucide-react'
import { app, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { busyClick } from './kit'
import { dropRoomBot, dropRoomGames, type BotGame } from '../lib/botgames'
import type { Bot } from '../lib/commands'

type Kind = BotGame['kind']
const KINDS: Record<Kind, { label: string; icon: LucideIcon; help: string; a: string; b?: string }> = {
  quiz: { label: 'Quiz', icon: Brain, help: 'Your bot asks a question. First to /answer it right wins', a: 'Question', b: 'Answer' },
  scramble: { label: 'Scramble', icon: Shuffle, help: 'Your bot scrambles a word. First to /unscramble it wins', a: 'Word (letters only)' },
  wyr: { label: 'Would you rather', icon: Split, help: 'Your bot posts a would-you-rather poll', a: 'Choice 1', b: 'Choice 2' },
  wheel: { label: 'Spin the wheel', icon: Dices, help: 'Your bot spins and lands on one of your spots', a: 'Spot on the wheel' }
}
type Row = { a: string; b: string }
const blank = (): Row[] => [{ a: '', b: '' }, { a: '', b: '' }, { a: '', b: '' }]

function toData(kind: Kind, rows: Row[]) {
  const r = rows.filter((x) => x.a.trim() || x.b.trim())
  if (kind === 'quiz') return { items: r.map((x) => ({ q: x.a, a: x.b })) }
  if (kind === 'wyr') return { items: r.map((x) => ({ a: x.a, b: x.b })) }
  return { items: r.map((x) => x.a) }
}
function fromData(g: BotGame): Row[] {
  return (g.data?.items || []).map((it: any) =>
    g.kind === 'quiz' ? { a: it.q, b: it.a } : g.kind === 'wyr' ? { a: it.a, b: it.b } : { a: String(it), b: '' }
  )
}
const STATUS: Record<BotGame['status'], string> = { pending: 'Waiting for a creator', approved: 'Approved', rejected: 'Needs changes' }

type Step = { k: string; label: string; done: boolean; have: number | null; need: number | null }
type VQ = { owner_id: string; name: string; face: string; vibe: string; xp: number; owner_name: string; owner_handle: string; games: number; cmds: string[] }

export function BotGames({ inRooms, onRooms, bot, onBot }: { inRooms: boolean; onRooms: (on: boolean) => Promise<void> | void; bot: Bot | null; onBot: (b: Bot) => void }) {
  const me = app.use((s) => s.me)
  const creator = (me?.roles || []).includes('creator')
  const [games, setGames] = useState<BotGame[]>([])
  const [vq, setVq] = useState<VQ[]>([])
  const [review, setReview] = useState<(BotGame & { zt_profiles?: { display_name: string; handle: string } })[]>([])
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [kind, setKind] = useState<Kind>('quiz')
  const [rows, setRows] = useState<Row[]>(blank())
  const [steps, setSteps] = useState<Step[]>([])

  const load = async () => {
    if (!me) return
    const { data } = await sb.from('zt_bot_games').select('*').eq('owner_id', me.id).order('created_at', { ascending: false })
    setGames((data as BotGame[]) || [])
    sb.rpc('zt_bot_verify_steps').then(({ data: st }) => setSteps(Array.isArray(st) ? (st as Step[]) : []))
    if (creator) {
      const r = await sb.from('zt_bot_games').select('*, zt_profiles!zt_bot_games_owner_id_fkey(display_name, handle)').eq('status', 'pending').order('created_at')
      if (r.error) toast('Could not load games to review: ' + r.error.message, '⚠️')
      setReview((r.data as any[]) || [])
      const q = await sb.rpc('zt_bot_verify_queue')
      setVq(Array.isArray(q.data) ? (q.data as VQ[]) : [])
    }
  }
  useEffect(() => { load() }, [me?.id, creator])
  useEffect(() => { // the sheet stays mounted, so reload when it opens or news lands
    const r = () => { load() }
    window.addEventListener('zeet:bot', r)
    window.addEventListener('zeet:inbox', r)
    return () => { window.removeEventListener('zeet:bot', r); window.removeEventListener('zeet:inbox', r) }
  }, [me?.id, creator])

  const reset = () => { setEdit(false); setName(''); setAbout(''); setKind('quiz'); setRows(blank()) }
  const k = KINDS[kind]
  const two = !!k.b

  const vs = bot?.verify_state || 'none'
  return (
    <>
      <label className="slbl">Verified</label>
      <div className="row between bot-rooms bot-verify" style={{ gap: 10 }}>
        <span className="grow">
          <b className="row" style={{ gap: 5 }}>{vs === 'verified' ? <><BadgeCheck size={16} className="ico-good" /> Your bot is verified</> : vs === 'asked' ? 'Waiting for a creator to check it' : vs === 'declined' ? 'Not verified yet' : 'Get your bot verified'}</b>
          <div className="sub small">
            {vs === 'verified'
              ? 'You can ask to bring it into rooms you\'re part of. The room owner says yes or no in the room\'s Bots tab.'
              : vs === 'declined'
                ? (bot?.verify_note ? 'Creator: ' + bot.verify_note + '. ' : '') + 'Fix it up and ask again.'
                : 'A creator checks your bot. Verified bots can join other people\'s rooms (with the owner\'s OK). Renaming it takes the check away.'}
          </div>
        </span>
      </div>
      {(vs === 'none' || vs === 'declined') && steps.length > 0 && (
        <div className="bot-steps card">
          <div className="row between"><b className="small">Before you ask</b><span className="tiny sub">{steps.filter((x) => x.done).length} of {steps.length} done</span></div>
          <div className="bot-steps-bar"><span style={{ width: `${(steps.filter((x) => x.done).length / steps.length) * 100}%` }} /></div>
          {steps.map((x) => (
            <div key={x.k} className={'bot-step' + (x.done ? ' done' : '')}>
              {x.done ? <Check size={16} className="ico-good" /> : <Circle size={16} />}
              <span className="grow">{x.label}</span>
              {x.need != null && !x.done && <span className="tiny sub">{x.have}/{x.need}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        {(vs === 'none' || vs === 'declined') && (
          <button className="btn sm primary" disabled={steps.length > 0 && steps.some((x) => !x.done)} onClick={busyClick(async () => {
            const { data, error } = await sb.rpc('zt_bot_verify_ask')
            if (error) return toast(error.message, '⚠️')
            onBot(data as Bot)
            toast('Sent to the creators', '✨')
          })}>{steps.some((x) => !x.done) ? 'Finish the steps to ask' : 'Ask a creator'}</button>
        )}
      </div>

      <label className="slbl">Rooms</label>
      <div className="row between bot-rooms" style={{ gap: 10 }}>
        <span className="grow">
          <b>My bot runs my rooms</b>
          <div className="sub small">Off: ZeeT Bot answers commands everywhere. On: in rooms you own, your bot answers instead and plays your approved games.</div>
        </span>
        <button role="switch" aria-checked={inRooms} aria-label="My bot runs my rooms" className={'toggle' + (inRooms ? ' on' : '')} onClick={busyClick(async () => onRooms(!inRooms))} />
      </div>

      <label className="slbl">Bot games</label>
      <div className="sub small" style={{ marginBottom: 8 }}>Make your own / game. A creator checks it, then your bot can run it in rooms you own.</div>
      {!edit && <button className="btn" style={{ width: '100%' }} onClick={() => setEdit(true)}><Plus size={16} /> Make a game</button>}
      {edit && (
        <div className="bgame-form card">
          <div className="seg" role="tablist" style={{ flexWrap: 'wrap' }}>
            {(Object.keys(KINDS) as Kind[]).map((x) => {
              const I = KINDS[x].icon
              return <button key={x} role="tab" aria-selected={kind === x} className={kind === x ? 'on' : ''} onClick={() => setKind(x)}><I size={14} /> {KINDS[x].label}</button>
            })}
          </div>
          <div className="sub small" style={{ margin: '6px 0' }}>{k.help}</div>
          <div className="row" style={{ gap: 8 }}>
            <span className="sub">/</span>
            <input className="in" style={{ width: 130 }} placeholder="mytrivia" aria-label="Game command" value={name} maxLength={16} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} />
            <input className="in grow" placeholder="What is it? (optional)" aria-label="About the game" value={about} maxLength={80} onChange={(e) => setAbout(e.target.value)} />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="row" style={{ gap: 6, marginTop: 6 }}>
              <input className="in grow" placeholder={k.a + ' ' + (i + 1)} aria-label={k.a + ' ' + (i + 1)} value={r.a} maxLength={kind === 'quiz' ? 140 : 80} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
              {two && <input className="in grow" placeholder={k.b} aria-label={k.b + ' ' + (i + 1)} value={r.b} maxLength={kind === 'quiz' ? 40 : 80} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, b: e.target.value } : x)))} />}
              {rows.length > 3 && <button className="iconbtn" aria-label="Remove" onClick={() => setRows(rows.filter((_, j) => j !== i))}><X size={15} /></button>}
            </div>
          ))}
          {rows.length < 50 && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => setRows([...rows, { a: '', b: '' }])}><Plus size={14} /> Add another</button>}
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn" onClick={reset}>Cancel</button>
            <button
              className="btn primary grow"
              disabled={name.length < 3}
              onClick={busyClick(async () => {
                const { error } = await sb.rpc('zt_bot_game_save', { p_name: name, p_about: about, p_kind: kind, p_data: toData(kind, rows) })
                if (error) return toast(error.message, '⚠️')
                toast(`/${name} sent to the creators for a check`, '✨')
                reset()
                load()
              })}
            >
              Send for approval
            </button>
          </div>
        </div>
      )}

      {games.map((g) => {
        const I = KINDS[g.kind].icon
        return (
          <div key={g.id} className="row between cmd-row bgame-row">
            <div className="grow" style={{ minWidth: 0 }}>
              <b><I size={14} /> /{g.name}</b> <span className={'bgame-st ' + g.status}>{STATUS[g.status]}</span>
              <div className="sub small ellipsis">{g.about || KINDS[g.kind].label} · {g.data?.items?.length || 0} items · played {g.plays}x</div>
              {g.status === 'rejected' && g.staff_note && <div className="sub small">Creator: {g.staff_note}</div>}
            </div>
            <button className="btn sm" onClick={() => { setEdit(true); setName(g.name); setAbout(g.about); setKind(g.kind); setRows(fromData(g)) }}>Edit</button>
            <button className="iconbtn" aria-label={'Delete /' + g.name} onClick={busyClick(async () => { await sb.rpc('zt_bot_game_delete', { p_id: g.id }); dropRoomGames(); load() })}><Trash2 size={16} /></button>
          </div>
        )
      })}

      {creator && (
        <>
          <label className="slbl">Bots to verify ({vq.length})</label>
          {vq.length === 0 && <div className="sub small">Nothing waiting.</div>}
          {vq.map((b) => (
            <div key={b.owner_id} className="card bgame-review bot-vq">
              <b>{b.name}</b> <span className="sub small">· by {b.owner_name} (@{b.owner_handle}) · {b.vibe} · {b.xp} XP · {b.games} approved games</span>
              {b.cmds.length > 0 && <ul className="bgame-items">{b.cmds.map((c, i) => <li key={i}>/{c}</li>)}</ul>}
              <div className="row" style={{ gap: 8, marginTop: 6 }}>
                <button className="btn sm primary" onClick={busyClick(async () => {
                  const { error } = await sb.rpc('zt_bot_verify', { p_owner: b.owner_id, p_ok: true })
                  if (error) return toast(error.message, '⚠️')
                  toast(b.name + ' is verified', '✅')
                  load()
                })}><BadgeCheck size={14} /> Verify</button>
                <button className="btn sm" onClick={busyClick(async () => {
                  const note = prompt('Why not yet?') ?? ''
                  if (!note.trim()) return
                  const { error } = await sb.rpc('zt_bot_verify', { p_owner: b.owner_id, p_ok: false, p_note: note })
                  if (error) return toast(error.message, '⚠️')
                  load()
                })}><X size={14} /> Not yet</button>
              </div>
            </div>
          ))}

          <label className="slbl">Games to check ({review.length})</label>
          {review.length === 0 && <div className="sub small">Nothing waiting.</div>}
          {review.map((g) => (
            <div key={g.id} className="card bgame-review">
              <b>/{g.name}</b> <span className="sub small">· {KINDS[g.kind].label} by {g.zt_profiles?.display_name || 'someone'}</span>
              {g.about && <div className="sub small">{g.about}</div>}
              <ul className="bgame-items">
                {(g.data?.items || []).map((it: any, i: number) => (
                  <li key={i}>{g.kind === 'quiz' ? `${it.q} → ${it.a}` : g.kind === 'wyr' ? `${it.a} / ${it.b}` : String(it)}</li>
                ))}
              </ul>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn sm primary" onClick={busyClick(async () => {
                  const { error } = await sb.rpc('zt_bot_game_review', { p_id: g.id, p_ok: true })
                  if (error) return toast(error.message, '⚠️')
                  toast(`/${g.name} approved`, '✅')
                  dropRoomGames()
                  load()
                })}><Check size={14} /> Approve</button>
                <button className="btn sm" onClick={busyClick(async () => {
                  const note = prompt('What needs changing?') ?? ''
                  if (!note.trim()) return
                  const { error } = await sb.rpc('zt_bot_game_review', { p_id: g.id, p_ok: false, p_note: note })
                  if (error) return toast(error.message, '⚠️')
                  load()
                })}><X size={14} /> Needs changes</button>
              </div>
            </div>
          ))}
        </>
      )}
    </>
  )
}

export async function setBotRooms(on: boolean) {
  const { data, error } = await sb.rpc('zt_bot_rooms', { p_on: on })
  if (error) throw error
  dropRoomBot()
  return data
}
