import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { app, toast, report } from '../lib/app'
import { sb, roleRank, type Profile } from '../lib/supabase'
import { Avatar, PollView, Sheet, confetti, timeAgo, busyClick } from '../ui/kit'
import { Ico } from '../ui/icons'

type Post = { id: number; author_id: string; room_id: string | null; body: string; poll: { options: string[]; closes_at?: string } | null; pinned: boolean; created_at: string; zt_profiles: Profile }
const REACTS = ['❤️', '😂', '🔥', '👀', '💯', '😮']

export default function Board() {
  const s = app.use()
  const [scope, setScope] = useState<string>('public')
  const [posts, setPosts] = useState<Post[]>([])
  const [reacts, setReacts] = useState<{ post_id: number; user_id: string; emoji: string }[]>([])
  const [votes, setVotes] = useState<{ post_id: number; user_id: string; choice: number }[]>([])
  const [compose, setCompose] = useState(false)
  const [body, setBody] = useState('')
  const [pollOn, setPollOn] = useState(false)
  const [opts, setOpts] = useState(['', ''])

  const load = async () => {
    let q = sb.from('zt_board_posts').select('*, zt_profiles(*)').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(60)
    q = scope === 'public' ? q.is('room_id', null) : q.eq('room_id', scope)
    const { data } = await q
    const list = (data as Post[]) || []
    setPosts(list)
    const ids = list.map((p) => p.id)
    if (ids.length) {
      const [r, v] = await Promise.all([sb.from('zt_board_reactions').select('*').in('post_id', ids), sb.from('zt_poll_votes').select('*').in('post_id', ids)])
      setReacts(r.data || [])
      setVotes(v.data || [])
    }
  }
  useEffect(() => {
    load()
    const t = setInterval(() => !document.hidden && load(), 15000)
    return () => clearInterval(t)
  }, [scope])

  const room = s.rooms.find((r) => r.id === scope)
  const canMod = room && roleRank(room.role) >= 2
  const visible = posts.filter((p) => !s.blocked.includes(p.author_id))

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="row between">
        <h1>Board</h1>
        <button className="btn primary" onClick={() => setCompose(true)}>
          <Ico e="✏️" /> Post
        </button>
      </div>
      <div className="tabs">
        <button className={'chip' + (scope === 'public' ? ' on' : '')} onClick={() => setScope('public')}>
          <Ico e="🌍" /> Everyone
        </button>
        {s.rooms.map((r) => (
          <button key={r.id} className={'chip' + (scope === r.id ? ' on' : '')} onClick={() => setScope(r.id)}>
            {r.emoji} {r.name}
          </button>
        ))}
      </div>
      {visible.length === 0 && (
        <div className="card empty">
          <div className="big"><Ico e="📌" size={40} /></div>
          Nothing posted yet, no cap. Start something!
        </div>
      )}
      <AnimatePresence>
        {visible.map((p) => {
          const pr = reacts.filter((r) => r.post_id === p.id)
          const pv = votes.filter((v) => v.post_id === p.id)
          const mine = pv.find((v) => v.user_id === s.userId)?.choice ?? null
          const closed = !!p.poll?.closes_at && Date.parse(p.poll.closes_at) < Date.now()
          return (
            <motion.div key={p.id} className="card" layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}>
              <div className="row">
                <Avatar emoji={p.zt_profiles?.avatar} color={p.zt_profiles?.color} size={38} url={p.zt_profiles?.avatar_url} flair={p.zt_profiles?.flair} uid={p.author_id} />
                <div className="grow">
                  <b>{p.zt_profiles?.display_name}</b> {p.pinned && <span className="chip" style={{ padding: '1px 8px' }}><Ico e="📌" /> pinned</span>}
                  <div className="tiny sub">@{p.zt_profiles?.handle} · {timeAgo(p.created_at)}</div>
                </div>
                <select
                  className="in"
                  style={{ width: 40, padding: 4, appearance: 'none', textAlign: 'center' }}
                  value=""
                  aria-label="Post options"
                  onChange={async (e) => {
                    const v = e.target.value
                    if (v === 'del') { e.target.value = ''; if (!confirm('Delete this post? This can’t be undone.')) return; const { error } = await sb.from('zt_board_posts').delete().eq('id', p.id); if (error) toast('Couldn’t delete it: ' + error.message, '⚠️') }
                    if (v === 'pin') await sb.from('zt_board_posts').update({ pinned: !p.pinned }).eq('id', p.id)
                    if (v === 'report') await report(p.author_id, 'Board post: ' + p.body.slice(0, 200), p.room_id || undefined)
                    load()
                  }}
                >
                  <option value="">⋯</option>
                  {(p.author_id === s.userId || canMod) && <option value="del">Delete</option>}
                  {canMod && <option value="pin">{p.pinned ? 'Unpin' : 'Pin'}</option>}
                  {p.author_id !== s.userId && <option value="report">Report</option>}
                </select>
              </div>
              <p style={{ whiteSpace: 'pre-wrap', margin: '10px 0' }}>{p.body}</p>
              {p.poll && (
                <PollView
                  q=""
                  options={p.poll.options}
                  counts={p.poll.options.map((_, i) => pv.filter((v) => v.choice === i).length)}
                  myChoice={mine}
                  closed={closed}
                  onVote={async (i) => {
                    await sb.from('zt_poll_votes').upsert({ post_id: p.id, user_id: s.userId, choice: i })
                    load()
                  }}
                />
              )}
              <div className="row wrap" style={{ marginTop: 8, gap: 6 }}>
                {REACTS.map((e) => {
                  const n = pr.filter((r) => r.emoji === e).length
                  const me = pr.some((r) => r.emoji === e && r.user_id === s.userId)
                  return (
                    <motion.button
                      key={e}
                      whileTap={{ scale: 1.4 }}
                      className={'chip' + (me ? ' on' : '')}
                      style={{ padding: '4px 10px' }}
                      onClick={async () => {
                        if (me) await sb.from('zt_board_reactions').delete().match({ post_id: p.id, user_id: s.userId, emoji: e })
                        else await sb.from('zt_board_reactions').insert({ post_id: p.id, user_id: s.userId, emoji: e })
                        load()
                      }}
                    >
                      {e} {n > 0 && n}
                    </motion.button>
                  )
                })}
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>

      <Sheet open={compose} onClose={() => setCompose(false)} title={scope === 'public' ? 'Post to everyone' : `Post in ${room?.name}`}>
        <div className="col">
          <textarea className="in" rows={4} maxLength={1000} placeholder="What's up?" value={body} onChange={(e) => setBody(e.target.value)} autoFocus />
          <button className={'chip' + (pollOn ? ' on' : '')} style={{ alignSelf: 'flex-start' }} onClick={() => setPollOn(!pollOn)}>
            <Ico e="📊" /> Add a poll
          </button>
          {pollOn && (
            <div className="col" style={{ gap: 6 }}>
              {opts.map((o, i) => (
                <input key={i} className="in" placeholder={`Option ${i + 1}`} maxLength={60} value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} />
              ))}
              {opts.length < 6 && (
                <button className="btn sm" onClick={() => setOpts([...opts, ''])}>
                  + Option
                </button>
              )}
            </div>
          )}
          <button
            className="btn primary"
            disabled={!body.trim() || (pollOn && opts.filter((o) => o.trim()).length < 2)}
            onClick={busyClick(async () => {
              const poll = pollOn ? { options: opts.map((o) => o.trim()).filter(Boolean) } : null
              const { error } = await sb.from('zt_board_posts').insert({ author_id: s.userId, room_id: scope === 'public' ? null : scope, body: body.trim(), poll })
              if (error) return toast(error.message, '⚠️')
              setBody('')
              setOpts(['', ''])
              setPollOn(false)
              setCompose(false)
              confetti({ count: 40 })
              load()
            })}
          >
            Post
          </button>
        </div>
      </Sheet>
    </div>
  )
}
