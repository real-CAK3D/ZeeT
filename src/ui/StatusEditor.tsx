// Set a custom status (with an end time or a live countdown), a Busy switch that stops calls ringing,
// and up to 3 saved presets that show themselves on a schedule.
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BellOff, Clock, Hourglass, Pencil, Play, Plus, Trash2, X, CalendarClock } from 'lucide-react'
import { app, updateProfile, toast } from '../lib/app'
import type { Profile } from '../lib/supabase'
import { activeStatus, statusTail, toLocalInput, fromLocalInput, STATUS_EMOJI, SUGGESTED, type Presence, type Status, type StatusKind } from '../lib/presence'
import { Sheet, Toggle } from './kit'
import { Ico } from './icons'

/** re-render every second while something is counting down */
function useTick(on: boolean) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => set((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [on])
}

/** "💼 At work until 5:00 PM" / "🎂 My birthday in 3d 4h 12m 09s" (ticks live) */
export function StatusLine({ p, className, fallback = true }: { p: Pick<Profile, 'status_text'> & { presence?: Presence | null }; className?: string; fallback?: boolean }) {
  const s = activeStatus(p.presence)
  useTick(!!s && (s.kind === 'countdown' || s.kind === 'until' || !!s.end))
  if (!s) return fallback && p.status_text ? <div className={'statusline ' + (className || '')}>{p.status_text}</div> : null
  const tail = statusTail(s)
  return (
    <div className={'statusline ' + (className || '') + (s.busy ? ' busy' : '')}>
      {s.busy && <BellOff size={12} aria-label="Busy" />}
      <span>{s.emoji}</span> <span className="st-text">{s.text}</span>
      {tail && <span className={'st-tail' + (s.kind === 'countdown' ? ' cd' : '')}> {tail}</span>}
    </div>
  )
}

const blank = (): Status => ({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), emoji: '💼', text: '', kind: 'plain', at: null, busy: false, start: null, end: null })
const HOUR = 3600000

