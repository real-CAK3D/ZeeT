// The Bot Room: your bot's own little 3D place. Locked door -> key after day one -> buy with aura -> the room,
// where the bot chills, does stuff, says things it remembers about you, and you can redecorate.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Brain, Check, DoorClosed, KeyRound, MessageCircle, Paintbrush, Plus, RotateCw, Trash2, Undo2, X } from 'lucide-react'
import { app, toast } from '../lib/app'
import { myBot, type Bot } from '../lib/commands'
import { musing, type BrainRow } from '../lib/brain/brain'
import { roomStatus, buyRoom, saveLayout, loadBrain, myFacts, type RoomItem, type RoomLayout, type RoomStatus } from '../lib/brain/client'
import { Ico } from './icons'
import { busyClick } from './kit'
import { helperSay } from './Helper'
import { BrainPanel } from './BrainChat'
import { CATALOG, DEFAULT_LAYOUT, snapWall, type Act } from './botroom/scene'

const View = lazy(() => import('./botroom/BotRoomView'))
const ACT_LINES: Record<string, string[]> = {
  tv: ['Watching TV. This show is wild.', 'Couch time. Don’t judge.', 'One more episode…'],
  computer: ['Coding something cool rn.', 'Checking the GOATs list…', 'Typing at 900 words a minute.'],
  window: ['Nice view tonight.', 'Wonder what’s out there…', 'Looking at the moon.'],
  plant: ['Watering my plant. Grow, buddy.', 'Plant check: still alive. W.'],
  read: ['Reading. Big brain moves.', 'This book is goated.'],
  nap: ['Zzz…', 'Power nap. Recharging.'],
  dance: ['Vibing to the music.', 'Can’t stop won’t stop.'],
}
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const full = (l: RoomLayout): Required<RoomLayout> => ({ ...DEFAULT_LAYOUT, ...l, items: l.items?.length ? l.items : DEFAULT_LAYOUT.items })

/** always mounted: listens for "open the Bot Room", and tells you once when your key shows up */
export function BotRoomHost() {
  const [open, setOpen] = useState(false)
  const me = app.use((s) => s.me)
  useEffect(() => {
    const o = () => setOpen(true)
    window.addEventListener('zeet:bot-room', o)
    return () => window.removeEventListener('zeet:bot-room', o)
  }, [])
  useEffect(() => {
    if (!me) return
    const k = 'zeet:bot-key-told:' + me.id
    if (localStorage.getItem(k)) return
    const t = setTimeout(() => roomStatus().then((r) => {
      if (!r.key || r.owned) return
      localStorage.setItem(k, '1')
      helperSay({ title: 'You got a key!', text: 'Your Bot Room key just unlocked. Buy the room and your bot wakes up: it’ll remember stuff and chat with you.', actions: [{ label: 'Open the Bot Room', primary: true, run: () => setOpen(true) }, { label: 'Later' }] })
    }, () => {}), 6000)
    return () => clearTimeout(t)
  }, [me?.id])
  if (!open) return null
  return createPortal(<BotRoom onClose={() => setOpen(false)} />, document.body)
}

function BotRoom({ onClose }: { onClose: () => void }) {
  const [st, setSt] = useState<RoomStatus | null>(null)
  const [err, setErr] = useState('')
  const load = () => roomStatus().then(setSt, (e) => setErr((e as Error).message))
  useEffect(() => { load() }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="botroom" role="dialog" aria-label="Bot Room">
      {!st ? (
        <div className="botroom-gate"><div className="sub">{err || 'Cooking…'}</div><button className="btn ghost" onClick={onClose}>Close</button></div>
      ) : st.owned ? <RoomInside st={st} onClose={onClose} /> : <Gate st={st} onClose={onClose} onBought={load} />}
    </div>
  )
}

function useCountdown(to: string) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const ms = Math.max(0, new Date(to).getTime() - now)
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000)
  return { done: ms === 0, text: h ? `${h}h ${m}m` : `${m}m ${s}s` }
}

