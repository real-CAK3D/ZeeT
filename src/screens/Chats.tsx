import { BackupNudge } from '../ui/Backup'
import { LinkText } from '../ui/Embed'
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { app, sendDM, clearThread, sendToUserLive, toast, copyText, reactTo, votePoll, markRead, sendTyping } from '../lib/app'
import { sb, type Profile } from '../lib/supabase'
import { db, threadMsgs, saveMsg, type LocalMsg } from '../lib/db'
import { runSlash, textCommand, cardMsg, type GameCard } from '../lib/commands'
import { SlashMenu, GameCardView } from '../ui/Slash'
import { settings } from '../lib/settings'
import { Avatar, Sheet, timeAgo, useNow, Name, PollView } from '../ui/kit'
import { NowPlayingLine } from '../ui/NowPlaying'
import { Ico } from '../ui/icons'
import { callFriend } from '../lib/calls'
import { Phone, Video } from 'lucide-react'
import { MediaPicker, MediaMsg, isZeetSticker } from '../ui/Media'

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
const REACTS = ['❤️', '😂', '😮', '😢', '🔥', '👍', '💀', '🙏']

/** stickers keep transparency: small PNG/GIF/WebP go up as-is, bigger ones are shrunk to a 320px PNG */
async function stickerBlob(file: File): Promise<Blob> {
  if (file.size < 400_000 && /png|gif|webp/.test(file.type)) return file
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 320 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'))
}
/** pictures in chats must be inline or from ZeeT's own storage: a link elsewhere would reveal your IP to whoever runs that site */
const MEDIA_PREFIX = sb.storage.from('zeet-media').getPublicUrl('x').data.publicUrl.slice(0, -1)
const safeMedia = (u?: string) => typeof u === 'string' && (u.startsWith('data:image/') || u.startsWith(MEDIA_PREFIX))
const safeAudio = (u?: string) => typeof u === 'string' && (u.startsWith('data:audio/') || u.startsWith(MEDIA_PREFIX))
async function myStickers(): Promise<string[]> {
  const { data } = await sb.from('zt_stickers').select('url').order('created_at', { ascending: false })
  return (data || []).map((r: any) => r.url)
}
async function saveSticker(url: string) {
  if (!url.startsWith(MEDIA_PREFIX)) throw new Error("That sticker can't be saved")
  const { error } = await sb.from('zt_stickers').insert({ owner_id: app.get().userId, url })
  if (error && !/duplicate/.test(error.message)) throw error
}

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

  const [others, setOthers] = useState<Profile[]>([])
  useEffect(() => {
    // DM threads with people from my rooms who aren't in my gang
    const load = async () => {
      const threads = (await db.msgs.orderBy('thread').uniqueKeys()) as string[]
      const ids = threads.filter((t) => t.startsWith('dm:')).map((t) => t.slice(3)).filter((id) => !friends.some((f) => f.profile.id === id))
      if (!ids.length) return setOthers([])
      const { data } = await sb.from('zt_profiles').select('*').in('id', ids.slice(0, 50))
      setOthers((data || []) as Profile[])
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
      <div className="tiny sub"><Ico e="🔐" /> Messages live on your devices. A safety copy is kept for 90 days (see Privacy).</div>
      <BackupNudge hasChats={Object.keys(last).length > 0} />
      {sorted.length === 0 && (
        <div className="card empty">
          <div className="big"><Ico e="💬" size={40} /></div>
          Add your gang to start yapping.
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
                {m ? (
                  <>
                    {m.mine ? 'You: ' : ''}
                    {m.kind === 'image' ? <><Ico e="📷" /> Photo</> : m.kind === 'voice' ? <><Ico e="🎤" /> Voice note</> : m.kind === 'sticker' ? <><Ico e="🖼️" /> Sticker</> : m.kind === 'gif' ? <><Ico e="🖼️" /> GIF</> : m.kind === 'poll' ? <><Ico e="📊" /> {m.poll?.q || 'Poll'}</> : m.kind === 'game' ? <><Ico e="🎮" /> {m.game?.title || 'Game'}</> : m.text}
                  </>
                ) : <NowPlayingLine p={f.profile} compact />}
              </div>
            </div>
            {unread > 0 && <span className="badge" style={{ position: 'static' }}>{unread}</span>}
          </motion.button>
        )
      })}
      {others.length > 0 && (
        <>
          <h3 style={{ margin: '8px 0 0' }}><Ico e="🚪" /> From your rooms</h3>
          {others.map((p) => (
            <motion.button key={p.id} className="card tap row" style={{ textAlign: 'left', padding: 12 }} onClick={() => app.set((st) => ({ openDM: p.id, unread: { ...st.unread, [p.id]: 0 } }))}>
              <Avatar emoji={p.avatar} color={p.color} size={40} url={p.avatar_url} flair={p.flair} />
              <div className="grow"><b><Name p={p} /></b><div className="tiny sub">Not in your gang</div></div>
              {(s.unread[p.id] || 0) > 0 && <span className="badge" style={{ position: 'static' }}>{s.unread[p.id]}</span>}
            </motion.button>
          ))}
        </>
      )}
    </div>
  )
}

