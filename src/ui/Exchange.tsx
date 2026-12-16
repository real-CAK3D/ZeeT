// The ZeeT Stock Exchange (ZSX). Live: prices tick every 15 seconds on the server, around each company's fair value,
// with house companies, market-maker bots, headlines and small daily dividends. Everything is bought with ZeeTCoin.
// The market mood follows the real gang: how many people are online and whether they're buying or selling.
// On top of that the market runs in cycles (a bull run, bear vibes or chill, a few hours each), now and then one
// headline moves a whole sector, and you can set auto-sells (stop-loss / take-profit) that fill on the tick.
// Nothing here is real money.
import { useEffect, useMemo, useState } from 'react'
import { Activity, BellRing, Building2, ChartLine, CirclePause, Coins, Crown, Handshake, Minus, Newspaper, Pencil, Plus, Radio, Search, Star, Trash2, TrendingDown, TrendingUp, Users, Wallet } from 'lucide-react'
import { app, toast, refreshMe } from '../lib/app'
import { answerBuyout, buyHouseCompany, buyoutMin, BUYOUT_LEVEL, cancelBuyout, dayLimits, isPaused, loadBuyouts, offerBuyout, type Buyout, cancelOrder, loadOrders, setOrder, type Order, autoTicker, cleanTicker, dayChange, editCompany, FEE, limitOf, loadBoard, loadHoldings, loadInfo, loadMarket, loadMyTrades, loadSparks, maxBuy, money, nameIsClean, OPEN_COST, openCompany, pct, quote, toggleWatch, trade, watchList, yearlyYield, type Company, type Holding, type Market, type Range, type StockInfo } from '../lib/stocks'
import { fmtZc } from '../lib/wallet'
import { sfx } from '../lib/sounds'
import { Sheet, confetti, timeAgo } from './kit'
import { Ico, ZeetCoin } from './icons'
import { RangeTabs, ZsxChart } from './ZsxChart'
import { levelFor } from '../lib/theme'

type Sort = 'top' | 'up' | 'down' | 'yield' | 'new' | 'watch'
const ZC = () => <Ico i={ZeetCoin} />

