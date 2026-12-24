import { PoseCoach } from './PoseCoach'
import { useEffect, useRef, useState } from 'react'
import SpringCheck from '../fx/bits/SpringCheck'
import { motion, AnimatePresence } from 'motion/react'
import type { RoomSession } from './session'
import { timerNow, type Phase, type Stroke } from './shared'
import { uid } from '../lib/db'
import { SOUNDBOARD, sfx, vibrate } from '../lib/sounds'
import { roleRank } from '../lib/supabase'
import { PollView, confetti, useNow } from '../ui/kit'
import { fmt } from './PreJoin'
import { Ico, iconize } from '../ui/icons'
import { Play, Pause, RotateCcw, X, Eraser, Trash2, Save, Rewind, FastForward, Coins, Camera, CameraOff } from 'lucide-react'
import { startRepCam } from './repcam'

// ======================= TIMER (pomodoro / HIIT / countdown) =======================
const PRESETS: { name: string; icon: string; kind: 'pomodoro' | 'interval' | 'countdown'; phases: Phase[]; rounds: number }[] = [
  { name: 'Pomodoro 25/5', icon: '⏱️', kind: 'pomodoro', phases: [{ label: 'Locked in', secs: 1500, color: '#60a5fa' }, { label: 'Break', secs: 300, color: '#34d399' }], rounds: 4 },
  { name: 'Deep work 50/10', icon: '🧠', kind: 'pomodoro', phases: [{ label: 'Locked in', secs: 3000, color: '#818cf8' }, { label: 'Break', secs: 600, color: '#34d399' }], rounds: 3 },
  { name: 'HIIT 40/20 ×8', icon: '🔥', kind: 'interval', phases: [{ label: 'WORK', secs: 40, color: '#f97316' }, { label: 'Rest', secs: 20, color: '#22c55e' }], rounds: 8 },
  { name: 'Tabata 20/10 ×8', icon: '⚡', kind: 'interval', phases: [{ label: 'GO', secs: 20, color: '#ef4444' }, { label: 'Rest', secs: 10, color: '#22c55e' }], rounds: 8 },
  { name: 'Plank 1 min', icon: '🏋️', kind: 'countdown', phases: [{ label: 'Hold it', secs: 60, color: '#f59e0b' }], rounds: 1 },
  { name: '5 min break', icon: '☕', kind: 'countdown', phases: [{ label: 'Break', secs: 300, color: '#34d399' }], rounds: 1 }
]

// Several TimerViews can be on screen at once (top bar + panel): play each cue only once.
let lastCue = { key: '', at: 0 }
const cueOnce = (key: string, play: () => void) => {
  const now = Date.now()
  if (lastCue.key === key && now - lastCue.at < 1500) return
  lastCue = { key, at: now }
  play()
}

export function TimerView({ ses, big, mini }: { ses: RoomSession; big?: boolean; mini?: boolean }) {
  const t = ses.shared.use((s) => s.timer)
  const now = useNow(250)
  const last = useRef<string>('')
  const st = t ? timerNow(t, now) : null
  useEffect(() => {
    if (!st) return
    const key = st.done ? 'done' : `${st.round}-${st.phaseIdx}`
    if (last.current && last.current !== key) {
      cueOnce('phase:' + key, () => {
        if (st.done) {
          sfx('done')
          confetti({ count: 80 })
        } else sfx('go')
        vibrate(300)
      })
    }
    if (!st.done && st.left <= 3.2 && st.left > 0.2 && Math.floor(st.left * 4) % 4 === 0) cueOnce(`tick:${key}:${Math.ceil(st.left)}`, () => sfx('tick'))
    last.current = key
  }, [st?.round, st?.phaseIdx, st?.done, Math.ceil(st?.left || 0)])
  if (!t || !st) return null
  // the small one in the call header: just the time, the sounds above still play
  if (mini) return <><Ico e="⏱️" /> <b style={{ fontVariantNumeric: 'tabular-nums' }}>{st.done ? 'GG!' : fmt(st.left * 1000)}</b></>
  const size = big ? 220 : 110
  const r = size / 2 - 10
  const circ = 2 * Math.PI * r
  const frac = st.done ? 1 : 1 - st.left / st.phaseLen
  return (
    <div className="col center" style={{ alignItems: 'center', gap: 6 }}>
      <svg width={size} height={size} className="ring-svg">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--soft)" strokeWidth={10} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={st.phase.color || 'var(--accent)'} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        <text x="50%" y="47%" textAnchor="middle" fill="var(--text)" fontSize={big ? 44 : 24} fontWeight={900}>
          {st.done ? '✓' : fmt(st.left * 1000)}
        </text>
        <text x="50%" y={big ? '64%' : '68%'} textAnchor="middle" fill={st.phase.color || 'var(--sub)'} fontSize={big ? 18 : 12} fontWeight={800}>
          {st.done ? 'GG!' : st.phase.label}
        </text>
      </svg>
      <div className="tiny sub">
        Round {Math.min(st.round, t.rounds)}/{t.rounds} {t.pausedAt && '· paused'}
      </div>
    </div>
  )
}

