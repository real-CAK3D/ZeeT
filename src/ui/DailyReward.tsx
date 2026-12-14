// Daily login reward: a 7-day ladder you claim once a day (UTC). Come back tomorrow for a bigger one.
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { app, toast, refreshMe } from '../lib/app'
import { sb } from '../lib/supabase'
import { config } from '../lib/roles'
import { confetti } from './kit'
import { sfx } from '../lib/sounds'
import { Ico } from './icons'

// shown until the server answers; the server's ladder (zt_daily_reward_ladder) is the real one
export const LADDER = [2000, 3000, 5000, 7500, 10000, 15000, 25000]
let serverInfo: { ladder: number[]; mult: number } | null = null
const today = () => new Date().toISOString().slice(0, 10)
const yesterday = () => new Date(Date.now() - 86400e3).toISOString().slice(0, 10)
const short = (n: number) => (n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1000 ? +(n / 1000).toFixed(1) + 'K' : String(n))

export function DailyReward({ compact }: { compact?: boolean }) {
  const me = app.use((s) => s.me)
  const cfgMult = config.use((c) => (c as { daily_reward_mult?: number }).daily_reward_mult ?? 1)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState(serverInfo)
  useEffect(() => {
    sb.rpc('zt_daily_reward_info').then(({ data }) => {
      if (data?.ladder?.length) setInfo((serverInfo = { ladder: data.ladder, mult: Number(data.mult) }))
    })
  }, [cfgMult])
  const ladder = info?.ladder || LADDER
  const mult = info ? info.mult : cfgMult
  if (!me) return null
  const claimed = me.reward_day === today()
  // the step you'd claim now (or claimed today)
  const next = claimed ? me.reward_step || 1 : me.reward_day === yesterday() ? ((me.reward_step || 0) % 7) + 1 : 1
  if (compact && claimed) return null
  async function claim() {
    setBusy(true)
    const { data, error } = await sb.rpc('zt_claim_daily_reward')
    setBusy(false)
    if (error) return toast(error.message, '⚠️')
    if (!data?.ok) return toast(data?.reason || 'Try again later', '🎁')
    sfx('coins')
    confetti({ count: 70, style: 'coins' })
    toast(`Daily W: +${data.amount.toLocaleString()} aura, bet!`, '🎁')
    refreshMe()
  }
  return (
    <motion.div className="card daily-reward" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <div className="row between">
        <h3 style={{ margin: 0 }}><Ico e="🎁" /> Daily W</h3>
        {mult !== 1 && <span className="chip on tiny">×{mult} boost</span>}
      </div>
      <div className="dr-ladder">
        {ladder.map((v, i) => {
          const day = i + 1
          const state = day < next || (claimed && day === next) ? 'got' : day === next ? 'now' : 'later'
          return (
            <div key={day} className={'dr-day ' + state}>
              <span className="tiny">Day {day}</span>
              <b><Ico e={day === 7 ? "💎" : "✨"} /></b>
              <span className="tiny">{short(Math.round(v * mult))}</span>
            </div>
          )
        })}
      </div>
      {claimed ? (
        <div className="tiny sub">Claimed today, locked in. W return tomorrow for day {(next % ladder.length) + 1}. Miss a day and the streak is fumbled: it starts again at day 1.</div>
      ) : (
        <button className="btn primary block" disabled={busy} onClick={claim}>
          {busy ? 'Cooking…' : <>Claim <Ico e="✨" /> {Math.round((ladder[next - 1] || 0) * mult).toLocaleString()} aura</>}
        </button>
      )}
    </motion.div>
  )
}
