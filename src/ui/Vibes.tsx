// Vibes: status posts your gang can see, heart and reply to (tables: zt_vibes, zt_vibe_likes, zt_vibe_replies).
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Heart, MessageCircle, ImagePlus, Trash2, Send, X } from 'lucide-react'
import { sb, uploadImage, type Profile } from '../lib/supabase'
import { app, toast, sendToUserLive } from '../lib/app'
import { HERO_STYLES } from '../lib/theme'
import { Avatar, Name, compressImage, timeAgo, openProfile } from './kit'
import { Ico } from './icons'

type Vibe = { id: string; user_id: string; text: string; mood: string | null; bg: string | null; image_url: string | null; like_count: number; reply_count: number; created_at: string; zt_profiles: Profile }
type Reply = { id: string; vibe_id: string; user_id: string; text: string; created_at: string; zt_profiles: Profile }

const MOODS = ['😎', '🥳', '😴', '🤯', '😤', '🥲', '💀', '🔥', '💅', '🎮', '📚', '🏀', '🎧', '🍕', '💪', '🫠']
const BGS = HERO_STYLES.filter((h) => h.id !== 'mono').map((h) => h.id)
const bgOf = (id: string | null) => (id ? HERO_STYLES.find((h) => h.id === id)?.g : undefined)