function TimerPanel({ ses }: { ses: RoomSession }) {
  const t = ses.shared.use((s) => s.timer)
  const [mins, setMins] = useState(10)
  const start = (p: (typeof PRESETS)[number]) => ses.dispatch({ t: 'timer/set', timer: { kind: p.kind, phases: p.phases, rounds: p.rounds, startedAt: Date.now(), pausedAt: null, pausedTotal: 0, by: ses.meProfile.id } })
  return (
    <div className="col">
      {t ? (
        <>
          <TimerView ses={ses} big />
          <div className="row" style={{ justifyContent: 'center' }}>
            {t.pausedAt ? (
              <button className="btn primary" onClick={() => ses.dispatch({ t: 'timer/set', timer: { ...t, pausedTotal: t.pausedTotal + (Date.now() - t.pausedAt!), pausedAt: null } })}><Ico i={Play} /> Resume</button>
            ) : (
              <button className="btn" onClick={() => ses.dispatch({ t: 'timer/set', timer: { ...t, pausedAt: Date.now() } })}><Ico i={Pause} /> Pause</button>
            )}
            <button className="btn" onClick={() => ses.dispatch({ t: 'timer/set', timer: { ...t, startedAt: Date.now(), pausedAt: null, pausedTotal: 0 } })}><Ico i={RotateCcw} /> Restart</button>
            <button className="btn danger" aria-label="Stop timer" onClick={() => ses.dispatch({ t: 'timer/set', timer: null })}><Ico i={X} /></button>
          </div>
          <button className="btn sm" onClick={() => ses.dispatch({ t: 'activity/set', activity: ses.shared.get().activity === 'timer' ? null : 'timer' })}>
            {ses.shared.get().activity === 'timer' ? 'Hide from stage' : <><Ico e="📺" /> Show big for everyone</>}
          </button>
        </>
      ) : (
        <>
          <div className="small sub">Everyone sees the same timer.</div>
          <div className="grid3" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {PRESETS.map((p) => (
              <motion.button key={p.name} whileTap={{ scale: 0.94 }} className="card tap" style={{ padding: 10, textAlign: 'left' }} onClick={() => start(p)}>
                <div style={{ fontSize: 22 }}><Ico e={p.icon} /></div>
                <div className="small" style={{ fontWeight: 700 }}>{p.name}</div>
              </motion.button>
            ))}
          </div>
          <div className="row">
            <input className="in" type="number" min={1} max={240} value={mins} onChange={(e) => setMins(+e.target.value)} style={{ width: 90 }} />
            <span className="small">minutes</span>
            <button className="btn grow" onClick={() => start({ name: '', icon: '', kind: 'countdown', phases: [{ label: 'Countdown', secs: mins * 60, color: '#a78bfa' }], rounds: 1 })}>Start countdown</button>
          </div>
        </>
      )}
    </div>
  )
}

