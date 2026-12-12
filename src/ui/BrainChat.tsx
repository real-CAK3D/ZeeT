// Chat with a bot and see its memory. "mine" = your own bot (needs its Bot Room), "zeet" = ZeeT Bot (everyone).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Brain, KeyRound, MessageCircle, Pencil, Plus, Send, Trash2, UserRound, X, Check } from 'lucide-react'
import { app, toast } from '../lib/app'
import { myBot, type Bot } from '../lib/commands'
import { reply, used, BRAIN_SIZE, type BrainRow, type Knowledge } from '../lib/brain/brain'
import { loadBrain, addMemory, updateMemory, deleteMemory, myFacts, loadLog, saveLog, zeetKnowledge, roomStatus, type ChatLine, type Who } from '../lib/brain/client'
import { Sheet, busyClick } from './kit'
import { Ico } from './icons'
import { goShop } from './BotKey'
import { BotFace } from './BotFace'
import { dailyNow, loadDaily } from '../lib/brain/daily'

export function BrainSheet() {
  const [open, setOpen] = useState(false)
  const [who, setWho] = useState<Who>('zeet')
  const [tab, setTab] = useState<'chat' | 'memory'>('chat')
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent).detail as { who: Who; tab?: 'chat' | 'memory' }
      setWho(d?.who || 'zeet'); setTab(d?.tab || 'chat'); setOpen(true)
    }
    window.addEventListener('zeet:brain', h)
    return () => window.removeEventListener('zeet:brain', h)
  }, [])
  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={who === 'zeet' ? 'Chat with ZeeT Bot' : 'Your bot’s brain'} portal>
      {open && <BrainPanel who={who} tab={tab} onTab={setTab} onClose={() => setOpen(false)} />}
    </Sheet>
  )
}

export function BrainPanel({ who, tab, onTab, onClose, compact }: { who: Who; tab: 'chat' | 'memory'; onTab: (t: 'chat' | 'memory') => void; onClose?: () => void; compact?: boolean }) {
  const me = app.use((s) => s.me)
  const [bot, setBot] = useState<Bot | null>(null)
  const [rows, setRows] = useState<BrainRow[] | null>(null)
  const [locked, setLocked] = useState<boolean | null>(who === 'zeet' ? false : null)
  const [kb, setKb] = useState<Knowledge[]>([])
  const [err, setErr] = useState('')
  const load = () => loadBrain(who).then(setRows, (e) => setErr((e as Error).message))
  useEffect(() => {
    myBot().then(setBot, () => {})
    if (who === 'mine') roomStatus().then((r) => setLocked(!r.owned), () => setLocked(true))
    if (who === 'zeet') zeetKnowledge().then(setKb, () => {})
    load()
  }, [who])
  const botName = who === 'zeet' ? 'ZeeT Bot' : bot?.name || 'Your bot'
  if (locked) return (
    <div className="brain-lock card">
      <Ico i={KeyRound} size={28} />
      <b>{botName} is asleep</b>
      <div className="sub small">Your very own bot wakes up when you unlock its Bot Room. The key goes on sale in the Swag shop after your first full day on ZeeT.</div>
      <button className="btn" onClick={() => { onClose?.(); goShop() }}>Go to the Swag shop</button>
    </div>
  )
  return (
    <div className={'brain' + (compact ? ' compact' : '')}>
      <div className="brain-tabs">
        <button className={'chip' + (tab === 'chat' ? ' on' : '')} onClick={() => onTab('chat')}><Ico i={MessageCircle} /> Chat</button>
        <button className={'chip' + (tab === 'memory' ? ' on' : '')} onClick={() => onTab('memory')}><Ico i={Brain} /> Memory {rows && <span className="brain-left">{BRAIN_SIZE[who] - used(rows)} left</span>}</button>
      </div>
      {err && <div className="sub small" style={{ color: 'var(--danger, #f55)' }}>{err}</div>}
      {tab === 'chat'
        ? <BrainChat who={who} botName={botName} bot={bot} rows={rows || []} kb={kb} meName={me?.display_name || 'you'} onRows={setRows} />
        : <BrainMemory who={who} rows={rows} onRows={setRows} />}
    </div>
  )
}

