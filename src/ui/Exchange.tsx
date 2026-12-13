// The ZeeT Stock Exchange (ZSX): every user can open one pretend company with a 3-4 letter ticker, and anyone can
// buy and sell its shares with aura. Prices move with every trade. Nothing here is real money.
import { useEffect, useMemo, useState } from 'react'
import { Building2, ChartLine, Minus, Pencil, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { app, toast, refreshMe } from '../lib/app'
import { autoTicker, cleanTicker, dayChange, editCompany, FEE, loadBoard, loadHistory, loadHoldings, loadMyTrades, money, nameIsClean, OPEN_COST, openCompany, pct, quote, trade, type Company, type Holding, type PricePoint } from '../lib/stocks'
import { fmtPts } from '../lib/shop'
import { sfx } from '../lib/sounds'
import { Sheet, confetti, timeAgo } from './kit'
import { Ico } from './icons'

type Sort = 'top' | 'up' | 'down' | 'new'

export function Exchange() {
  const me = app.use((s) => s.me)!
  const [board, setBoard] = useState<Company[] | null>(null)
  const [hold, setHold] = useState<Holding[]>([])
  const [sort, setSort] = useState<Sort>('top')
  const [open, setOpen] = useState<string | null>(null)
  const [setup, setSetup] = useState(false)
  const load = () => {
    loadBoard().then(setBoard).catch((e) => { toast(e.message, '⚠️'); setBoard([]) })
    loadHoldings(me.id).then(setHold)
  }
  useEffect(load, [me.id])
  const byT = useMemo(() => new Map((board || []).map((c) => [c.ticker, c])), [board])
  const mine = board?.find((c) => c.owner_id === me.id)
  const list = useMemo(() => {
    const l = [...(board || [])]
    if (sort === 'up') l.sort((a, b) => dayChange(b) - dayChange(a))
    if (sort === 'down') l.sort((a, b) => dayChange(a) - dayChange(b))
    if (sort === 'new') l.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return l
  }, [board, sort])
  // portfolio totals: what your shares are worth now vs what you paid
  const port = hold.map((h) => { const c = byT.get(h.ticker); const value = c ? c.price * h.shares : 0; return { h, c, value, gain: value - h.cost } })
  const worth = port.reduce((s, p) => s + p.value, 0), paid = port.reduce((s, p) => s + p.h.cost, 0)
  const index = board?.length ? board.reduce((s, c) => s + dayChange(c), 0) / board.length : 0
  const cap = (board || []).reduce((s, c) => s + c.price * c.shares_out, 0)
  return (
    <div className="col zsx" style={{ gap: 14 }}>
      <div className="zsx-hero card">
        <div>
          <div className="tiny sub">ZeeT Stock Exchange</div>
          <h2 style={{ margin: '2px 0' }}>ZSX today <span className={index >= 0 ? 'up' : 'down'}>{pct(index)}</span></h2>
          <div className="tiny sub">{board?.length || 0} {board?.length === 1 ? 'company' : 'companies'} · worth {fmtPts(Math.round(cap))} aura in total</div>
        </div>
        <Ico i={index >= 0 ? TrendingUp : TrendingDown} />
      </div>
      <div className="card tiny sub">Pretend stocks for fun. You buy shares with aura, and every share bought nudges the price up while every share sold nudges it down. Each trade has a {FEE * 100}% fee, and a company's owner gets a slice of the fee when others trade their stock. Aura is never real money.</div>

      <section className="col" style={{ gap: 8 }}>
        <h3 className="zsx-h"><Ico i={Wallet} /> Your portfolio</h3>
        {!hold.length ? <div className="card sub small">You don't own any shares yet. Tap a company below to buy some.</div> : (
          <div className="card col" style={{ gap: 10 }}>
            <div className="row between"><span className="sub small">Worth now</span><b>{fmtPts(Math.round(worth))} aura</b></div>
            <div className="row between"><span className="sub small">Gain / loss</span><b className={worth - paid >= 0 ? 'up' : 'down'}>{worth - paid >= 0 ? '+' : ''}{fmtPts(Math.round(worth - paid))} ({pct(paid ? (worth - paid) / paid : 0)})</b></div>
            <div className="zsx-rows">
              {port.map(({ h, c, value, gain }) => (
                <button key={h.ticker} className="zsx-row" onClick={() => setOpen(h.ticker)}>
                  <span className="zsx-tk">{h.ticker}</span>
                  <span className="grow tiny sub">{h.shares} shares · avg {money(h.cost / h.shares)}</span>
                  <span className="col" style={{ alignItems: 'flex-end' }}><b className="small">{fmtPts(Math.round(value))}</b><span className={'tiny ' + (gain >= 0 ? 'up' : 'down')}>{gain >= 0 ? '+' : ''}{fmtPts(Math.round(gain))}</span></span>
                  {!c && <span className="tiny sub">closed</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="col" style={{ gap: 8 }}>
        <h3 className="zsx-h"><Ico i={Building2} /> Your company</h3>
        {mine ? (
          <button className="card zsx-row zsx-mine" onClick={() => setOpen(mine.ticker)}>
            <span className="zsx-tk big">{mine.ticker}</span>
            <span className="grow"><b>{mine.name}</b><div className="tiny sub">{mine.shares_out} shares out · {mine.volume} traded today</div></span>
            <span className="col" style={{ alignItems: 'flex-end' }}><b>{money(mine.price)}</b><span className={'tiny ' + (dayChange(mine) >= 0 ? 'up' : 'down')}>{pct(dayChange(mine))}</span></span>
          </button>
        ) : (
          <div className="card col" style={{ gap: 8 }}>
            <div className="small">Start your own company and list it on the ZSX. You pick the name and a 3 or 4 letter ticker. It costs {fmtPts(OPEN_COST)} aura for 50 founder shares at 100 aura each.</div>
            <button className="btn primary" onClick={() => setSetup(true)} disabled={me.points < OPEN_COST}><Ico i={Plus} /> {me.points < OPEN_COST ? `Need ${fmtPts(OPEN_COST)} aura` : 'Start a company'}</button>
          </div>
        )}
      </section>

      <section className="col" style={{ gap: 8 }}>
        <div className="row between wrap" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={ChartLine} /> The board</h3>
          <div className="seg small">
            {([['top', 'Biggest'], ['up', 'Gainers'], ['down', 'Losers'], ['new', 'Newest']] as const).map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}
          </div>
        </div>
        {!board && <div className="card sub">Loading the board…</div>}
        {board && !board.length && <div className="card sub">No companies yet. Be the first to list one.</div>}
        <div className="zsx-rows">
          {list.map((c) => (
            <button key={c.ticker} className="card zsx-row" onClick={() => setOpen(c.ticker)}>
              <span className="zsx-tk">{c.ticker}</span>
              <span className="grow" style={{ minWidth: 0 }}><b className="small ellipsis">{c.name}</b><div className="tiny sub ellipsis">by {c.owner_name}</div></span>
              <span className="col" style={{ alignItems: 'flex-end' }}><b className="small">{money(c.price)}</b><span className={'zsx-chg tiny ' + (dayChange(c) >= 0 ? 'up' : 'down')}>{pct(dayChange(c))}</span></span>
            </button>
          ))}
        </div>
      </section>

      <SetupSheet open={setup} onClose={() => setSetup(false)} done={() => { setSetup(false); load(); refreshMe() }} />
      {open && byT.get(open) && <StockSheet c={byT.get(open)!} held={hold.find((h) => h.ticker === open)} mine={byT.get(open)!.owner_id === me.id} onClose={() => setOpen(null)} changed={() => { load(); refreshMe() }} />}
    </div>
  )
}

/** start or edit your company: the ticker is made from the name, and you can change it */
function SetupSheet({ open, onClose, done, edit }: { open: boolean; onClose: () => void; done: () => void; edit?: Company }) {
  const [name, setName] = useState(edit?.name || '')
  const [tk, setTk] = useState(edit?.ticker || '')
  const [touched, setTouched] = useState(!!edit)
  const [blurb, setBlurb] = useState(edit?.blurb || '')
  const [busy, setBusy] = useState(false)
  const ticker = touched ? tk : autoTicker(name)
  const ok = name.trim().length >= 2 && /^[A-Z]{3,4}$/.test(ticker)
  async function go() {
    setBusy(true)
    try {
      if (!(await nameIsClean(name)) || !(await nameIsClean(ticker)) || !(await nameIsClean(blurb))) throw new Error('Keep it clean: that name has a word we don’t allow')
      const r = edit ? await editCompany(name, ticker, blurb) : await openCompany(name, ticker, blurb)
      if (!edit) { sfx('levelup'); confetti({ count: 160, style: 'fireworks' }) }
      toast(edit ? 'Company updated' : `${r.ticker} is live on the ZSX`, '📈')
      done()
    } catch (e: any) { sfx('oops'); toast(e.message, '⚠️') }
    setBusy(false)
  }
  return (
    <Sheet open={open} onClose={onClose} title={edit ? 'Edit your company' : 'Start a company'} portal>
      <div className="col" style={{ gap: 12 }}>
        <label className="col" style={{ gap: 4 }}>
          <span className="small sub">Company name</span>
          <input className="in" maxLength={32} value={name} placeholder="Skate Crew Labs" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="col" style={{ gap: 4 }}>
          <span className="small sub">Ticker (3 or 4 capital letters, made from the name, change it if you want)</span>
          <input className="in zsx-tkin" maxLength={4} value={ticker} onChange={(e) => { setTouched(true); setTk(cleanTicker(e.target.value)) }} />
        </label>
        <label className="col" style={{ gap: 4 }}>
          <span className="small sub">What your company is about (optional)</span>
          <input className="in" maxLength={140} value={blurb} placeholder="Making the cleanest kickflips in the gang" onChange={(e) => setBlurb(e.target.value)} />
        </label>
        <div className="tiny sub">No swears or mean words in names. {edit ? '' : `Opening costs ${fmtPts(OPEN_COST)} aura for 50 founder shares at 100 aura each.`}</div>
        <button className="btn primary" disabled={!ok || busy} onClick={go}>{busy ? 'Saving…' : edit ? 'Save' : `List ${ticker || '…'} for ${fmtPts(OPEN_COST)} aura`}</button>
      </div>
    </Sheet>
  )
}

/** one stock: chart, numbers, your position, buy and sell */
function StockSheet({ c, held, mine, onClose, changed }: { c: Company; held?: Holding; mine: boolean; onClose: () => void; changed: () => void }) {
  const me = app.use((s) => s.me)!
  const [hist, setHist] = useState<PricePoint[]>([])
  const [n, setN] = useState(1)
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [trades, setTrades] = useState<Awaited<ReturnType<typeof loadMyTrades>>>([])
  useEffect(() => { loadHistory(c.ticker).then(setHist); loadMyTrades(me.id).then((t) => setTrades(t.filter((x) => x.ticker === c.ticker))) }, [c.ticker, c.price])
  const buy = quote(c.price, 'buy', n), sell = quote(c.price, 'sell', Math.min(n, held?.shares || 0))
  const ch = dayChange(c)
  async function go(side: 'buy' | 'sell') {
    setBusy(true)
    try {
      const r = await trade(c.ticker, side, n, c.price)
      sfx(side === 'buy' ? 'coins' : 'coin')
      toast(side === 'buy' ? `Bought ${n} ${c.ticker} for ${fmtPts(r.total)} aura` : `Sold ${n} ${c.ticker} for ${fmtPts(r.total)} aura`, side === 'buy' ? '📈' : '💰')
      changed()
    } catch (e: any) { sfx('oops'); toast(e.message, '⚠️') }
    setBusy(false)
  }
  const value = held ? held.shares * c.price : 0
  return (
    <Sheet open onClose={onClose} title={`${c.ticker} · ${c.name}`} portal>
      <div className="col" style={{ gap: 12 }}>
        <div className="row between">
          <div><div className="zsx-price">{money(c.price)} <span className="tiny sub">aura</span></div><div className={'small ' + (ch >= 0 ? 'up' : 'down')}>{ch >= 0 ? '+' : ''}{money(c.price - c.open_price)} ({pct(ch)}) today</div></div>
          {mine && <button className="btn small" onClick={() => setEdit(true)}><Ico i={Pencil} /> Edit</button>}
        </div>
        {c.blurb && <div className="small">{c.blurb}</div>}
        <Chart pts={hist} up={hist.length < 2 || hist[hist.length - 1].price >= hist[0].price} />
        <div className="zsx-stats">
          <span><i>Open</i>{money(c.open_price)}</span><span><i>High</i>{money(c.high)}</span><span><i>Low</i>{money(c.low)}</span>
          <span><i>Volume</i>{c.volume}</span><span><i>Shares out</i>{c.shares_out}</span><span><i>Market cap</i>{fmtPts(Math.round(c.price * c.shares_out))}</span>
        </div>
        {held && (
          <div className="card col" style={{ gap: 4 }}>
            <div className="row between small"><span className="sub">You own</span><b>{held.shares} shares</b></div>
            <div className="row between small"><span className="sub">Average paid</span><b>{money(held.cost / held.shares)}</b></div>
            <div className="row between small"><span className="sub">Gain / loss</span><b className={value - held.cost >= 0 ? 'up' : 'down'}>{value - held.cost >= 0 ? '+' : ''}{fmtPts(Math.round(value - held.cost))} ({pct(held.cost ? (value - held.cost) / held.cost : 0)})</b></div>
          </div>
        )}
        <div className="zsx-trade card">
          <div className="row between">
            <span className="small sub">Shares</span>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn small" aria-label="Fewer shares" onClick={() => setN(Math.max(1, n - 1))}><Ico i={Minus} /></button>
              <input className="in" inputMode="numeric" aria-label="Number of shares" style={{ width: 64, textAlign: 'center' }} value={n} onChange={(e) => setN(Math.max(1, Math.min(100, +e.target.value.replace(/\D/g, '') || 1)))} />
              <button className="btn small" aria-label="More shares" onClick={() => setN(Math.min(100, n + 1))}><Ico i={Plus} /></button>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary grow" disabled={busy || me.points < buy.total} onClick={() => go('buy')}>Buy for {fmtPts(buy.total)}</button>
            <button className="btn grow" disabled={busy || !held || held.shares < n} onClick={() => go('sell')}>Sell for {fmtPts(held && held.shares >= n ? sell.total : 0)}</button>
          </div>
          <div className="tiny sub">Includes the {FEE * 100}% fee. Buying {n} moves the price to about {money(buy.after)}. You can trade up to 100 shares at a time.</div>
        </div>
        {!!trades.length && (
          <div className="col" style={{ gap: 4 }}>
            <div className="small sub">Your trades</div>
            {trades.slice(0, 8).map((t) => <div key={t.id} className="row between tiny"><span>{t.side === 'ipo' ? 'Founded' : t.side === 'buy' ? 'Bought' : 'Sold'} {t.shares}</span><span>{fmtPts(t.total)} aura · {timeAgo(t.at)} ago</span></div>)}
          </div>
        )}
      </div>
      {mine && edit && <SetupSheet open onClose={() => setEdit(false)} edit={c} done={() => { setEdit(false); changed() }} />}
    </Sheet>
  )
}

/** a small price line with a soft fill under it */
function Chart({ pts, up }: { pts: PricePoint[]; up: boolean }) {
  const W = 320, H = 120
  if (pts.length < 2) return <div className="zsx-chart empty tiny sub">The chart fills in as people trade.</div>
  const ys = pts.map((p) => p.price), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1
  const xy = pts.map((p, i) => [(i / (pts.length - 1)) * W, H - 8 - ((p.price - lo) / span) * (H - 16)] as const)
  const line = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ')
  const col = up ? 'var(--zsx-up)' : 'var(--zsx-down)'
  return (
    <svg className="zsx-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Price chart, ${pts.length} trades, from ${money(ys[0])} to ${money(ys[ys.length - 1])}`}>
      <defs><linearGradient id="zsxg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".35" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
      <path d={line + ` L${W} ${H} L0 ${H} Z`} fill="url(#zsxg)" />
      <path d={line} fill="none" stroke={col} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}
