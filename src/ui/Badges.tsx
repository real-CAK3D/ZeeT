import { useEffect, useState } from 'react'
import { sfx } from '../lib/sounds'
import { motion } from 'motion/react'
import { app, toast, refreshMe } from '../lib/app'
import { badgeCat, loadBadges, ownedBy, tallyFor, voteBadge, listBadge, buyBadge, loadMarket, badgeValues, rarity, type BadgeValue, howToEarn, type Badge, type OwnedBadge, type Tally, type Listing, type Trade } from '../lib/badges'
import { Sheet, confetti, timeAgo } from './kit'
import { fmtPts } from '../lib/shop'
import { Ico } from './icons'

/** one badge picture, with its serial number for limited runs */
export function BadgeImg({ b, size = 64, serial, dim }: { b: Badge; size?: number; serial?: number; dim?: boolean }) {
  return (
    <span className={'bimg ' + rarity(b).cls + (dim ? ' dim' : '')} style={{ width: size, height: size }} title={b.name}>
      <img src={b.art} alt={b.name} width={size} height={size} loading="lazy" />
      {serial != null && b.max_supply != null && (
        <i>
          #{serial}/{b.max_supply}
        </i>
      )}
    </span>
  )
}

/** a badge's details: rarity, how many exist, how to earn it */
export function BadgeInfo({ b, serial, onClose }: { b: Badge | null; serial?: number; onClose: () => void }) {
  const issued = badgeCat.use((s) => (b ? s.issued[b.key] || 0 : 0))
  if (!b) return null
  const r = rarity(b)
  return (
    <Sheet open portal onClose={onClose} title={b.name}>
      <div className="col center" style={{ gap: 10 }}>
        <BadgeImg b={b} size={180} serial={serial} />
        <span className={'chip rarity ' + r.cls}>{r.label}</span>
        <div>{b.description}</div>
        <div className="tiny sub">{howToEarn(b)}</div>
        <div className="small">
          {b.max_supply ? (
            <>
              <b>{issued}</b> of <b>{b.max_supply}</b> handed out{issued >= b.max_supply && ' · sold out'}
            </>
          ) : (
            <>
              <b>{issued}</b> people have this
            </>
          )}
          {b.tradable && ' · tradable'}
        </div>
      </div>
    </Sheet>
  )
}

/** the badge collection on a profile card */
export function BadgeShelf({ uid, isMe, onClose }: { uid: string; isMe: boolean; onClose?: () => void }) {
  const cat = badgeCat.use()
  const [owned, setOwned] = useState<OwnedBadge[] | null>(null)
  const [vote, setVote] = useState(false)
  const [info, setInfo] = useState<{ b: Badge; serial?: number } | null>(null)
  const load = () => ownedBy(uid).then(setOwned)
  useEffect(() => {
    if (!cat.loaded) loadBadges()
    load()
  }, [uid])
  const mine = (owned || []).map((o) => ({ o, b: cat.list.find((b) => b.key === o.badge_key) })).filter((x): x is { o: OwnedBadge; b: Badge } => !!x.b)
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="row between">
        <div className="label" style={{ margin: 0 }}>
          Collection {owned ? mine.length : ''}
        </div>
        <div className="row" style={{ gap: 6 }}>
          {!isMe && (
            <button className="btn sm" onClick={() => setVote(true)} data-help="vote-badges">
              <Ico e="🗳" /> Vote badges
            </button>
          )}
          {isMe && (
            <button
              className="btn sm"
              onClick={() => {
                sessionStorage.setItem('zeet:shop-mode', 'badges')
                onClose?.()
                app.set({ tab: 'shop' })
              }}
            >
              <Ico e="🏪" /> Drip market
            </button>
          )}
        </div>
      </div>
      {owned && !mine.length && <div className="tiny sub">{isMe ? 'No badges yet, no cap. Your gang can vote them onto you, and limited ones come from events and the Drip market.' : 'No badges yet. Vote one onto them!'}</div>}
      <div className="bshelf">
        {mine.map(({ o, b }, i) => (
          <motion.button key={b.key} className="bcell" onClick={() => setInfo({ b, serial: o.serial })} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: i * 0.03 }}>
            <BadgeImg b={b} size={64} serial={o.serial} />
          </motion.button>
        ))}
      </div>
      {vote && <VoteSheet uid={uid} onClose={() => setVote(false)} owned={new Set(mine.map((x) => x.b.key))} onAwarded={load} />}
      {info && <BadgeInfo b={info.b} serial={info.serial} onClose={() => setInfo(null)} />}
    </div>
  )
}

