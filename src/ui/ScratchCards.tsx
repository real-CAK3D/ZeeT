// Scratch-offs, the ZeeT Lotto and the monthly pot (Shop → 🎟️ Scratch-offs).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { motion } from 'motion/react'
import { app, toast, refreshMe } from '../lib/app'
import { fmtPts } from '../lib/shop'
import { sfx } from '../lib/sounds'
import { Sheet, confetti, PointsCounter } from './kit'
import Scratch from '../fx/Scratch'
import { Ico } from './icons'
import {
  DEFS, MATCH_SYMS, TREASURE_SYMS, short, layout, loadCatalog, buyTicket, revealTicket, unrevealed, poolInfo, poolContribute,
  type Box, type Catalog, type CatalogCard, type Ticket, type Spot
} from '../lib/scratch'

const pct = (b: Box): CSSProperties => ({ left: `${b.x / 5.12}%`, top: `${b.y / 5.12}%`, width: `${b.w / 5.12}%`, height: `${b.h / 5.12}%` })
const art = (id: string) => `/scratch/${id}.webp`

function SpotView({ s, theme }: { s: Spot; theme: string }) {
  return (
    <div className={'sc-spot' + (s.win ? ' win' : '') + (s.small ? ' small' : '')} style={{ ['--sc' as string]: theme }}>
      <b className={s.icon === 'Z' ? 'sc-z' : s.icon.length > 2 && /\d/.test(s.icon) ? 'sc-x' : ''}>{s.icon}</b>
      {s.text && <span>{s.text}</span>}
    </div>
  )
}

/** One card: the art, the price and top prize printed over it, and (when playing) the result under a scratch coat. */
function CardFace({ card, ticket, revealed, onDone }: { card: CatalogCard; ticket?: Ticket; revealed?: boolean; onDone?: () => void }) {
  const d = DEFS[card.id]
  const lay = useMemo(() => (ticket ? layout(ticket) : null), [ticket?.id])
  const top = Math.max(...card.amounts, 0)
  const areas = [...d.spots, ...(d.wheel ? [d.wheel] : []), ...(d.bonus || [])]
  const legendSyms = card.id === 'match3' ? MATCH_SYMS : card.id === 'treasure' ? TREASURE_SYMS : []
  return (
    <div className="sc-card" style={{ ['--sc' as string]: d.theme }}>
      <img src={art(card.id)} alt={card.name} draggable={false} />
      {lay && (
        <div className="sc-under">
          {lay.spots.map((s, i) => d.spots[i] && <div key={i} className="sc-slot" style={pct(d.spots[i])}><SpotView s={s} theme={d.theme} /></div>)}
          {lay.wheel && d.wheel && <div className="sc-slot" style={pct(d.wheel)}><SpotView s={{ icon: lay.wheel, win: ticket!.prize > 0 }} theme={d.theme} /></div>}
          {lay.bonus?.map((s, i) => d.bonus?.[i] && <div key={'b' + i} className="sc-slot" style={pct(d.bonus[i])}><SpotView s={s} theme={d.theme} /></div>)}
        </div>
      )}
      {ticket && onDone && <Scratch image={art(card.id)} areas={areas} done={revealed} onDone={onDone} onScratch={() => sfx('tick')} />}
      <div className="sc-over">
        <div className="sc-price" style={pct(d.price)}>{short(card.price)}</div>
        <div className="sc-win" style={pct(d.win)}>{fmtPts(top)}</div>
        {d.legend?.map((b, i) => card.amounts[i] != null && (
          <div key={i} className="sc-legend" style={pct(b)} title={legendSyms[i]}>{short(card.amounts[i])}</div>
        ))}
      </div>
    </div>
  )
}

/** Small silver strip under a ticket: did it hit the ZeeT Lotto? (Aura Blowout uses its bonus stars instead.) */
function LottoStrip({ ticket, share, revealed, onDone }: { ticket: Ticket; share: number; revealed: boolean; onDone: () => void }) {
  const hit = ticket.lotto > 0
  return (
    <div>
      <div className="sc-lotto">
        <div className={'sc-lotto-under' + (hit ? ' hit' : '')}>{hit ? <><Ico e="🎰" /> LOTTO! +{fmtPts(ticket.lotto)}</> : 'No lotto, L this time'}</div>
        <Scratch areas={[{ x: 0, y: 0, w: 512, h: 512 }]} threshold={0.45} label="LOTTO" done={revealed} onDone={onDone} />
      </div>
      <div className="tiny sub sc-lotto-note">ZeeT Lotto spot · this card wins {Math.round(share * 100)}% of the jackpot</div>
    </div>
  )
}