export function StatusEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const pres: Presence = me.presence || {}
  const presets = pres.presets || []
  const live = activeStatus(pres)
  const [edit, setEdit] = useState<{ s: Status; slot: number | 'now' } | null>(null)
  const save = (next: Presence) => updateProfile({ presence: next })

  const postNow = async (s: Status) => {
    await save({ ...pres, now: { ...s, start: null, end: s.kind === 'until' ? s.at : null } })
    toast(s.busy ? 'Status set. Calls won’t ring you' : 'Status set. Bet.', s.emoji)
  }
  const clear = async () => {
    // also stop any preset that's on right now
    const n = Date.now()
    await save({ now: null, presets: presets.map((x) => (x.start && x.start <= n && (!x.end || x.end > n) ? { ...x, start: null, end: null } : x)) })
    toast('Status cleared', '🧹')
  }
  const savePreset = async (s: Status, slot: number) => {
    const list = [...presets]
    list[slot] = s
    await save({ ...pres, presets: list.slice(0, 3) })
    toast(s.start ? `Saved. It shows ${new Date(s.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Preset saved', '💾')
  }
  const delPreset = (i: number) => save({ ...pres, presets: presets.filter((_, j) => j !== i) })

  return (
    <Sheet open={open} onClose={onClose} title="Your status" portal>
      <div className="col" style={{ gap: 12 }}>
        <div className="card statuspreview">
          <div className="tiny sub" style={{ marginBottom: 4 }}>Showing now</div>
          {live ? <StatusLine p={{ status_text: '', presence: pres }} /> : <span className="sub small">Nothing. Set one below.</span>}
          {live && <button className="chip" style={{ marginTop: 8 }} onClick={clear}><X size={14} /> Clear</button>}
        </div>

        {!edit && (
          <>
            <div className="small" style={{ fontWeight: 800 }}>Quick picks</div>
            <div className="row wrap" style={{ gap: 6 }}>
              {SUGGESTED.map((s) => (
                <button
                  key={s.text}
                  className="chip"
                  onClick={() => {
                    const at = s.kind === 'until' ? Date.now() + (s.emoji === '😴' ? 8 : 4) * HOUR : s.kind === 'countdown' ? Date.now() + 3 * 24 * HOUR : null
                    setEdit({ s: { ...blank(), ...s, at }, slot: 'now' })
                  }}
                >
                  {s.emoji} {s.text}
                </button>
              ))}
              <button className="chip" onClick={() => setEdit({ s: blank(), slot: 'now' })}><Plus size={14} /> Custom</button>
            </div>

            <div className="row between" style={{ marginTop: 4 }}>
              <div className="small" style={{ fontWeight: 800 }}>Saved statuses <span className="sub">({presets.length}/3)</span></div>
              {presets.length < 3 && <button className="chip" onClick={() => setEdit({ s: blank(), slot: presets.length })}><Plus size={14} /> New</button>}
            </div>
            {presets.length === 0 && <div className="tiny sub">Save up to 3 you use a lot, like "At work" or a countdown. Give one a time and it turns itself on and off.</div>}
            <AnimatePresence initial={false}>
              {presets.map((s, i) => {
                const on = live?.id === s.id
                return (
                  <motion.div key={s.id} className={'card presetrow' + (on ? ' on' : '')} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <StatusLine p={{ status_text: '', presence: { now: { ...s, start: null, end: null } } }} />
                      <div className="tiny sub">
                        {s.start ? <><CalendarClock size={12} /> Shows {new Date(s.start).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{s.end ? ' → ' + new Date(s.end).toLocaleString([], { hour: 'numeric', minute: '2-digit' }) : ''}</> : 'Not scheduled'}
                        {on && <b className="ok"> · on now</b>}
                      </div>
                    </div>
                    <button className="iconbtn" onClick={() => postNow(s)} aria-label={'Post ' + s.text + ' now'} title="Post now"><Play size={16} /></button>
                    <button className="iconbtn" onClick={() => setEdit({ s, slot: i })} aria-label={'Edit ' + s.text}><Pencil size={16} /></button>
                    <button className="iconbtn" onClick={() => delPreset(i)} aria-label={'Delete ' + s.text}><Trash2 size={16} /></button>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </>
        )}

        {edit && <Form init={edit.s} slot={edit.slot} onCancel={() => setEdit(null)} onPost={(s) => (postNow(s), setEdit(null))} onSave={(s, slot) => (savePreset(s, slot), setEdit(null))} canSave={edit.slot !== 'now' || presets.length < 3} nextSlot={edit.slot === 'now' ? presets.length : edit.slot} />}
      </div>
    </Sheet>
  )
}

function Form({ init, onCancel, onPost, onSave, canSave, nextSlot }: { init: Status; slot: number | 'now'; onCancel: () => void; onPost: (s: Status) => void; onSave: (s: Status, slot: number) => void; canSave: boolean; nextSlot: number }) {
  const [s, setS] = useState<Status>(init)
  const [sched, setSched] = useState(!!init.start)
  const up = (p: Partial<Status>) => setS((x) => ({ ...x, ...p }))
  const valid = s.text.trim().length > 0 && (s.kind === 'plain' || !!s.at)
  const out = (): Status => ({ ...s, text: s.text.trim().slice(0, 80), start: sched ? s.start : null, end: sched ? s.end : null })
  const preview = { status_text: '', presence: { now: { ...out(), start: null, end: null } } }
  return (
    <motion.div className="col statusform" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ gap: 10 }}>
      <div className="row wrap" style={{ gap: 4 }} role="group" aria-label="Status emoji">
        {STATUS_EMOJI.map((e) => (
          <button key={e} className={'moodbtn' + (s.emoji === e ? ' on' : '')} onClick={() => up({ emoji: e })} aria-label={'Emoji ' + e}>{e}</button>
        ))}
      </div>
      <input className="in" placeholder="What's your status?" maxLength={80} value={s.text} onChange={(e) => up({ text: e.target.value })} aria-label="Status text" autoFocus />
      <div className="seg" role="group" aria-label="Status type">
        {([['plain', 'Just text', null], ['until', 'Until a time', Clock], ['countdown', 'Countdown', Hourglass]] as [StatusKind, string, typeof Clock | null][]).map(([k, l, I]) => (
          <button key={k} className={s.kind === k ? 'on' : ''} onClick={() => up({ kind: k, at: k === 'plain' ? null : s.at || Date.now() + (k === 'until' ? 2 * HOUR : 3 * 24 * HOUR) })}>
            {I && <I size={14} />} {l}
          </button>
        ))}
      </div>
      {s.kind !== 'plain' && (
        <label className="col" style={{ gap: 4 }}>
          <span className="small sub">{s.kind === 'until' ? 'Disappears at' : 'Counts down to'}</span>
          <input className="in" type="datetime-local" value={toLocalInput(s.at)} onChange={(e) => up({ at: fromLocalInput(e.target.value) })} aria-label={s.kind === 'until' ? 'End time' : 'Countdown time'} />
        </label>
      )}
      <div className="row between">
        <span className="small"><BellOff size={14} /> <b>Busy</b> <span className="sub">· calls tell people you're busy and don't ring</span></span>
        <Toggle on={!!s.busy} onChange={(v) => up({ busy: v })} />
      </div>
      <div className="row between">
        <span className="small"><CalendarClock size={14} /> <b>Show on a schedule</b> <span className="sub">· saved statuses only</span></span>
        <Toggle on={sched} onChange={(v) => { setSched(v); if (v && !s.start) up({ start: Date.now() + HOUR, end: Date.now() + 9 * HOUR }) }} />
      </div>
      {sched && (
        <div className="row" style={{ gap: 8 }}>
          <label className="col grow" style={{ gap: 4 }}>
            <span className="tiny sub">Appears</span>
            <input className="in" type="datetime-local" value={toLocalInput(s.start)} onChange={(e) => up({ start: fromLocalInput(e.target.value) })} aria-label="Appears at" />
          </label>
          <label className="col grow" style={{ gap: 4 }}>
            <span className="tiny sub">Disappears</span>
            <input className="in" type="datetime-local" value={toLocalInput(s.end)} onChange={(e) => up({ end: fromLocalInput(e.target.value) })} aria-label="Disappears at" />
          </label>
        </div>
      )}
      <div className="card" style={{ padding: 10 }}>
        <div className="tiny sub">Preview</div>
        {s.text.trim() ? <StatusLine p={preview} /> : <span className="tiny sub">Type something first</span>}
      </div>
      <div className="row wrap">
        <button className="btn" onClick={onCancel}>Cancel</button>
        <span className="grow" />
        {canSave && <button className="btn" disabled={!valid} onClick={() => onSave(out(), nextSlot)}><Ico e="💾" /> Save{sched ? ' & schedule' : ''}</button>}
        <button className="btn primary" disabled={!valid} onClick={() => onPost(out())}>Post now</button>
      </div>
    </motion.div>
  )
}
