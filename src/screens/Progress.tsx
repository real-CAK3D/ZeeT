import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { sb, type Profile } from '../lib/supabase'
import { app, toast, refreshMe } from '../lib/app'
import { levelFor, xpForLevel } from '../lib/theme'
import { BADGES, MODE_MULT, QUESTS, STREAK_STEPS, TIER_COLOR, streakMult, titleFor } from '../lib/levels'
import { Avatar, confetti, Name, TitleTag, PointsCounter } from '../ui/kit'
import { GiftSheet } from '../ui/ProfileCard'

type Daily = { day: string; mins_workout: number; mins_study: number; mins_any: number; chat_xp: number; gifts: number; claimed: string[]; checked_in: boolean }

export default function Progress() {
  const s = app.use()
  const me = s.me!
  const [daily, setDaily] = useState<Daily | null>(null)
  const [board, setBoard] = useState<'xp' | 'streak' | 'workout' | 'study' | 'flex'>('xp')
  const [giftTo, setGiftTo] = useState<Profile | null>(null)
  const today = new Date().toISOString().slice(0, 10)

  const loadDaily = () =>
    sb.from('zt_daily').select('*').eq('user_id', me.id).order('day', { ascending: false }).limit(1).then(({ data }) => {
      const d = data?.[0] as Daily | undefined
      setDaily(d && d.day === today ? d : d ? { ...d, mins_workout: 0, mins_study: 0, mins_any: 0, chat_xp: 0, gifts: 0, claimed: [], checked_in: false, day: today } : null)
    })
  useEffect(() => {
    loadDaily()
    refreshMe()
  }, [])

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
    confetti({ count: 100 })
    toast(`Quest done! +${data.reward} XP & points`, '✅')
    loadDaily()
    refreshMe()
  }

  const crew: Profile[] = [me, ...s.friends.filter((f) => f.status === 'accepted').map((f) => f.profile)]
  const key = { xp: (p: Profile) => p.xp, streak: (p: Profile) => p.active_streak, workout: (p: Profile) => p.mins_workout, study: (p: Profile) => p.mins_study, flex: (p: Profile) => p.flair_value || 0 }[board]
  const ranked = [...crew].sort((a, b) => key(b) - key(a))

  return (
    <div className="col" style={{ gap: 14 }}>
      <h1 style={{ margin: 0 }}>Progress</h1>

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
          <div><b className="points">🪙 <PointsCounter value={me.points} /></b><i>points</i></div>
          <div><b>🔥 {me.active_streak}</b><i>day streak</i></div>
          <div><b>⚡ {sm}×</b><i>multiplier</i></div>
          <div><b>🏅 {BADGES.filter((b) => b.has(me)).length}</b><i>badges</i></div>
        </div>
      </motion.div>

      <div className="card">
        <h3>🔥 Streak multiplier</h3>
        <p className="small sub">Open ZeeT every day to keep your streak. Your multiplier boosts all XP and points from rooms.</p>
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
        <h3>🎯 Daily quests</h3>
        <div className="col" style={{ gap: 8 }}>
          {QUESTS.map((q) => {
            const val = q.key === 'checked_in' ? (daily?.checked_in || s.checkin ? 1 : 0) : Number((daily as Record<string, unknown> | null)?.[q.key] || 0)
            const done = val >= q.goal
            const claimed = daily?.claimed?.includes(q.id)
            return (
              <div key={q.id} className={'quest' + (claimed ? ' claimed' : done ? ' done' : '')}>
                <span className="qicon">{q.icon}</span>
                <div className="grow">
                  <b>{q.name}</b> <span className="tiny sub">{q.desc}</span>
                  <div className="xpbar thin">
                    <i style={{ width: Math.min(100, (val / q.goal) * 100) + '%' }} />
                  </div>
                </div>
                {claimed ? (
                  <span className="chip">✅</span>
                ) : (
                  <button className={'btn sm' + (done ? ' primary' : '')} disabled={!done} onClick={() => claim(q.id)}>
                    +{q.reward}
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <div className="tiny sub" style={{ marginTop: 6 }}>Quests reset at midnight (UTC).</div>
      </div>

      <div className="card">
        <h3>⚡ How to earn</h3>
        <table className="earn">
          <tbody>
            <tr><td>💪 Workout rooms</td><td><b>{MODE_MULT.workout}×</b> XP per minute</td></tr>
            <tr><td>📚 Study rooms</td><td><b>{MODE_MULT.study}×</b> XP per minute</td></tr>
            <tr><td>🎮 Gaming & 🛋️ chill</td><td><b>1×</b> XP per minute</td></tr>
            <tr><td>👯 With friends in the room</td><td><b>+25%</b></td></tr>
            <tr><td>🔥 Streak</td><td>up to <b>2×</b> on everything above</td></tr>
            <tr><td>💬 Chatting</td><td>1 XP per message (30 a day)</td></tr>
            <tr><td>🎯 Quests & 👋 check-ins</td><td>bonus XP + points</td></tr>
          </tbody>
        </table>
        <div className="tiny sub">Points match the XP you earn. Spend them on gifts — XP never goes down.</div>
      </div>

      <div className="card">
        <div className="row between">
          <h3 style={{ margin: 0 }}>🏆 Friends leaderboard</h3>
          <div className="seg">
            {(['xp', 'streak', 'workout', 'study', 'flex'] as const).map((b) => (
              <button key={b} className={board === b ? 'on' : ''} onClick={() => setBoard(b)}>
                {b === 'xp' ? 'XP' : b === 'streak' ? '🔥' : b === 'workout' ? '💪' : b === 'study' ? '📚' : '💎'}
              </button>
            ))}
          </div>
        </div>
        <div className="col" style={{ gap: 6, marginTop: 10 }}>
          {ranked.map((p, i) => (
            <motion.div key={p.id} layout className={'lbrow' + (p.id === me.id ? ' me' : '')}>
              <span className="rank">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
              <Avatar emoji={p.avatar} color={p.color} size={32} url={p.avatar_url} flair={p.flair} uid={p.id} />
              <span className="grow ellipsis"><Name p={p} /> <span className="tiny sub">L{levelFor(p.xp)}</span></span>
              <b>{board === 'xp' ? p.xp.toLocaleString() : board === 'streak' ? p.active_streak + 'd' : board === 'flex' ? '🪙 ' + (p.flair_value || 0).toLocaleString() : Math.round(key(p) / 6) / 10 + 'h'}</b>
              {p.id !== me.id && (
                <button className="iconbtn sm" aria-label={'Gift ' + p.display_name} onClick={() => setGiftTo(p)}>
                  🎁
                </button>
              )}
            </motion.div>
          ))}
          {ranked.length === 1 && <div className="small sub">Add friends to compete!</div>}
        </div>
      </div>

      <div className="card">
        <h3>🏅 Badges</h3>
        <div className="pc-badgegrid">
          {BADGES.map((b) => {
            const has = b.has(me)
            const pr = b.progress?.(me)
            return (
              <div key={b.id} className={'pc-bcell' + (has ? ' has' : '')} style={has ? { borderColor: TIER_COLOR[b.tier] } : undefined}>
                <div className="pc-bicon">{has ? b.icon : '🔒'}</div>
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
      {giftTo && <GiftSheet open={!!giftTo} onClose={() => setGiftTo(null)} to={giftTo} />}
    </div>
  )
}