function Thread({ friendId }: { friendId: string }) {
  const s = app.use()
  const friend = s.friends.find((x) => x.profile.id === friendId && x.status === 'accepted')?.profile
  // not in my gang: someone from a room I'm in (the server checks they allow it)
  const [peer, setPeer] = useState<Profile | null | undefined>(undefined)
  useEffect(() => {
    if (friend) return
    sb.from('zt_profiles').select('*').eq('id', friendId).maybeSingle().then(({ data }) => setPeer((data as Profile) || null))
  }, [friendId, !!friend])
  const f = friend || peer || undefined
  const [msgs, setMsgs] = useState<LocalMsg[]>([])
  const [text, setText] = useState('')
  const [ttl, setTtl] = useState(settings.get().disappearingDefault)
  const [opts, setOpts] = useState(false)
  const [reactFor, setReactFor] = useState<LocalMsg | null>(null)
  const [pollOpen, setPollOpen] = useState(false)
  const [pollQ, setPollQ] = useState('')
  const [pollOpts, setPollOpts] = useState(['', ''])
  const [stickOpen, setStickOpen] = useState(false)
  const [stickers, setStickers] = useState<string[]>([])
  const stickIn = useRef<HTMLInputElement>(null)
  const press = useRef<number>(0)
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
  useEffect(() => {
    const theirs = msgs.filter((m) => !m.mine)
    if (theirs.length && !document.hidden) markRead(friendId, theirs[theirs.length - 1].ts)
  }, [msgs, friendId])
  useEffect(() => {
    if (stickOpen) myStickers().then(setStickers)
  }, [stickOpen])

  if (!f)
    return (
      <div className="col">
        <div className="row">
          <button className="iconbtn" onClick={() => app.set({ openDM: null })} aria-label="Back">
            ←
          </button>
          <b>Chat unavailable</b>
        </div>
        <div className="card empty">{peer === undefined ? 'Cooking…' : "You can't message this person. They're not in your gang or any of your rooms."}</div>
      </div>
    )
  const send = async (t = text) => {
    if (!t.trim()) return
    setText('')
    const raw = t.trim()
    if (raw.startsWith('/')) {
      const asText = textCommand(raw)
      if (asText) return sendDM(friendId, { text: asText, kind: 'text', ttl: ttl || undefined })
      const done = await runSlash(raw, {
        where: 'dm',
        friendId,
        people: f ? [{ id: f.id, name: f.display_name, handle: f.handle }] : [],
        post: (card: GameCard) => sendDM(friendId, { text: card.title + ': ' + card.text, kind: 'game', game: card, ttl: ttl || undefined }),
        recent: () => msgs.filter((m) => m.kind === 'game' && m.game && !m.game.only).map((m) => m.game!),
        local: (card: GameCard) => {
          saveMsg(cardMsg(card, 'dm:' + friendId)).then(() => window.dispatchEvent(new CustomEvent('zeet:msgs')))
        },
        poll: (q, options) => sendDM(friendId, { text: '', kind: 'poll', poll: { q, options, votes: {} }, ttl: ttl || undefined }),
        send: (kind, data) => sendDM(friendId, { text: '', kind, data, ttl: ttl || undefined })
      }).catch((e) => {
        toast('Command failed: ' + (e as Error).message, '⚠️')
        return true
      })
      if (done) return
    }
    await sendDM(friendId, { text: raw, kind: 'text', ttl: ttl || undefined })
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

  const sendPoll = async () => {
    const options = pollOpts.map((o) => o.trim()).filter(Boolean)
    if (!pollQ.trim() || options.length < 2) return toast('Add a question and at least 2 options', '📊')
    await sendDM(friendId, { text: '', kind: 'poll', poll: { q: pollQ.trim().slice(0, 140), options: options.slice(0, 6).map((o) => o.slice(0, 60)), votes: {} }, ttl: ttl || undefined })
    setPollOpen(false)
    setPollQ('')
    setPollOpts(['', ''])
  }
  const addSticker = async (file: File) => {
    try {
      const blob = await stickerBlob(file)
      if (blob.size > 1_000_000) return toast('That picture is too big for a sticker', '⚠️')
      const ext = blob.type.includes('gif') ? 'gif' : blob.type.includes('webp') ? 'webp' : 'png'
      const path = `${s.userId}/sticker-${Date.now()}.${ext}`
      const { error } = await sb.storage.from('zeet-media').upload(path, blob, { contentType: blob.type || 'image/png' })
      if (error) throw error
      try {
        await saveSticker(sb.storage.from('zeet-media').getPublicUrl(path).data.publicUrl)
      } catch (e) {
        // not saved (e.g. the 60-sticker limit): don't leave the file behind
        await sb.storage.from('zeet-media').remove([path])
        throw e
      }
      setStickers(await myStickers())
      toast('Sticker added. Bet.', '🖼️')
    } catch (e: any) {
      toast(e.message || 'Could not add that sticker', '⚠️')
    }
  }
  const holdStart = (m: LocalMsg) => {
    clearTimeout(press.current)
    press.current = window.setTimeout(() => setReactFor(m), 450)
  }
  const holdEnd = () => clearTimeout(press.current)
  const typing = (s.typing[friendId] || 0) > Date.now()
  const lastMine = [...msgs].reverse().find((m) => m.mine)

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
        {friend && (
          <>
            <button className="iconbtn" title="Voice call" aria-label="Voice call" onClick={() => callFriend(f, false)}>
              <Ico i={Phone} />
            </button>
            <button className="iconbtn" title="Video call" aria-label="Video call" onClick={() => callFriend(f, true)}>
              <Ico i={Video} />
            </button>
          </>
        )}
        <button className="iconbtn" title="Nudge" onClick={() => sendToUserLive(f.id, 'nudge', {}).then(() => toast('Nudged!', '👉'))}>
          <Ico e="👉" />
        </button>
        <button className="iconbtn" onClick={() => setOpts(true)} aria-label="Chat options">
          ⋯
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0' }}>
        {msgs.length === 0 && <div className="empty">Start yapping with {f.display_name} <Ico e="👋" /></div>}
        <AnimatePresence initial={false}>
          {msgs.map((m) => (
            <motion.div key={m.id} className={'msg' + (m.mine ? ' mine' : '') + (m.kind === 'system' ? ' sys' : '')} initial={{ opacity: 0, y: 10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
              <div
                className={'bubble' + (m.kind === 'poll' ? ' bubble-poll' : '') + (m.kind === 'game' ? ' bubble-game' : '')}
                data-msg={m.kind}
                onPointerDown={() => holdStart(m)}
                onPointerUp={holdEnd}
                onPointerLeave={holdEnd}
                onPointerCancel={holdEnd}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setReactFor(m)
                }}
                onDoubleClick={() => reactTo(friendId, m.id, m.reactions?.[s.userId] === '❤️' ? null : '❤️')}
                style={(m.kind === 'text' && /^\p{Extended_Pictographic}{1,3}$/u.test(m.text)) || m.kind === 'sticker' || m.kind === 'gif' ? { fontSize: 42, background: 'none', border: 0, padding: 0 } : undefined}
              >
                {(m.need || m.lost) && <div className="small msg-wait">{m.need ? (m.kind === 'voice' ? 'Voice note loading from your backup…' : 'Photo loading from your backup…') : m.kind === 'voice' ? "This voice note wasn't in your backup" : "This photo wasn't in your backup"}</div>}
                {m.kind === 'image' && safeMedia(m.data) && <img src={m.data} alt="" />}
                {(m.kind === 'gif' || (m.kind === 'sticker' && isZeetSticker(m.data))) && <MediaMsg kind={m.kind} data={m.data} />}
                {m.kind === 'sticker' && safeMedia(m.data) && (
                  <img
                    className="sticker-img"
                    src={m.data}
                    alt="sticker"
                    onClick={() => !m.mine && saveSticker(m.data!).then(() => toast('Saved to your stickers', '🖼️'), (e) => toast(e.message, '⚠️'))}
                  />
                )}
                {m.kind === 'poll' && m.poll && Array.isArray(m.poll.options) && (
                  <PollView
                    q={m.poll.q}
                    options={m.poll.options}
                    counts={m.poll.options.map((_, i) => Object.values(m.poll!.votes || {}).filter((v) => v === i).length)}
                    myChoice={m.poll.votes?.[s.userId] ?? null}
                    closed={false}
                    reveal={!!m.mine}
                    onVote={(i) => votePoll(friendId, m.id, i)}
                  />
                )}
                {m.kind === 'voice' && safeAudio(m.data) && <audio controls src={m.data} style={{ maxWidth: 220 }} />}
                {m.kind === 'game' && m.game ? <GameCardView g={m.game} from={m.from} mine={m.mine} /> : typeof m.text === 'string' ? (m.kind === 'text' ? <LinkText text={m.text} /> : m.text) : ''}
                <div className="tiny msg-time" style={{ opacity: 0.65, marginTop: 2 }}>
                  {new Date(m.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  {m.expiresAt && <> · <Ico e="💨" /> {Math.max(0, Math.round((m.expiresAt - Date.now()) / 1000))}s</>}
                  {m === lastMine && m.readAt && ' · Seen'}
                </div>
                {m.reactions && Object.keys(m.reactions).length > 0 && (
                  <div className="reacts">
                    {Object.entries(
                      Object.values(m.reactions).reduce((a, e) => ({ ...a, [e]: (a[e] || 0) + 1 }), {} as Record<string, number>)
                    ).map(([e, n]) => (
                      <span key={e} className={'react' + (m.reactions![s.userId] === e ? ' mine' : '')}>
                        {e}
                        {n > 1 && <small>{n}</small>}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        {typing && (
          <div className="typing-line tiny sub">
            <span className="typing-dots"><i /><i /><i /></span> {f.display_name} is typing…
          </div>
        )}
        <div ref={bottom} />
      </div>
      {stickOpen && (
        <MediaPicker
          onPick={(kind, data) => sendDM(friendId, { text: '', kind, data, ttl: ttl || undefined })}
          mine={
        <div className="sticker-tray">
          <button className="sticker-add" onClick={() => stickIn.current?.click()} aria-label="Add a sticker">
            ＋
          </button>
          {stickers.map((u) => (
            <button
              key={u}
              className="sticker-pick"
              onClick={() => sendDM(friendId, { text: '', kind: 'sticker', data: u, ttl: ttl || undefined })}
              onContextMenu={async (e) => {
                e.preventDefault()
                if (!confirm('Remove this sticker from your library?')) return
                await sb.from('zt_stickers').delete().eq('url', u)
                setStickers(await myStickers())
              }}
            >
              <img src={u} alt="sticker" />
            </button>
          ))}
          {stickers.length === 0 && <span className="tiny sub">Tap ＋ to make a sticker from a picture. Tap a sticker from the gang to save it.</span>}
          <input
            ref={stickIn}
            type="file"
            accept="image/png,image/gif,image/webp,image/jpeg"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) addSticker(file)
            }}
          />
        </div>
          }
        />
      )}
      <div className="tabs" style={{ padding: '6px 0' }}>
        {STICKERS.map((e) => (
          <button key={e} className="chip" style={{ fontSize: 18 }} onClick={() => send(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className="composer composer-wrap" style={{ padding: '8px 0 0' }}>
        <SlashMenu text={text} onPick={setText} />
        <button className="iconbtn" onClick={() => fileIn.current?.click()} aria-label="Send photo">
          <Ico e="📷" />
        </button>
        <button className={'iconbtn' + (stickOpen ? ' on' : '')} onClick={() => setStickOpen((x) => !x)} aria-label="Stickers">
          <Ico e="🖼️" />
        </button>
        <button className="iconbtn" onClick={() => setPollOpen(true)} aria-label="Make a poll">
          <Ico e="📊" />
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
        <input className="in" placeholder={ttl ? `Disappears after ${TTLS.find((t) => t[0] === ttl)?.[1]}` : 'Message (type /)'} value={text} onChange={(e) => { setText(e.target.value); if (e.target.value) sendTyping(friendId) }} onKeyDown={(e) => e.key === 'Enter' && send()} />
        {text.trim() ? (
          <button className="iconbtn" style={{ background: 'var(--grad)' }} onClick={() => send()} aria-label="Send">
            ➤
          </button>
        ) : rec ? (
          <button className="btn danger sm" onClick={() => { rec.stop(); setRec(null) }}>
            <Ico e="⏹" /> {recSecs}s
          </button>
        ) : (
          <button className="iconbtn" onClick={startRec} aria-label="Voice note">
            <Ico e="🎤" />
          </button>
        )}
      </div>
      <Sheet open={!!reactFor} onClose={() => setReactFor(null)} title="React">
        <div className="row wrap" style={{ justifyContent: 'center' }}>
          {REACTS.map((e) => (
            <button
              key={e}
              className={'chip' + (reactFor?.reactions?.[s.userId] === e ? ' on' : '')}
              style={{ fontSize: 26 }}
              onClick={() => {
                if (reactFor) reactTo(friendId, reactFor.id, reactFor.reactions?.[s.userId] === e ? null : e)
                setReactFor(null)
              }}
            >
              {e}
            </button>
          ))}
        </div>
        {reactFor?.text && (
          <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => { copyText(reactFor.text); setReactFor(null) }}>
            <Ico e="📋" /> Copy text
          </button>
        )}
      </Sheet>
      <Sheet open={pollOpen} onClose={() => setPollOpen(false)} title="📊 New poll">
        <div className="col">
          <input className="in" placeholder="Ask something…" value={pollQ} maxLength={140} onChange={(e) => setPollQ(e.target.value)} />
          {pollOpts.map((o, i) => (
            <input key={i} className="in" placeholder={'Option ' + (i + 1)} value={o} maxLength={60} onChange={(e) => setPollOpts(pollOpts.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
          {pollOpts.length < 6 && (
            <button className="btn ghost sm" onClick={() => setPollOpts([...pollOpts, ''])}>
              ＋ Add option
            </button>
          )}
          <button className="btn" onClick={sendPoll}>
            Send poll
          </button>
        </div>
      </Sheet>
      <Sheet open={opts} onClose={() => setOpts(false)} title="Chat options">
        <div className="col">
          <b><Ico e="💨" /> Disappearing messages</b>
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
            <Ico e="🗑️" /> Delete chat on this device
          </button>
        </div>
      </Sheet>
    </div>
  )
}
