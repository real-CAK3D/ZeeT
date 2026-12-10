// Ideas: drop a caterpillar (your idea), staff let the good ones out as cocoons that everyone votes on,
// and when a creator builds one into ZeeT it becomes a butterfly: the person who had the idea gets
// bonus aura, the Life Cycle badge, a phone notification, and butterflies on screen next time they open ZeeT.
import { useEffect, useState } from 'react'
import { Worm, Bean, ThumbsUp, Wrench, X, type LucideIcon } from 'lucide-react'
import { app, toast } from '../lib/app'
import { sb } from '../lib/supabase'
import { settings } from '../lib/settings'
import { can } from '../lib/roles'
import { Ico, ButterflyIco } from './icons'
import { confetti } from './kit'

export const Butterfly = ButterflyIco

export type Idea = {
  id: number; user_id: string; title: string; body: string; stage: 'caterpillar' | 'cocoon' | 'butterfly' | 'nope'
  votes: number; staff_note: string | null; bonus: number; noticed: boolean; created_at: string; butterfly_at: string | null
  zt_profiles?: { display_name: string; handle: string } | null
}
const STAGE: Record<Idea['stage'], { icon: LucideIcon; label: string; desc: string }> = {
  caterpillar: { icon: Worm, label: 'Caterpillar', desc: 'Staff are checking it out' },
  cocoon: { icon: Bean, label: 'Cocoon', desc: 'Out for votes' },
  butterfly: { icon: Butterfly, label: 'Butterfly', desc: "It's in ZeeT now" },
  nope: { icon: X, label: 'Not this time', desc: "Didn't make it" }
}

export function StageTag({ stage }: { stage: Idea['stage'] }) {
  const s = STAGE[stage]
  return (
    <span className={'idea-tag idea-' + stage}>
      <Ico i={s.icon} /> {s.label}
    </span>
  )
}

/** the "drop a caterpillar" form (also inside the bug button) */
export function IdeaForm({ onDone, compact }: { onDone?: () => void; compact?: boolean }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  async function send() {
    if (title.trim().length < 4) return toast('Give your idea a name (4+ letters)', '🐛')
    setBusy(true)
    const { error } = await sb.rpc('zt_idea_submit', { p_title: title.trim(), p_body: body.trim() })
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    toast('Caterpillar dropped! Staff will check it, then the gang can vote it into a cocoon.', '🐛')
    setTitle('')
    setBody('')
    window.dispatchEvent(new CustomEvent('zeet:ideas'))
    onDone?.()
  }
  return (
    <div className="col idea-form">
      {!compact && (
        <div className="row" style={{ gap: 10 }}>
          <span className="idea-big"><Ico i={Worm} /></span>
          <div className="small sub">Got an idea for ZeeT? Drop a caterpillar. If it gets built, you get butterflies, bonus aura and the Life Cycle badge.</div>
        </div>
      )}
      <input className="in" maxLength={80} placeholder="Your idea in a few words" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="in" rows={3} maxLength={600} placeholder="How would it work? (optional)" value={body} onChange={(e) => setBody(e.target.value)} />
      <button className="btn primary" disabled={busy} onClick={send}>
        <Ico i={Worm} /> {busy ? 'Dropping…' : 'Drop my caterpillar'}
      </button>
    </div>
  )
}

type Tab = 'cocoon' | 'butterfly' | 'mine' | 'review'

