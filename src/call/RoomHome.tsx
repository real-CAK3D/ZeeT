import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { Room } from '../lib/supabase'
import { app, chatXp, toast } from '../lib/app'
import { settings } from '../lib/settings'
import { MODE_THEMES } from '../lib/theme'
import { bubbleBg } from '../lib/shop'
import { threadMsgs, saveMsg, db, uid, type LocalMsg } from '../lib/db'
import { loadRoomChat, watchRoomChat, sayRoom } from '../lib/roomchat'
import { restrictionOf } from '../ui/Moderation'
import { MediaPicker, MediaMsg } from '../ui/Media'
import { GameCardView } from '../ui/Slash'
import { Ico } from '../ui/icons'
import { ArrowLeft, Headphones, Info, Phone, Send, Sticker, Video } from 'lucide-react'

// A room's home: its text chat (like a Discord channel), plus Join voice / Join video.
// Opening a room lands here; nothing starts until you pick voice or video.
export default function RoomHome({ room, inThisCall, onClose, onVoice, onVideo, onBackToCall }: {
  room: Room
  inThisCall: boolean
  onClose: () => void
  onVoice: () => void
  onVideo: () => void
  onBackToCall: () => void
}) {
  const me = app.use((x) => x.me)
  const online = app.use((x) => x.online)
  const friends = app.use((x) => x.friends)
  const [msgs, setMsgs] = useState<LocalMsg[]>([])
  const [text, setText] = useState('')
  const [stickOpen, setStickOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const end = useRef<HTMLDivElement>(null)
  const thread = 'room:' + room.id
  const th = MODE_THEMES[room.mode]
  const inVoice = Object.values(online).filter((o) => o.room === room.id)
  const deadline = room.join_deadline ? Date.parse(room.join_deadline) : null
  const late = deadline !== null && Date.now() > deadline && (app.get().rooms.find((r) => r.id === room.id)?.role || 'member') === 'member'

  const refresh = () => threadMsgs(thread, 200).then((list) => setMsgs(list.filter((m) => m.kind !== 'game' || m.game)))
  useEffect(() => {
    void refresh()
    void loadRoomChat(room.id).then(() => refresh()).finally(() => setLoading(false))
    const stop = watchRoomChat(room.id, () => void refresh())
    return stop
  }, [room.id])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs.length])

  async function send(kind: LocalMsg['kind'], body: string, data?: string) {
    if (!me) return
    if (restrictionOf(me)) return toast("You can't send messages right now", '🔇')
    const m: LocalMsg = { id: uid(), thread, from: me.id, name: me.display_name, avatar: me.avatar, bubble: me.flair?.bubble, text: body, kind, data, ts: Date.now(), mine: true }
    await saveMsg(m)
    void refresh()
    const why = await sayRoom(room.id, m)
    if (why) {
      await db.msgs.delete(m.id)
      void refresh()
      toast(why, '⚠️')
    } else chatXp()
  }
  const sendText = () => {
    const t = text.trim()
    if (!t) return
    setText('')
    void send('text', t.slice(0, 2000))
  }

  return (
    <motion.div className="roomhome" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }} transition={{ type: 'spring', damping: 28, stiffness: 320 }}>
      <div className="roomhome-head">
        <button className="iconbtn" onClick={onClose} aria-label="Back"><Ico i={ArrowLeft} /></button>
        <div style={{ fontSize: 28 }}>{room.emoji}</div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="roomhome-title">{room.name}</div>
          <div className="tiny sub"><Ico e={th.icon} /> {th.label}{room.locked && <> · <Ico e="🔒" /> locked</>}</div>
        </div>
        <button className="iconbtn" onClick={() => window.dispatchEvent(new CustomEvent('zeet:room-detail', { detail: room.id }))} aria-label="Room info"><Ico i={Info} /></button>
      </div>

      <div className="roomhome-voice">
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="small" style={{ fontWeight: 800 }}><Ico i={Headphones} /> Voice & video</div>
          <div className="tiny sub roomhome-who">
            {inVoice.length
              ? inVoice.map((o) => {
                  const f = friends.find((x) => x.profile.id === o.uid)
                  const self = o.uid === me?.id
                  return <span key={o.uid} className="chip">{self ? `${me?.avatar} you` : f ? `${f.profile.avatar} ${f.profile.display_name}` : 'someone'}</span>
                })
              : 'Nobody in voice rn. Hop in and be early.'}
          </div>
        </div>
        {inThisCall ? (
          <button className="btn primary" onClick={onBackToCall}><Ico i={Phone} /> Back to call</button>
        ) : (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" disabled={late} onClick={onVoice} aria-label="Join voice"><Ico i={Headphones} /> Voice</button>
            <button className="btn primary" disabled={late} onClick={onVideo} aria-label="Join video"><Ico i={Video} /> Video</button>
          </div>
        )}
      </div>

      {late && <div className="tiny" style={{ color: 'var(--danger)', padding: '0 14px 6px' }}><Ico e="⏰" /> The join deadline has passed, so voice and video are closed. Chat still works.</div>}
      <div className="panel-body roomhome-chat">
        {room.rules && (
          <div className="card small" style={{ marginBottom: 10, whiteSpace: 'pre-wrap' }}><Ico e="📋" /> <b>Rules:</b> {room.rules}</div>
        )}
        {!loading && msgs.length === 0 && <div className="empty">This is the start of <b>{room.name}</b>. Drop the first message, no call needed.</div>}
        {msgs.map((m, i) => {
          const prev = msgs[i - 1]
          const newDay = !prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString()
          const mine = m.from === me?.id
          return (
            <div key={m.id}>
              {newDay && <div className="tiny sub roomhome-day">{dayLabel(m.ts)}</div>}
              <div className={'msg' + (mine ? ' mine' : '')}>
                {!mine && <span style={{ fontSize: 22 }}>{m.avatar}</span>}
                {m.kind === 'game' && m.game ? (
                  <div className="bubble bubble-game"><GameCardView g={m.game} from={m.from} mine={mine} roomId={room.id} /></div>
                ) : (
                  <div className="bubble" style={!mine && bubbleBg({ bubble: m.bubble }) ? { background: bubbleBg({ bubble: m.bubble }), color: '#fff' } : undefined}>
                    {!mine && <div className="tiny" style={{ fontWeight: 800, opacity: 0.8 }}>{m.name}</div>}
                    {m.kind === 'image' && m.data?.startsWith('data:image/') && <img src={m.data} alt="" />}
                    {(m.kind === 'sticker' || m.kind === 'gif') && <MediaMsg kind={m.kind} data={m.data} />}
                    {m.text}
                    <div className="tiny" style={{ opacity: 0.55, marginTop: 2 }}>{new Date(m.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
                  </div>
                )}
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>

      {stickOpen && <MediaPicker onPick={(kind, data) => (void send(kind, '', data), setStickOpen(false))} />}
      <div className="composer composer-wrap roomhome-composer">
        <button className={'iconbtn' + (stickOpen ? ' on' : '')} onClick={() => setStickOpen((x) => !x)} aria-label="Stickers and GIFs"><Ico i={Sticker} /></button>
        <input className="in" placeholder={`Message ${room.name}`} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sendText()} enterKeyHint="send" />
        <button className="iconbtn" style={{ background: 'var(--grad)' }} onClick={sendText} aria-label="Send"><Ico i={Send} /></button>
      </div>
      {settings.get().joinMuted && !inThisCall && <div className="tiny sub" style={{ textAlign: 'center', paddingBottom: 6 }}>Voice joins with your mic muted (Settings)</div>}
    </motion.div>
  )
}

function dayLabel(ts: number) {
  const d = new Date(ts)
  const today = new Date()
  const y = new Date(Date.now() - 864e5)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
}
