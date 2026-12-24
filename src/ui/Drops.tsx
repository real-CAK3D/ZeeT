// Drops: leave a drawing, a note or a photo on your gang's home screen (the ZeeT widget in the Android app).
// Every drop is one square picture made here (notes and doodles are drawn into it), so the widget only shows a picture.
// They also land in the Drops inbox in ZeeT for anyone without the widget. Kept 7 days.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Brush, StickyNote, ImagePlus, Send, Undo2, Trash2, Smartphone, Inbox, Eraser, Reply } from 'lucide-react'
import { sb } from '../lib/supabase'
import { app, toast } from '../lib/app'
import { Avatar, Sheet, Toggle } from './kit'
import { Ico } from './icons'
import { GetAndroidApp, hasWidgetApp } from './GetApp'

// the Android app (v1.3.0+) opens ZeeT with ?drop=1: it has the home screen widget
if (new URLSearchParams(location.search).get('drop') === '1') localStorage.setItem('zeet:drop-app', '1')
export const hasDropApp = () => localStorage.getItem('zeet:drop-app') === '1'
const isAndroid = /Android/i.test(navigator.userAgent)

export const openDrop = (to?: string) => window.dispatchEvent(new CustomEvent('zeet:drop', { detail: { to } }))
export const openDrops = () => window.dispatchEvent(new Event('zeet:drops'))

const S = 720 // picture size
const BGS = ['#120a1f', '#ffffff', '#fde047', '#f472b6', '#a78bfa', '#60a5fa', '#34d399', '#fb923c']
const PENS = ['#ffffff', '#111111', '#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899']
const SIZES = [6, 14, 28]
type Stroke = { c: string; w: number; pts: [number, number][]; erase?: boolean }
type Mode = 'draw' | 'note' | 'photo'
type Drop = { id: string; from_id: string; to_id: string; kind: Mode; img: string; caption: string | null; created_at: string; url?: string }

const inkOn = (bg: string) => (['#ffffff', '#fde047', '#34d399', '#fb923c', '#60a5fa', '#f472b6'].includes(bg) ? '#111111' : '#ffffff')

function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const w of para.split(/\s+/)) {
      const t = line ? line + ' ' + w : w
      if (g.measureText(t).width > max && line) { out.push(line); line = w } else line = t
    }
    out.push(line)
  }
  return out
}

