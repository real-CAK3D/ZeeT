// The ZeeT Stock Exchange (ZSX): every user can open one pretend company with a 3-4 letter ticker, and anyone can
// buy and sell its shares with aura. Prices move with every trade. Nothing here is real money.
import { useEffect, useMemo, useState } from 'react'
import { Activity, Building2, ChartLine, Minus, Pencil, Plus, Search, Star, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { app, toast, refreshMe } from '../lib/app'
import { autoTicker, cleanTicker, dayChange, editCompany, FEE, loadBoard, loadHistory, loadHoldings, loadInfo, loadMyTrades, loadSparks, loadTape, maxBuy, money, nameIsClean, OPEN_COST, openCompany, pct, quote, toggleWatch, trade, watchList, type Company, type Holding, type PricePoint, type Range, type StockInfo, type Tape } from '../lib/stocks'
import { fmtPts } from '../lib/shop'
import { sfx } from '../lib/sounds'
import { Sheet, confetti, timeAgo } from './kit'
import { Ico } from './icons'

type Sort = 'top' | 'up' | 'down' | 'new' | 'watch'

export function Exchange() {
  const me = app.use((s) => s.me)!
  const [board, setBoard] = useState<Company[] | null>(null)
  const [hold, setHold] = useState<Holding[]>([])
  const [sort, setSort] = useState<Sort>('top')
  const [open, setOpen] = useState<string | null>(null)
  const [setup, setSetup] = useState(false)
  const [sparks, setSparks] = useState<Map<string, number[]>>(new Map())
  const [tape, setTape] = useState<Tape[]>([])
  const [q, setQ] = useState('')
  const [watch, setWatch] = useState<string[]>(watchList)
  const load = () => {
    loadBoard().then(setBoard).catch((e) => { toast(e.message, '⚠️'); setBoard([]) })
    loadHoldings(me.id).then(setHold)
    loadSparks().then(setSparks, () => {})
    loadTape().then(setTape, () => {})
  }
  useEffect(load, [me.id])
  // the board refreshes itself every 30 seconds while you look at it
  useEffect(() => { const t = setInterval(() => { if (!document.hidden && !open) load() }, 30000); return () => clearInterval(t) })
  const byT = useMemo(() => new Map((board || []).map((c) => [c.ticker, c])), [board])
  const mine = board?.find((c) => c.owner_id === me.id)
  const list = useMemo(() => {
    const f = q.trim().toUpperCase()
    let l = (board || []).filter((c) => !f || c.ticker.includes(f) || c.name.toUpperCase().includes(f) || c.owner_name.toUpperCase().includes(f))
    if (sort === 'watch') l = l.filter((c) => watch.includes(c.ticker))
    if (sort === 'up') l.sort((a, b) => dayChange(b) - dayChange(a))
    if (sort === 'down') l.sort((a, b) => dayChange(a) - dayChange(b))
    if (sort === 'new') l.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return l
  }, [board, sort, q, watch])
  // portfolio totals: what your shares are worth now vs what you paid
  const port = hold.map((h) => { const c = byT.get(h.ticker); const value = c ? c.price * h.shares : 0; return { h, c, value, gain: value - h.cost } })
  const worth = port.reduce((s, p) => s + p.value, 0), paid = port.reduce((s, p) => s + p.h.cost, 0)
  const index = board?.length ? board.reduce((s, c) => s + dayChange(c), 0) / board.length : 0
  const cap = (board || []).reduce((s, c) => s + c.price * c.shares_out, 0)
  const today = port.reduce((s, p) => s + (p.c ? (p.c.price - p.c.open_price) * p.h.shares : 0), 0)
  const movers = [...(board || [])].filter((c) => c.volume > 0).sort((a, b) => dayChange(b) - dayChange(a))
  const best = movers[0], worst = movers.length > 1 ? movers[movers.length - 1] : null
  const PAL = ['#8b5cf6', '#22d3ee', '#f472b6', '#facc15', '#34d399', '#fb923c', '#60a5fa']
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

      {(best || worst) && (
        <div className="zsx-movers">
          {best && dayChange(best) > 0 && <button className="card zsx-mover up" onClick={() => setOpen(best.ticker)}><span className="tiny sub">Top gainer today</span><b>{best.ticker}</b><span className="up small">{pct(dayChange(best))}</span></button>}
          {worst && dayChange(worst) < 0 && <button className="card zsx-mover down" onClick={() => setOpen(worst.ticker)}><span className="tiny sub">Biggest drop today</span><b>{worst.ticker}</b><span className="down small">{pct(dayChange(worst))}</span></button>}
        </div>
      )}

      <section className="col" style={{ gap: 8 }}>
        <h3 className="zsx-h"><Ico i={Wallet} /> Your portfolio</h3>
        {!hold.length ? <div className="card sub small">You don't own any shares yet. Tap a company below to buy some.</div> : (
          <div className="card col" style={{ gap: 10 }}>
            <div className="row between"><span className="sub small">Worth now</span><b>{fmtPts(Math.round(worth))} aura</b></div>
            <div className="row between"><span className="sub small">Today</span><b className={today >= 0 ? 'up' : 'down'}>{today >= 0 ? '+' : ''}{fmtPts(Math.round(today))}</b></div>
            <div className="row between"><span className="sub small">Paid in</span><b>{fmtPts(Math.round(paid))} aura</b></div>
            <div className="row between"><span className="sub small">Gain / loss overall</span><b className={worth - paid >= 0 ? 'up' : 'down'}>{worth - paid >= 0 ? '+' : ''}{fmtPts(Math.round(worth - paid))} ({pct(paid ? (worth - paid) / paid : 0)})</b></div>
            {worth > 0 && (
              <div className="zsx-alloc" role="img" aria-label={'What your portfolio is made of: ' + port.map((p) => `${p.h.ticker} ${Math.round((p.value / worth) * 100)}%`).join(', ')}>
                {port.map((p, i) => <span key={p.h.ticker} style={{ flex: p.value, background: PAL[i % PAL.length] }} title={`${p.h.ticker} ${Math.round((p.value / worth) * 100)}%`} />)}
              </div>
            )}
            <div className="zsx-rows">
              {port.map(({ h, c, value, gain }) => (
                <button key={h.ticker} className="zsx-row" onClick={() => setOpen(h.ticker)}>
                  <span className="zsx-tk" style={{ borderColor: PAL[port.findIndex((x) => x.h.ticker === h.ticker) % PAL.length] }}>{h.ticker}</span>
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
            {([['top', 'Biggest'], ['up', 'Gainers'], ['down', 'Losers'], ['new', 'Newest'], ['watch', 'Watching']] as const).map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}
          </div>
        </div>
        <label className="zsx-search"><Ico i={Search} /><input className="in" placeholder="Search tickers, companies or owners" aria-label="Search the board" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {!board && <div className="card sub">Loading the board…</div>}
        {board && sort === 'watch' && !list.length && <div className="card sub small">Tap the star on a stock to watch it here.</div>}
        {board && !!board.length && !!q && !list.length && <div className="card sub small">Nothing matches “{q}”.</div>}
        {board && !board.length && <div className="card sub">No companies yet. Be the first to list one.</div>}
        <div className="zsx-rows">
          {list.map((c) => (
            <button key={c.ticker} className="card zsx-row" onClick={() => setOpen(c.ticker)}>
              <span className="zsx-tk">{c.ticker}</span>
              <span className="grow" style={{ minWidth: 0 }}><b className="small ellipsis">{c.name}</b><div className="tiny sub ellipsis">by {c.owner_name}</div></span>
              <Spark pts={sparks.get(c.ticker)} />
              <span className="col" style={{ alignItems: 'flex-end' }}><b className="small">{money(c.price)}</b><span className={'zsx-chg tiny ' + (dayChange(c) >= 0 ? 'up' : 'down')}>{pct(dayChange(c))}</span></span>
            </button>
          ))}
        </div>
      </section>

      {!!tape.length && (
        <section className="col" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={Activity} /> Live trades</h3>
          <div className="card zsx-tape">
            {tape.map((t, i) => (
              <button key={i} className="zsx-tape-row" onClick={() => byT.get(t.ticker) && setOpen(t.ticker)}>
                <span className={'zsx-side ' + t.side}>{t.side === 'ipo' ? 'LISTED' : t.side === 'buy' ? 'BUY' : 'SELL'}</span>
                <b>{t.ticker}</b><span className="grow tiny sub">{t.shares} {t.shares === 1 ? 'share' : 'shares'} at {money(t.price)}</span>
                <span className="tiny sub">{timeAgo(t.at)} ago</span>
              </button>
            ))}
            <div className="tiny sub" style={{ marginTop: 6 }}>Trades are anonymous: the tape never shows who traded.</div>
          </div>
        </section>
      )}

      <SetupSheet open={setup} onClose={() => setSetup(false)} done={() => { setSetup(false); load(); refreshMe() }} />
      {open && byT.get(open) && <StockSheet c={byT.get(open)!} held={hold.find((h) => h.ticker === open)} mine={byT.get(open)!.owner_id === me.id} watching={watch.includes(open)} onWatch={() => { toggleWatch(open); setWatch(watchList()) }} onClose={() => setOpen(null)} changed={() => { load(); refreshMe() }} />}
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
function StockSheet({ c, held, mine, watching, onWatch, onClose, changed }: { c: Company; held?: Holding; mine: boolean; watching: boolean; onWatch: () => void; onClose: () => void; changed: () => void }) {
  const me = app.use((s) => s.me)!
  const [hist, setHist] = useState<PricePoint[]>([])
  const [n, setN] = useState(1)
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [trades, setTrades] = useState<Awaited<ReturnType<typeof loadMyTrades>>>([])
  const [range, setRange] = useState<Range>(7)
  const [info, setInfo] = useState<StockInfo | null>(null)
  useEffect(() => { loadHistory(c.ticker, range).then(setHist) }, [c.ticker, c.price, range])
  useEffect(() => { loadInfo(c.ticker).then(setInfo, () => {}); loadMyTrades(me.id).then((t) => setTrades(t.filter((x) => x.ticker === c.ticker))) }, [c.ticker, c.price])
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
          <div className="row" style={{ gap: 6 }}>
            <button className={'iconbtn' + (watching ? ' on' : '')} aria-pressed={watching} aria-label={watching ? 'Stop watching ' + c.ticker : 'Watch ' + c.ticker} onClick={onWatch}><Ico i={Star} /></button>
            {mine && <button className="btn small" onClick={() => setEdit(true)}><Ico i={Pencil} /> Edit</button>}
          </div>
        </div>
        {c.blurb && <div className="small">{c.blurb}</div>}
        <div className="seg small zsx-range" role="tablist" aria-label="Chart range">
          {([[1, '1D'], [7, '1W'], [30, '1M'], [3650, 'All']] as const).map(([d, l]) => <button key={d} role="tab" aria-selected={range === d} className={range === d ? 'on' : ''} onClick={() => setRange(d)}>{l}</button>)}
        </div>
        <Chart pts={hist} up={hist.length < 2 || hist[hist.length - 1].price >= hist[0].price} ref0={range === 1 ? c.open_price : undefined} />
        <div className="zsx-stats">
          <span><i>Open</i>{money(c.open_price)}</span><span><i>High</i>{money(c.high)}</span><span><i>Low</i>{money(c.low)}</span>
          <span><i>Volume</i>{c.volume}</span><span><i>Shares out</i>{c.shares_out}</span><span><i>Market cap</i>{fmtPts(Math.round(c.price * c.shares_out))}</span>
          {info && <>
            <span><i>1 week</i><b className={info.week_ago && c.price >= info.week_ago ? 'up' : 'down'}>{info.week_ago ? pct((c.price - info.week_ago) / info.week_ago) : '—'}</b></span>
            <span><i>1 month</i><b className={info.month_ago && c.price >= info.month_ago ? 'up' : 'down'}>{info.month_ago ? pct((c.price - info.month_ago) / info.month_ago) : '—'}</b></span>
            <span><i>Holders</i>{info.holders}</span>
            <span><i>All-time high</i>{info.ath != null ? money(info.ath) : '—'}</span>
            <span><i>All-time low</i>{info.atl != null ? money(info.atl) : '—'}</span>
            <span><i>Trades</i>{info.trades}{info.trades_today ? ` (${info.trades_today} today)` : ''}</span>
          </>}
        </div>
        <div className="tiny sub">Listed by {c.owner_name} · {new Date(c.created_at).toLocaleDateString()}</div>
        {mine && info?.fees_earned != null && <div className="card small row between"><span className="sub">Fees you’ve earned from people trading {c.ticker}</span><b className="up">+{fmtPts(info.fees_earned)} aura</b></div>}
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
              <button className="btn small ghost" onClick={() => setN(Math.max(1, maxBuy(c.price, me.points)))} title="As many as you can afford">Max</button>
              {held && <button className="btn small ghost" onClick={() => setN(Math.min(100, held.shares))} title="Everything you own (up to 100)">All mine</button>}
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
function Chart({ pts, up, ref0 }: { pts: PricePoint[]; up: boolean; ref0?: number }) {
  const W = 320, H = 120
  if (pts.length < 2) return <div className="zsx-chart empty tiny sub">The chart fills in as people trade.</div>
  const ys = pts.map((p) => p.price), lo = Math.min(...ys, ref0 ?? Infinity), hi = Math.max(...ys, ref0 ?? -Infinity), span = hi - lo || 1
  const xy = pts.map((p, i) => [(i / (pts.length - 1)) * W, H - 8 - ((p.price - lo) / span) * (H - 16)] as const)
  const line = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ')
  const col = up ? 'var(--zsx-up)' : 'var(--zsx-down)'
  return (
    <div className="zsx-chartbox">
    <span className="zsx-hilo hi">{money(hi)}</span><span className="zsx-hilo lo">{money(lo)}</span>
    <svg className="zsx-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Price chart, ${pts.length} trades, from ${money(ys[0])} to ${money(ys[ys.length - 1])}`}>
      <defs><linearGradient id="zsxg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".35" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
      <path d={line + ` L${W} ${H} L0 ${H} Z`} fill="url(#zsxg)" />
      {ref0 != null && <line x1="0" x2={W} y1={H - 8 - ((ref0 - lo) / span) * (H - 16)} y2={H - 8 - ((ref0 - lo) / span) * (H - 16)} stroke="currentColor" strokeOpacity=".35" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
      <path d={line} fill="none" stroke={col} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    </div>
  )
}

/** a tiny 7-day line for a board row */
function Spark({ pts }: { pts?: number[] }) {
  if (!pts || pts.length < 2) return <span className="zsx-spark" aria-hidden />
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1
  const d = pts.map((p, i) => (i ? 'L' : 'M') + ((i / (pts.length - 1)) * 56).toFixed(1) + ' ' + (18 - ((p - lo) / span) * 16).toFixed(1)).join(' ')
  return <svg className="zsx-spark" viewBox="0 0 56 20" aria-hidden><path d={d} fill="none" stroke={pts[pts.length - 1] >= pts[0] ? 'var(--zsx-up)' : 'var(--zsx-down)'} strokeWidth="1.6" strokeLinejoin="round" /></svg>
}
