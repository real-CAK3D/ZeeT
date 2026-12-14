// Your three balances in one strip. Tap it to see what each one is for and to swap aura for ZeeTCoin.
import { useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { app, go, toast, refreshMe } from '../lib/app'
import { levelFor, xpForLevel } from '../lib/theme'
import { buyZc, CUR, fmtZc, PRICE_RULES, ZC_DAY_CAP, ZC_RATE, type Cur } from '../lib/wallet'
import { sfx } from '../lib/sounds'
import { Sheet, PointsCounter } from './kit'
import { Ico, ZeetCoin } from './icons'

export function CurIco({ c }: { c: Cur }) {
  return c === 'zc' ? <Ico i={ZeetCoin} /> : <Ico e={CUR[c].emoji} />
}

export function WalletBar({ only, swap }: { only?: Cur[]; swap?: boolean }) {
  const me = app.use((s) => s.me)!
  const [open, setOpen] = useState(false)
  const show = only || (['aura', 'zp', 'zc'] as Cur[])
  const val = (c: Cur) => (c === 'aura' ? me.points : c === 'zp' ? me.zp || 0 : +(me.zc || 0))
  return (
    <>
      <button className="wallet-bar" onClick={() => setOpen(true)} aria-label={'Your wallet: ' + show.map((c) => `${fmtZc(val(c))} ${CUR[c].name}`).join(', ')}>
        {show.map((c) => (
          <span key={c} className={'wallet-pill w-' + c} title={CUR[c].name}>
            <CurIco c={c} /> {c === 'zc' ? fmtZc(val(c)) : <PointsCounter value={val(c)} />}
            <i>{CUR[c].short}</i>
          </span>
        ))}
      </button>
      {open && <WalletSheet onClose={() => setOpen(false)} swap={swap} />}
    </>
  )
}

/** the strip at the top of every page: level, streak and all three balances, always in the same spot.
 * Tap the level for the Grind page, tap a balance for the wallet (how to earn and spend each one). */
export function StatBar() {
  const me = app.use((s) => s.me)
  const [open, setOpen] = useState(false)
  if (!me) return null
  const lvl = levelFor(me.xp || 0)
  const lo = xpForLevel(lvl), hi = xpForLevel(lvl + 1)
  const pct = Math.max(0, Math.min(100, ((me.xp - lo) / Math.max(1, hi - lo)) * 100))
  const val = (c: Cur) => (c === 'aura' ? me.points : c === 'zp' ? me.zp || 0 : +(me.zc || 0))
  return (
    <div className="statbar" role="group" aria-label="Your stats">
      <button className="statbar-lvl" onClick={() => go('progress')} aria-label={`Level ${lvl}, ${Math.round(pct)}% to the next glow up. Open Grind`}>
        <span className="statbar-ring" style={{ ['--p' as string]: pct + '%' }}><b>{lvl}</b></span>
        {me.active_streak > 0 && <span className="statbar-streak"><Ico e="🔥" />{me.active_streak}</span>}
      </button>
      <button className="statbar-cash" onClick={() => setOpen(true)} aria-label={'Your wallet: ' + (['aura', 'zp', 'zc'] as Cur[]).map((c) => `${fmtZc(val(c))} ${CUR[c].name}`).join(', ')}>
        {(['aura', 'zp', 'zc'] as Cur[]).map((c) => (
          <span key={c} className={'statbar-pill w-' + c} title={CUR[c].name}>
            <CurIco c={c} /> {c === 'zc' ? fmtZc(val(c)) : <PointsCounter value={val(c)} />}
          </span>
        ))}
      </button>
      {open && <WalletSheet onClose={() => setOpen(false)} />}
    </div>
  )
}

export function WalletSheet({ onClose, swap = true }: { onClose: () => void; swap?: boolean }) {
  const me = app.use((s) => s.me)!
  const today = new Date().toISOString().slice(0, 10)
  const used = (me as any).zc_day === today ? (me as any).zc_day_aura || 0 : 0
  const left = ZC_DAY_CAP - used
  const [amt, setAmt] = useState(Math.min(1000, Math.max(100, Math.floor(Math.min(left, me.points) / 10) * 10)))
  const [busy, setBusy] = useState(false)
  const val = (c: Cur) => (c === 'aura' ? me.points : c === 'zp' ? me.zp || 0 : +(me.zc || 0))
  async function go() {
    setBusy(true)
    try {
      const r = await buyZc(amt)
      sfx('coins')
      toast(`Swapped ${amt.toLocaleString()} aura for ${fmtZc(r.zc)} ZeeTCoin`, '🪙')
      await refreshMe()
    } catch (e: any) { sfx('oops'); toast(e.message, '⚠️') }
    setBusy(false)
  }
  const can = amt >= 100 && amt <= left && amt <= me.points
  return (
    <Sheet open onClose={onClose} title="Your wallet" portal>
      <div className="col" style={{ gap: 10 }}>
        {(['aura', 'zp', 'zc'] as Cur[]).map((c) => (
          <div key={c} className={'card wallet-row w-' + c}>
            <div className="row between"><b><CurIco c={c} /> {CUR[c].name}</b><b>{fmtZc(val(c))}</b></div>
            <div className="wallet-lists">
              <div>
                <div className="tiny"><b>Earn it</b></div>
                <ul className="tiny sub">{CUR[c].earnList.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
              <div>
                <div className="tiny"><b>Spend it</b></div>
                <ul className="tiny sub">{CUR[c].spendList.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </div>
          </div>
        ))}
        <div className="card col" style={{ gap: 6 }}>
          <b className="small">What drip costs</b>
          {PRICE_RULES.map((r) => (
            <div key={r.tier} className="row between tiny">
              <span>{r.tier}</span>
              <span className="sub">
                {r.cur.map((c, i) => <span key={c}>{i > 0 && <b> {r.join} </b>}<CurIco c={c} /></span>)} {r.how}
              </span>
            </div>
          ))}
          <div className="tiny sub"><b>or</b> means pick either one. <b>+</b> means it takes both at once.</div>
        </div>
        <div className="tiny sub">Every level you hit pays a little of all three. None of these are real money.</div>
        {swap && (
          <div className="card col" style={{ gap: 8 }}>
            <b className="small"><Ico i={ArrowRightLeft} /> Swap aura for ZeeTCoin</b>
            <div className="tiny sub">{ZC_RATE} aura = 1 ZC. One way only, up to {ZC_DAY_CAP.toLocaleString()} aura a day ({left.toLocaleString()} left today).</div>
            <input type="range" min={100} max={Math.max(100, Math.min(left, Math.floor(me.points / 10) * 10))} step={10} value={amt} aria-label="Aura to swap" onChange={(e) => setAmt(+e.target.value)} disabled={left < 100 || me.points < 100} />
            <button className="btn primary" disabled={busy || !can} onClick={go}>
              {left < 100 ? 'Daily swap limit reached' : me.points < 100 ? 'You need 100 aura to swap' : <>Swap {amt.toLocaleString()} aura for <Ico i={ZeetCoin} /> {fmtZc(amt / ZC_RATE)}</>}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