function Composer({ open, onClose, to }: { open: boolean; onClose: () => void; to?: string }) {
  const me = app.use((s) => s.userId)
  const friends = app.use((s) => s.friends).filter((f) => f.status === 'accepted')
  const [mode, setMode] = useState<Mode>('draw')
  const [bg, setBg] = useState(BGS[0])
  const [pen, setPen] = useState(PENS[0])
  const [size, setSize] = useState(SIZES[1])
  const [erase, setErase] = useState(false)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [note, setNote] = useState('')
  const [caption, setCaption] = useState('')
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const cv = useRef<HTMLCanvasElement>(null)
  const live = useRef<Stroke | null>(null)

  useEffect(() => {
    if (!open) return
    setPicked(to ? [to] : [])
    setStrokes([]); setNote(''); setCaption(''); setPhoto(null); setErase(false)
  }, [open, to])

  const paint = (extra?: Stroke | null) => {
    const c = cv.current
    if (!c) return
    const g = c.getContext('2d')!
    g.globalCompositeOperation = 'source-over'
    g.fillStyle = bg
    g.fillRect(0, 0, S, S)
    if (mode === 'photo' && photo) {
      const r = Math.max(S / photo.width, S / photo.height)
      const w = photo.width * r, h = photo.height * r
      g.drawImage(photo, (S - w) / 2, (S - h) / 2, w, h)
    }
    if (mode === 'note') {
      const t = note.trim() || 'Type something…'
      g.fillStyle = note.trim() ? inkOn(bg) : inkOn(bg) + '66'
      g.textAlign = 'center'; g.textBaseline = 'middle'
      let fs = 96, lines: string[] = []
      for (; fs > 26; fs -= 4) {
        g.font = `800 ${fs}px system-ui, sans-serif`
        lines = wrap(g, t, S - 90)
        if (lines.length * fs * 1.2 < S - 90) break
      }
      const top = S / 2 - ((lines.length - 1) * fs * 1.2) / 2
      lines.forEach((l, i) => g.fillText(l, S / 2, top + i * fs * 1.2))
    }
    // the doodle layer: eraser strokes only rub out other strokes, so they're drawn on their own layer
    const layer = document.createElement('canvas')
    layer.width = layer.height = S
    const lg = layer.getContext('2d')!
    lg.lineCap = 'round'; lg.lineJoin = 'round'
    for (const s of extra ? [...strokes, extra] : strokes) {
      lg.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
      lg.strokeStyle = s.c; lg.lineWidth = s.w
      lg.beginPath()
      s.pts.forEach(([x, y], i) => (i ? lg.lineTo(x, y) : lg.moveTo(x, y)))
      if (s.pts.length === 1) lg.lineTo(s.pts[0][0] + 0.1, s.pts[0][1])
      lg.stroke()
    }
    g.drawImage(layer, 0, 0)
    if (mode === 'photo' && caption.trim()) {
      g.font = '700 38px system-ui, sans-serif'
      const lines = wrap(g, caption.trim(), S - 60).slice(0, 3)
      const h = lines.length * 46 + 30
      g.fillStyle = 'rgba(0,0,0,.55)'
      g.fillRect(0, S - h, S, h)
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
      lines.forEach((l, i) => g.fillText(l, S / 2, S - h + 38 + i * 46))
    }
  }
  useEffect(() => { if (open) paint() })

  const at = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * S, ((e.clientY - r.top) / r.height) * S]
  }
  const down = (e: React.PointerEvent) => {
    if (mode === 'note') return
    cv.current!.setPointerCapture(e.pointerId)
    live.current = { c: pen, w: erase ? size * 2 : size, pts: [at(e)], erase }
    paint(live.current)
  }
  const move = (e: React.PointerEvent) => {
    if (!live.current) return
    live.current.pts.push(at(e))
    paint(live.current)
  }
  const up = () => {
    if (!live.current) return
    const s = live.current
    live.current = null
    setStrokes((x) => [...x, s])
  }

  const pickPhoto = (f?: File) => {
    if (!f) return
    const img = new Image()
    img.onload = () => { setPhoto(img); setMode('photo') }
    img.onerror = () => toast("Couldn't open that picture", '⚠️')
    img.src = URL.createObjectURL(f)
  }

  const empty = mode === 'draw' ? strokes.length === 0 : mode === 'note' ? !note.trim() : !photo
  const send = async () => {
    if (!me || empty || !picked.length) return
    setBusy(true)
    try {
      paint()
      const blob = await new Promise<Blob>((res, rej) => cv.current!.toBlob((b) => (b ? res(b) : rej(new Error('no picture'))), 'image/webp', 0.86))
      const path = `${me}/${crypto.randomUUID()}.webp`
      const up = await sb.storage.from('zt-drops').upload(path, blob, { contentType: 'image/webp' })
      if (up.error) throw up.error
      const { data, error } = await sb.rpc('zt_drop_send', { p_to: picked, p_kind: mode, p_img: path, p_caption: mode === 'photo' ? caption : mode === 'note' ? note.slice(0, 140) : null })
      if (error) throw error
      if (!data) toast("Nobody got it. They might have drops turned off", '🤔')
      else { toast(data === 1 ? 'Dropped! It shows on their widget' : `Dropped on ${data} home screens`, '✨'); onClose() }
    } catch (e) {
      toast((e as Error).message || "Couldn't send, try again", '⚠️')
    } finally {
      setBusy(false)
    }
  }

  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 10 ? (toast('10 people max per drop', '🤏'), p) : [...p, id]))
  const all = friends.length > 0 && friends.slice(0, 10).every((f) => picked.includes(f.profile.id))

  return (
    <Sheet open={open} onClose={onClose} title="✨ New drop" portal>
      <div className="col" style={{ gap: 10 }}>
        <div className="drop-tabs">
          <button className={'chip' + (mode === 'draw' ? ' on' : '')} onClick={() => { setMode('draw') }}><Ico i={Brush} /> Draw</button>
          <button className={'chip' + (mode === 'note' ? ' on' : '')} onClick={() => setMode('note')}><Ico i={StickyNote} /> Note</button>
          <label className={'chip' + (mode === 'photo' ? ' on' : '')}>
            <Ico i={ImagePlus} /> Photo
            <input type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          </label>
        </div>

        <canvas ref={cv} width={S} height={S} className={'drop-canvas' + (mode === 'note' ? '' : ' ink')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />

        {mode === 'note' && <textarea className="input" rows={3} maxLength={140} placeholder="Say it with your chest…" value={note} onChange={(e) => setNote(e.target.value)} />}
        {mode === 'photo' && (photo
          ? <input className="input" maxLength={140} placeholder="Add a caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} />
          : <div className="sub small">Pick a photo with the Photo button above. You can doodle on it too.</div>)}

        {mode !== 'photo' && (
          <div className="drop-swatches" aria-label="Background">
            {BGS.map((c) => <button key={c} className={'swatch' + (bg === c ? ' on' : '')} style={{ background: c }} aria-label={'Background ' + c} onClick={() => setBg(c)} />)}
          </div>
        )}
        {mode !== 'note' && (
          <>
            <div className="drop-swatches" aria-label="Pen colour">
              {PENS.map((c) => <button key={c} className={'swatch' + (pen === c && !erase ? ' on' : '')} style={{ background: c }} aria-label={'Pen ' + c} onClick={() => { setPen(c); setErase(false) }} />)}
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {SIZES.map((w) => <button key={w} className={'chip' + (size === w ? ' on' : '')} onClick={() => setSize(w)} aria-label={'Brush ' + w}><span className="drop-dot" style={{ width: Math.max(6, w / 2), height: Math.max(6, w / 2) }} /></button>)}
              <button className={'chip' + (erase ? ' on' : '')} onClick={() => setErase(!erase)}><Ico i={Eraser} /> Eraser</button>
              <button className="chip" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))}><Ico i={Undo2} /> Undo</button>
              <button className="chip" disabled={!strokes.length} onClick={() => setStrokes([])}><Ico i={Trash2} /> Clear</button>
            </div>
          </>
        )}

        <div className="row between">
          <b className="small">Send to</b>
          {friends.length > 1 && <button className="chip tiny" onClick={() => setPicked(all ? [] : friends.slice(0, 10).map((f) => f.profile.id))}>{all ? 'Nobody' : friends.length > 10 ? 'First 10' : 'Whole gang'}</button>}
        </div>
        {friends.length === 0 ? <div className="sub small">Add people to your gang first, then you can drop on them.</div> : (
          <div className="drop-people">
            {friends.map((f) => (
              <button key={f.profile.id} className={'drop-person' + (picked.includes(f.profile.id) ? ' on' : '')} onClick={() => togglePick(f.profile.id)}>
                <Avatar emoji={f.profile.avatar} color={f.profile.color} size={36} url={f.profile.avatar_url} />
                <span>{f.profile.display_name}</span>
              </button>
            ))}
          </div>
        )}
        <button className="btn primary" disabled={busy || empty || !picked.length} onClick={send}><Ico i={Send} /> {busy ? 'Dropping…' : picked.length > 1 ? `Drop on ${picked.length} people` : 'Drop it'}</button>
        <div className="tiny sub">Shows on their ZeeT home screen widget (Android) and in their Drops. Gone after 7 days.</div>
      </div>
    </Sheet>
  )
}

