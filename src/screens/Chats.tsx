import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { app, sendDM, clearThread, sendToUserLive, toast } from '../lib/app'
import { db, threadMsgs, type LocalMsg } from '../lib/db'
import { settings } from '../lib/settings'
import { Avatar, Sheet, timeAgo, useNow, Name, TitleTag } from '../ui/kit'
import { NowPlayingLine } from '../ui/NowPlaying'

export async function fileToDataURL(file: Blob, maxSide = 900, quality = 0.75): Promise<string> {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', quality)
}
const blobToDataURL = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(b) })

const STICKERS = ['😂', '🔥', '💀', '😭', '🥳', '👀', '💜', '🙏', '😤', '🤝', '👑', '🎮', '📚', '💪', '🍕', '✨']
const TTLS = [
  [0, 'Off'],
  [10, '10s'],
  [60, '1m'],
  [3600, '1h'],
  [86400, '1 day']
] as const

export default function Chats() {
  const s = app.use()
  const [last, setLast] = useState<Record<string, LocalMsg>>({})
  const friends = s.friends.filter((f) => f.status === 'accepted')
  useEffect(() => {
    const load = async () => {
      const out: Record<string, LocalMsg> = {}
      for (const f of friends) {
        const m = await db.msgs.where('[thread+ts]').between(['dm:' + f.profile.id, 0], ['dm:' + f.profile.id, Infinity]).last()
        if (m) out[f.profile.id] = m
      }
      setLast(out)
    }
    load()
    window.addEventListener('zeet:msgs', load)
    return () => window.removeEventListener('zeet:msgs', load)
  }, [friends.length])

  if (s.openDM) return <Thread friendId={s.openDM} />
  const sorted = [...friends].sort((a, b) => (last[b.profile.id]?.ts || 0) - (last[a.profile.id]?.ts || 0))
  return (
    <div className="col" style={{ gap: 12 }}>
      <h1>Chats</h1>
      <div className="tiny sub">🔐 Messages are saved on your device only. ZeeT just passes them along.</div>
      {sorted.length === 0 && (
        <div className="card empty">
          <div className="big">💬</div>
          Add friends to start chatting.
        </div>
      )}
      {sorted.map((f, i) => {
        const m = last[f.profile.id]
        const unread = s.unread[f.profile.id] || 0
        return (
          <motion.button
            key={f.profile.id}
            className="card tap row"
            style={{ textAlign: 'left', padding: 12 }}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.03 }}
            onClick={() => app.set((st) => ({ openDM: f.profile.id, unread: { ...st.unread, [f.profile.id]: 0 } }))}
          >
            <Avatar emoji={f.profile.avatar} color={f.profile.color} size={46} online={!!s.online[f.profile.id]} url={f.profile.avatar_url} flair={f.profile.flair} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row between">
                <b><Name p={f.profile} /></b>
                {m && <span className="tiny sub">{timeAgo(m.ts)}</span>}
              </div>
              <div className="small sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m ? (m.mine ? 'You: ' : '') + (m.kind === 'image' ? '📷 Photo' : m.kind === 'voice' ? '🎤 Voice note' : m.text) : <NowPlayingLine p={f.profile} compact />}
              </div>
            </div>
            {unread > 0 && <span className="badge" style={{ position: 'static' }}>{unread}</span>}
          </motion.button>
        )
      })}
    </div>
  )
}