function VoteSheet({ uid, onClose, owned, onAwarded }: { uid: string; onClose: () => void; owned: Set<string>; onAwarded: () => void }) {
  const cat = badgeCat.use((s) => s.list)
  const [tally, setTally] = useState<Record<string, Tally>>({})
  const [busy, setBusy] = useState('')
  useEffect(() => {
    tallyFor(uid)
      .then((t) => setTally(Object.fromEntries(t.map((x) => [x.badge_key, x]))))
      .catch((e) => toast(e.message, '⚠️'))
  }, [uid])
  async function toggle(b: Badge) {
    const t = tally[b.key]
    setBusy(b.key)
    try {
      const r = await voteBadge(uid, b.key, !t?.mine)
      setTally({ ...tally, [b.key]: { badge_key: b.key, votes: r.votes, needed: r.needed, mine: !t?.mine } })
      if (r.status === 'awarded') {
        confetti({ count: 140, style: 'sparkles' })
        toast(`Enough votes, they earned ${b.name}. Goated!`, '🏅')
        onAwarded()
        loadBadges()
      } else if (r.status === 'sold_out') toast('Enough votes, but that run is sold out', '🙈')
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy('')
  }
  const list = cat.filter((b) => b.active && b.votable)
  return (
    <Sheet open portal onClose={onClose} title="Vote a badge onto them">
      <div className="tiny sub" style={{ marginBottom: 10 }}>
        When enough people vote for the same badge, they get it. You can vote for as many as you like, and take a vote back any time before it lands.
      </div>
      <div className="votegrid">
        {list.map((b) => {
          const t = tally[b.key]
          const has = owned.has(b.key)
          const pct = t ? Math.min(100, (t.votes / Math.max(1, t.needed)) * 100) : 0
          return (
            <button key={b.key} className={'votecell' + (t?.mine ? ' on' : '') + (has ? ' has' : '')} disabled={has || busy === b.key} onClick={() => toggle(b)} aria-label={'Vote ' + b.name}>
              <BadgeImg b={b} size={72} dim={!has && !t?.mine} />
              <b className="tiny">{b.name}</b>
              {has ? (
                <span className="tiny" style={{ color: 'var(--good, #3ddc84)' }}>Earned ✓</span>
              ) : (
                <>
                  <div className="xpbar thin">
                    <i style={{ width: pct + '%' }} />
                  </div>
                  <span className="tiny sub">
                    {t?.votes || 0}/{t?.needed || '…'} {t?.mine ? '· your vote ✓' : ''}
                  </span>
                </>
              )}
            </button>
          )
        })}
      </div>
    </Sheet>
  )
}

/** listing price vs market value, like a deal tag */
function ValueTag({ v, price }: { v: BadgeValue; price: number }) {
  const d = (price - v.value) / v.value
  return <div className="tiny sub">Worth ~{fmtPts(v.value)} · <b className={d <= 0 ? 'up' : 'down'}>{Math.abs(d) < 0.02 ? 'fair price' : (d < 0 ? Math.round(-d * 100) + '% under' : Math.round(d * 100) + '% over')}</b></div>
}
/** market stats for a badge you own: value, trend, last sale, range, and the price band you can list in */
function MarketLine({ v }: { v: BadgeValue }) {
  const trend = v.week_avg && v.prev_week_avg ? (v.week_avg - v.prev_week_avg) / v.prev_week_avg : null
  return (
    <div className="bmkt tiny">
      <span>Market value <b>{fmtPts(v.value)}</b>{trend !== null && <b className={trend >= 0 ? 'up' : 'down'}> {trend >= 0 ? '▲' : '▼'} {Math.abs(Math.round(trend * 100))}% this week</b>}</span>
      <span className="sub">{v.sales ? `Last sale ${fmtPts(v.last || 0)} · range ${fmtPts(v.low || 0)}–${fmtPts(v.high || 0)} over ${v.sales} sale${v.sales === 1 ? '' : 's'}` : 'No sales yet, so it starts at 1,000'}</span>
      <span className="sub">You can list it for {fmtPts(v.min)}–{fmtPts(v.max)}</span>
    </div>
  )
}

/** the badge market: listings, my collection (sell), recent sales */
export function BadgeMarket() {
  const me = app.use((s) => s.me)!
  const cat = badgeCat.use()
  const [tab, setTab] = useState<'sale' | 'mine' | 'sales' | 'all'>('sale')
  const [m, setM] = useState<{ listings: Listing[]; trades: Trade[] } | null>(null)
  const [mine, setMine] = useState<OwnedBadge[]>([])
  const [price, setPrice] = useState<Record<string, string>>({})
  const [info, setInfo] = useState<{ b: Badge; serial?: number } | null>(null)
  const [vals, setVals] = useState<Record<string, BadgeValue>>({})
  const load = () => {
    loadMarket().then((mk) => { setM(mk); ownedBy(me.id).then((o) => { setMine(o); badgeValues([...mk.listings.map((l) => l.badge_key), ...o.map((x) => x.badge_key)]).then(setVals) }) })
    loadBadges()
  }
  useEffect(load, [me.id])
  const byKey = (k: string) => cat.list.find((b) => b.key === k)

  async function buy(l: Listing) {
    const b = byKey(l.badge_key)
    if (!b || !confirm(`Buy ${b.name}${l.serial ? ' #' + l.serial : ''} for ${fmtPts(l.price)} aura from ${l.seller}? Trades are final.`)) return
    try {
      const r = await buyBadge(l.user_id, l.badge_key, l.price)
      confetti({ count: 180, style: 'sparkles' })
      sfx('coin')
      toast(`Big W! ${b.name} #${r.serial} is yours`, '🏅')
      refreshMe()
      load()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
  }
  async function sell(o: OwnedBadge, listed?: Listing) {
    try {
      if (listed) await listBadge(o.badge_key, null)
      else {
        const p = Math.round(+(price[o.badge_key] || '').replace(/[^\d]/g, ''))
        const v = vals[o.badge_key]
        if (v && (p < v.min || p > v.max)) return toast(`Price it between ${fmtPts(v.min)} and ${fmtPts(v.max)} aura (half to double the market value)`, '🤔')
        if (!(p >= 100)) return toast('Set a price of at least 100 aura', '🤔')
        await listBadge(o.badge_key, p)
      }
      toast(listed ? 'Taken off the market' : 'Listed on the market', listed ? '↩️' : '🏪')
      load()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
  }
  const lastSale = (k: string) => m?.trades.find((t) => t.badge_key === k)
  const fee = 5
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="card small">
        <Ico e="🏪" /> Limited badges are numbered (#1, #2…) and only a few exist, so they're worth a lot. Buy and sell them for aura. Each badge has a market value (the average of its last 10 sales), and listings have to sit between half and double it. The Drip market keeps {fee}% of each sale to keep aura from piling up.
      </div>
      <div className="seg seg-grid">
        {(
          [
            ['sale', 'For sale'],
            ['mine', 'My badges'],
            ['sales', 'Recent sales'],
            ['all', 'All badges']
          ] as const
        ).map(([id, l]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {l}
          </button>
        ))}
      </div>
      {!m && <div className="card sub">Cooking the market…</div>}
      {m && tab === 'sale' && (
        <div className="mgrid">
          {!m.listings.length && <div className="card sub">Nothing for sale right now.</div>}
          {m.listings.map((l) => {
            const b = byKey(l.badge_key)
            if (!b) return null
            const own = l.user_id === me.id
            const ls = lastSale(l.badge_key)
            return (
              <div key={l.user_id + l.badge_key} className="card mcell">
                <button className="bcell" onClick={() => setInfo({ b, serial: l.serial })}>
                  <BadgeImg b={b} size={96} serial={l.serial} />
                </button>
                <b>{b.name}</b>
                <span className={'chip rarity tiny ' + rarity(b).cls}>{rarity(b).label}</span>
                <div className="tiny sub ellipsis">{own ? 'Your listing' : l.seller}</div>
                {vals[l.badge_key] ? <ValueTag v={vals[l.badge_key]} price={l.price} /> : ls && <div className="tiny sub">Last sold <Ico e="✨" /> {fmtPts(ls.price)}</div>}
                <button className="btn primary sm" disabled={own || me.points < l.price} onClick={() => buy(l)}>
                  <Ico e="✨" /> {fmtPts(l.price)}
                </button>
              </div>
            )
          })}
        </div>
      )}
      {m && tab === 'mine' && (
        <div className="col">
          {!mine.length && <div className="card sub">You don't own any badges yet.</div>}
          {mine.map((o) => {
            const b = byKey(o.badge_key)
            if (!b) return null
            const listed = m.listings.find((l) => l.user_id === me.id && l.badge_key === o.badge_key)
            return (
              <div key={o.badge_key} className="card row mybadge" style={{ gap: 12 }}>
                <button className="bcell" onClick={() => setInfo({ b, serial: o.serial })}>
                  <BadgeImg b={b} size={64} serial={o.serial} />
                </button>
                <div className="grow">
                  <b>{b.name}</b>
                  <div className="tiny sub">
                    {rarity(b).label} · got it {timeAgo(o.awarded_at)} ago{o.via === 'trade' ? ' (bought)' : ''}
                  </div>
                  {listed && <div className="tiny">Listed for <Ico e="✨" /> {fmtPts(listed.price)}</div>}
                  {b.tradable && vals[o.badge_key] && <MarketLine v={vals[o.badge_key]} />}
                </div>
                {!b.tradable ? (
                  <span className="tiny sub">Not tradable</span>
                ) : listed ? (
                  <button className="btn sm" onClick={() => sell(o, listed)}>
                    Unlist
                  </button>
                ) : (
                  <div className="row mybadge-sell" style={{ gap: 6 }}>
                    <input className="in" inputMode="numeric" placeholder={vals[o.badge_key] ? String(vals[o.badge_key].value) : 'Price'} aria-label={'Price for ' + b.name} style={{ width: 110 }} value={price[o.badge_key] || ''} onChange={(e) => setPrice({ ...price, [o.badge_key]: e.target.value })} />
                    <button className="btn sm primary" onClick={() => sell(o)}>
                      Sell
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {m && tab === 'sales' && (
        <div className="card col" style={{ gap: 8 }}>
          {!m.trades.length && <div className="sub">No sales yet.</div>}
          {m.trades.map((t) => {
            const b = byKey(t.badge_key)
            return (
              <div key={t.id} className="row small" style={{ gap: 10 }}>
                {b && <BadgeImg b={b} size={36} />}
                <span className="grow">
                  <b>
                    {b?.name || t.badge_key} #{t.serial}
                  </b>
                  <span className="sub">
                    {' '}
                    · {t.seller_name || 'someone'} → {t.buyer_name || 'someone'}
                  </span>
                </span>
                <b><Ico e="✨" /> {fmtPts(t.price)}</b>
                <span className="tiny sub">{timeAgo(t.at)}</span>
              </div>
            )
          })}
        </div>
      )}
      {tab === 'all' && (
        <div className="mgrid">
          {cat.list
            .filter((b) => b.active)
            .map((b) => (
              <button key={b.key} className="card mcell" onClick={() => setInfo({ b })}>
                <BadgeImg b={b} size={80} />
                <b className="small">{b.name}</b>
                <span className={'chip rarity tiny ' + rarity(b).cls}>{rarity(b).label}</span>
                <span className="tiny sub">{b.max_supply ? `${cat.issued[b.key] || 0}/${b.max_supply}` : `${cat.issued[b.key] || 0} owned`}</span>
              </button>
            ))}
        </div>
      )}
      {info && <BadgeInfo b={info.b} serial={info.serial} onClose={() => setInfo(null)} />}
    </div>
  )
}