/** link this phone's home screen widget (the Android app trades the code for its own key) */
export async function setupWidget() {
  const { data, error } = await sb.rpc('zt_drop_handoff')
  if (error || !data) return toast("Couldn't set up the widget, try again", '⚠️')
  location.href = `intent://open?c=${data}#Intent;scheme=zeetdrop;package=com.cak3d.zeet;end`
}

export function WidgetHelp() {
  if (isAndroid && hasDropApp()) return (
    <div className="col" style={{ gap: 6 }}>
      <button className="btn" onClick={setupWidget}><Ico i={Smartphone} /> Set up my home screen widgets</button>
      <div className="tiny sub">One tap links all of them: Drops, Chats, My stats, Who's on and Shortcuts. Long-press your home screen → Widgets → ZeeT to add more.</div>
      {!hasWidgetApp() && <GetAndroidApp why="Update the app to get the Chats, My stats, Who's on and Shortcuts widgets." update />}
    </div>
  )
  if (isAndroid) return <GetAndroidApp why="Home screen widgets come with the ZeeT Android app (1.4 or newer)." />
  return (
    <div className="zeetnet-note small">
      <b>The widgets are Android only.</b> On iPhone and in a browser your drops land here in ZeeT instead.
    </div>
  )
}

function InboxSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)
  const friends = app.use((s) => s.friends)
  const [rows, setRows] = useState<Drop[] | null>(null)
  const [view, setView] = useState<Drop | null>(null)
  const [off, setOff] = useState(false)
  const names = useMemo(() => Object.fromEntries(friends.map((f) => [f.profile.id, f.profile])), [friends])

  useEffect(() => {
    if (!open || !me) return
    setOff(!!(me as { drops_off?: boolean }).drops_off)
    localStorage.setItem('zeet:drops-seen', new Date().toISOString())
    window.dispatchEvent(new Event('zeet:drops-seen'))
    ;(async () => {
      const { data } = await sb.from('zt_drops').select('*').eq('to_id', me.id).order('created_at', { ascending: false }).limit(40)
      const list = (data || []) as Drop[]
      if (list.length) {
        const { data: urls } = await sb.storage.from('zt-drops').createSignedUrls([...new Set(list.map((d) => d.img))], 3600)
        const by = Object.fromEntries((urls || []).map((u) => [u.path, u.signedUrl]))
        list.forEach((d) => (d.url = by[d.img]))
      }
      setRows(list)
    })()
  }, [open, me])

  const remove = async (d: Drop) => {
    await sb.from('zt_drops').delete().eq('id', d.id)
    setRows((r) => (r || []).filter((x) => x.id !== d.id))
    setView(null)
  }
  const setDropsOff = async (v: boolean) => {
    setOff(v)
    const { error } = await sb.from('zt_profiles').update({ drops_off: v }).eq('id', me!.id)
    if (error) { setOff(!v); toast("Couldn't save that", '⚠️') }
  }
  const when = (t: string) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })

  return (
    <Sheet open={open} onClose={onClose} title="📥 Drops" portal>
      {view ? (
        <div className="col" style={{ gap: 10 }}>
          <img className="drop-big" src={view.url} alt={view.caption || 'A drop'} />
          <div className="sub small">From <b>{names[view.from_id]?.display_name || 'someone'}</b> · {when(view.created_at)}</div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary grow" onClick={() => { const f = view.from_id; setView(null); onClose(); openDrop(f) }}><Ico i={Reply} /> Drop one back</button>
            <button className="btn" onClick={() => remove(view)}><Ico i={Trash2} /> Delete</button>
          </div>
          <button className="btn" onClick={() => setView(null)}>Back</button>
        </div>
      ) : (
        <div className="col" style={{ gap: 12 }}>
          <button className="btn primary" onClick={() => { onClose(); openDrop() }}><Ico i={Brush} /> New drop</button>
          {rows === null ? <div className="sub small">Loading…</div> : rows.length === 0 ? <div className="sub small">No drops yet. When your gang leaves you a drawing, note or photo, it shows up here and on your widget.</div> : (
            <div className="drop-grid">
              {rows.map((d) => (
                <button key={d.id} className="drop-tile" onClick={() => setView(d)}>
                  {d.url ? <img src={d.url} alt="" loading="lazy" /> : <span className="sub tiny">Picture's gone</span>}
                  <span className="drop-tile-by">{names[d.from_id]?.display_name || 'someone'}</span>
                </button>
              ))}
            </div>
          )}
          <WidgetHelp />
          <div className="row between">
            <span className="small">Let my gang drop on me</span>
            <Toggle on={!off} onChange={(v) => setDropsOff(!v)} label="Let my gang drop on me" />
          </div>
          <div className="tiny sub">Only your gang can send you drops, never people you've blocked. Drops are deleted after 7 days.</div>
        </div>
      )}
    </Sheet>
  )
}