function Play({ card, ticket, onClose, onAgain }: { card: CatalogCard; ticket: Ticket; onClose: () => void; onAgain?: () => void }) {
  const hasStrip = card.id !== 'blowout'
  const [cardDone, setCardDone] = useState(false)
  const [lottoDone, setLottoDone] = useState(!hasStrip)
  const [paid, setPaid] = useState<number | null>(null)
  const finished = cardDone && lottoDone
  useEffect(() => {
    if (!finished || paid != null) return
    revealTicket(ticket.id).then(
      (p) => {
        setPaid(ticket.prize + ticket.lotto)
        refreshMe()
        if (p > 0 || ticket.prize + ticket.lotto > 0) {
          sfx('done')
          confetti(ticket.lotto > 0 ? { count: 200, style: 'fireworks' } : { count: 80, style: 'coins' })
        } else sfx('tick')
      },
      (e) => toast(e.message, '⚠️')
    )
  }, [finished])
  const revealAll = () => {
    setCardDone(true)
    setLottoDone(true)
  }
  const total = ticket.prize + ticket.lotto
  return (
    <div className="col sc-play">
      <CardFace card={card} ticket={ticket} revealed={cardDone} onDone={() => setCardDone(true)} />
      {hasStrip && <LottoStrip ticket={ticket} share={card.lotto_share} revealed={lottoDone} onDone={() => setLottoDone(true)} />}
      {paid == null ? (
        <button className="btn ghost block" onClick={revealAll}>Reveal everything</button>
      ) : (
        <motion.div className={'card sc-result' + (total > 0 ? ' won' : '')} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          {total > 0 ? (
            <>
              <h2 style={{ margin: 0 }}>Big W! You won <Ico e="🪙" /> {fmtPts(total)}</h2>
              {ticket.lotto > 0 && <div className="small">Including <Ico e="🎰" /> {fmtPts(ticket.lotto)} from the ZeeT Lotto</div>}
            </>
          ) : (
            <h3 style={{ margin: 0 }}>L this time. Run it back?</h3>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            {onAgain && <button className="btn primary grow" onClick={onAgain}>Buy another</button>}
            <button className="btn grow" onClick={onClose}>Done</button>
          </div>
        </motion.div>
      )}
    </div>
  )
}

function Pool() {
  const me = app.use((s) => s.me)!
  const [info, setInfo] = useState<Awaited<ReturnType<typeof poolInfo>> | null>(null)
  const [amt, setAmt] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => poolInfo().then(setInfo, () => {}), [])
  useEffect(() => void load(), [load])
  const month = info ? new Date(info.month + 'T00:00:00Z').toLocaleString([], { month: 'long', timeZone: 'UTC' }) : ''
  async function put() {
    const n = Math.floor(+amt)
    if (!n || n < 1) return toast('Pick how much aura to throw in', '🏦')
    if (n > me.points) return toast("You don't have that much aura", '🏦')
    setBusy(true)
    try {
      const r = await poolContribute(n)
      sfx('done')
      toast(r.ticket ? `Bet, you're in! You got this week's pot ticket 🎟️` : `Bet, you're in! (You already have this week's ticket)`, '🏦')
      setAmt('')
      refreshMe()
      load()
    } catch (e: any) {
      toast(e.message, '⚠️')
    }
    setBusy(false)
  }
  return (
    <div className="card col sc-pool">
      <div className="row between">
        <h3 style={{ margin: 0 }}><Ico e="🏦" /> {month} pot</h3>
        <b className="points"><Ico e="🪙" /> {fmtPts(info?.total || 0)}</b>
      </div>
      <div className="tiny sub">
        Throw in the pot as much or as little aura as you like. Your first throw-in each week earns a ticket. On the 1st of next month one ticket is drawn and that
        person takes the whole pot.
      </div>
      <div className="row tiny">
        <span className="chip"><Ico e="🎟" /> Your tickets: {info?.my_tickets ?? 0}</span>
        <span className="chip">All tickets: {info?.tickets ?? 0}</span>
        <span className="chip">You threw in: <Ico e="🪙" /> {fmtPts(info?.my_total || 0)}</span>
      </div>
      <div className="row">
        <input className="in grow" type="number" min={1} inputMode="numeric" placeholder="Aura to throw in the pot" value={amt} onChange={(e) => setAmt(e.target.value)} />
        <button className="btn primary" disabled={busy} onClick={put}>Throw in</button>
      </div>
      <div className="tiny sub">{info?.ticket_this_week ? <><Ico e="✅" /> You have this week's ticket. Throwing in more grows the pot.</> : <><Ico e="🎟" /> Throw anything in the pot this week to get a ticket.</>}</div>
      {info?.last?.winner && <div className="tiny"><Ico e="🏆" /> Last winner: <b>{info.last.winner}</b> took <Ico e="🪙" /> {fmtPts(info.last.won)}</div>}
    </div>
  )
}

export function ScratchShop() {
  const me = app.use((s) => s.me)!
  const [cat, setCat] = useState<Catalog | null>(null)
  const [pick, setPick] = useState<CatalogCard | null>(null)
  const [play, setPlay] = useState<{ card: CatalogCard; ticket: Ticket } | null>(null)
  const [waiting, setWaiting] = useState<Ticket[]>([])
  const [busy, setBusy] = useState(false)
  const reload = useCallback(() => {
    loadCatalog().then(setCat, (e) => toast(e.message, '⚠️'))
    unrevealed().then(setWaiting)
  }, [])
  useEffect(() => void reload(), [reload])
  const left = cat ? Math.max(0, cat.daily_limit - cat.used_today) : 0
  async function buy(card: CatalogCard) {
    if (busy) return
    setBusy(true)
    try {
      const t = await buyTicket(card.id)
      sfx('done')
      refreshMe()
      setPick(null)
      setPlay({ card, ticket: t })
    } catch (e: any) {
      toast(e.message, '🎟️')
    }
    setBusy(false)
    reload()
  }
  const cardOf = (id: string) => cat?.cards.find((c) => c.id === id)
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row between">
        <h1 style={{ margin: 0 }}>Scratch-offs</h1>
        <b className="points" style={{ fontSize: '1.3em' }}><Ico e="🪙" /> <PointsCounter value={me.points} /></b>
      </div>
      <div className="card sc-jackpot">
        <div className="tiny sub"><Ico e="🎰" /> ZeeT Lotto jackpot</div>
        <div className="sc-jackpot-n"><Ico e="🪙" /> {fmtPts(cat?.jackpot || 0)}</div>
        <div className="tiny sub">Every ticket has a lotto spot. The pricier the card, the bigger your share if it hits. The jackpot grows every day.</div>
      </div>
      <div className="row between tiny">
        <span className="chip"><Ico e="🎟" /> {left} of {cat?.daily_limit ?? 5} tickets left today</span>
        {waiting.length > 0 && <span className="chip on"><Ico e="✋" /> {waiting.length} to finish scratching</span>}
      </div>
      {waiting.length > 0 && (
        <div className="row wrap">
          {waiting.map((t) => {
            const c = cardOf(t.card)
            return c ? <button key={t.id} className="btn sm" onClick={() => setPlay({ card: c, ticket: t })}>Finish {c.name}</button> : null
          })}
        </div>
      )}
      <div className="sc-grid">
        {cat?.cards.map((c) => (
          <button key={c.id} className="sc-pick" onClick={() => setPick(c)} aria-label={`${c.name}, ${fmtPts(c.price)} aura`}>
            <CardFace card={c} />
            <div className="row between tiny">
              <b>{c.name}</b>
              <span><Ico e="🪙" /> {short(c.price)}</span>
            </div>
          </button>
        ))}
      </div>
      <Pool />
      <div className="tiny sub">Aura only. Aura has no money value and can't be bought or cashed out. Results are random.</div>

      <Sheet open={!!pick} onClose={() => setPick(null)} title={pick?.name}>
        {pick && (
          <div className="col">
            <CardFace card={pick} />
            <div className="tiny sub">Win up to <Ico e="🪙" /> {fmtPts(Math.max(...pick.amounts))}, plus {Math.round(pick.lotto_share * 100)}% of the <Ico e="🎰" /> jackpot if the lotto spot hits.</div>
            <button className="btn primary block" disabled={busy || left <= 0 || me.points < pick.price} onClick={() => buy(pick)}>
              {left <= 0 ? 'No tickets left today' : me.points < pick.price ? <>You need <Ico e="🪙" /> {fmtPts(pick.price - me.points)} more aura</> : <>Buy for <Ico e="🪙" /> {fmtPts(pick.price)}</>}
            </button>
          </div>
        )}
      </Sheet>
      <Sheet open={!!play} onClose={() => { setPlay(null); reload() }} title={play?.card.name}>
        {play && (
          <Play
            key={play.ticket.id}
            card={play.card}
            ticket={play.ticket}
            onClose={() => { setPlay(null); reload() }}
            onAgain={left > 0 && me.points >= play.card.price ? () => buy(play.card) : undefined}
          />
        )}
      </Sheet>
    </div>
  )
}