function BrainChat({ who, botName, bot, rows, kb, meName, onRows }: { who: Who; botName: string; bot: Bot | null; rows: BrainRow[]; kb: Knowledge[]; meName: string; onRows: (r: BrainRow[]) => void }) {
  const [log, setLog] = useState<ChatLine[]>(() => loadLog(who))
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [log])
  useEffect(() => {
    if (log.length) return
    const hello: ChatLine = { from: 'bot', at: Date.now(), text: who === 'zeet' ? 'Wsg! I’m ZeeT Bot. Ask me how anything works, or tell me stuff to remember.' : `Hey ${meName}! I’m awake. Tell me about you: “my favorite game is…” or “remember that…”.` }
    setLog([hello])
  }, [])
  const push = (lines: ChatLine[]) => setLog((l) => { const n = [...l, ...lines]; saveLog(who, n); return n })
  const send = async () => {
    const t = text.trim()
    if (!t) return
    setText('')
    const nick = rows.find((r) => r.kind === 'fact' && r.k === 'nickname')?.v
    const know = who === 'zeet' && !kb.length ? await zeetKnowledge().catch(() => []) : kb
    const out = reply(t, {
      who, bot: { name: botName, vibe: bot?.vibe || 'hype' }, me: { name: meName, nick }, facts: myFacts(), memory: rows,
      knowledge: know, history: loadLog(who).slice(-6).map(({ from, text }) => ({ from, text })), daily: await loadDaily().catch(() => dailyNow()),
    })
    push([{ from: 'me', text: t, at: Date.now() }])
    let said = out.text
    try {
      if (out.learn) {
        const row = await addMemory(who, out.learn, 'chat')
        onRows([...rows.filter((r) => r.id !== row.id), row])
      }
      if (out.forget?.length) {
        await deleteMemory(out.forget)
        onRows(rows.filter((r) => !out.forget!.includes(r.id)))
      }
    } catch (e) {
      said = 'I couldn’t save that: ' + (e as Error).message
    }
    setTimeout(() => push([{ from: 'bot', text: said, at: Date.now() }]), 350)
  }
  return (
    <div className="brain-chat">
      <div className="brain-log" aria-live="polite">
        {log.map((l, i) => (
          <div key={i} className={'brain-line ' + l.from}>
            {l.from === 'bot' && <BotFace size={26} />}
            <div className="brain-bubble">{l.text}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="row brain-input" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); send() }}>
        <input className="in grow" value={text} maxLength={300} placeholder={`Say something to ${botName}`} aria-label={`Message ${botName}`} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" aria-label="Send" disabled={!text.trim()}><Ico i={Send} /></button>
      </form>
      <div className="row wrap brain-sugg" style={{ gap: 6 }}>
        {(who === 'zeet' ? ['How do I earn aura?', 'What’s new?', 'What do you know about me?'] : ['What do you know about me?', 'My notes', 'Tell me a joke']).map((s) => (
          <button key={s} className="chip small" onClick={() => setText(s)}>{s}</button>
        ))}
      </div>
    </div>
  )
}

