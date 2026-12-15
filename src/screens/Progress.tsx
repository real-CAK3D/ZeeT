import { useEffect, useState } from 'react'
import { PromoTiers } from '../ui/Promo'
import { ZeetCoin } from '../ui/icons'
import { fmtZc } from '../lib/wallet'
import { sfx } from '../lib/sounds'
import { motion } from 'motion/react'
import { sb, APP_URL, type Profile } from '../lib/supabase'
import { app, toast, copyText, refreshMe } from '../lib/app'
import { levelFor, xpForLevel } from '../lib/theme'
import { BADGES, MODE_MULT, QUESTS, questSlots, STREAK_STEPS, TIER_COLOR, streakMult, titleFor } from '../lib/levels'
import { Avatar, confetti, Name, PointsCounter } from '../ui/kit'
import { GiftSheet } from '../ui/ProfileCard'
import { StatsPanel } from '../ui/Stats'
import { DailyReward } from '../ui/DailyReward'
import { Ico } from '../ui/icons'

type Invitee = { id: string; display_name: string; avatar: string; color: string; paid: boolean; joined: string }

type Daily = { day: string; mins_workout: number; mins_study: number; mins_any: number; chat_xp: number; gifts: number; claimed: string[]; checked_in: boolean }

export default function Progress() {
  const s = app.use()
  const me = s.me!
  const [daily, setDaily] = useState<Daily | null>(null)
  const [board, setBoard] = useState<'xp' | 'aura' | 'streak' | 'workout' | 'study' | 'flex'>('xp')
  const [giftTo, setGiftTo] = useState<Profile | null>(null)
  const [view, setView] = useState<'progress' | 'stats'>('progress')
  const [scope, setScope] = useState<'friends' | 'everyone'>('friends')
  const [everyone, setEveryone] = useState<Profile[]>([])
  const [invites, setInvites] = useState<Invitee[]>([])
  const today = new Date().toISOString().slice(0, 10)

  const loadDaily = () =>
    sb.from('zt_daily').select('*').eq('user_id', me.id).order('day', { ascending: false }).limit(1).then(({ data }) => {
      const d = data?.[0] as Daily | undefined
      setDaily(d && d.day === today ? d : d ? { ...d, mins_workout: 0, mins_study: 0, mins_any: 0, chat_xp: 0, gifts: 0, claimed: [], checked_in: false, day: today } : null)
    })
  useEffect(() => {
    loadDaily()
    refreshMe()
    sb.rpc('zt_my_invites').then(({ data }) => setInvites((data as Invitee[]) || []))
    void import('../lib/app').then((m) => (m.loadFriends(), m.refreshMe()))
  }, [])
  const col = { xp: 'xp', aura: 'points', streak: 'active_streak', workout: 'mins_workout', study: 'mins_study', flex: 'flair_value' }[board]
  useEffect(() => {
    if (scope !== 'everyone') return
    sb.from('zt_profiles').select('*').is('banned_at', null).eq('ghost', false).order(col, { ascending: false }).limit(50).then(({ data }) => setEveryone((data as Profile[]) || []))
  }, [scope, col])

  const lvl = levelFor(me.xp)
  const lo = xpForLevel(lvl)
  const hi = xpForLevel(lvl + 1)
  const pct = Math.min(100, ((me.xp - lo) / Math.max(1, hi - lo)) * 100)
  const sm = streakMult(me.active_streak)
  const next = STREAK_STEPS.find((x) => x.days > me.active_streak)

  const claim = async (id: string) => {
    const { data, error } = await sb.rpc('zt_claim_quest', { p_id: id })
    if (error) return toast(error.message, '⚠️')
    if (!data.ok) return toast(data.reason, '🤔')
    confetti({ count: 100, style: 'sparkles' })
    sfx('claim')
    toast(`Side quest done, ate! +${data.reward} XP & aura`, '✅')
    loadDaily()
    refreshMe()
  }

  const crew: Profile[] = [me, ...s.friends.filter((f) => f.status === 'accepted').map((f) => f.profile)]
  const key = { xp: (p: Profile) => p.xp, aura: (p: Profile) => p.points, streak: (p: Profile) => p.active_streak, workout: (p: Profile) => p.mins_workout, study: (p: Profile) => p.mins_study, flex: (p: Profile) => p.flair_value || 0 }[board]
  const ranked = scope === 'everyone' ? everyone : [...crew].sort((a, b) => key(b) - key(a))
  const inviteLink = `${APP_URL}/f/${me.friend_code}`

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between">
        <h1 style={{ margin: 0 }}>Grind</h1>
        <div className="seg">
          <button className={view === 'progress' ? 'on' : ''} onClick={() => setView('progress')}><Ico e="🏆" /> Grind</button>
          <button className={view === 'stats' ? 'on' : ''} onClick={() => setView('stats')}><Ico e="📈" /> My stats</button>
        </div>
      </div>
      {view === 'stats' ? <StatsPanel me={me} /> : <>

      <motion.div className="card hero prog-hero" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <div className="row">
          <Avatar emoji={me.avatar} color={me.color} size={64} url={me.avatar_url} flair={me.flair} uid={me.id} />
          <div className="grow">
            <div className="tiny sub">{titleFor(lvl)}</div>
            <div style={{ fontWeight: 900, fontSize: '1.6em' }}>Level {lvl}</div>
            <div className="xpbar">
              <motion.i initial={{ width: 0 }} animate={{ width: pct + '%' }} transition={{ duration: 1, ease: 'easeOut' }} />
            </div>
            <div className="tiny sub">{me.xp - lo} / {hi - lo} XP to level {lvl + 1}</div>
          </div>
        </div>
        <div className="prog-stats">
          <div><b className="points"><Ico e="✨" /> <PointsCounter value={me.points} /></b><i>aura</i></div>
          <div><b><Ico e="⚡" /> {(me.zp || 0).toLocaleString()}</b><i>ZeeT Points</i></div>
          <div><b><Ico i={ZeetCoin} /> {fmtZc(+(me.zc || 0))}</b><i>ZeeTCoin</i></div>
          <div><b><Ico e="🔥" /> {me.active_streak}</b><i>day streak</i></div>
          <div><b><Ico e="⚡" /> {sm}×</b><i>multiplier</i></div>
          <div><b><Ico e="🏅" /> {BADGES.filter((b) => b.has(me)).length}</b><i>badges</i></div>
        </div>
      </motion.div>

      <DailyReward />

      <div className="card">
        <h3><Ico e="🔥" /> Streak multiplier</h3>
        <p className="small sub">Open ZeeT every day to stay locked in. Your multiplier boosts all XP and aura from rooms.</p>
        <div className="streakladder">
          {STREAK_STEPS.map((x) => {
            const on = me.active_streak >= x.days
            return (
              <div key={x.days} className={'rung' + (on ? ' on' : '')}>
                <b>{x.mult}×</b>
                <span className="tiny">{x.days} days</span>
              </div>
            )
          })}
        </div>
        {next && <div className="tiny sub" style={{ marginTop: 6 }}>{next.days - me.active_streak} more day{next.days - me.active_streak === 1 ? '' : 's'} to {next.mult}×</div>}
        <div className="tiny sub">Milestone bonuses at 7, 14, 30, 60, 100 and 365 days. Best streak: {me.best_streak}</div>
      </div>

      <div className="card">
        <h3><Ico e="🎯" /> Daily side quests</h3>
        <div className="col" style={{ gap: 8 }}>
          {QUESTS.slice(0, questSlots(me.active_streak)).map((q) => {
            const val = q.key === 'checked_in' ? (daily?.checked_in || s.checkin ? 1 : 0) : Number((daily as Record<string, unknown> | null)?.[q.key] || 0)
            const done = val >= q.goal
            const claimed = daily?.claimed?.includes(q.id)
            return (
              <div key={q.id} className={'quest' + (claimed ? ' claimed' : done ? ' done' : '')}>
                <span className="qicon"><Ico e={q.icon} /></span>
                <div className="grow">
                  <b>{q.name}</b> <span className="tiny sub">{q.desc}</span>
                  <div className="xpbar thin">
                    <i style={{ width: Math.min(100, (val / q.goal) * 100) + '%' }} />
                  </div>
                </div>
                {claimed ? (
                  <span className="chip"><Ico e="✅" /></span>
                ) : (
                  <button className={'btn sm' + (done ? ' primary' : '')} disabled={!done} onClick={() => claim(q.id)}>
                    Claim +{q.reward}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        {questSlots(me.active_streak) < QUESTS.length ? (
          <div className="quest locked">
            <span className="qicon"><Ico e="🔒" /></span>
            <div className="grow tiny sub">
              {QUESTS.length - questSlots(me.active_streak)} more side quests locked. Keep your streak going: a new one unlocks every 2 days in a row
              {' '}(next at a {2 * (questSlots(me.active_streak) - 5)} day streak).
            </div>
          </div>
        ) : (
          <div className="tiny sub" style={{ marginTop: 6 }}><Ico e="🔥" /> Streak maxed: every side quest unlocked.</div>
        )}
        <div className="tiny sub" style={{ marginTop: 6 }}>Side quests reset at midnight (UTC).</div>
      </div>

      <div className="card">
        <h3><Ico e="⚡" /> How to earn</h3>
        <table className="earn">
          <tbody>
            <tr><td><Ico e="💪" /> Workout rooms</td><td><b>{MODE_MULT.workout}×</b> XP per minute</td></tr>
            <tr><td><Ico e="📚" /> Study rooms</td><td><b>{MODE_MULT.study}×</b> XP per minute</td></tr>
            <tr><td><Ico e="🎮" /> Gaming & <Ico e="🛋" /> chill</td><td><b>1×</b> XP per minute</td></tr>
            <tr><td><Ico e="👯" /> With the gang in the room</td><td><b>+25%</b></td></tr>
            <tr><td><Ico e="🔥" /> Streak</td><td>up to <b>2×</b> on everything above</td></tr>
            <tr><td><Ico e="💬" /> Chatting</td><td>1 XP per message (30 a day)</td></tr>
            <tr><td><Ico e="🎯" /> Side quests & <Ico e="👋" /> check-ins</td><td>bonus XP + aura</td></tr>
          </tbody>
        </table>
        <div className="tiny sub">Aura matches the XP you earn. Spend it on gifts and drip. XP never goes down.</div>
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}><Ico e="🏆" /> GOATs</h3>
          <div className="seg">
            <button className={scope === 'friends' ? 'on' : ''} onClick={() => setScope('friends')}>Gang</button>
            <button className={scope === 'everyone' ? 'on' : ''} onClick={() => setScope('everyone')}>Everyone</button>
          </div>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <div className="seg">
            {(['xp', 'aura', 'streak', 'workout', 'study', 'flex'] as const).map((b) => (
              <button key={b} className={board === b ? 'on' : ''} aria-label={{ xp: 'XP', aura: 'Aura', streak: 'Streak', workout: 'Workout', study: 'Study', flex: 'Drip value' }[b]} onClick={() => setBoard(b)}>
                {b === 'xp' ? 'XP' : <Ico e={b === 'aura' ? '✨' : b === 'streak' ? '🔥' : b === 'workout' ? '💪' : b === 'study' ? '📚' : '💎'} />}
              </button>
            ))}
          </div>
        </div>
        <div className="col" style={{ gap: 6, marginTop: 10 }}>
          {ranked.map((p, i) => (
            <motion.div key={p.id} layout className={'lbrow' + (p.id === me.id ? ' me' : '')}>
              <span className="rank">{i < 3 ? <Ico e={['🥇', '🥈', '🥉'][i]} /> : i + 1}</span>
              <Avatar emoji={p.avatar} color={p.color} size={32} url={p.avatar_url} flair={p.flair} uid={p.id} />
              <span className="grow ellipsis"><Name p={p} /> <span className="tiny sub">L{levelFor(p.xp)}</span></span>
              <b>{board === 'xp' ? p.xp.toLocaleString() : board === 'aura' ? <><Ico e="✨" /> {p.points.toLocaleString()}</> : board === 'streak' ? p.active_streak + 'd' : board === 'flex' ? <><Ico e="✨" /> {(p.flair_value || 0).toLocaleString()}</> : Math.round(key(p) / 6) / 10 + 'h'}</b>
              {p.id !== me.id && (
                <button className="iconbtn sm" aria-label={'Gift ' + p.display_name} onClick={() => setGiftTo(p)}>
                  <Ico e="🎁" />
                </button>
              )}
            </motion.div>
          ))}
          {scope === 'friends' && ranked.length === 1 && <div className="small sub">Add some gang to compete, no cap.</div>}
          {scope === 'everyone' && !ranked.some((p) => p.id === me.id) && <div className="tiny sub">You're not in the top 50 yet. Keep grinding!</div>}
        </div>
      </div>

      <div className="card invite-card">
        <h3 style={{ marginTop: 0 }}><Ico e="💌" /> Pull up with the gang, earn aura</h3>
        <p className="small sub" style={{ marginTop: 0 }}>
          Share your link. New people who join with it get <b>250 aura</b>. You get <b>1,000 aura</b> once they've made a login and used ZeeT on 3 different days, so it only counts for real friends.
        </p>
        <div className="row">
          <input className="in grow" readOnly value={inviteLink} onFocus={(e) => e.target.select()} />
          <button
            className="btn primary"
            onClick={async () => {
              if (navigator.share) await navigator.share({ title: 'Join me on ZeeT', url: inviteLink }).catch(() => {})
              else {
                await copyText(inviteLink, 'Invite link copied')
              }
            }}
          >
            Share
          </button>
        </div>
        <PromoTiers />
        {invites.length > 0 && (
          <div className="col" style={{ gap: 4, marginTop: 10 }}>
            <div className="tiny sub">
              {invites.filter((i) => i.paid).length} rewarded · {invites.filter((i) => !i.paid).length} still earning
            </div>
            {invites.slice(0, 10).map((i) => (
              <div key={i.id} className="row small" style={{ gap: 8 }}>
                <Avatar emoji={i.avatar} color={i.color} size={26} />
                <span className="grow">{i.display_name}</span>
                <span>{i.paid ? <><Ico e="✅" /> +1,000</> : <Ico e="⏳" />}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3><Ico e="🏅" /> Badges</h3>
        <div className="pc-badgegrid">
          {BADGES.map((b) => {
            const has = b.has(me)
            const pr = b.progress?.(me)
            return (
              <div key={b.id} className={'pc-bcell' + (has ? ' has' : '')} style={has ? { borderColor: TIER_COLOR[b.tier] } : undefined}>
                <div className="pc-bicon"><Ico e={has ? b.icon : "🔒"} /></div>
                <b className="tiny">{b.name}</b>
                <div className="tiny sub">{b.desc}</div>
                {!has && pr && (
                  <div className="xpbar thin">
                    <i style={{ width: Math.min(100, (pr[0] / pr[1]) * 100) + '%' }} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      </>}
      {giftTo && <GiftSheet open={!!giftTo} onClose={() => setGiftTo(null)} to={giftTo} />}
    </div>
  )
}
