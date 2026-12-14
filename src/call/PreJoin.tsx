import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { Room } from '../lib/supabase'
import { app } from '../lib/app'
import { settings } from '../lib/settings'
import { MODE_THEMES } from '../lib/theme'
import { getCam, getMic, levelMeter } from './media'
import { loadIce } from './ice'
import { useNow } from '../ui/kit'
import { Ico } from '../ui/icons'
import { Mic, MicOff, Video, VideoOff, X } from 'lucide-react'

export default function PreJoin({ room, onJoin, onCancel }: { room: Room; onJoin: (mic: boolean, cam: boolean) => void; onCancel: () => void }) {
  const s = settings.get()
  const [mic, setMic] = useState(!s.joinMuted)
  const [cam, setCam] = useState(!s.joinCamOff && room.mode !== 'gaming')
  const [lvl, setLvl] = useState(0)
  const [err, setErr] = useState('')
  const vid = useRef<HTMLVideoElement>(null)
  const online = app.use((x) => x.online)
  const friends = app.use((x) => x.friends)
  const now = useNow(1000)
  const inside = Object.values(online).filter((o) => o.room === room.id)
  const th = MODE_THEMES[room.mode]
  const deadline = room.join_deadline ? Date.parse(room.join_deadline) : null
  const late = deadline !== null && now > deadline && ((app.get().rooms.find((r) => r.id === room.id)?.role || 'member') === 'member')

  // get the relay passwords while people pick mic/camera, so the call can use the relay from the first second
  useEffect(() => void loadIce(), [])
  useEffect(() => {
    let v: MediaStreamTrack | null = null
    if (cam)
      getCam()
        .then((t) => {
          v = t
          if (vid.current) vid.current.srcObject = new MediaStream([t])
        })
        .catch(() => setErr('Camera blocked: allow it in your browser to be seen.'))
    return () => v?.stop()
  }, [cam])
  useEffect(() => {
    let a: MediaStreamTrack | null = null
    let t = 0
    let m: ReturnType<typeof levelMeter> | null = null
    getMic()
      .then((tr) => {
        a = tr
        m = levelMeter(new MediaStream([tr]))
        t = window.setInterval(() => setLvl(m!.read()), 100)
      })
      .catch(() => setErr('Microphone blocked: allow it in your browser to talk.'))
    return () => {
      clearInterval(t)
      m?.stop()
      a?.stop()
    }
  }, [])

  return (
    <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ zIndex: 40 }}>
      <motion.div className="sheet" initial={{ y: 60 }} animate={{ y: 0 }} style={{ maxWidth: 520 }}>
        <div className="row" style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 34 }}>{room.emoji}</div>
          <div className="grow">
            <h3 style={{ margin: 0, fontSize: '1.25em' }}>{room.name}</h3>
            <div className="small sub">
              <Ico e={th.icon} /> {th.label} {room.locked && <>· <Ico e="🔒" /> locked</>} · {inside.length ? `${inside.length} inside` : 'nobody here yet, be early'}
            </div>
          </div>
          <button className="iconbtn" onClick={onCancel} aria-label="Close">
            <Ico i={X} />
          </button>
        </div>
        <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', background: 'var(--card)', aspectRatio: '16/10', display: 'grid', placeItems: 'center' }}>
          {cam ? (
            <video ref={vid} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', transform: s.mirrorSelf ? 'scaleX(-1)' : undefined }} />
          ) : (
            <div style={{ fontSize: 64 }}>{app.get().me?.avatar}</div>
          )}
          <div style={{ position: 'absolute', left: 10, bottom: 10, right: 10, height: 6, borderRadius: 3, background: '#0006' }}>
            <div style={{ height: '100%', width: Math.min(100, lvl * 400) + '%', background: mic ? 'var(--ok)' : '#888', borderRadius: 3, transition: 'width .1s' }} />
          </div>
        </div>
        {err && <div className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>{err}</div>}
        {inside.length > 0 && (
          <div className="row wrap small" style={{ marginTop: 10 }}>
            {inside.map((o) => {
              const f = friends.find((x) => x.profile.id === o.uid)
              return (
                <span key={o.uid} className="chip">
                  {f ? `${f.profile.avatar} ${f.profile.display_name}` : <><Ico e="🙂" /> someone</>}
                </span>
              )
            })}
          </div>
        )}
        {room.rules && (
          <div className="card small" style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>
            <Ico e="📋" /> <b>Rules:</b> {room.rules}
          </div>
        )}
        {deadline && (
          <div className="small" style={{ marginTop: 8, color: late ? 'var(--danger)' : 'var(--warn)' }}>
            <Ico e="⏰" /> {late ? 'The join deadline has passed.' : `Doors close in ${fmt(deadline - now)}`}
          </div>
        )}
        <div className="row" style={{ justifyContent: 'center', margin: '16px 0 10px', gap: 14 }}>
          <button className={'cbtn' + (mic ? '' : ' off')} onClick={() => setMic(!mic)} aria-label="Toggle mic">
            <Ico i={mic ? Mic : MicOff} />
          </button>
          <button className={'cbtn' + (cam ? '' : ' off')} onClick={() => setCam(!cam)} aria-label="Toggle camera">
            <Ico i={cam ? Video : VideoOff} />
          </button>
        </div>
        <button className="btn primary block" disabled={late} onClick={() => onJoin(mic, cam)} style={{ fontSize: '1.1em', padding: 14 }}>
          {inside.length ? 'Pull up to the hangout' : 'Start the hangout'} →
        </button>
      </motion.div>
    </motion.div>
  )
}

export function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0')
}