export function Vibes() {
  const me = app.use((s) => s.me)!
  const [list, setList] = useState<Vibe[] | null>(null)
  const [liked, setLiked] = useState<Set<string>>(new Set())
  const load = async () => {
    const { data } = await sb.from('zt_vibes').select('*, zt_profiles!user_id(*)').order('created_at', { ascending: false }).limit(30)
    const vs = (data || []) as Vibe[]
    setList(vs)
    if (vs.length) {
      const { data: l } = await sb.from('zt_vibe_likes').select('vibe_id').eq('user_id', me.id).in('vibe_id', vs.map((v) => v.id))
      setLiked(new Set((l || []).map((x) => x.vibe_id as string)))
    }
  }
  useEffect(() => {
    load()
    const re = () => load()
    window.addEventListener('zeet:vibes', re)
    return () => window.removeEventListener('zeet:vibes', re)
  }, [])

  const like = async (v: Vibe) => {
    const on = !liked.has(v.id)
    setLiked((s) => {
      const n = new Set(s)
      if (on) n.add(v.id)
      else n.delete(v.id)
      return n
    })
    setList((l) => l && l.map((x) => (x.id === v.id ? { ...x, like_count: x.like_count + (on ? 1 : -1) } : x)))
    const { error } = on ? await sb.from('zt_vibe_likes').insert({ vibe_id: v.id, user_id: me.id }) : await sb.from('zt_vibe_likes').delete().eq('vibe_id', v.id).eq('user_id', me.id)
    if (error) return toast("We're cooked. Try again?", '⚠️')
    if (on && v.user_id !== me.id) sendToUserLive(v.user_id, 'vibe', { t: 'like', text: v.text.slice(0, 40) }).catch(() => {})
  }
  const remove = async (v: Vibe) => {
    if (!confirm('Delete this vibe?')) return
    await sb.from('zt_vibes').delete().eq('id', v.id)
    setList((l) => l && l.filter((x) => x.id !== v.id))
  }

  return (
    <section data-help="vibes">
      <h2><Ico e="✨" /> Vibes</h2>
      <Composer me={me} onPosted={load} />
      {list === null ? (
        <div className="card empty">Cooking…</div>
      ) : list.length === 0 ? (
        <div className="card empty">No vibes yet, no cap. Drop the first one.</div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <AnimatePresence initial={false}>
            {list.map((v, i) => (
              <motion.article key={v.id} className="card vibe" layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.04 } }} exit={{ opacity: 0, scale: 0.95 }}>
                <div className="row" style={{ gap: 10 }}>
                  <button className="plain" onClick={() => openProfile(v.user_id)} aria-label={'Open ' + v.zt_profiles.display_name}>
                    <Avatar emoji={v.zt_profiles.avatar} color={v.zt_profiles.color} size={40} url={v.zt_profiles.avatar_url} flair={v.zt_profiles.flair} />
                  </button>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b><Name p={v.zt_profiles} /></b>
                    <div className="tiny sub">{v.mood && <>feeling {v.mood} · </>}{timeAgo(v.created_at)}</div>
                  </div>
                  {v.user_id === me.id && (
                    <button className="iconbtn" onClick={() => remove(v)} aria-label="Delete vibe"><Ico i={Trash2} /></button>
                  )}
                </div>
                {v.text && (
                  <div className={'vibe-text' + (v.bg && !v.image_url ? ' on-bg' : '')} style={v.bg && !v.image_url ? { background: bgOf(v.bg) } : undefined}>
                    {v.text}
                  </div>
                )}
                {v.image_url && <img className="vibe-img" src={v.image_url} alt="" loading="lazy" />}
                <VibeActions v={v} liked={liked.has(v.id)} onLike={() => like(v)} me={me} />
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  )
}

function Composer({ me, onPosted }: { me: Profile; onPosted: () => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [mood, setMood] = useState<string | null>(null)
  const [bg, setBg] = useState<string | null>(null)
  const [img, setImg] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const reset = () => {
    setText('')
    setMood(null)
    setBg(null)
    if (img) URL.revokeObjectURL(img.url)
    setImg(null)
    setOpen(false)
  }
  const post = async () => {
    if (!text.trim() && !img) return
    setBusy(true)
    try {
      const image_url = img ? await uploadImage(me.id, 'vibe', img.blob) : null
      const { error } = await sb.from('zt_vibes').insert({ user_id: me.id, text: text.trim(), mood, bg: img ? null : bg, image_url })
      if (error) throw error
      toast('Vibe posted. Ate.', '✨')
      reset()
      onPosted()
    } catch (e) {
      toast((e as Error).message || "We're cooked. Try again?", '⚠️')
    }
    setBusy(false)
  }
  if (!open)
    return (
      <motion.button className="card tap row vibe-open" onClick={() => setOpen(true)} whileTap={{ scale: 0.98 }}>
        <Avatar emoji={me.avatar} color={me.color} size={36} url={me.avatar_url} />
        <span className="sub grow" style={{ textAlign: 'left' }}>What's the vibe, {me.display_name.split(' ')[0]}?</span>
        <Ico i={ImagePlus} />
      </motion.button>
    )
  return (
    <motion.div className="card col vibe-compose" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} style={{ gap: 10, marginBottom: 10 }}>
      <textarea
        className={'in vibe-input' + (bg && !img ? ' on-bg' : '')}
        style={bg && !img ? { background: bgOf(bg) } : undefined}
        rows={3}
        maxLength={500}
        autoFocus
        placeholder="What's the vibe?"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Your vibe"
      />
      {img && (
        <div style={{ position: 'relative' }}>
          <img className="vibe-img" src={img.url} alt="" />
          <button className="iconbtn" style={{ position: 'absolute', top: 6, right: 6, background: '#000a', color: '#fff' }} onClick={() => setImg(null)} aria-label="Remove picture"><X size={16} /></button>
        </div>
      )}
      <div className="row wrap" style={{ gap: 4 }} role="group" aria-label="Mood">
        {MOODS.map((m) => (
          <button key={m} className={'moodbtn' + (mood === m ? ' on' : '')} onClick={() => setMood(mood === m ? null : m)} aria-label={'Feeling ' + m}>{m}</button>
        ))}
      </div>
      {!img && (
        <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Background">
          <button className={'swatch' + (!bg ? ' on' : '')} style={{ background: 'var(--card)' }} onClick={() => setBg(null)} aria-label="No background" />
          {BGS.map((b) => (
            <button key={b} className={'swatch' + (bg === b ? ' on' : '')} style={{ background: bgOf(b) }} onClick={() => setBg(b)} aria-label={'Background ' + b} />
          ))}
        </div>
      )}
      <div className="row">
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f || !f.type.startsWith('image/')) return
            const blob = await compressImage(f, 1280, 0.85)
            setImg({ blob, url: URL.createObjectURL(blob) })
          }}
        />
        <button className="btn" onClick={() => file.current?.click()}><Ico i={ImagePlus} /> Photo</button>
        <span className="grow tiny sub" style={{ textAlign: 'right' }}>{text.length}/500</span>
        <button className="btn" onClick={reset}>Cancel</button>
        <button className="btn primary" disabled={busy || (!text.trim() && !img)} onClick={post}>{busy ? 'Posting…' : 'Post'}</button>
      </div>
    </motion.div>
  )
}