// ======================= WORKOUT: reps + ready check =======================
const NO_MARKS: Record<string, 'cam' | 'tap'> = {}
function WorkoutPanel({ ses }: { ses: RoomSession }) {
  const reps = ses.shared.use((s) => s.reps)
  const ready = ses.shared.use((s) => s.ready)
  const peers = ses.store.use((s) => s.peers)
  const me = ses.meProfile
  const names: Record<string, string> = { [me.id]: 'You' }
  Object.values(peers).forEach((p) => (names[p.uid] = `${p.avatar} ${p.name}`))
  const mine = reps[me.id] || 0
  const repsBy = ses.shared.use((s) => s.repsBy) || NO_MARKS
  const board = Object.entries(reps).sort((a, b) => b[1] - a[1])
  const everyone = [me.id, ...Object.values(peers).map((p) => p.uid)]
  const allReady = ready && everyone.every((u) => ready.yes.includes(u))
  useEffect(() => {
    if (allReady) {
      sfx('go')
      confetti({ count: 50, emoji: '💪' })
    }
  }, [allReady])
  return (
    <div className="col">
      <h3><Ico e="🧍" /> Form coach</h3>
      <FormCoachButton ses={ses} />
      <h3><Ico e="✅" /> Vibe check</h3>
      {ready ? (
        <div className="card">
          <div className="row wrap">
            {everyone.map((u) => (
              <motion.span key={u} className={'chip' + (ready.yes.includes(u) ? ' on' : '')} animate={ready.yes.includes(u) ? { scale: [1, 1.2, 1] } : {}}>
                <Ico e={ready.yes.includes(u) ? '✅' : '⏳'} /> {names[u] || '🙂'}
              </motion.span>
            ))}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            {!ready.yes.includes(me.id) && <button className="btn primary grow" onClick={() => ses.dispatch({ t: 'ready/yes', id: ready.id, uid: me.id })}>I'm ready!</button>}
            {allReady && <b className="grow center"><Ico e="🚀" /> Everyone's ready. W!</b>}
            <button className="btn sm" onClick={() => ses.dispatch({ t: 'ready/start', ready: null })}>Clear</button>
          </div>
        </div>
      ) : (
        <button className="btn" onClick={() => ses.dispatch({ t: 'ready/start', ready: { id: uid(), by: me.id, yes: [me.id], at: Date.now() } })}>Start a vibe check ("everyone ready?")</button>
      )}
      <h3><Ico e="🔢" /> Rep counter</h3>
      <RepCounter ses={ses} mine={mine} />
      <AnimatePresence>
        {board.map(([u, n], i) => (
          <motion.div key={u} layout className="row between small" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <span>{['🥇', '🥈', '🥉'][i] ? <Ico e={['🥇', '🥈', '🥉'][i]} /> : i + 1} {names[u] || 'Someone'}</span>
            <span className="row" style={{ gap: 6 }}>
              {repsBy[u] === 'cam' && n > 0 ? <span className="chip small on" title="Counted by their camera"><Ico i={Camera} size={12} /> camera</span> : n > 0 ? <span className="chip small" title="Tapped in by hand, honor system">tapped</span> : null}
              <b>{n}</b>
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
      {board.length > 0 && <button className="btn sm" onClick={() => Object.keys(reps).forEach((u) => ses.dispatch({ t: 'reps/set', uid: u, count: 0 }))}>Reset everyone</button>}
    </div>
  )
}

/** the Form coach inside a room: its reps count on the room's board too (also opened from the call's own button) */
export function FormCoachModal({ ses, open, onClose }: { ses: RoomSession; open: boolean; onClose: () => void }) {
  const cam = ses.store.use((s) => s.localCam)
  const mine = ses.shared.use((s) => s.reps)[ses.meProfile.id] || 0
  const count = useRef(mine)
  count.current = mine
  return (
    <PoseCoach open={open} onClose={onClose} stream={cam} onRep={() => {
      const n = count.current + 1
      count.current = n
      ses.dispatch({ t: 'reps/set', uid: ses.meProfile.id, count: n, by: 'cam' })
    }} />
  )
}

/** pose tracking with dots on your joints; its reps count on the room's board too */
function FormCoachButton({ ses }: { ses: RoomSession }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="card row gang-opt" onClick={() => setOpen(true)}>
        <span className="gang-opt-ico"><Ico e="🧍" /></span>
        <span className="grow"><b>Track my form</b><span className="sub small"> 28 moves and 7 workouts. Dots on your joints, counts your reps out loud, calls out your form. Live or from a video.</span></span>
      </button>
      <FormCoachModal ses={ses} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** your count: the camera counts for you (marked "camera"), or tap by hand (marked "tapped", max ~2 a second) */
function RepCounter({ ses, mine }: { ses: RoomSession; mine: number }) {
  const me = ses.meProfile
  const cam = ses.store.use((s) => s.localCam)
  const [auto, setAuto] = useState(false)
  const [lvl, setLvl] = useState<{ y: number; on: boolean }>({ y: 0.5, on: false })
  const count = useRef(mine)
  count.current = mine
  const lastTap = useRef(0)
  useEffect(() => {
    if (!auto || !cam) return
    return startRepCam(cam, () => {
      const n = count.current + 1
      count.current = n
      ses.dispatch({ t: 'reps/set', uid: me.id, count: n, by: 'cam' })
      vibrate(20)
      sfx('tick')
      if (n % 10 === 0) confetti({ count: 30 })
    }, (y, on) => setLvl({ y, on }))
  }, [auto, cam])
  useEffect(() => {
    if (!cam) setAuto(false)
  }, [cam])
  const tap = () => {
    const now = Date.now()
    if (now - lastTap.current < 450) return
    lastTap.current = now
    ses.dispatch({ t: 'reps/set', uid: me.id, count: mine + 1, by: 'tap' })
    vibrate(20)
    if ((mine + 1) % 10 === 0) confetti({ count: 30 })
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
        <motion.button key={mine} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="cbtn on" style={{ width: 110, height: 110, fontSize: 40, fontWeight: 900 }} onClick={auto ? undefined : tap} aria-label={auto ? mine + ' reps, counted by camera' : 'Add a rep'}>
          {mine}
        </motion.button>
        {auto && <div className="repcam-meter" aria-hidden><i style={{ top: lvl.y * 100 + '%', opacity: lvl.on ? 1 : 0.3 }} /></div>}
        <button className="iconbtn" style={{ width: 54, height: 54 }} onClick={() => ses.dispatch({ t: 'reps/set', uid: me.id, count: 0 })} aria-label="Reset my count"><Ico i={RotateCcw} /></button>
      </div>
      <button className={'btn' + (auto ? ' primary' : '')} disabled={!cam} onClick={() => setAuto((a) => !a)}>
        <Ico i={auto ? CameraOff : Camera} /> {!cam ? 'Turn your camera on to let it count for you' : auto ? 'Stop camera counting' : 'Let my camera count'}
      </button>
      <div className="tiny sub center">{auto ? 'Get your whole body in frame and move up and down. It counts on your phone, nothing gets recorded.' : 'Tapped reps say "tapped" on the board. Camera-counted ones say "camera".'}</div>
    </div>
  )
}

// ======================= SHARED TO-DO / GOALS =======================
function TodoPanel({ ses }: { ses: RoomSession }) {
  const todos = ses.shared.use((s) => s.todos)
  const [text, setText] = useState('')
  const done = todos.filter((t) => t.done).length
  return (
    <div className="col">
      <div className="small sub">Shared list: everyone can add and check off. Get locked in.</div>
      {todos.length > 0 && (
        <div className="xpbar" style={{ background: 'var(--soft)' }}>
          <motion.div style={{ background: 'var(--grad)' }} animate={{ width: (done / todos.length) * 100 + '%' }} />
        </div>
      )}
      <AnimatePresence>
        {todos.map((t) => (
          <motion.div key={t.id} layout className="row" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
            <span className="grow" style={{ minWidth: 0 }}>
              <SpringCheck
                checked={t.done}
                label={t.text}
                fontSize={15}
                boxSize={24}
                boxRadius={8}
                fillColor="var(--accent)"
                checkColor="#fff"
                onChange={(next) => {
                  ses.dispatch({ t: 'todo/toggle', id: t.id })
                  if (next) sfx('done')
                }}
              />
            </span>
            <button className="iconbtn" style={{ width: 28, height: 28, fontSize: 12 }} onClick={() => ses.dispatch({ t: 'todo/del', id: t.id })}>✕</button>
          </motion.div>
        ))}
      </AnimatePresence>
      <div className="row">
        <input className="in grow" placeholder="Add a task or goal" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            ses.dispatch({ t: 'todo/add', todo: { id: uid(), text: text.trim(), done: false, by: ses.meProfile.id } })
            setText('')
          }
        }} />
        <button className="btn" disabled={!text.trim()} onClick={() => { ses.dispatch({ t: 'todo/add', todo: { id: uid(), text: text.trim(), done: false, by: ses.meProfile.id } }); setText('') }}>Add</button>
      </div>
    </div>
  )
}

// ======================= WHITEBOARD =======================
const WB_COLORS = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899']
export function Whiteboard({ ses }: { ses: RoomSession }) {
  const strokes = ses.shared.use((s) => s.strokes)
  const ref = useRef<HTMLCanvasElement>(null)
  const [color, setColor] = useState(WB_COLORS[0])
  const [size, setSize] = useState(4)
  const [erase, setErase] = useState(false)
  const cur = useRef<Stroke | null>(null)
  const draw = (ctx: CanvasRenderingContext2D, st: Stroke, w: number, h: number) => {
    ctx.strokeStyle = st.erase ? '#fffdf7' : st.color
    ctx.lineWidth = (st.erase ? st.size * 4 : st.size) * (w / 600)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i < st.pts.length; i += 2) {
      const x = st.pts[i] * w
      const y = st.pts[i + 1] * h
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    if (st.pts.length === 2) ctx.lineTo(st.pts[0] * w + 0.1, st.pts[1] * h)
    ctx.stroke()
  }
  const redraw = () => {
    const c = ref.current
    if (!c) return
    const w = (c.width = c.clientWidth * devicePixelRatio)
    const h = (c.height = c.clientHeight * devicePixelRatio)
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    for (const st of strokes) draw(ctx, st, w, h)
    if (cur.current) draw(ctx, cur.current, w, h)
  }
  useEffect(redraw, [strokes])
  useEffect(() => {
    const r = () => redraw()
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  })
  const pos = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect()
    return [+((e.clientX - b.left) / b.width).toFixed(4), +((e.clientY - b.top) / b.height).toFixed(4)]
  }
  return (
    <div className="col" style={{ gap: 6, height: '100%' }}>
      <canvas
        ref={ref}
        className="wb"
        style={{ flex: 1, aspectRatio: 'auto', minHeight: 200 }}
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture(e.pointerId)
          cur.current = { id: uid(), by: ses.meProfile.id, color, size, pts: pos(e), erase }
          redraw()
        }}
        onPointerMove={(e) => {
          if (!cur.current) return
          cur.current.pts.push(...pos(e))
          redraw()
        }}
        onPointerUp={() => {
          if (cur.current) ses.dispatch({ t: 'wb/stroke', stroke: cur.current })
          cur.current = null
        }}
      />
      <div className="row wrap" style={{ gap: 6 }}>
        {WB_COLORS.map((c) => (
          <button key={c} onClick={() => { setColor(c); setErase(false) }} style={{ width: 26, height: 26, borderRadius: '50%', background: c, outline: !erase && color === c ? '3px solid var(--accent)' : '1px solid var(--line)', outlineOffset: 1 }} aria-label={c} />
        ))}
        <input type="range" min={2} max={20} value={size} onChange={(e) => setSize(+e.target.value)} style={{ width: 80 }} />
        <button className={'chip' + (erase ? ' on' : '')} onClick={() => setErase(!erase)} aria-label="Eraser"><Ico i={Eraser} /></button>
        <button className="chip" onClick={() => ses.dispatch({ t: 'wb/undo', by: ses.meProfile.id })} aria-label="Undo"><Ico e="↩" /></button>
        <button className="chip" onClick={() => confirm('Clear the board for everyone?') && ses.dispatch({ t: 'wb/clear' })} aria-label="Clear board"><Ico i={Trash2} /></button>
        <button className="chip" onClick={() => { const a = document.createElement('a'); a.href = ref.current!.toDataURL('image/png'); a.download = 'zeet-board.png'; a.click() }} aria-label="Save image"><Ico i={Save} /></button>
        <button className="chip" onClick={() => ses.dispatch({ t: 'activity/set', activity: null })}><Ico i={X} /> Close</button>
      </div>
    </div>
  )
}