/** Settings → Ideas: vote on cocoons, see butterflies, track your own, and (staff) review */
export function IdeasCenter() {
  const me = app.use((s) => s.me)!
  const staff = can(me.roles, 'manage_app')
  const creator = (me.roles || []).includes('creator')
  const [tab, setTab] = useState<Tab>('cocoon')
  const [list, setList] = useState<Idea[] | null>(null)
  const [voted, setVoted] = useState<Set<number>>(new Set())
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const h = () => setTick((t) => t + 1)
    window.addEventListener('zeet:ideas', h)
    return () => window.removeEventListener('zeet:ideas', h)
  }, [])
  useEffect(() => {
    setList(null)
    let q = sb.from('zt_ideas').select('*, zt_profiles!zt_ideas_user_id_fkey(display_name, handle)')
    if (tab === 'mine') q = q.eq('user_id', me.id).order('created_at', { ascending: false })
    else if (tab === 'review') q = q.in('stage', ['caterpillar', 'cocoon']).order('stage', { ascending: true }).order('votes', { ascending: false })
    else if (tab === 'cocoon') q = q.eq('stage', 'cocoon').order('votes', { ascending: false }).order('created_at', { ascending: false })
    else q = q.eq('stage', 'butterfly').order('butterfly_at', { ascending: false })
    q.limit(100).then(({ data, error }) => {
      if (error) toast("Couldn't load ideas: " + error.message, '⚠️')
      setList((data as Idea[]) || [])
    })
    sb.from('zt_idea_votes').select('idea_id').eq('user_id', me.id).then(({ data }) => setVoted(new Set((data || []).map((r: any) => r.idea_id))))
  }, [tab, tick])

  async function vote(i: Idea) {
    const on = !voted.has(i.id)
    const { data, error } = await sb.rpc('zt_idea_vote', { p_id: i.id, p_on: on })
    if (error) return toast(error.message, '⚠️')
    const nv = new Set(voted)
    on ? nv.add(i.id) : nv.delete(i.id)
    setVoted(nv)
    setList((l) => l && l.map((x) => (x.id === i.id ? { ...x, votes: data as number } : x)))
  }
  async function stage(i: Idea, to: Idea['stage']) {
    let note: string | null = null
    let bonus = 10000
    if (to === 'nope') { note = prompt('Why not? (they will see this)', '') ; if (note === null) return }
    if (to === 'butterfly') {
      const b = prompt(`Make "${i.title}" a butterfly? They get bonus aura and the Life Cycle badge.\nHow much aura?`, '10000')
      if (b === null) return
      bonus = Math.max(0, Math.min(100000, parseInt(b) || 0))
      note = prompt('A note for them (optional)', 'Your idea is live in ZeeT!') || null
    }
    const { error } = await sb.rpc('zt_idea_stage', { p_id: i.id, p_stage: to, p_note: note, p_bonus: bonus })
    if (error) return toast(error.message, '⚠️')
    toast(to === 'butterfly' ? 'Butterfly made! They get the news next time they open ZeeT.' : to === 'cocoon' ? 'Out as a cocoon for votes' : 'Done', to === 'butterfly' ? '🦋' : '✅')
    setTick((t) => t + 1)
  }

  const tabs: [Tab, string][] = [['cocoon', 'Vote'], ['butterfly', 'Butterflies'], ['mine', 'Mine'], ...(staff ? ([['review', 'Review']] as [Tab, string][]) : [])]
  return (
    <div className="col" style={{ gap: 14 }}>
      <h2 style={{ margin: 0 }}><Ico i={Worm} /> Ideas</h2>
      <div className="idea-steps tiny sub">
        <span><Ico i={Worm} /> You drop a caterpillar</span>
        <span><Ico i={Bean} /> The gang votes on cocoons</span>
        <span><Ico i={Butterfly} /> Creators build it: butterflies, aura and a badge for you</span>
      </div>
      <IdeaForm compact />
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {list === null ? (
        <div className="sub small">Loading…</div>
      ) : list.length === 0 ? (
        <div className="empty small sub">
          {tab === 'cocoon' ? 'No cocoons to vote on yet. Drop the first caterpillar!' : tab === 'butterfly' ? 'No butterflies yet. Yours could be first.' : tab === 'mine' ? "You haven't dropped any ideas yet." : 'Nothing to review.'}
        </div>
      ) : (
        <div className="col" style={{ gap: 8 }}>
          {list.map((i) => (
            <div key={i.id} className={'idea-card idea-' + i.stage}>
              <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                <div className="grow">
                  <div className="row wrap" style={{ gap: 6 }}>
                    <b>{i.title}</b>
                    {(tab === 'mine' || tab === 'review') && <StageTag stage={i.stage} />}
                  </div>
                  {i.body && <div className="small" style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{i.body}</div>}
                  <div className="tiny sub" style={{ marginTop: 4 }}>
                    {i.user_id === me.id ? 'Your idea' : 'by ' + (i.zt_profiles?.display_name || 'someone')}
                    {i.stage === 'butterfly' && i.bonus ? ` · +${i.bonus.toLocaleString()} aura` : ''}
                    {tab === 'mine' && ` · ${STAGE[i.stage].desc}`}
                  </div>
                  {i.staff_note && (i.user_id === me.id || staff) && <div className="tiny idea-note">Staff: {i.staff_note}</div>}
                </div>
                {i.stage === 'cocoon' && (
                  <button className={'idea-vote' + (voted.has(i.id) ? ' on' : '')} disabled={i.user_id === me.id} onClick={() => vote(i)} aria-label={voted.has(i.id) ? 'Take back vote' : 'Vote up'} title={i.user_id === me.id ? "You can't vote on your own idea" : 'Vote up'}>
                    <Ico i={ThumbsUp} />
                    <b>{i.votes}</b>
                  </button>
                )}
              </div>
              {tab === 'review' && (
                <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                  {i.stage === 'caterpillar' && <button className="btn sm" onClick={() => stage(i, 'cocoon')}><Ico i={Bean} /> Let it out for votes</button>}
                  {creator && <button className="btn sm primary" onClick={() => stage(i, 'butterfly')}><Ico i={Butterfly} /> It's built: make it a butterfly</button>}
                  <button className="btn sm ghost" onClick={() => stage(i, 'nope')}><Ico i={X} /> Not this time</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {staff && !creator && tab === 'review' && <div className="tiny sub"><Ico i={Wrench} /> Only creators can make butterflies.</div>}
    </div>
  )
}

/** butterflies flutter up the screen for a few seconds */
export function flyButterflies(n = 16) {
  if (settings.get().animations === false) return
  const host = document.createElement('div')
  host.className = 'bfly-host'
  host.setAttribute('aria-hidden', 'true')
  const colors = ['#f472b6', '#c084fc', '#60a5fa', '#facc15', '#34d399', '#fb923c']
  for (let k = 0; k < n; k++) {
    const b = document.createElement('div')
    b.className = 'bfly'
    const c = colors[k % colors.length]
    b.style.cssText = `left:${5 + Math.random() * 90}%;--d:${(Math.random() * 1.2).toFixed(2)}s;--t:${(3 + Math.random() * 1.6).toFixed(2)}s;--x:${Math.round(Math.random() * 160 - 80)}px;--s:${(0.7 + Math.random() * 0.8).toFixed(2)}`
    b.innerHTML = `<svg viewBox="0 0 40 32" width="40" height="32"><g class="bfly-l"><path d="M20 16C15 5 3 1 2 8c-1 5 5 9 11 9-6 2-8 8-4 10 4 2 9-3 11-9z" fill="${c}" /></g><g class="bfly-r"><path d="M20 16c5-11 17-15 18-8 1 5-5 9-11 9 6 2 8 8 4 10-4 2-9-3-11-9z" fill="${c}" /></g><path d="M20 9v17" stroke="#2a1640" stroke-width="2" stroke-linecap="round"/></svg>`
    host.append(b)
  }
  document.body.append(host)
  setTimeout(() => host.remove(), 6500)
}

/** on app open: if one of your ideas became a butterfly since last time, celebrate it */
export function ButterflyWatch() {
  const me = app.use((s) => s.me)
  useEffect(() => {
    if (!me) return
    const t = setTimeout(async () => {
      const { data } = await sb.rpc('zt_idea_celebrate')
      const list = (data as { id: number; title: string; bonus: number }[]) || []
      if (!list.length) return
      flyButterflies(list.length > 1 ? 24 : 16)
      setTimeout(() => confetti({ count: 40 }), 600)
      const one = list[list.length - 1]
      toast(list.length > 1 ? `${list.length} of your ideas are now in ZeeT! You got the aura and the Life Cycle badge.` : `Your idea "${one.title}" is now in ZeeT! +${one.bonus.toLocaleString()} aura and the Life Cycle badge.`, '🦋')
      window.dispatchEvent(new CustomEvent('zeet:ideas'))
    }, 2200)
    return () => clearTimeout(t)
  }, [me?.id])
  return null
}

/** Home card: "your idea became a butterfly" until you close it */
export function IdeaNews() {
  const me = app.use((s) => s.me)
  const [list, setList] = useState<Idea[]>([])
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const h = () => setTick((t) => t + 1)
    window.addEventListener('zeet:ideas', h)
    return () => window.removeEventListener('zeet:ideas', h)
  }, [])
  useEffect(() => {
    if (!me) return
    sb.from('zt_ideas').select('*').eq('user_id', me.id).eq('stage', 'butterfly').eq('noticed', false).order('butterfly_at', { ascending: false }).limit(3).then(({ data }) => setList((data as Idea[]) || []))
  }, [me?.id, tick])
  if (!list.length) return null
  const close = (i: Idea) => {
    setList((l) => l.filter((x) => x.id !== i.id))
    sb.rpc('zt_idea_notice', { p_id: i.id }).then(() => {})
  }
  return (
    <div className="col" style={{ gap: 8 }}>
      {list.map((i) => (
        <div key={i.id} className="card idea-news">
          <span className="idea-big"><Ico i={Butterfly} /></span>
          <div className="grow">
            <b>Your idea is in ZeeT!</b>
            <div className="small">"{i.title}" went from caterpillar to butterfly.{i.bonus ? ` +${i.bonus.toLocaleString()} aura` : ''} and the Life Cycle badge are yours.</div>
            {i.staff_note && <div className="tiny sub" style={{ marginTop: 2 }}>{i.staff_note}</div>}
          </div>
          <button className="iconbtn" aria-label="Close" onClick={() => close(i)}><Ico i={X} /></button>
        </div>
      ))}
    </div>
  )
}