function Gate({ st, onClose, onBought }: { st: RoomStatus; onClose: () => void; onBought: () => void }) {
  const cd = useCountdown(st.key_at)
  const points = app.use((s) => s.me?.points ?? st.points)
  const hasKey = st.key || cd.done
  const short = st.price - points
  return (
    <div className="botroom-gate">
      <button className="iconbtn botroom-x" aria-label="Close" onClick={onClose}><Ico i={X} /></button>
      <div className={'botroom-door' + (hasKey ? ' has-key' : '')}><Ico i={hasKey ? KeyRound : DoorClosed} size={56} /></div>
      <h2>{hasKey ? 'You got the key!' : 'Bot Room'}</h2>
      <p className="sub">Your bot gets its own little room to chill in. When you unlock it, your bot wakes up too: it remembers stuff about you, keeps your notes and chats with you.</p>
      {!hasKey ? (
        <div className="card botroom-key">
          <b><Ico i={KeyRound} /> Key unlocks in {cd.text}</b>
          <div className="sub small">Keys show up after your first day on ZeeT. Come back later!</div>
        </div>
      ) : (
        <div className="card botroom-key">
          <b>Unlock it for {st.price.toLocaleString()} aura</b>
          <div className="sub small">You have {points.toLocaleString()} aura.{short > 0 ? ` You need ${short.toLocaleString()} more. Grab your Daily W and do some side quests.` : ''}</div>
          <button className="btn" disabled={short > 0} onClick={busyClick(async () => {
            try { await buyRoom(); toast('Big W! Your Bot Room is unlocked', '🔑'); onBought() } catch (e) { toast((e as Error).message, '⚠️') }
          })}>Buy the Bot Room</button>
        </div>
      )}
    </div>
  )
}

