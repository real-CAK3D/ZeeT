// Vibes: status posts with up to 4 photos. Public ones show to everyone on ZeeT (the Feed), Gang ones only to your gang.
// Heart (or double-tap a photo), reply, report. Tables: zt_vibes, zt_vibe_likes, zt_vibe_replies; zt_flag_vibe / zt_vibe_mod.
import { LinkText } from './Embed'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Heart, MessageCircle, ImagePlus, Trash2, Send, X, Globe, Users, MoreHorizontal, Flag, Ban, EyeOff, Eye, RefreshCw } from 'lucide-react'
import { sb, uploadImage, type Profile } from '../lib/supabase'
import { app, toast, sendToUserLive, report, blockUser } from '../lib/app'
import { can } from '../lib/roles'
import { HERO_STYLES } from '../lib/theme'
import { Avatar, Name, compressImage, timeAgo, openProfile } from './kit'
import { Ico } from './icons'
import { liveNow } from './NowPlaying'
import { PLATFORM_ICON } from '../lib/nowplaying'

type Vibe = { id: string; user_id: string; text: string; mood: string | null; bg: string | null; image_url: string | null; images: string[] | null; live: Live | null; audience: 'gang' | 'public'; hidden: boolean; like_count: number; reply_count: number; created_at: string; zt_profiles: Profile }
type Reply = { id: string; vibe_id: string; user_id: string; text: string; created_at: string; zt_profiles: Profile }
type Live = ReturnType<typeof liveNow>
export type VibeScope = 'everyone' | 'gang' | 'mine'

const MOODS = ['😎', '🥳', '😴', '🤯', '😤', '🥲', '💀', '🔥', '💅', '🎮', '📚', '🏀', '🎧', '🍕', '💪', '🫠']
const BGS = HERO_STYLES.filter((h) => h.id !== 'mono').map((h) => h.id)
const bgOf = (id: string | null) => (id ? HERO_STYLES.find((h) => h.id === id)?.g : undefined)
const PAGE = 15
const MAX_PICS = 4
const picsOf = (v: Vibe) => (v.images?.length ? v.images : v.image_url ? [v.image_url] : [])