function VibeActions({ v, liked, onLike, me }: { v: Vibe; liked: boolean; onLike: () => void; me: Profile }) {
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState<Reply[] | null>(null)
  const [text, setText] = useState('')
  const [count, setCount] = useState(v.reply_count)
  const load = async () => {
    const { data } = await sb.from('zt_vibe_replies').select('*, zt_profiles!user_id(*)').eq('vibe_id', v.id).order('created_at').limit(100)
    setReplies((data || []) as Reply[])
  }
  const send = async () => {
    const t = text.trim()
    if (!t) return
    setText('')
    const { error } = await sb.from('zt_vibe_replies').insert({ vibe_id: v.id, user_id: me.id, text: t })
    if (error) return toast(/yapping/.test(error.message) ? error.message : "Couldn't reply rn", '⚠️')
    setCount((c) => c + 1)
    load()
    if (v.user_id !== me.id) sendToUserLive(v.user_id, 'vibe', { t: 'reply', text: t.slice(0, 60) }).catch(() => {})
  }
  const del = async (r: Reply) => {
    await sb.from('zt_vibe_replies').delete().eq('id', r.id)
    setCount((c) => c - 1)
    setReplies((l) => l && l.filter((x) => x.id !== r.id))
  }
  return (
    <>
      <div className="row vibe-acts">
        <motion.button className={'chip' + (liked ? ' liked' : '')} onClick={onLike} whileTap={{ scale: 1.3 }} aria-pressed={liked} aria-label={liked ? 'Unheart' : 'Heart'}>
          <motion.span key={String(liked)} initial={{ scale: liked ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 12 }} style={{ display: 'inline-flex' }}>
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          </motion.span>
          {v.like_count > 0 && <span>{v.like_count}</span>}
        </motion.button>
        <button
          className="chip"
          onClick={() => {
            setOpen((o) => !o)
            if (!replies) load()
          }}
          aria-expanded={open}
        >
          <MessageCircle size={16} /> {count > 0 ? count : ''} {count === 1 ? 'reply' : 'replies'}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div className="vibe-replies" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            {replies === null ? (
              <div className="tiny sub">Cooking…</div>
            ) : (
              replies.map((r) => (
                <div key={r.id} className="row vibe-reply">
                  <Avatar emoji={r.zt_profiles.avatar} color={r.zt_profiles.color} size={28} url={r.zt_profiles.avatar_url} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <span className="small"><b>{r.zt_profiles.display_name}</b> {r.text}</span>
                    <div className="tiny sub">{timeAgo(r.created_at)}</div>
                  </div>
                  {(r.user_id === me.id || v.user_id === me.id) && (
                    <button className="iconbtn sm" onClick={() => del(r)} aria-label="Delete reply"><Trash2 size={14} /></button>
                  )}
                </div>
              ))
            )}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                send()
              }}
            >
              <input className="in grow" placeholder="Reply…" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply" />
              <button className="btn primary" disabled={!text.trim()} aria-label="Send reply"><Send size={16} /></button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