function RoomInside({ st, onClose }: { st: RoomStatus; onClose: () => void }) {
  const me = app.use((s) => s.me)
  const [bot, setBot] = useState<Bot | null>(null)
  const [saved, setSaved] = useState<Required<RoomLayout>>(() => full(st.layout))
  const [layout, setLayout] = useState<Required<RoomLayout>>(saved)
  const [decor, setDecor] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [chat, setChat] = useState<null | 'chat' | 'memory'>(null)
  const memory = useRef<BrainRow[]>([])
  const bubble = useRef<HTMLDivElement>(null)
  useEffect(() => { myBot().then(setBot, () => {}); loadBrain('mine').then((r) => (memory.current = r), () => {}) }, [])

  const talk = useCallback((t: string) => setSay(t), [])
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(''), 5500); return () => clearTimeout(t) }, [say])
  const muse = useCallback(() => {
    if (!me) return
    talk(musing({ who: 'mine', bot: { name: bot?.name || 'Bot', vibe: bot?.vibe || 'hype' }, me: { name: me.display_name, nick: memory.current.find((r) => r.k === 'nickname')?.v }, facts: myFacts(), memory: memory.current }))
  }, [me, bot, talk])
  // every so often it says something it knows about you
  useEffect(() => { const first = setTimeout(muse, 2500); const t = setInterval(muse, 22000); return () => { clearTimeout(first); clearInterval(t) } }, [muse])
  const onAct = useCallback((a: Act | 'walk' | 'idle') => { if (ACT_LINES[a] && Math.random() < 0.6) talk(pick(ACT_LINES[a])) }, [talk])

  const item = layout.items.find((i) => i.id === sel) || null
  const patch = (id: string, p: Partial<RoomItem>) => setLayout((l) => ({ ...l, items: l.items.map((i) => (i.id === id ? snapWall({ ...i, ...p }) : i)) }))
  const add = (type: string) => {
    if (layout.items.length >= 40) return toast('40 things max', '⚠️')
    const c = CATALOG.find((x) => x.type === type)!
    const it = snapWall({ id: type + '-' + Math.random().toString(36).slice(2, 7), type, x: 0, z: c.wall ? -6 : 0, rot: 0, color: c.color })
    setLayout((l) => ({ ...l, items: [...l.items, it] })); setSel(it.id)
  }
  const dirty = useMemo(() => JSON.stringify(layout) !== JSON.stringify(saved), [layout, saved])
  const save = async () => {
    try { await saveLayout(layout); setSaved(layout); setDecor(false); setSel(null); toast('Bet, saved.', '🎨') } catch (e) { toast((e as Error).message, '⚠️') }
  }
  const botColor = me?.color || '#b026ff'
  const name = bot?.name || 'Your bot'

  return (
    <div className="botroom-inside">
      <div className="botroom-top">
        <button className="iconbtn" aria-label="Leave the Bot Room" onClick={() => { if (dirty && !confirm('Leave without saving your changes?')) return; onClose() }}><Ico i={ArrowLeft} /></button>
        <div className="grow botroom-title"><b>{name}’s room</b><div className="sub small">{decor ? 'Tap a thing, then drag it. Drag the floor to look around.' : 'Drag to look around. Tap your bot to say hi.'}</div></div>
        {!decor && <button className="btn small" aria-label="Chat" onClick={() => setChat('chat')}><Ico i={MessageCircle} /><span className="lbl"> Chat</span></button>}
        {!decor && <button className="btn ghost small" onClick={() => setChat('memory')} aria-label="Bot memory"><Ico i={Brain} /></button>}
        <button className={'btn small' + (decor ? '' : ' ghost')} aria-label={decor ? 'Cancel decorating' : 'Decorate'} onClick={() => { if (decor && dirty) setLayout(saved); setDecor(!decor); setSel(null) }}><Ico i={decor ? X : Paintbrush} /><span className="lbl"> {decor ? 'Cancel' : 'Decorate'}</span></button>
      </div>

      <div className="botroom-stage">
        <Suspense fallback={<div className="botroom-gate"><div className="sub">Building the room…</div></div>}>
          <View layout={layout} botColor={botColor} decorating={decor} selected={sel} onSelect={setSel}
            onMove={(id, x, z) => patch(id, { x, z })} onBotTap={() => { if (!decor) { muse() } }} onAct={onAct} bubble={bubble} />
        </Suspense>
        <div ref={bubble} className={'botroom-bubble' + (say ? ' on' : '')} aria-live="polite">{say}</div>
      </div>

      {decor && (
        <div className="botroom-panel">
          {item ? (
            <>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <b className="grow">{CATALOG.find((c) => c.type === item.type)?.name}</b>
                <button className="btn small ghost" aria-label="Turn it" disabled={!!CATALOG.find((c) => c.type === item.type)?.wall} onClick={() => patch(item.id, { rot: (item.rot + 1) % 4 })}><Ico i={RotateCw} /> Turn</button>
                <label className="btn small ghost botroom-color">Color<input type="color" value={item.color} aria-label="Color" onChange={(e) => patch(item.id, { color: e.target.value })} /></label>
                <button className="btn small ghost danger" aria-label="Remove it" onClick={() => { setLayout((l) => ({ ...l, items: l.items.filter((i) => i.id !== item.id) })); setSel(null) }}><Ico i={Trash2} /></button>
                <button className="iconbtn" aria-label="Done with this" onClick={() => setSel(null)}><Ico i={Check} /></button>
              </div>
              <div className="row" style={{ gap: 6, marginTop: 8 }}>
                {(['←', '→', '↑', '↓'] as const).map((d) => (
                  <button key={d} className="chip" aria-label={'Move ' + { '←': 'left', '→': 'right', '↑': 'back', '↓': 'forward' }[d]} onClick={() => patch(item.id, { x: item.x + (d === '←' ? -0.5 : d === '→' ? 0.5 : 0), z: item.z + (d === '↑' ? -0.5 : d === '↓' ? 0.5 : 0) })}>{d}</button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="row wrap" style={{ gap: 10 }}>
                {([['wall', 'Walls'], ['floor', 'Floor'], ['accent', 'Lights']] as const).map(([k, label]) => (
                  <label key={k} className="botroom-swatch">{label}<input type="color" value={layout[k]} aria-label={label + ' color'} onChange={(e) => setLayout((l) => ({ ...l, [k]: e.target.value }))} /></label>
                ))}
              </div>
              <label className="slbl">Add stuff</label>
              <div className="row wrap" style={{ gap: 6 }}>
                {CATALOG.map((c) => <button key={c.type} className="chip small" onClick={() => add(c.type)}><Ico i={Plus} /> {c.name}</button>)}
              </div>
            </>
          )}
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn ghost small" onClick={() => { setLayout(full({})); setSel(null) }}><Ico i={Undo2} /> Start over</button>
            <div className="grow" />
            <button className="btn" disabled={!dirty} onClick={busyClick(save)}>Save room</button>
          </div>
        </div>
      )}

      {chat && (
        <div className="botroom-chat">
          <div className="row" style={{ alignItems: 'center' }}><b className="grow">{name}</b><button className="iconbtn" aria-label="Close chat" onClick={() => { setChat(null); loadBrain('mine').then((r) => (memory.current = r), () => {}) }}><Ico i={X} /></button></div>
          <BrainPanel who="mine" tab={chat} onTab={setChat} compact />
        </div>
      )}
    </div>
  )
}