export function Vibes({ scope = 'gang', limit = PAGE, title = true, audience = 'gang', more }: { scope?: VibeScope; limit?: number; title?: boolean; audience?: 'gang' | 'public'; more?: () => void }) {
  const me = app.use((s) => s.me)!
  const friends = app.use((s) => s.friends)
  const blocked = app.use((s) => s.blocked)
  const [list, setList] = useState<Vibe[] | null>(null)
  const [liked, setLiked] = useState<Set<string>>(new Set())
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const gang = friends.filter((f) => f.status === 'accepted').map((f) => f.profile.id)

  const query = (before?: string) => {
    let q = sb.from('zt_vibes').select('*, zt_profiles!user_id(*)').order('created_at', { ascending: false }).limit(limit)
    if (scope === 'everyone') q = q.eq('audience', 'public').eq('hidden', false)
    else if (scope === 'mine') q = q.eq('user_id', me.id)
    else q = q.in('user_id', [me.id, ...gang])
    if (before) q = q.lt('created_at', before)
    return q
  }
  const likes = async (vs: Vibe[]) => {
    if (!vs.length) return
    const { data: l } = await sb.from('zt_vibe_likes').select('vibe_id').eq('user_id', me.id).in('vibe_id', vs.map((v) => v.id))
    setLiked((s) => new Set([...s, ...(l || []).map((x) => x.vibe_id as string)]))
  }
  const load = async () => {
    const { data } = await query()
    const vs = (data || []) as Vibe[]
    setList(vs)
    setDone(vs.length < limit)
    likes(vs)
  }
  const loadMore = async () => {
    if (!list?.length || busy) return
    setBusy(true)
    const { data } = await query(list[list.length - 1].created_at)
    const vs = (data || []) as Vibe[]
    setList((l) => [...(l || []), ...vs.filter((v) => !l?.some((x) => x.id === v.id))])
    setDone(vs.length < limit)
    likes(vs)
    setBusy(false)
  }
  useEffect(() => {
    setList(null)
    load()
    const re = () => load()
    window.addEventListener('zeet:vibes', re)
    return () => window.removeEventListener('zeet:vibes', re)
  }, [scope, gang.length])

  const like = async (v: Vibe, only?: 'on') => {
    const on = !liked.has(v.id)
    if (only && !on) return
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
  const drop = (v: Vibe) => setList((l) => l && l.filter((x) => x.id !== v.id))
  const shown = (list || []).filter((v) => !blocked.includes(v.user_id))

  return (
    <section data-help="vibes" className="vibes">
      {title && <h2><Ico e="✨" /> Vibes</h2>}
      {scope !== 'mine' && <Composer me={me} audience={audience} onPosted={load} />}
      {list === null ? (
        <div className="card empty">Cooking…</div>
      ) : shown.length === 0 ? (
        <div className="card empty">{scope === 'everyone' ? 'Nobody posted in public yet. Be the first, no cap.' : 'No vibes yet, no cap. Drop the first one.'}</div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <AnimatePresence initial={false}>
            {shown.map((v, i) => (
              <VibeCard key={v.id} v={v} i={i} me={me} liked={liked.has(v.id)} onLike={(o) => like(v, o)} onGone={() => drop(v)} onChange={(nv) => setList((l) => l && l.map((x) => (x.id === nv.id ? nv : x)))} />
            ))}
          </AnimatePresence>
          {more ? (
            <button className="btn" onClick={more}><Ico i={Globe} /> See the whole Feed</button>
          ) : (
            !done && <button className="btn" disabled={busy} onClick={loadMore}><Ico i={RefreshCw} /> {busy ? 'Cooking…' : 'Load more'}</button>
          )}
        </div>
      )}
    </section>
  )
}

function VibeCard({ v, i, me, liked, onLike, onGone, onChange }: { v: Vibe; i: number; me: Profile; liked: boolean; onLike: (only?: 'on') => void; onGone: () => void; onChange: (v: Vibe) => void }) {
  const [menu, setMenu] = useState(false)
  const pics = picsOf(v)
  const mod = can(me.roles, 'moderate_users')
  const mine = v.user_id === me.id
  const remove = async () => {
    if (!confirm('Delete this vibe?')) return
    await sb.from('zt_vibes').delete().eq('id', v.id)
    onGone()
  }
  const flag = async () => {
    setMenu(false)
    const why = prompt("What's wrong with this vibe? (staff will look at it)")
    if (why === null) return
    const { error } = await sb.rpc('zt_flag_vibe', { p_vibe: v.id })
    if (error) return toast(error.message, '⚠️')
    await report(v.user_id, `Vibe ${v.id}: ${why || 'no reason given'}\n"${v.text.slice(0, 200)}"${pics.length ? `\nPhotos: ${pics.join(' ')}` : ''}`)
    onGone()
  }
  const block = async () => {
    setMenu(false)
    if (!confirm(`Block ${v.zt_profiles.display_name}? You won't see each other's vibes.`)) return
    await blockUser(v.user_id)
    onGone()
  }
  const hide = async (h: boolean) => {
    setMenu(false)
    const { error } = await sb.rpc('zt_vibe_mod', { p_vibe: v.id, p_hide: h })
    if (error) return toast(error.message, '⚠️')
    toast(h ? 'Vibe hidden' : 'Vibe is back', '🛡️')
    onChange({ ...v, hidden: h })
  }
  return (
    <motion.article className={'card vibe' + (v.hidden ? ' hidden-vibe' : '')} layout initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.04 } }} exit={{ opacity: 0, scale: 0.95 }}>
      <div className="row" style={{ gap: 10 }}>
        <button className="plain" onClick={() => openProfile(v.user_id)} aria-label={'Open ' + v.zt_profiles.display_name}>
          <Avatar emoji={v.zt_profiles.avatar} color={v.zt_profiles.color} size={40} url={v.zt_profiles.avatar_url} flair={v.zt_profiles.flair} />
        </button>
        <div className="grow" style={{ minWidth: 0 }}>
          <b><Name p={v.zt_profiles} /></b>
          <div className="tiny sub row" style={{ gap: 4 }}>
            <Ico i={v.audience === 'public' ? Globe : Users} size={12} aria-label={v.audience === 'public' ? 'Public' : 'Gang only'} />
            {v.mood && <>feeling {v.mood} · </>}{timeAgo(v.created_at)}
            {v.hidden && <span className="chip small bad">Hidden</span>}
          </div>
        </div>
        <div style={{ position: 'relative' }}>
          <button className="iconbtn" onClick={() => setMenu((m) => !m)} aria-label="Vibe options" aria-expanded={menu}><Ico i={MoreHorizontal} /></button>
          <AnimatePresence>
            {menu && (
              <motion.div className="vibe-menu card" initial={{ opacity: 0, scale: 0.9, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} role="menu">
                {mine && <button role="menuitem" onClick={() => (setMenu(false), remove())}><Ico i={Trash2} /> Delete</button>}
                {!mine && <button role="menuitem" onClick={flag}><Ico i={Flag} /> Report</button>}
                {!mine && <button role="menuitem" onClick={block}><Ico i={Ban} /> Block {v.zt_profiles.display_name.split(' ')[0]}</button>}
                {mod && !mine && <button role="menuitem" onClick={() => hide(!v.hidden)}><Ico i={v.hidden ? Eye : EyeOff} /> {v.hidden ? 'Unhide (staff)' : 'Hide (staff)'}</button>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      {v.text && (
        <div className={'vibe-text' + (v.bg && !pics.length ? ' on-bg' : '')} style={v.bg && !pics.length ? { background: bgOf(v.bg) } : undefined}>
          <LinkText text={v.text} />
        </div>
      )}
      {pics.length > 0 && <Photos pics={pics} onDouble={() => onLike('on')} />}
      {v.live && <LiveRow live={v.live} />}
      <VibeActions v={v} liked={liked} onLike={() => onLike()} me={me} />
    </motion.article>
  )
}

/** "live on Twitch", "playing X", "listening to Y", saved with the vibe */
function LiveRow({ live }: { live: Live }) {
  return (
    <div className="vibe-live">
      {live.stream && (
        <a className="chip" href={live.stream.url} target="_blank" rel="noreferrer" onClick={(e) => !live.stream?.url && e.preventDefault()}>
          <span className="live-dot" aria-hidden /> <b>LIVE</b> {live.stream.title} <span className="sub">· {live.stream.platform}</span>
        </a>
      )}
      {live.game && <span className="chip"><Ico e={PLATFORM_ICON[live.game.platform] || '🎮'} /> Playing <b>{live.game.title}</b></span>}
      {live.music && (
        <a className="chip" href={live.music.url} target="_blank" rel="noreferrer" onClick={(e) => !live.music?.url && e.preventDefault()}>
          {live.music.art ? <img src={live.music.art} alt="" /> : <Ico e="🎵" />} <b>{live.music.track}</b>{live.music.artist && <span className="sub"> · {live.music.artist}</span>}
        </a>
      )}
    </div>
  )
}

/** swipe through up to 4 photos; double-tap to heart */
function Photos({ pics, onDouble }: { pics: string[]; onDouble: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [pop, setPop] = useState(0)
  const last = useRef(0)
  const tap = () => {
    const now = Date.now()
    if (now - last.current < 320) {
      onDouble()
      setPop((n) => n + 1)
      last.current = 0
    } else last.current = now
  }
  const goTo = (n: number) => ref.current?.scrollTo({ left: n * ref.current.clientWidth, behavior: 'smooth' })
  return (
    <div className="vibe-pics">
      <div ref={ref} className="vibe-pics-track" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))} onClick={tap}>
        {pics.map((u, i) => <img key={u} className="vibe-img" src={u} alt={`Photo ${i + 1} of ${pics.length}`} loading="lazy" draggable={false} />)}
      </div>
      <AnimatePresence>
        {pop > 0 && (
          <motion.div key={pop} className="vibe-pop" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: [0.3, 1.25, 1], opacity: [0, 1, 1] }} exit={{ opacity: 0, scale: 1.4 }} transition={{ duration: 0.45 }} onAnimationComplete={() => setTimeout(() => setPop(0), 250)}>
            <Heart size={86} fill="currentColor" />
          </motion.div>
        )}
      </AnimatePresence>
      {pics.length > 1 && (
        <>
          <span className="vibe-pics-count">{at + 1}/{pics.length}</span>
          <div className="vibe-dots" role="tablist" aria-label="Photos">
            {pics.map((_, i) => <button key={i} role="tab" aria-selected={i === at} aria-label={'Photo ' + (i + 1)} className={i === at ? 'on' : ''} onClick={() => goTo(i)} />)}
          </div>
        </>
      )}
    </div>
  )
}