/** mounted once in App: opens the composer / inbox from anywhere (events, ?drops=1 links) */
export function DropsHost() {
  const [compose, setCompose] = useState<{ to?: string } | null>(null)
  const [inbox, setInbox] = useState(false)
  useEffect(() => {
    const a = (e: Event) => { sessionStorage.removeItem('zeet:open'); setCompose({ to: (e as CustomEvent).detail?.to }) }
    const b = () => { sessionStorage.removeItem('zeet:open'); setInbox(true) }
    // opened from a home screen widget (?drops=1 / ?draw=1) before this was on screen
    if (sessionStorage.getItem('zeet:open') === 'drops') b()
    else if (sessionStorage.getItem('zeet:open') === 'draw') a(new CustomEvent('zeet:drop'))
    window.addEventListener('zeet:drop', a)
    window.addEventListener('zeet:drops', b)
    return () => { window.removeEventListener('zeet:drop', a); window.removeEventListener('zeet:drops', b) }
  }, [])
  return (
    <>
      <Composer open={!!compose} to={compose?.to} onClose={() => setCompose(null)} />
      <InboxSheet open={inbox} onClose={() => setInbox(false)} />
    </>
  )
}

/** Drops card on the Gang tab */
export function DropsCard() {
  const me = app.use((s) => s.userId)
  const [fresh, setFresh] = useState(0)
  useEffect(() => {
    if (!me) return
    const count = () => {
      const since = localStorage.getItem('zeet:drops-seen') || new Date(Date.now() - 7 * 864e5).toISOString()
      sb.from('zt_drops').select('id', { count: 'exact', head: true }).eq('to_id', me).gt('created_at', since).then(({ count }) => setFresh(count || 0))
    }
    count()
    window.addEventListener('zeet:drops-seen', count)
    return () => window.removeEventListener('zeet:drops-seen', count)
  }, [me])
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 10 }}>
        <span className="gang-opt-ico"><Ico i={Brush} size={24} /></span>
        <div className="grow">
          <b>Drops</b> {fresh > 0 && <span className="chip tiny on">{fresh} new</span>}
          <div className="sub small">Leave a drawing, note or photo right on your gang's home screen. They see it the second they unlock.</div>
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary grow" onClick={() => openDrop()}><Ico i={Brush} /> New drop</button>
        <button className="btn grow" onClick={openDrops}><Ico i={Inbox} /> My drops</button>
      </div>
    </div>
  )
}