// ======================= WATCH TOGETHER (YouTube) =======================
let ytReady: Promise<void> | null = null
function loadYT() {
  if (!ytReady)
    ytReady = new Promise((res) => {
      if ((window as any).YT?.Player) return res()
      ;(window as any).onYouTubeIframeAPIReady = () => res()
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      document.head.appendChild(s)
    })
  return ytReady
}
export function ytId(input: string) {
  const m = input.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/) || input.match(/^([\w-]{11})$/)
  return m?.[1] || null
}
export const LOFI = [
  { name: '📚 Lofi study beats', id: 'rFZHOHl-L8A' },
  { name: '🌙 Synthwave radio', id: '4xDzrJKXOOY' }
]
export function WatchTogether({ ses }: { ses: RoomSession }) {
  const w = ses.shared.use((s) => s.watch)
  const holder = useRef<HTMLDivElement>(null)
  const player = useRef<any>(null)
  const [url, setUrl] = useState('')
  const [ready, setReady] = useState(false)
  // YouTube throws "Invalid video id" on a player with nothing to play, so wait for the first video
  const has = !!w
  useEffect(() => {
    if (!has) return
    let p: any
    let gone = false
    loadYT().then(() => {
      if (gone || !holder.current) return // closed before the YouTube API finished loading
      const YT = (window as any).YT
      p = new YT.Player(holder.current, {
        width: '100%',
        height: '100%',
        videoId: w?.videoId,
        playerVars: { controls: 0, modestbranding: 1, rel: 0, playsinline: 1, disablekb: 1 },
        events: { onReady: () => setReady(true) }
      })
      player.current = p
    })
    return () => {
      gone = true
      setReady(false)
      player.current = null
      p?.destroy?.()
    }
  }, [has])
  // follow shared state
  useEffect(() => {
    const p = player.current
    if (!ready || !p || !w) return
    const target = w.t + (w.playing ? (Date.now() - w.at) / 1000 : 0)
    const vid = p.getVideoData?.().video_id
    if (vid !== w.videoId) {
      p.loadVideoById({ videoId: w.videoId, startSeconds: target })
      if (!w.playing) setTimeout(() => p.pauseVideo(), 800)
      return
    }
    if (Math.abs((p.getCurrentTime?.() || 0) - target) > 1.5) p.seekTo(target, true)
    if (w.playing) p.playVideo()
    else p.pauseVideo()
  }, [w, ready])
  const cur = () => player.current?.getCurrentTime?.() || 0
  const set = (patch: Partial<NonNullable<typeof w>>) => w && ses.dispatch({ t: 'watch/set', watch: { ...w, t: cur(), at: Date.now(), ...patch, by: ses.meProfile.id } })
  const open = (id: string) => ses.dispatch({ t: 'watch/set', watch: { videoId: id, playing: true, t: 0, at: Date.now(), by: ses.meProfile.id } })
  return (
    <div className="col" style={{ gap: 6, height: '100%' }}>
      <div style={{ flex: 1, minHeight: 180, borderRadius: 16, overflow: 'hidden', background: '#000', position: 'relative' }}>
        <div ref={holder} style={{ width: '100%', height: '100%' }} />
        {!w && <div className="empty" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', alignContent: 'center', gap: 8 }}>Paste a YouTube link to watch together <Ico e="🍿" /></div>}
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        <input className="in grow" style={{ minWidth: 160 }} placeholder="YouTube link" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn sm" onClick={() => { const id = ytId(url); if (id) { open(id); setUrl('') } }}>Play</button>
        {w && (
          <>
            <button className="chip" onClick={() => set({ t: Math.max(0, cur() - 10) })}><Ico i={Rewind} /> 10</button>
            <button className="chip on" onClick={() => set({ playing: !w.playing })} aria-label={w.playing ? 'Pause' : 'Play'}><Ico i={w.playing ? Pause : Play} /></button>
            <button className="chip" onClick={() => set({ t: cur() + 10 })}>10 <Ico i={FastForward} /></button>
          </>
        )}
        <button className="chip" onClick={() => ses.dispatch({ t: 'activity/set', activity: null })} aria-label="Close"><Ico i={X} /></button>
      </div>
      <div className="row wrap" style={{ gap: 6 }}>
        {LOFI.map((l) => (
          <button key={l.id} className="chip" onClick={() => open(l.id)}>{iconize(l.name)}</button>
        ))}
      </div>
    </div>
  )
}

// ======================= PARTY GAMES: dice, coin, spinner =======================
function GamesPanel({ ses }: { ses: RoomSession }) {
  const roll = ses.shared.use((s) => s.roll)
  const spin = ses.shared.use((s) => s.spin)
  const [opts, setOpts] = useState('Pizza, Tacos, Burgers, Sushi')
  const [dice, setDice] = useState(2)
  const options = spin?.options || opts.split(',').map((x) => x.trim()).filter(Boolean)
  const seg = 360 / Math.max(1, options.length)
  const rot = spin ? 360 * 6 + (360 - spin.result * seg - seg / 2) : 0
  useEffect(() => {
    if (spin) setTimeout(() => { sfx('done'); confetti({ count: 40 }) }, 3200)
  }, [spin?.at])
  const colors = ['#8b5cf6', '#ec4899', '#f97316', '#22c55e', '#3b82f6', '#eab308', '#14b8a6', '#ef4444']
  return (
    <div className="col">
      <h3><Ico e="🎲" /> Dice</h3>
      <div className="row">
        <select className="in" style={{ width: 'auto' }} value={dice} onChange={(e) => setDice(+e.target.value)}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} dice</option>)}
        </select>
        <button className="btn primary" onClick={() => ses.dispatch({ t: 'roll/set', roll: { by: ses.meProfile.id, name: ses.meProfile.display_name, faces: 6, values: Array.from({ length: dice }, () => 1 + Math.floor(Math.random() * 6)), at: Date.now() } })}>Roll</button>
        <button className="btn" onClick={() => ses.dispatch({ t: 'roll/set', roll: { by: ses.meProfile.id, name: ses.meProfile.display_name, faces: 2, values: [1 + Math.floor(Math.random() * 2)], at: Date.now() } })}><Ico i={Coins} /> Flip</button>
      </div>
      {roll && (
        <motion.div key={roll.at} className="card center" initial={{ rotate: -20, scale: 0.5 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring' }}>
          <div style={{ fontSize: 44, letterSpacing: 6 }}>{roll.faces === 2 ? <><Ico i={Coins} /> {roll.values[0] === 1 ? 'Heads' : 'Tails'}</> : roll.values.map((v) => '⚀⚁⚂⚃⚄⚅'[v - 1]).join('')}</div>
          <div className="small sub">{roll.name} {roll.faces === 2 ? 'flipped' : `rolled ${roll.values.reduce((a, b) => a + b, 0)}`}</div>
        </motion.div>
      )}
      <h3><Ico e="🎡" /> Spinner</h3>
      <div style={{ position: 'relative', width: 220, height: 220, margin: '0 auto' }}>
        <div style={{ position: 'absolute', left: '50%', top: -6, transform: 'translateX(-50%)', fontSize: 24, zIndex: 2 }}><Ico e="🔻" /></div>
        <motion.svg key={spin?.at} viewBox="-100 -100 200 200" width={220} height={220} initial={{ rotate: 0 }} animate={{ rotate: rot }} transition={{ duration: 3.2, ease: [0.15, 0.6, 0.2, 1] }}>
          {options.map((o, i) => {
            const a0 = ((i * seg - 90) * Math.PI) / 180
            const a1 = (((i + 1) * seg - 90) * Math.PI) / 180
            const mid = (a0 + a1) / 2
            return (
              <g key={i}>
                <path d={`M0 0 L${95 * Math.cos(a0)} ${95 * Math.sin(a0)} A95 95 0 ${seg > 180 ? 1 : 0} 1 ${95 * Math.cos(a1)} ${95 * Math.sin(a1)} Z`} fill={colors[i % colors.length]} stroke="#0003" />
                <text x={58 * Math.cos(mid)} y={58 * Math.sin(mid)} fill="white" fontSize={11} fontWeight={800} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${(mid * 180) / Math.PI + 90} ${58 * Math.cos(mid)} ${58 * Math.sin(mid)})`}>
                  {o.slice(0, 12)}
                </text>
              </g>
            )
          })}
          <circle r={12} fill="white" />
        </motion.svg>
      </div>
      <input className="in" value={opts} onChange={(e) => setOpts(e.target.value)} placeholder="Options, separated by commas" />
      <button className="btn primary" onClick={() => {
        const o = opts.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12)
        if (o.length < 2) return
        ses.dispatch({ t: 'spin/set', spin: { options: o, result: Math.floor(Math.random() * o.length), at: Date.now(), by: ses.meProfile.id } })
      }}>Spin it!</button>
      {spin && <SpinResult spin={spin} />}
    </div>
  )
}
function SpinResult({ spin }: { spin: NonNullable<ReturnType<RoomSession['shared']['get']>['spin']> }) {
  const now = useNow(300)
  if (now - spin.at < 3200) return <div className="center sub">Cooking…</div>
  return (
    <motion.div className="center" initial={{ scale: 0 }} animate={{ scale: 1 }} style={{ fontSize: '1.3em', fontWeight: 900 }}>
      <Ico e="🎉" /> {spin.options[spin.result]}
    </motion.div>
  )
}

// ======================= POLLS (in-call, animated) =======================
export function PollsPanel({ ses }: { ses: RoomSession }) {
  const polls = ses.shared.use((s) => s.polls)
  const peers = ses.store.use((s) => s.peers)
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState(['', ''])
  const [anon, setAnon] = useState(false)
  const name = (u: string) => (u === ses.meProfile.id ? ses.meProfile.avatar : Object.values(peers).find((p) => p.uid === u)?.avatar || '🙂')
  return (
    <div className="col">
      {[...polls].reverse().map((p) => {
        const counts = p.options.map((_, i) => Object.values(p.votes).filter((v) => v === i).length)
        const voters = p.anon ? undefined : p.options.map((_, i) => Object.entries(p.votes).filter(([, v]) => v === i).map(([u]) => name(u)))
        return (
          <motion.div key={p.id} className="card" layout initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <PollView
              q={p.q}
              options={p.options}
              counts={counts}
              voters={voters}
              reveal={p.by === ses.meProfile.id}
              myChoice={p.votes[ses.meProfile.id] ?? null}
              closed={p.closed}
              onVote={(i) => { ses.dispatch({ t: 'poll/vote', id: p.id, uid: ses.meProfile.id, choice: i }); sfx('tick') }}
              footer={
                p.by === ses.meProfile.id && (
                  <span className="row" style={{ gap: 4 }}>
                    {!p.closed && <button className="chip" onClick={() => { ses.dispatch({ t: 'poll/close', id: p.id }); confetti({ count: 70 }) }}>End</button>}
                    <button className="chip" onClick={() => ses.dispatch({ t: 'poll/delete', id: p.id })} aria-label="Delete poll"><Ico i={Trash2} /></button>
                  </span>
                )
              }
            />
          </motion.div>
        )
      })}
      <div className="card col">
        <b>New poll</b>
        <input className="in" placeholder="Question (e.g. What game next?)" value={q} onChange={(e) => setQ(e.target.value)} />
        {opts.map((o, i) => (
          <input key={i} className="in" placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
        ))}
        <div className="row">
          {opts.length < 8 && <button className="btn sm" onClick={() => setOpts([...opts, ''])}>+ Option</button>}
          <button className={'chip' + (anon ? ' on' : '')} onClick={() => setAnon(!anon)}><Ico e="🙈" /> Anonymous</button>
        </div>
        <button
          className="btn primary"
          disabled={!q.trim() || opts.filter((o) => o.trim()).length < 2}
          onClick={() => {
            ses.dispatch({ t: 'poll/create', poll: { id: uid(), q: q.trim(), options: opts.map((o) => o.trim()).filter(Boolean), votes: {}, closed: false, by: ses.meProfile.id, anon, at: Date.now() } })
            setQ('')
            setOpts(['', ''])
          }}
        >
          Launch poll
        </button>
      </div>
    </div>
  )
}

// ======================= SOUNDBOARD =======================
function SoundPanel({ ses }: { ses: RoomSession }) {
  return (
    <div className="grid3" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
      {Object.entries(SOUNDBOARD).map(([id, s]) => (
        <motion.button key={id} whileTap={{ scale: 0.85, rotate: -6 }} className="card tap center" style={{ padding: 10 }} onClick={() => ses.playSound(id)}>
          <div style={{ fontSize: 28 }}>{s.emoji}</div>
          <div className="tiny">{s.name}</div>
        </motion.button>
      ))}
    </div>
  )
}

// ======================= BREAKOUT ROOMS =======================
function BreakoutPanel({ ses }: { ses: RoomSession }) {
  const groups = ses.shared.use((s) => s.groups)
  const peers = ses.store.use((s) => s.peers)
  const role = ses.store.use((s) => s.role)
  const [n, setN] = useState(2)
  const people = [{ uid: ses.meProfile.id, name: 'You', avatar: ses.meProfile.avatar }, ...Object.values(peers).map((p) => ({ uid: p.uid, name: p.name, avatar: p.avatar }))]
  const canRun = roleRank(role) >= 2
  return (
    <div className="col">
      <div className="small sub">Split the room into smaller groups. Everyone only hears their own group.</div>
      {groups ? (
        <>
          {[...new Set(Object.values(groups))].sort().map((g) => (
            <div key={g} className="card">
              <b>{g}</b> {groups[ses.meProfile.id] === g && <span className="chip on" style={{ padding: '1px 8px' }}>you</span>}
              <div className="row wrap small" style={{ marginTop: 6 }}>
                {people.filter((p) => groups[p.uid] === g).map((p) => <span key={p.uid} className="chip">{p.avatar} {p.name}</span>)}
              </div>
              {!canRun && groups[ses.meProfile.id] !== g && (
                <button className="btn sm" style={{ marginTop: 6 }} onClick={() => ses.dispatch({ t: 'groups/set', groups: { ...groups, [ses.meProfile.id]: g } })}>Switch here</button>
              )}
            </div>
          ))}
          {canRun && <button className="btn primary" onClick={() => ses.dispatch({ t: 'groups/set', groups: null })}>Bring everyone back</button>}
        </>
      ) : canRun ? (
        <div className="row">
          <select className="in" style={{ width: 'auto' }} value={n} onChange={(e) => setN(+e.target.value)}>
            {[2, 3, 4, 5].map((x) => <option key={x} value={x}>{x} groups</option>)}
          </select>
          <button
            className="btn primary grow"
            onClick={() => {
              const shuffled = [...people].sort(() => Math.random() - 0.5)
              const g: Record<string, string> = {}
              shuffled.forEach((p, i) => (g[p.uid] = `Group ${(i % n) + 1}`))
              ses.dispatch({ t: 'groups/set', groups: g })
            }}
          >
            Split randomly
          </button>
        </div>
      ) : (
        <div className="small">Only mods can start breakout rooms.</div>
      )}
    </div>
  )
}

// ======================= ACTIVITIES HUB =======================
export function ActivitiesPanel({ ses, start }: { ses: RoomSession; start?: string }) {
  const mode = ses.room.mode
  const order: Record<string, string[]> = {
    study: ['timer', 'todo', 'watch', 'board', 'polls', 'breakout', 'games', 'sounds'],
    workout: ['workout', 'timer', 'watch', 'polls', 'games', 'sounds', 'todo', 'board', 'breakout'],
    gaming: ['games', 'polls', 'sounds', 'watch', 'board', 'timer', 'breakout', 'todo'],
    chill: ['watch', 'games', 'board', 'polls', 'sounds', 'timer', 'todo', 'breakout']
  }
  const LABEL: Record<string, string> = { timer: '⏱️ Timer', todo: '✅ Goals', watch: '🍿 Watch', board: '🎨 Draw', polls: '📊 Polls', breakout: '🧩 Breakouts', games: '🎲 Games', sounds: '🔊 Sounds', workout: '💪 Workout' }
  const [tab, setTab] = useState(start && LABEL[start] ? start : order[mode][0])
  const focus = ses.shared.use((s) => s.focus)
  // a door can open straight into an activity
  useEffect(() => {
    if (start === 'watch' || start === 'board') ses.dispatch({ t: 'activity/set', activity: start === 'watch' ? 'watch' : 'whiteboard' })
  }, [start])
  return (
    <div className="col">
      <div className="tabs">
        {order[mode].map((t) => (
          <button key={t} className={'chip' + (tab === t ? ' on' : '')} onClick={() => {
            if (t === 'watch' || t === 'board') ses.dispatch({ t: 'activity/set', activity: t === 'watch' ? 'watch' : 'whiteboard' })
            setTab(t)
          }}>
            {iconize(LABEL[t])}
          </button>
        ))}
      </div>
      {mode === 'study' && (
        <div className="setrow">
          <div className="grow">
            <b><Ico e="🎯" /> Locked in mode</b>
            <div className="tiny sub">Silences sounds, reactions and chat pings for everyone</div>
          </div>
          <button className={'toggle' + (focus ? ' on' : '')} onClick={() => ses.dispatch({ t: 'focus/set', on: !focus })} />
        </div>
      )}
      {tab === 'timer' && <TimerPanel ses={ses} />}
      {tab === 'workout' && <WorkoutPanel ses={ses} />}
      {tab === 'todo' && <TodoPanel ses={ses} />}
      {tab === 'games' && <GamesPanel ses={ses} />}
      {tab === 'polls' && <PollsPanel ses={ses} />}
      {tab === 'sounds' && <SoundPanel ses={ses} />}
      {tab === 'breakout' && <BreakoutPanel ses={ses} />}
      {(tab === 'watch' || tab === 'board') && <div className="small sub">Opened on the main stage for everyone. Close it there with the close button.</div>}
    </div>
  )
}