function Thread({ friendId }: { friendId: string }) {
  const s = app.use()
  const f = s.friends.find((x) => x.profile.id === friendId)?.profile
  const [msgs, setMsgs] = useState<LocalMsg[]>([])
  const [text, setText] = useState('')
  const [ttl, setTtl] = useState(settings.get().disappearingDefault)
  const [opts, setOpts] = useState(false)
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const [recSecs, setRecSecs] = useState(0)
  const recRef = useRef<MediaRecorder | null>(null)
  const discard = useRef(false)
  recRef.current = rec
  // leaving the thread mid-recording: stop the mic and throw the clip away
  useEffect(
    () => () => {
      const r = recRef.current
      if (r && r.state !== 'inactive') {
        discard.current = true
        r.stop()
      }
    },
    []
  )
  const bottom = useRef<HTMLDivElement>(null)
  const fileIn = useRef<HTMLInputElement>(null)
  useNow(5000) // refresh countdowns
  const thread = 'dm:' + friendId

  useEffect(() => {
    const load = () => threadMsgs(thread).then((m) => setMsgs(m.filter((x) => !x.expiresAt || x.expiresAt > Date.now())))
    load()
    window.addEventListener('zeet:msgs', load)
    const t = setInterval(load, 5000)
    return () => {
      window.removeEventListener('zeet:msgs', load)
      clearInterval(t)
    }
  }, [thread])
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [msgs.length])

  if (!f)
    return (
      <div className="col">
        <div className="row">
          <button className="iconbtn" onClick={() => app.set({ openDM: null })} aria-label="Back">
            ←
          </button>
          <b>Chat unavailable</b>
        </div>
        <div className="card empty">You're no longer friends with this person, so this chat is closed.</div>
      </div>
    )
  const send = async (t = text) => {
    if (!t.trim()) return
    setText('')
    await sendDM(friendId, { text: t.trim(), kind: 'text', ttl: ttl || undefined })
  }
  const startRec = async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(st, { audioBitsPerSecond: 24000 })
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => chunks.push(e.data)
      mr.onstop = async () => {
        st.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks, { type: mr.mimeType })
        if (blob.size < 500 || discard.current) return
        await sendDM(friendId, { text: '', kind: 'voice', data: await blobToDataURL(blob), ttl: ttl || undefined })
      }
      mr.start()
      setRec(mr)
      setRecSecs(0)
      const t = setInterval(() => setRecSecs((x) => {
        if (x >= 59) { mr.state === 'recording' && mr.stop(); setRec(null); clearInterval(t) }
        return x + 1
      }), 1000)
      mr.addEventListener('stop', () => clearInterval(t))
    } catch {
      toast('Microphone blocked', '🎤')
    }
  }

  return (
    <div className="col" style={{ height: 'calc(100dvh - 116px - var(--safe-t) - var(--safe-b))', gap: 0 }}>
      <div className="row" style={{ paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
        <button className="iconbtn" onClick={() => app.set({ openDM: null })} aria-label="Back">
          ←
        </button>
        <Avatar emoji={f.avatar} color={f.color} size={40} online={!!s.online[f.id]} url={f.avatar_url} flair={f.flair} uid={f.id} />
        <div className="grow" style={{ minWidth: 0 }}>
          <b><Name p={f} /></b>
          <NowPlayingLine p={f} compact />
        </div>
        <button className="iconbtn" title="Nudge" onClick={() => sendToUserLive(f.id, 'nudge', {}).then(() => toast('Nudged!', '👉'))}>
          👉
        </button>
        <button className="iconbtn" onClick={() => setOpts(true)} aria-label="Chat options">
          ⋯
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0' }}>
        {msgs.length === 0 && <div className="empty">Say hi to {f.display_name} 👋</div>}
        <AnimatePresence initial={false}>
          {msgs.map((m) => (
            <motion.div key={m.id} className={'msg' + (m.mine ? ' mine' : '')} initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
              <div className="bubble" style={m.kind === 'text' && /^\p{Extended_Pictographic}{1,3}$/u.test(m.text) ? { fontSize: 42, background: 'none', border: 0, padding: 0 } : undefined}>
                {m.kind === 'image' && m.data && <img src={m.data} alt="" />}
                {m.kind === 'voice' && m.data && <audio controls src={m.data} style={{ maxWidth: 220 }} />}
                {m.text}
                <div className="tiny" style={{ opacity: 0.65, marginTop: 2 }}>
                  {new Date(m.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  {m.expiresAt && ` · 💨 ${Math.max(0, Math.round((m.expiresAt - Date.now()) / 1000))}s`}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        <div ref={bottom} />
      </div>
      <div className="tabs" style={{ padding: '6px 0' }}>
        {STICKERS.map((e) => (
          <button key={e} className="chip" style={{ fontSize: 18 }} onClick={() => send(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className="composer" style={{ padding: '8px 0 0' }}>
        <button className="iconbtn" onClick={() => fileIn.current?.click()} aria-label="Send photo">
          📷
        </button>
        <input
          ref={fileIn}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            await sendDM(friendId, { text: '', kind: 'image', data: await fileToDataURL(file), ttl: ttl || undefined })
          }}
        />
        <input className="in" placeholder={ttl ? `💨 Disappears after ${TTLS.find((t) => t[0] === ttl)?.[1]}` : 'Message'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
        {text.trim() ? (
          <button className="iconbtn" style={{ background: 'var(--grad)' }} onClick={() => send()} aria-label="Send">
            ➤
          </button>
        ) : rec ? (
          <button className="btn danger sm" onClick={() => { rec.stop(); setRec(null) }}>
            ⏹ {recSecs}s
          </button>
        ) : (
          <button className="iconbtn" onClick={startRec} aria-label="Voice note">
            🎤
          </button>
        )}
      </div>
      <Sheet open={opts} onClose={() => setOpts(false)} title="Chat options">
        <div className="col">
          <b>💨 Disappearing messages</b>
          <div className="row wrap">
            {TTLS.map(([v, l]) => (
              <button key={v} className={'chip' + (ttl === v ? ' on' : '')} onClick={() => setTtl(v)}>
                {l}
              </button>
            ))}
          </div>
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm('Delete this chat from this device?')) return
              await clearThread(thread)
              setOpts(false)
            }}
          >
            🗑️ Delete chat on this device
          </button>
        </div>
      </Sheet>
    </div>
  )
}