function BrainMemory({ who, rows, onRows }: { who: Who; rows: BrainRow[] | null; onRows: (r: BrainRow[]) => void }) {
  const [note, setNote] = useState('')
  const [fk, setFk] = useState('')
  const [fv, setFv] = useState('')
  const [edit, setEdit] = useState<{ id: number; k: string; v: string } | null>(null)
  const facts = useMemo(myFacts, [])
  if (!rows) return <div className="sub small">Cooking…</div>
  const size = BRAIN_SIZE[who]
  const u = used(rows)
  const groups = [...new Set(facts.map((f) => f.group))]
  const run = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { toast((e as Error).message, '⚠️') } }
  const add = (kind: 'note' | 'fact') => run(async () => {
    const row = await addMemory(who, kind === 'note' ? { kind, k: null, v: note } : { kind, k: fk.trim().toLowerCase(), v: fv })
    onRows([...rows.filter((r) => r.id !== row.id), row]); setNote(''); setFk(''); setFv('')
    toast('Bet, saved.', '🧠')
  })
  const del = (id: number) => run(async () => { await deleteMemory([id]); onRows(rows.filter((r) => r.id !== id)) })
  const saveEdit = () => edit && run(async () => {
    const row = await updateMemory(edit.id, { ...(edit.k ? { k: edit.k.trim().toLowerCase() } : {}), v: edit.v }, 'you')
    onRows(rows.map((r) => (r.id === row.id ? row : r))); setEdit(null)
  })
  const row = (r: BrainRow) => edit?.id === r.id ? (
    <div key={r.id} className="brain-row editing">
      {r.kind === 'fact' && <input className="in" value={edit.k} maxLength={40} aria-label="Name" onChange={(e) => setEdit({ ...edit, k: e.target.value })} />}
      <input className="in grow" value={edit.v} maxLength={300} aria-label="Memory text" onChange={(e) => setEdit({ ...edit, v: e.target.value })} />
      <button className="btn sm" aria-label="Save" onClick={saveEdit}><Ico i={Check} /></button>
      <button className="btn ghost sm" aria-label="Cancel" onClick={() => setEdit(null)}><Ico i={X} /></button>
    </div>
  ) : (
    <div key={r.id} className="brain-row">
      <div className="grow">{r.kind === 'fact' ? <><b>{r.k}</b>: {r.v}</> : r.v}<span className="brain-src">{r.source === 'chat' ? 'from chat' : 'you wrote'}</span></div>
      <button className="iconbtn" aria-label={'Edit ' + (r.k || r.v)} onClick={() => setEdit({ id: r.id, k: r.k || '', v: r.v })}><Ico i={Pencil} /></button>
      <button className="iconbtn" aria-label={'Delete ' + (r.k || r.v)} onClick={() => del(r.id)}><Ico i={Trash2} /></button>
    </div>
  )
  return (
    <div className="brain-mem">
      <div className="brain-meter" role="meter" aria-valuenow={u} aria-valuemax={size} aria-label="Memory used">
        <div className="row"><b className="grow">Memory</b><span className="sub small">{u.toLocaleString()} / {size.toLocaleString()} used · <b>{(size - u).toLocaleString()} left</b></span></div>
        <div className="xpbar thin"><i style={{ width: Math.min(100, (u / size) * 100) + '%' }} /></div>
        <div className="sub small">Everything the bot remembers is here. Edit or delete anything. Phone numbers, emails, addresses and passwords never get saved.</div>
      </div>

      <label className="slbl">Notes</label>
      {rows.filter((r) => r.kind === 'note').map(row)}
      <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (note.trim()) add('note') }}>
        <input className="in grow" value={note} maxLength={300} placeholder="Tell it something to remember" aria-label="New note" onChange={(e) => setNote(e.target.value)} />
        <button className="btn sm" type="submit" disabled={!note.trim()} aria-label="Add note"><Ico i={Plus} /></button>
      </form>

      <label className="slbl">Things it learned</label>
      {rows.filter((r) => r.kind === 'fact').map(row)}
      <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); if (fk.trim() && fv.trim()) add('fact') }}>
        <input className="in" style={{ width: '38%' }} value={fk} maxLength={40} placeholder="favorite food" aria-label="New fact name" onChange={(e) => setFk(e.target.value)} />
        <input className="in grow" value={fv} maxLength={300} placeholder="tacos" aria-label="New fact value" onChange={(e) => setFv(e.target.value)} />
        <button className="btn sm" type="submit" disabled={!fk.trim() || !fv.trim()} aria-label="Add fact"><Ico i={Plus} /></button>
      </form>

      <label className="slbl"><Ico i={UserRound} /> From your profile <span className="sub small">(free, always up to date)</span></label>
      {groups.map((g) => (
        <div key={g} className="brain-prof">
          <div className="sub small"><b>{g}</b></div>
          {facts.filter((f) => f.group === g).map((f) => <div key={f.key} className="brain-prof-row"><span className="sub">{f.label}</span><span>{f.value}</span></div>)}
        </div>
      ))}
      {rows.length > 0 && (
        <button className="btn ghost small danger" style={{ marginTop: 10 }} onClick={busyClick(async () => {
          if (!confirm('Delete everything in this bot’s memory? This can’t be undone.')) return
          await run(async () => { await deleteMemory(rows.map((r) => r.id)); onRows([]) })
        })}>Clear its memory</button>
      )}
    </div>
  )
}