export function Exchange() {
  const me = app.use((s) => s.me)!
  const [board, setBoard] = useState<Company[] | null>(null)
  const [mkt, setMkt] = useState<Market | null>(null)
  const [hold, setHold] = useState<Holding[]>([])
  const [sort, setSort] = useState<Sort>('top')
  const [open, setOpen] = useState<string | null>(null)
  const [setup, setSetup] = useState(false)
  const [sparks, setSparks] = useState<Map<string, number[]>>(new Map())
  const [q, setQ] = useState('')
  const [watch, setWatch] = useState<string[]>(watchList)
  const [range, setRange] = useState<Range>('1D')
  const [, setNow] = useState(0)
  const [offers, setOffers] = useState<Buyout[]>([])
  const load = () => {
    loadBoard().then(setBoard).catch((e) => { toast(e.message, '⚠️'); setBoard([]) })
    loadMarket().then(setMkt, () => {})
    loadHoldings(me.id).then(setHold)
    loadBuyouts().then(setOffers, () => {})
  }
  // a buyout alert opens the company it's about
  useEffect(() => {
    const t = sessionStorage.getItem('zeet:zsx-open')
    if (t) { sessionStorage.removeItem('zeet:zsx-open'); setOpen(t.toUpperCase()) }
    const on = (e: Event) => { sessionStorage.removeItem('zeet:zsx-open'); setOpen(String((e as CustomEvent).detail).toUpperCase()); load() }
    window.addEventListener('zeet:zsx-open', on)
    return () => window.removeEventListener('zeet:zsx-open', on)
  }, [])
  useEffect(() => { load(); loadSparks().then(setSparks, () => {}) }, [me.id])
  // the market ticks every 15 seconds; follow it while you're looking
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load() }, 15000); return () => clearInterval(t) }, [me.id])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  const byT = useMemo(() => new Map((board || []).map((c) => [c.ticker, c])), [board])
  const mine = board?.find((c) => c.owner_id === me.id && !c.house)
  const mineBig = board?.find((c) => c.owner_id === me.id && c.house)
  const pending = offers.filter((o) => o.status === 'pending')
  const recent = offers.filter((o) => o.status !== 'pending').slice(0, 3)
  const answer = async (o: Buyout, yes: boolean) => {
    if (yes && !confirm(`Sell ${o.ticker} to ${o.buyer_name} for ${fmtZc(o.offer)} ZeeTCoin? They become the owner and get the fee cut from now on.`)) return
    try { await answerBuyout(o.id, yes); sfx(yes ? 'coins' : 'tick'); toast(yes ? `Sold ${o.ticker} for ${fmtZc(o.offer)} ZeeTCoin` : `You kept ${o.ticker}`, yes ? '🤝' : '👍'); if (yes) confetti(); load(); refreshMe() } catch (e: any) { toast(e.message, '⚠️'); load() }
  }
  const list = useMemo(() => {
    const f = q.trim().toUpperCase()
    let l = (board || []).filter((c) => !f || c.ticker.includes(f) || c.name.toUpperCase().includes(f) || c.owner_name.toUpperCase().includes(f) || (c.sector || '').toUpperCase().includes(f))
    if (sort === 'watch') l = l.filter((c) => watch.includes(c.ticker))
    if (sort === 'up') l = [...l].sort((a, b) => dayChange(b) - dayChange(a))
    if (sort === 'down') l = [...l].sort((a, b) => dayChange(a) - dayChange(b))
    if (sort === 'yield') l = [...l].filter((c) => c.div_rate > 0).sort((a, b) => b.div_rate - a.div_rate)
    if (sort === 'new') l = [...l].sort((a, b) => b.created_at.localeCompare(a.created_at))
    return l
  }, [board, sort, q, watch])
  const port = hold.map((h) => { const c = byT.get(h.ticker); const value = c ? c.price * h.shares : 0; return { h, c, value, gain: value - h.cost } })
  const worth = port.reduce((s, p) => s + p.value, 0), paid = port.reduce((s, p) => s + p.h.cost, 0)
  const today = port.reduce((s, p) => s + (p.c ? (p.c.price - p.c.open_price) * p.h.shares : 0), 0)
  const movers = [...(board || [])].sort((a, b) => dayChange(b) - dayChange(a))
  const best = movers[0], worst = movers.length > 1 ? movers[movers.length - 1] : null
  const PAL = ['#8b5cf6', '#22d3ee', '#f472b6', '#facc15', '#34d399', '#fb923c', '#60a5fa']
  const idxCh = mkt && mkt.open ? (mkt.idx - mkt.open) / mkt.open : 0
  const fresh = !!mkt?.at && Date.now() - new Date(mkt.at).getTime() < 60000
  return (
    <div className="col zsx" style={{ gap: 14 }}>
      <section className="card zsx-market">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <div className="tiny sub row" style={{ gap: 6 }}>ZSX index {fresh ? <span className="zsx-live"><i /> LIVE</span> : <span className="tiny sub">market paused</span>}</div>
            <div className="zsx-price">{mkt ? money(mkt.idx) : '…'}</div>
            {mkt && <div className={'small ' + (idxCh >= 0 ? 'up' : 'down')}><Ico i={idxCh >= 0 ? TrendingUp : TrendingDown} /> {idxCh >= 0 ? '+' : ''}{money(mkt.idx - mkt.open)} ({pct(idxCh)}) today</div>}
          </div>
          {mkt && (
            <div className="zsx-daybox tiny">
              <span>Open <b>{money(mkt.open)}</b></span>
              <span>Day high <b className="up">{money(mkt.high)}</b></span>
              <span>Day low <b className="down">{money(mkt.low)}</b></span>
            </div>
          )}
        </div>
        <RangeTabs value={range} onChange={setRange} />
        <ZsxChart ticker="ZSX" range={range} refPrice={range === '1D' || range === '1H' ? mkt?.open : undefined} />
        {mkt && (
          <div className="zsx-breadth tiny">
            <span><b className="up">{mkt.up}</b> up · <b className="down">{mkt.down}</b> down</span>
            <span><Ico i={Users} /> {mkt.active} online · gang mood <b className={mkt.mood >= 0 ? 'up' : 'down'}>{mkt.mood >= 0 ? '+' : ''}{mkt.mood.toFixed(2)}% a day</b></span>
          </div>
        )}
        {mkt?.cycle && (
          <div className={'zsx-cycle tiny ' + mkt.cycle}>
            <Ico i={mkt.cycle === 'bull' ? TrendingUp : mkt.cycle === 'bear' ? TrendingDown : Activity} />{' '}
            <b>{mkt.cycle === 'bull' ? 'Bull run' : mkt.cycle === 'bear' ? 'Bear vibes' : 'Chill market'}</b>
            {' · '}
            {mkt.cycle === 'bull' ? 'the whole market leans up' : mkt.cycle === 'bear' ? 'the whole market leans down' : 'no big lean either way'}
            {mkt.cycle_until && new Date(mkt.cycle_until).getTime() > Date.now() ? ` for about ${Math.max(1, Math.round((new Date(mkt.cycle_until).getTime() - Date.now()) / 3600000))} more hour${Math.round((new Date(mkt.cycle_until).getTime() - Date.now()) / 3600000) > 1 ? 's' : ''}` : ''}
          </div>
        )}
        <div className="tiny sub">The ZSX index follows the {(board || []).filter((c) => c.house).length} big ZSX-listed companies, starting from 1,000. Prices tick every 15 seconds. When more of the gang is online and buying, the whole market leans up; when people sell, it leans down. The market also runs in cycles of a few hours, and some headlines move a whole sector at once.</div>
      </section>

      {mkt && (
        <section className="card col" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={Coins} /> The gang today</h3>
          <div className="zsx-flows">
            <span><i>Put in</i><b><ZC /> {fmtZc(mkt.today.in)}</b></span>
            <span><i>Cashed out</i><b><ZC /> {fmtZc(mkt.today.out)}</b></span>
            <span><i>Dividends paid</i><b className="up"><ZC /> {fmtZc(mkt.today.divs)}</b></span>
            <span><i>Trades</i><b>{mkt.today.trades} by {mkt.today.traders} {mkt.today.traders === 1 ? 'person' : 'people'}</b></span>
          </div>
          {!!mkt.divs.length && (
            <div className="zsx-divs tiny">
              {mkt.divs.slice(0, 4).map((d, i) => <span key={i}><b>{d.ticker}</b> paid {money(d.per_share)}/share · <ZC /> {fmtZc(d.total)} to {d.holders} {d.holders === 1 ? 'holder' : 'holders'} · {timeAgo(d.at)} ago</span>)}
            </div>
          )}
          <div className="tiny sub">Only real people count here, not the market-maker bots.</div>
        </section>
      )}

      {(best || worst) && (
        <div className="zsx-movers">
          {best && dayChange(best) > 0 && <button className="card zsx-mover up" onClick={() => setOpen(best.ticker)}><span className="tiny sub">Top gainer today</span><b>{best.ticker}</b><span className="up small">{pct(dayChange(best))}</span></button>}
          {worst && dayChange(worst) < 0 && <button className="card zsx-mover down" onClick={() => setOpen(worst.ticker)}><span className="tiny sub">Biggest drop today</span><b>{worst.ticker}</b><span className="down small">{pct(dayChange(worst))}</span></button>}
        </div>
      )}

      {!!mkt?.news.length && (
        <section className="col" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={Newspaper} /> Headlines</h3>
          <div className="card zsx-news">
            {mkt.news.slice(0, 6).map((n, i) => (
              <button key={i} className="zsx-news-row" onClick={() => byT.get(n.ticker) && setOpen(n.ticker)}>
                <span className="zsx-tk sm">{n.ticker}</span>
                <span className="grow small">{n.headline}</span>
                <span className={'tiny ' + (n.move >= 0 ? 'up' : 'down')}>{n.move >= 0 ? '▲' : '▼'} {Math.abs(n.move * 100).toFixed(1)}%</span>
                <span className="tiny sub">{timeAgo(n.at)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {(!!pending.length || !!recent.length) && (
        <section className="col" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={Handshake} /> Buyout offers</h3>
          <div className="card col zsx-offers" style={{ gap: 8 }}>
            {pending.map((o) => (
              <div key={o.id} className="row between wrap" style={{ gap: 8 }}>
                <span className="small grow">{o.mine ? <>You offered <b><ZC /> {fmtZc(o.offer)}</b> for <b>{o.ticker}</b> · waiting on {o.seller_name}</> : <><b>{o.buyer_name}</b> wants to buy <b>{o.ticker}</b> for <b><ZC /> {fmtZc(o.offer)}</b></>}</span>
                {o.mine ? (
                  <button className="btn small" onClick={async () => { try { await cancelBuyout(o.id); toast('Offer cancelled. Your coins are back', '↩️'); load(); refreshMe() } catch (e: any) { toast(e.message, '⚠️') } }}>Cancel</button>
                ) : (
                  <span className="row" style={{ gap: 6 }}>
                    <button className="btn small primary" onClick={() => answer(o, true)}>Take it</button>
                    <button className="btn small" onClick={() => answer(o, false)}>Nah, keep it</button>
                  </span>
                )}
              </div>
            ))}
            {recent.map((o) => (
              <div key={o.id} className="tiny sub">{o.ticker} · {o.mine ? 'your offer' : `${o.buyer_name}'s offer`} of {fmtZc(o.offer)} ZC was {o.status === 'accepted' ? 'taken' : o.status === 'denied' ? 'turned down' : o.status === 'expired' ? 'never answered' : 'cancelled'}</div>
            ))}
            <div className="tiny sub">Offered coins are held until the owner answers. A no, a cancel or 3 days with no answer sends them back.</div>
          </div>
        </section>
      )}

      <section className="col" style={{ gap: 8 }}>
        <h3 className="zsx-h"><Ico i={Wallet} /> Your portfolio</h3>
        {!hold.length ? <div className="card sub small">You don't own any shares yet. Tap a company below to buy some with ZeeTCoin.</div> : (
          <div className="card col" style={{ gap: 10 }}>
            <div className="row between"><span className="sub small">Worth now</span><b><ZC /> {fmtZc(worth)}</b></div>
            <div className="row between"><span className="sub small">Today</span><b className={today >= 0 ? 'up' : 'down'}>{today >= 0 ? '+' : ''}{fmtZc(today)}</b></div>
            <div className="row between"><span className="sub small">Paid in</span><b><ZC /> {fmtZc(paid)}</b></div>
            <div className="row between"><span className="sub small">Gain / loss overall</span><b className={worth - paid >= 0 ? 'up' : 'down'}>{worth - paid >= 0 ? '+' : ''}{fmtZc(worth - paid)} ({pct(paid ? (worth - paid) / paid : 0)})</b></div>
            {worth > 0 && (
              <div className="zsx-alloc" role="img" aria-label={'What your portfolio is made of: ' + port.map((p) => `${p.h.ticker} ${Math.round((p.value / worth) * 100)}%`).join(', ')}>
                {port.map((p, i) => <span key={p.h.ticker} style={{ flex: p.value, background: PAL[i % PAL.length] }} title={`${p.h.ticker} ${Math.round((p.value / worth) * 100)}%`} />)}
              </div>
            )}
            <div className="zsx-rows">
              {port.map(({ h, c, value, gain }, i) => (
                <button key={h.ticker} className="zsx-row" onClick={() => setOpen(h.ticker)}>
                  <span className="zsx-tk" style={{ borderColor: PAL[i % PAL.length] }}>{h.ticker}</span>
                  <span className="grow tiny sub">{h.shares} shares · avg {money(h.cost / h.shares)}</span>
                  <span className="col" style={{ alignItems: 'flex-end' }}><b className="small">{fmtZc(value)}</b><span className={'tiny ' + (gain >= 0 ? 'up' : 'down')}>{gain >= 0 ? '+' : ''}{fmtZc(gain)}</span></span>
                  {!c && <span className="tiny sub">closed</span>}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="col" style={{ gap: 8 }}>
        <div className="row between wrap" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={ChartLine} /> The board</h3>
          <div className="seg small seg-wrap">
            {([['top', 'Biggest'], ['up', 'Gainers'], ['down', 'Losers'], ['yield', 'Dividends'], ['new', 'Newest'], ['watch', 'Watching']] as const).map(([k, l]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>)}
          </div>
        </div>
        <label className="zsx-search"><Ico i={Search} /><input className="in" placeholder="Search tickers, companies, owners or sectors" aria-label="Search the board" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {!board && <div className="card sub">Cooking up the board…</div>}
        {board && sort === 'watch' && !list.length && <div className="card sub small">Tap the star on a stock to watch it here.</div>}
        {board && !!board.length && !!q && !list.length && <div className="card sub small">Nothing matches “{q}”.</div>}
        <div className="zsx-rows">
          {list.map((c) => (
            <button key={c.ticker} className="card zsx-row" onClick={() => setOpen(c.ticker)}>
              <span className="zsx-tk">{c.ticker}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <b className="small ellipsis">{c.name}</b>
                <div className="tiny sub ellipsis">{c.house ? c.sector + (c.owner_id ? ' · owned by ' + c.owner_name : '') : 'by ' + c.owner_name}{c.div_rate > 0 ? ` · ${(yearlyYield(c) * 100).toFixed(1)}% a year` : ''}</div>
                {(isPaused(c) || (c.for_sale && !c.owner_id)) && (
                  <div className="row" style={{ gap: 4, marginTop: 2 }}>
                    {isPaused(c) && <span className="zsx-flag paused"><Ico i={CirclePause} /> Paused</span>}
                    {c.for_sale && !c.owner_id && <span className="zsx-flag sale"><Ico i={Crown} /> For sale</span>}
                  </div>
                )}
              </span>
              <Spark pts={sparks.get(c.ticker)} />
              <span className="col" style={{ alignItems: 'flex-end' }}><b className="small">{money(c.price)}</b><span className={'zsx-chg tiny ' + (dayChange(c) >= 0 ? 'up' : 'down')}>{pct(dayChange(c))}</span></span>
            </button>
          ))}
        </div>
      </section>

      {!!mkt?.tape.length && (
        <section className="col" style={{ gap: 8 }}>
          <h3 className="zsx-h"><Ico i={Activity} /> Live trades</h3>
          <div className="card zsx-tape">
            {mkt.tape.map((t, i) => (
              <button key={i} className="zsx-tape-row" onClick={() => byT.get(t.ticker) && setOpen(t.ticker)}>
                <span className={'zsx-side ' + t.side}>{t.side === 'ipo' ? 'LISTED' : t.side === 'buy' ? 'BUY' : t.side === 'buyout' ? 'BOUGHT OUT' : 'SELL'}</span>
                <b>{t.ticker}</b><span className="grow tiny sub">{t.shares} {t.shares === 1 ? 'share' : 'shares'} at {money(t.price)}</span>
                <span className="tiny sub">{timeAgo(t.at)} ago</span>
              </button>
            ))}
            <div className="tiny sub" style={{ marginTop: 6 }}><Ico i={Radio} /> Trades are anonymous. Market-maker bots trade too, so there's always action.</div>
          </div>
        </section>
      )}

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
            <div className="small">Start your own company and list it on the ZSX next to the big names. Pick a name and a 3 or 4 letter ticker. It costs {OPEN_COST} ZeeTCoin for 50 founder shares at 10 each, and you get a cut of the fee every time someone else trades it.</div>
            <button className="btn primary" onClick={() => setSetup(true)} disabled={+(me.zc || 0) < OPEN_COST}><Ico i={Plus} /> {+(me.zc || 0) < OPEN_COST ? `Need ${OPEN_COST} ZeeTCoin` : 'Start a company'}</button>
          </div>
        )}
        {mineBig && (
          <button className="card zsx-row zsx-mine" onClick={() => setOpen(mineBig.ticker)}>
            <span className="zsx-tk big">{mineBig.ticker}</span>
            <span className="grow"><b><Ico i={Crown} /> {mineBig.name}</b><div className="tiny sub">Your big ZSX company · you get a cut of every trade</div></span>
            <span className="col" style={{ alignItems: 'flex-end' }}><b>{money(mineBig.price)}</b><span className={'tiny ' + (dayChange(mineBig) >= 0 ? 'up' : 'down')}>{pct(dayChange(mineBig))}</span></span>
          </button>
        )}
        <div className="tiny sub">
          Buyouts: at level {BUYOUT_LEVEL.gang} you can offer to buy someone's company, and they can take it or turn it down. At level {BUYOUT_LEVEL.house} you can buy one of the big companies marked For sale. One gang company and one big company each. ZEET is never for sale.
        </div>
      </section>

      <div className="card tiny sub">Pretend stocks for fun, bought with ZeeTCoin. Prices drift around what each company is worth and can't be crashed or pumped: big ZSX companies move at most 20% from the open in a day, gang companies 50% down or 100% up. Hit the limit and trading on that stock pauses for 15 minutes. Each trade has a {FEE * 100}% fee, and you can make 20 trades a minute. Some companies pay a small dividend every day. None of this is real money.</div>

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
        <div className="tiny sub">No swears or mean words in names. {edit ? '' : `Opening costs ${OPEN_COST} ZeeTCoin for 50 founder shares at 10 each.`}</div>
        <button className="btn primary" disabled={!ok || busy} onClick={go}>{busy ? 'Saving…' : edit ? 'Save' : `List ${ticker || '…'} for ${OPEN_COST} ZeeTCoin`}</button>
      </div>
    </Sheet>
  )
}

/** one stock: live chart, numbers, your position, buy and sell */
function StockSheet({ c, held, mine, watching, onWatch, onClose, changed }: { c: Company; held?: Holding; mine: boolean; watching: boolean; onWatch: () => void; onClose: () => void; changed: () => void }) {
  const me = app.use((s) => s.me)!
  const zc = +(me.zc || 0)
  const [n, setN] = useState(1)
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [trades, setTrades] = useState<Awaited<ReturnType<typeof loadMyTrades>>>([])
  const [range, setRange] = useState<Range>('1D')
  const [info, setInfo] = useState<StockInfo | null>(null)
  const [poke, setPoke] = useState(0)
  const lim = limitOf(c)
  useEffect(() => { loadInfo(c.ticker).then(setInfo, () => {}); loadMyTrades(me.id).then((t) => setTrades(t.filter((x) => x.ticker === c.ticker))) }, [c.ticker, poke])
  const buy = quote(c, 'buy', n), sell = quote(c, 'sell', Math.min(n, held?.shares || 0))
  const ch = dayChange(c)
  async function go(side: 'buy' | 'sell') {
    setBusy(true)
    try {
      const r = await trade(c.ticker, side, n, c.price)
      sfx(side === 'buy' ? 'coins' : 'coin')
      toast(side === 'buy' ? `Bought ${n} ${c.ticker} for ${fmtZc(+r.total)} ZeeTCoin` : `Sold ${n} ${c.ticker} for ${fmtZc(+r.total)} ZeeTCoin`, side === 'buy' ? '📈' : '💰')
      changed(); setPoke((p) => p + 1)
    } catch (e: any) { sfx('oops'); toast(e.message, '⚠️') }
    setBusy(false)
  }
  const value = held ? held.shares * c.price : 0
  return (
    <Sheet open onClose={onClose} title={`${c.ticker} · ${c.name}`} portal>
      <div className="col zsx" style={{ gap: 12 }}>
        <div className="row between">
          <div><div className="zsx-price">{money(c.price)} <span className="tiny sub">ZC</span></div><div className={'small ' + (ch >= 0 ? 'up' : 'down')}>{ch >= 0 ? '+' : ''}{money(c.price - c.open_price)} ({pct(ch)}) today</div></div>
          <div className="row" style={{ gap: 6 }}>
            <button className={'iconbtn' + (watching ? ' on' : '')} aria-pressed={watching} aria-label={watching ? 'Stop watching ' + c.ticker : 'Watch ' + c.ticker} onClick={onWatch}><Ico i={Star} /></button>
            {mine && <button className="btn small" onClick={() => setEdit(true)}><Ico i={Pencil} /> Edit</button>}
          </div>
        </div>
        {c.blurb && <div className="small">{c.blurb}</div>}
        <RangeTabs value={range} onChange={setRange} />
        <ZsxChart ticker={c.ticker} range={range} refPrice={range === '1D' || range === '1H' ? c.open_price : undefined} poke={poke} />
        <div className="zsx-stats">
          <span><i>Open</i>{money(c.open_price)}</span><span><i>Day high</i><b className="up">{money(c.high)}</b></span><span><i>Day low</i><b className="down">{money(c.low)}</b></span>
          <span><i>Volume today</i>{c.volume.toLocaleString()}</span><span><i>Sector</i>{c.sector || 'Gang'}</span>
          <span><i>Dividend</i>{c.div_rate > 0 ? `${(yearlyYield(c) * 100).toFixed(1)}% a year` : 'None'}</span>
          {info && <>
            <span><i>1 week</i><b className={info.week_ago && c.price >= info.week_ago ? 'up' : 'down'}>{info.week_ago ? pct((c.price - info.week_ago) / info.week_ago) : '—'}</b></span>
            <span><i>1 month</i><b className={info.month_ago && c.price >= info.month_ago ? 'up' : 'down'}>{info.month_ago ? pct((c.price - info.month_ago) / info.month_ago) : '—'}</b></span>
            <span><i>Gang holders</i>{info.holders}</span>
            <span><i>All-time high</i>{info.ath != null ? money(info.ath) : '—'}</span>
            <span><i>All-time low</i>{info.atl != null ? money(info.atl) : '—'}</span>
            <span><i>Gang trades</i>{info.trades}{info.trades_today ? ` (${info.trades_today} today)` : ''}</span>
          </>}
        </div>
        <div className="tiny sub">{c.house ? 'A big ZSX-listed company' : `Listed by ${c.owner_name}`} · {new Date(c.created_at).toLocaleDateString()}</div>
        {isPaused(c) && (
          <div className="card small zsx-paused"><Ico i={CirclePause} /> Trading on {c.ticker} is paused for about {Math.max(1, Math.ceil((new Date(c.halt_until!).getTime() - Date.now()) / 60000))} more min. It moved {Math.round(dayLimits(c).down * 100)}% or more from today's open, so the ZSX is letting it cool off.</div>
        )}
        <Ownership c={c} mine={mine} changed={changed} />
        {mine && info?.fees_earned != null && <div className="card small row between"><span className="sub">Fees you’ve earned from people trading {c.ticker}</span><b className="up">+{fmtZc(info.fees_earned)} ZC</b></div>}
        {held && (
          <div className="card col" style={{ gap: 4 }}>
            <div className="row between small"><span className="sub">You own</span><b>{held.shares} shares</b></div>
            <div className="row between small"><span className="sub">Average paid</span><b>{money(held.cost / held.shares)}</b></div>
            <div className="row between small"><span className="sub">Gain / loss</span><b className={value - held.cost >= 0 ? 'up' : 'down'}>{value - held.cost >= 0 ? '+' : ''}{fmtZc(value - held.cost)} ({pct(held.cost ? (value - held.cost) / held.cost : 0)})</b></div>
            {c.div_rate > 0 && <div className="row between small"><span className="sub">Dividend, about</span><b className="up">+{fmtZc(Math.min(200, held.shares * c.price * c.div_rate))} ZC a day</b></div>}
          </div>
        )}
        {held && <AutoSell c={c} held={held} />}
        <div className="zsx-trade card">
          <div className="row between wrap">
            <span className="small sub">Shares</span>
            <div className="row" style={{ gap: 6 }}>
              <button className="btn small" aria-label="Fewer shares" onClick={() => setN(Math.max(1, n - 1))}><Ico i={Minus} /></button>
              <input className="in" inputMode="numeric" aria-label="Number of shares" style={{ width: 64, textAlign: 'center' }} value={n} onChange={(e) => setN(Math.max(1, Math.min(lim, +e.target.value.replace(/\D/g, '') || 1)))} />
              <button className="btn small" aria-label="More shares" onClick={() => setN(Math.min(lim, n + 1))}><Ico i={Plus} /></button>
              <button className="btn small ghost" onClick={() => setN(Math.max(1, maxBuy(c, zc)))} title="As many as you can afford">Max</button>
              {held && <button className="btn small ghost" onClick={() => setN(Math.min(lim, held.shares))} title={`Everything you own (up to ${lim})`}>All mine</button>}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary grow" disabled={busy || isPaused(c) || zc < buy.total} onClick={() => go('buy')}>Buy for <ZC /> {fmtZc(buy.total)}</button>
            <button className="btn grow" disabled={busy || isPaused(c) || !held || held.shares < n} onClick={() => go('sell')}>Sell for <ZC /> {fmtZc(held && held.shares >= n ? sell.total : 0)}</button>
          </div>
          <div className="tiny sub">You have <ZC /> {fmtZc(zc)}. Includes the {FEE * 100}% fee. Buying {n} moves the price to about {money(buy.after)}. Up to {lim} shares a trade.</div>
        </div>
        {!!trades.length && (
          <div className="col" style={{ gap: 4 }}>
            <div className="small sub">Your trades and dividends</div>
            {trades.slice(0, 10).map((t) => <div key={t.id} className="row between tiny"><span>{t.side === 'ipo' ? 'Founded with' : t.side === 'buyout' ? 'Bought the whole company' : t.side === 'buy' ? 'Bought' : t.side === 'div' ? 'Dividend on' : 'Sold'}{t.side === 'buyout' ? '' : ' ' + t.shares}</span><span className={t.side === 'div' ? 'up' : ''}>{fmtZc(+t.total)} ZC · {timeAgo(t.at)} ago</span></div>)}
          </div>
        )}
      </div>
      {mine && edit && <SetupSheet open onClose={() => setEdit(false)} edit={c} done={() => { setEdit(false); changed() }} />}
    </Sheet>
  )
}

/** who owns it, and how to buy the whole company: the house sells a few big ones, anyone else's needs an offer they say yes to */
function Ownership({ c, mine, changed }: { c: Company; mine: boolean; changed: () => void }) {
  const me = app.use((s) => s.me)!
  const lvl = levelFor(me.xp || 0)
  const zc = +(me.zc || 0)
  const min = buyoutMin(c)
  const [amt, setAmt] = useState(String(min))
  const [busy, setBusy] = useState(false)
  if (c.ticker === 'ZEET') return <div className="tiny sub"><Ico i={Crown} /> ZeeT Corp runs the ZSX, so it's never for sale.</div>
  if (mine) return <div className="tiny sub"><Ico i={Crown} /> You own {c.ticker}. Anyone at level {c.house ? BUYOUT_LEVEL.house : BUYOUT_LEVEL.gang}+ can send you an offer, and you decide.</div>
  if (c.house && c.for_sale && !c.owner_id) {
    const need = c.sale_level || BUYOUT_LEVEL.house, price = c.sale_price || 0
    return (
      <div className="card col zsx-own" style={{ gap: 6 }}>
        <b className="small"><Ico i={Crown} /> {c.name} is for sale</b>
        <div className="tiny sub">Own it and you get a quarter of the fee every time someone trades {c.ticker}, plus a crown on the board. The name stays.</div>
        <button className="btn primary" disabled={busy || lvl < need || zc < price} onClick={async () => {
          if (!confirm(`Buy all of ${c.name} for ${fmtZc(price)} ZeeTCoin?`)) return
          setBusy(true)
          try { await buyHouseCompany(c.ticker); sfx('coins'); confetti(); toast(`You own ${c.ticker} now. Main character energy`, '👑'); changed() } catch (e: any) { toast(e.message, '⚠️') }
          setBusy(false)
        }}>{lvl < need ? `Unlocks at level ${need}` : zc < price ? `Need ${fmtZc(price - zc)} more ZeeTCoin` : <>Buy the company for <ZC /> {fmtZc(price)}</>}</button>
      </div>
    )
  }
  if (!c.owner_id) return null
  const need = c.house ? BUYOUT_LEVEL.house : BUYOUT_LEVEL.gang
  const n = Math.round(+amt || 0)
  return (
    <div className="card col zsx-own" style={{ gap: 6 }}>
      <b className="small"><Ico i={Handshake} /> Make {c.owner_name} an offer</b>
      <div className="tiny sub">Offer ZeeTCoin for the whole company. {c.owner_name} can take it or turn it down. Your coins are held until they answer, and come back if they say no or don't answer in 3 days. Lowest offer: {fmtZc(min)}.</div>
      <div className="row" style={{ gap: 6 }}>
        <input className="in grow" inputMode="numeric" aria-label="Your offer in ZeeTCoin" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, '').slice(0, 7))} />
        <button className="btn primary" disabled={busy || lvl < need || n < min || n > zc} onClick={async () => {
          setBusy(true)
          try { await offerBuyout(c.ticker, n); sfx('coins'); toast(`Offer sent to ${c.owner_name}`, '🤝'); changed() } catch (e: any) { toast(e.message, '⚠️') }
          setBusy(false)
        }}>{lvl < need ? `Level ${need} needed` : n > zc ? 'Not enough ZC' : 'Send offer'}</button>
      </div>
    </div>
  )
}

/** a tiny 7-day line for a board row */
/** stop-loss and take-profit: sell automatically when the price gets to a number you pick */
function AutoSell({ c, held }: { c: Company; held: Holding }) {
  const me = app.use((s) => s.me)!
  const [orders, setOrders] = useState<Order[]>([])
  const [kind, setKind] = useState<'stop' | 'take'>('stop')
  const [at, setAt] = useState('')
  const [n, setN] = useState(held.shares)
  const [busy, setBusy] = useState(false)
  const load = () => loadOrders(me.id).then((l) => setOrders(l.filter((o) => o.ticker === c.ticker)))
  useEffect(() => { void load() }, [c.ticker])
  // a sensible starting price: 10% under for a stop-loss, 10% over for a take-profit
  useEffect(() => setAt(money(c.price * (kind === 'stop' ? 0.9 : 1.1)).replace(/,/g, '')), [kind, c.ticker])
  useEffect(() => setN((x) => Math.min(Math.max(1, x), held.shares)), [held.shares])
  const price = +at
  const ok = price > 0 && (kind === 'stop' ? price < c.price : price > c.price) && n >= 1 && n <= held.shares
  async function add() {
    setBusy(true)
    try {
      await setOrder(c.ticker, kind, price, n)
      sfx('tick')
      toast(kind === 'stop' ? `Stop-loss set: sells ${n} ${c.ticker} if it drops to ${money(price)}` : `Take-profit set: sells ${n} ${c.ticker} if it hits ${money(price)}`, '🔔')
      await load()
    } catch (e: any) { sfx('oops'); toast(e.message, '⚠️') }
    setBusy(false)
  }
  return (
    <div className="card col" style={{ gap: 8 }}>
      <b className="small"><Ico i={BellRing} /> Auto-sell</b>
      {orders.map((o) => (
        <div key={o.id} className="row between small">
          <span>{o.kind === 'stop' ? 'Stop-loss' : 'Take-profit'}: sell {o.shares} at {o.kind === 'stop' ? '≤' : '≥'} {money(o.trigger_price)}</span>
          <button className="iconbtn" aria-label="Cancel this auto-sell" onClick={() => cancelOrder(o.id).then(load, (e) => toast(e.message, '⚠️'))}><Ico i={Trash2} /></button>
        </div>
      ))}
      <div className="seg" role="tablist">
        <button className={kind === 'stop' ? 'on' : ''} onClick={() => setKind('stop')}>Stop-loss</button>
        <button className={kind === 'take' ? 'on' : ''} onClick={() => setKind('take')}>Take-profit</button>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <label className="tiny sub row" style={{ gap: 4 }}>Sell <input className="in" inputMode="numeric" aria-label="Shares to sell" style={{ width: 56, textAlign: 'center' }} value={n} onChange={(e) => setN(Math.max(1, Math.min(held.shares, +e.target.value.replace(/\D/g, '') || 1)))} /> shares</label>
        <label className="tiny sub row" style={{ gap: 4 }}>{kind === 'stop' ? 'if it drops to' : 'if it hits'} <input className="in" inputMode="decimal" aria-label="Trigger price" style={{ width: 80, textAlign: 'center' }} value={at} onChange={(e) => setAt(e.target.value.replace(/[^0-9.]/g, ''))} /> ZC</label>
      </div>
      <button className="btn small" disabled={busy || !ok || orders.length >= 10} onClick={add}>Set {kind === 'stop' ? 'stop-loss' : 'take-profit'}</button>
      <div className="tiny sub">{kind === 'stop' ? 'Caps how much you can lose: it sells for you if the price falls this far.' : 'Locks in a win: it sells for you if the price climbs this high.'} It sells on the next market tick at the price then, and sends you an alert.</div>
    </div>
  )
}

function Spark({ pts }: { pts?: number[] }) {
  if (!pts || pts.length < 2) return <span className="zsx-spark" aria-hidden />
  const lo = Math.min(...pts), hi = Math.max(...pts), span = hi - lo || 1
  const d = pts.map((p, i) => (i ? 'L' : 'M') + ((i / (pts.length - 1)) * 56).toFixed(1) + ' ' + (18 - ((p - lo) / span) * 16).toFixed(1)).join(' ')
  return <svg className="zsx-spark" viewBox="0 0 56 20" aria-hidden><path d={d} fill="none" stroke={pts[pts.length - 1] >= pts[0] ? 'var(--zsx-up)' : 'var(--zsx-down)'} strokeWidth="1.6" strokeLinejoin="round" /></svg>
}