function Composer({ me, onPosted, audience: start }: { me: Profile; onPosted: () => void; audience: 'gang' | 'public' }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [mood, setMood] = useState<string | null>(null)
  const [bg, setBg] = useState<string | null>(null)
  const [imgs, setImgs] = useState<{ blob: Blob; url: string }[]>([])
  const [audience, setAudience] = useState(start)
  const now = liveNow(me)
  const [attach, setAttach] = useState<{ music: boolean; game: boolean; stream: boolean }>({ music: false, game: false, stream: false })
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const reset = () => {
    setText('')
    setMood(null)
    setBg(null)
    imgs.forEach((i) => URL.revokeObjectURL(i.url))
    setImgs([])
    setAudience(start)
    setAttach({ music: false, game: false, stream: false })
    setOpen(false)
  }
  const post = async () => {
    setBusy(true)
    try {
      const images = imgs.length ? await Promise.all(imgs.map((i) => uploadImage(me.id, 'vibe', i.blob))) : null
      const live = { music: attach.music ? now.music : null, game: attach.game ? now.game : null, stream: attach.stream ? now.stream : null }
      const hasLive = !!(live.music || live.game || live.stream)
      if (!text.trim() && !images && !hasLive) throw new Error('Add some words, a photo or a live status')
      const { error } = await sb.from('zt_vibes').insert({ user_id: me.id, text: text.trim(), mood, bg: images ? null : bg, images, image_url: images?.[0] ?? null, audience, live: hasLive ? live : null })
      if (error) throw error
      toast(audience === 'public' ? 'Posted to the Feed. Ate.' : 'Vibe posted for the gang. Ate.', '✨')
      reset()
      onPosted()
      window.dispatchEvent(new Event('zeet:vibes'))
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
      <div className="seg vibe-aud" role="radiogroup" aria-label="Who can see this">
        <button role="radio" aria-checked={audience === 'public'} className={audience === 'public' ? 'on' : ''} onClick={() => setAudience('public')}><Ico i={Globe} size={14} /> Everyone</button>
        <button role="radio" aria-checked={audience === 'gang'} className={audience === 'gang' ? 'on' : ''} onClick={() => setAudience('gang')}><Ico i={Users} size={14} /> My gang</button>
      </div>
      <div className="tiny sub">{audience === 'public' ? 'Anyone on ZeeT can see this, heart it and reply. Keep it kind and keep private stuff private.' : 'Only your gang sees this.'}</div>
      <textarea
        className={'in vibe-input' + (bg && !imgs.length ? ' on-bg' : '')}
        style={bg && !imgs.length ? { background: bgOf(bg) } : undefined}
        rows={3}
        maxLength={500}
        autoFocus
        placeholder="What's the vibe?"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Your vibe"
      />
      {imgs.length > 0 && (
        <div className="vibe-thumbs">
          {imgs.map((im, i) => (
            <div key={im.url} className="vibe-thumb">
              <img src={im.url} alt={'Photo ' + (i + 1)} />
              <button className="iconbtn" onClick={() => (URL.revokeObjectURL(im.url), setImgs((l) => l.filter((x) => x !== im)))} aria-label={'Remove photo ' + (i + 1)}><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
      {(now.music || now.game || now.stream) && (
        <div className="row wrap" style={{ gap: 6 }} role="group" aria-label="Add what you're doing now">
          <span className="tiny sub">Add live:</span>
          {now.stream && <button className={'chip' + (attach.stream ? ' on' : '')} aria-pressed={attach.stream} onClick={() => setAttach((a) => ({ ...a, stream: !a.stream }))}><span className="live-dot" aria-hidden /> Live: {now.stream.title}</button>}
          {now.game && <button className={'chip' + (attach.game ? ' on' : '')} aria-pressed={attach.game} onClick={() => setAttach((a) => ({ ...a, game: !a.game }))}><Ico e={PLATFORM_ICON[now.game.platform] || '🎮'} /> Playing {now.game.title}</button>}
          {now.music && <button className={'chip' + (attach.music ? ' on' : '')} aria-pressed={attach.music} onClick={() => setAttach((a) => ({ ...a, music: !a.music }))}><Ico e="🎵" /> {now.music.track}</button>}
        </div>
      )}
      <div className="row wrap" style={{ gap: 4 }} role="group" aria-label="Mood">
        {MOODS.map((m) => (
          <button key={m} className={'moodbtn' + (mood === m ? ' on' : '')} onClick={() => setMood(mood === m ? null : m)} aria-label={'Feeling ' + m}>{m}</button>
        ))}
      </div>
      {!imgs.length && (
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
          multiple
          hidden
          onChange={async (e) => {
            const fs = [...(e.target.files || [])].filter((f) => f.type.startsWith('image/')).slice(0, MAX_PICS - imgs.length)
            e.target.value = ''
            const added = await Promise.all(fs.map(async (f) => { const blob = await compressImage(f, 1280, 0.85); return { blob, url: URL.createObjectURL(blob) } }))
            setImgs((l) => [...l, ...added].slice(0, MAX_PICS))
          }}
        />
        <button className="btn" disabled={imgs.length >= MAX_PICS} onClick={() => file.current?.click()}><Ico i={ImagePlus} /> {imgs.length ? `${imgs.length}/${MAX_PICS}` : 'Photos'}</button>
        <span className="grow tiny sub" style={{ textAlign: 'right' }}>{text.length}/500</span>
        <button className="btn" onClick={reset}>Cancel</button>
        <button className="btn primary" disabled={busy || (!text.trim() && !imgs.length && !attach.music && !attach.game && !attach.stream)} onClick={post}>{busy ? 'Posting…' : 'Post'}</button>
      </div>
    </motion.div>
  )
}

function VibeActions({ v, liked, onLike, me }: { v: Vibe; liked: boolean; onLike: () => void; me: Profile }) {
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState<Reply[] | null>(null)
  const [text, setText] = useState('')
  const [count, setCount] = useState(v.reply_count)
  useEffect(() => setCount(v.reply_count), [v.reply_count])
  const blocked = app.use((s) => s.blocked)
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
              replies.filter((r) => !blocked.includes(r.user_id)).map((r) => (
                <div key={r.id} className="row vibe-reply">
                  <button className="plain" onClick={() => openProfile(r.user_id)} aria-label={'Open ' + r.zt_profiles.display_name}>
                    <Avatar emoji={r.zt_profiles.avatar} color={r.zt_profiles.color} size={28} url={r.zt_profiles.avatar_url} />
                  </button>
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
