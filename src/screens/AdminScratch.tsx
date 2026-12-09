// Admin → Scratch & Lotto: prices, payouts and chances for each card, plus the lotto settings.
import { useEffect, useState } from 'react'
import { sb } from '../lib/supabase'
import { toast } from '../lib/app'
import { fmtPts } from '../lib/shop'
import { Toggle } from '../ui/kit'
import { Ico } from '../ui/icons'

type Prize = { amount: number; chance: number }
type Card = { id: string; name: string; price: number; lotto_share: number; prizes: Prize[]; active: boolean; sort: number }
type Lotto = { jackpot: number; seed: number; grow_per_user: number; odds: number; daily_limit: number; max_lotto_per_day: number }

const FIXED: Record<string, string> = { match3: 'Match 3X has 5 symbols, so it keeps 5 prizes.', treasure: 'Treasure Hunt has 6 map icons, so it keeps 6 prizes.' }

function stats(c: Card) {
  const win = c.prizes.reduce((a, p) => a + (+p.chance || 0), 0)
  const ev = c.prizes.reduce((a, p) => a + (+p.amount || 0) * (+p.chance || 0) / 100, 0)
  return { win, payback: c.price ? (100 * ev) / c.price : 0 }
}

export function ScratchAdmin() {
  const [cards, setCards] = useState<Card[]>([])
  const [lotto, setLotto] = useState<Lotto | null>(null)
  const [sold, setSold] = useState<{ n: number; in: number; out: number } | null>(null)
  const load = () => {
    sb.from('zt_scratch_cards').select('*').order('sort').then(({ data }) => setCards((data as Card[]) || []))
    sb.from('zt_lotto').select('*').eq('id', 1).maybeSingle().then(({ data }) => setLotto(data as Lotto))
    const since = new Date(Date.now() - 7 * 86400e3).toISOString()
    sb.from('zt_scratch_tickets').select('price,prize,lotto').gte('created_at', since).limit(5000).then(({ data }) => {
      const rows = data || []
      setSold({ n: rows.length, in: rows.reduce((a, r) => a + r.price, 0), out: rows.reduce((a, r) => a + r.prize + r.lotto, 0) })
    })
  }
  useEffect(load, [])
  const setCard = (i: number, patch: Partial<Card>) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const setPrize = (i: number, k: number, patch: Partial<Prize>) => setCard(i, { prizes: cards[i].prizes.map((p, j) => (j === k ? { ...p, ...patch } : p)) })
  async function saveCard(c: Card) {
    const { error } = await sb.rpc('zt_scratch_save', { p: c })
    if (error) return toast(error.message, '⚠️')
    toast(`${c.name} saved`, '✅')
    load()
  }
  async function saveLotto() {
    const { error } = await sb.rpc('zt_lotto_save', { p: lotto })
    if (error) return toast(error.message, '⚠️')
    toast('Lotto settings saved', '✅')
    load()
  }
  const num = (v: string) => (v === '' ? 0 : +v)
  return (
    <div className="col">
      {sold && (
        <div className="card row wrap tiny">
          <span className="chip">Last 7 days: {sold.n} tickets</span>
          <span className="chip">Spent <Ico e="🪙" /> {fmtPts(sold.in)}</span>
          <span className="chip">Won <Ico e="🪙" /> {fmtPts(sold.out)}</span>
          <span className="chip">{sold.in ? Math.round((100 * sold.out) / sold.in) : 0}% paid back</span>
        </div>
      )}
      {lotto && (
        <div className="card col">
          <h3 style={{ margin: 0 }}><Ico e="🎰" /> ZeeT Lotto</h3>
          <div className="tiny sub">Players see the jackpot and their card's share, never the odds.</div>
          {([
            ['jackpot', 'Jackpot right now'],
            ['seed', 'Lowest the jackpot drops to after a win'],
            ['grow_per_user', 'Added each day per active user'],
            ['odds', 'Lotto odds: 1 in … tickets (0 = off)'],
            ['daily_limit', 'Scratch tickets per person per day'],
            ['max_lotto_per_day', 'Most lotto wins per person per day']
          ] as [keyof Lotto, string][]).map(([k, label]) => (
            <label key={k} className="setrow">
              <span className="grow">{label}</span>
              <input className="in" type="number" min={0} style={{ width: 130 }} value={lotto[k]} onChange={(e) => setLotto({ ...lotto, [k]: num(e.target.value) })} />
            </label>
          ))}
          <button className="btn primary" onClick={saveLotto}>Save lotto settings</button>
        </div>
      )}
      {cards.map((c, i) => {
        const s = stats(c)
        return (
          <div key={c.id} className="card col">
            <div className="row between">
              <h3 style={{ margin: 0 }}>{c.name}</h3>
              <Toggle on={c.active} onChange={(v) => setCard(i, { active: v })} />
            </div>
            <div className="row wrap tiny">
              <span className={'chip' + (s.payback > 100 ? ' on' : '')}>Pays back {s.payback.toFixed(0)}% on average{s.payback > 100 && <> <Ico e="⚠" /> gives away aura</>}</span>
              <span className="chip">Wins {s.win.toFixed(1)}% of tickets</span>
            </div>
            <label className="setrow">
              <span className="grow">Price (aura)</span>
              <input className="in" type="number" min={1} style={{ width: 130 }} value={c.price} onChange={(e) => setCard(i, { price: num(e.target.value) })} />
            </label>
            <label className="setrow">
              <span className="grow">Lotto share (% of jackpot)</span>
              <input className="in" type="number" min={0} max={100} style={{ width: 130 }} value={Math.round(c.lotto_share * 100)} onChange={(e) => setCard(i, { lotto_share: num(e.target.value) / 100 })} />
            </label>
            <div className="tiny sub">Prizes: amount and chance per ticket (%). {FIXED[c.id] || ''}</div>
            {c.prizes.map((p, k) => (
              <div key={k} className="row">
                <input className="in grow" type="number" min={1} aria-label="Prize amount" value={p.amount} onChange={(e) => setPrize(i, k, { amount: num(e.target.value) })} />
                <input className="in" type="number" min={0} step={0.01} style={{ width: 90 }} aria-label="Chance %" value={p.chance} onChange={(e) => setPrize(i, k, { chance: num(e.target.value) })} />
                <span className="tiny">%</span>
                {!FIXED[c.id] && c.prizes.length > 1 && (
                  <button className="btn sm ghost" aria-label="Remove prize" onClick={() => setCard(i, { prizes: c.prizes.filter((_, j) => j !== k) })}>✕</button>
                )}
              </div>
            ))}
            <div className="row">
              {!FIXED[c.id] && c.prizes.length < 8 && (
                <button className="btn sm" onClick={() => setCard(i, { prizes: [...c.prizes, { amount: c.price, chance: 0 }] })}>＋ Prize</button>
              )}
              <button className="btn primary grow" onClick={() => saveCard(c)}>Save {c.name}</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
