// Promotion rewards (migration 122): 3 / 10 / 25 real people → bonus Aura + a badge.
// Hidden unless an admin turned on Admin → Features → Promotion rewards.
import { useEffect, useState } from 'react'
import { Check, Gift, Megaphone } from 'lucide-react'
import { sb } from '../lib/supabase'
import { refreshMe, toast } from '../lib/app'
import { config } from '../lib/roles'

type Status = { on: boolean; count: number; claimed: number[]; discord: number }
export const PROMO_TIERS = [
  { n: 3, name: 'Hype Starter', aura: 1500, art: '/badges/c/hype.svg' },
  { n: 10, name: 'Promoter', aura: 5000, art: '/badges/c/promoter.svg' },
  { n: 25, name: 'ZeeT Ambassador', aura: 12000, art: '/badges/c/ambassador.svg' }
]

export function PromoTiers() {
  const on = config.use((c) => c.features.promo)
  const [st, setSt] = useState<Status | null>(null)
  const [busy, setBusy] = useState(0)
  const load = () => sb.rpc('zt_promo_status').then(({ data }) => setSt((data as Status) || null))
  useEffect(() => { if (on) load() }, [on])
  if (!on || !st?.on) return null
  const claim = async (tier: number) => {
    setBusy(tier)
    const { data, error } = await sb.rpc('zt_promo_claim', { p_tier: tier })
    setBusy(0)
    if (error || !data?.ok) return toast(data?.why === 'off' ? 'Promo rewards are paused rn' : "Couldn't claim that. Try again?", '😬')
    toast(`+${data.aura.toLocaleString()} Aura and a new badge. W promoter!`, '📣')
    refreshMe()
    load()
  }
  return (
    <div className="promo">
      <b className="row" style={{ gap: 6 }}><Megaphone size={16} /> Promo rewards</b>
      <div className="small sub">
        Bring <b>real</b> people (they make a login and use ZeeT on 3 days). Your friend link counts, and so does your own ZeeT Chat invite from <b>/invite</b> on Discord once they link ZeeT.
        {' '}You've brought <b>{st.count}</b>{st.discord ? <> ({st.discord} joined ZeeT Chat with your Discord invite)</> : null}.
      </div>
      <div className="promo-tiers">
        {PROMO_TIERS.map((t) => {
          const got = st.claimed.includes(t.n), ready = !got && st.count >= t.n
          return (
            <div key={t.n} className={'promo-tier' + (got ? ' got' : ready ? ' ready' : '')}>
              <img src={t.art} alt="" width={44} height={44} style={got || ready ? undefined : { filter: 'grayscale(1)', opacity: 0.55 }} />
              <b className="tiny">{t.name}</b>
              <span className="tiny sub">{Math.min(st.count, t.n)}/{t.n} people</span>
              {got ? <span className="tiny"><Check size={12} /> Claimed</span>
                : <button className={'btn sm' + (ready ? ' primary' : '')} disabled={!ready || busy === t.n} onClick={() => claim(t.n)}>
                    <Gift size={13} /> {t.aura.toLocaleString()}
                  </button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
