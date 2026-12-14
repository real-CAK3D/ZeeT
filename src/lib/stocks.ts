// The ZeeT Stock Exchange (ZSX): pretend companies, shares bought and sold with ZeeTCoin. Nothing here is real money.
import { sb } from './supabase'

export type Company = { ticker: string; name: string; blurb: string | null; owner_id: string | null; owner_name: string; price: number; open_price: number; high: number; low: number; volume: number; shares_out: number; created_at: string; house: boolean; sector: string | null; div_rate: number; for_sale?: boolean; sale_price?: number | null; sale_level?: number | null; halt_until?: string | null }
export type Holding = { ticker: string; shares: number; cost: number }
export type Candle = { t: string; o: number; h: number; l: number; c: number; v: number }
export type Range = '1H' | '1D' | '1W' | '1M' | 'ALL'

/** the same price walk the server uses: each share moves the price a little (house stocks are deep, user stocks thin), plus a 2% fee */
export const FEE = 0.02
export const OPEN_COST = 500
export const depthOf = (c: Pick<Company, 'house' | 'ticker'>) => (c.house ? (c.ticker === 'MOON' ? 0.0003 : 0.0002) : 0.005)
export const limitOf = (c: Pick<Company, 'house'>) => (c.house ? 500 : 100)
const cents = (n: number) => Math.round(n * 100) / 100
/** how far a stock can move from the day's open before trading pauses for 15 minutes */
export const dayLimits = (c: Pick<Company, 'house'>) => (c.house ? { up: 0.2, down: 0.2 } : { up: 1, down: 0.5 })
export const isPaused = (c: Pick<Company, 'halt_until'>) => !!c.halt_until && new Date(c.halt_until).getTime() > Date.now()
export function quote(c: Pick<Company, 'price' | 'house' | 'ticker'> & { open_price?: number }, side: 'buy' | 'sell', shares: number) {
  const d = depthOf(c)
  const lim = dayLimits(c), o = c.open_price || c.price
  const hi = Math.max(c.price, o * (1 + lim.up)), lo = Math.min(c.price, Math.max(1, o * (1 - lim.down)))
  let p = c.price, gross = 0
  for (let i = 0; i < shares; i++) {
    if (side === 'buy') { gross += p; p = Math.min(hi, p * (1 + d)) } else { p = Math.max(lo, p / (1 + d)); gross += p }
  }
  const fee = cents(Math.max(0.01, gross * FEE))
  const total = side === 'buy' ? cents(gross) + fee : Math.max(0, cents(gross) - fee)
  return { total: cents(total), fee, after: cents(p) }
}
/** yearly dividend, as a share of the price */
export const yearlyYield = (c: Pick<Company, 'div_rate'>) => (c.div_rate || 0) * 365
export const dayChange = (c: Pick<Company, 'price' | 'open_price'>) => (c.open_price ? (c.price - c.open_price) / c.open_price : 0)
export const pct = (x: number) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%'
export const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** make a 3-4 letter ticker out of a company name: initials if there are enough words, else the strongest letters */
export function autoTicker(name: string) {
  const words = name.toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  if (words.length >= 3) return words.slice(0, 4).map((w) => w[0]).join('')
  if (words.length === 2) {
    const [a, b] = words
    return (a.slice(0, 2) + b.slice(0, 2)).slice(0, 4).padEnd(3, b[1] || a[2] || 'X')
  }
  const w = words[0]
  if (w.length <= 4) return w.padEnd(3, 'X')
  // first letter, then the consonants that follow, so "Zayne" → ZYN, "Skateboard" → SKTB
  const rest = w.slice(1).replace(/[AEIOU]/g, '')
  return (w[0] + rest).slice(0, 4).padEnd(3, w[1])
}
export const cleanTicker = (t: string) => t.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)

export async function loadBoard() {
  const { data, error } = await sb.rpc('zt_stock_board')
  if (error) throw error
  return ((data as Company[]) || []).map((c) => ({ ...c, sale_price: c.sale_price == null ? null : +c.sale_price, price: +c.price, open_price: +c.open_price, high: +c.high, low: +c.low, volume: +c.volume, shares_out: +c.shares_out, div_rate: +c.div_rate || 0 }))
}
export async function loadHoldings(uid: string) {
  const { data } = await sb.from('zt_holdings').select('ticker,shares,cost').eq('user_id', uid)
  return ((data as Holding[]) || []).map((h) => ({ ...h, shares: +h.shares, cost: +h.cost }))
}
export async function loadCandles(ticker: string, range: Range) {
  const { data } = await sb.rpc('zt_stock_candles_get', { p_ticker: ticker, p_range: range })
  return ((data as Candle[]) || []).map((k) => ({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v }))
}
export type News = { ticker: string; headline: string; move: number; at: string }
export type Tape = { ticker: string; side: 'buy' | 'sell' | 'ipo' | 'buyout'; shares: number; price: number; at: string }
export type Market = {
  idx: number; open: number; high: number; low: number; active: number; mood: number; at: string | null; up: number; down: number
  /** the market cycle: a bull run, bear vibes or chill, each lasting a few hours */
  cycle?: 'bull' | 'bear' | 'chill'; cycle_until?: string | null
  today: { in: number; out: number; divs: number; trades: number; traders: number; volume: number }
  news: News[]; tape: Tape[]; divs: { ticker: string; per_share: number; total: number; holders: number; at: string }[]
}
/** the whole market at a glance: index, real flows from the gang today, headlines, the tape */
export async function loadMarket() {
  const { data, error } = await sb.rpc('zt_zsx_market')
  if (error) throw error
  const d = data as Market
  const n = (x: unknown) => +(x as number) || 0
  return {
    ...d, idx: n(d.idx), open: n(d.open), high: n(d.high), low: n(d.low), mood: n(d.mood),
    today: { in: n(d.today?.in), out: n(d.today?.out), divs: n(d.today?.divs), trades: n(d.today?.trades), traders: n(d.today?.traders), volume: n(d.today?.volume) },
    news: (d.news || []).map((x) => ({ ...x, move: n(x.move) })), tape: (d.tape || []).map((x) => ({ ...x, price: n(x.price), shares: n(x.shares) })),
    divs: (d.divs || []).map((x) => ({ ...x, per_share: n(x.per_share), total: n(x.total) })),
  } as Market
}
export async function loadMyTrades(uid: string) {
  const { data } = await sb.from('zt_stock_trades').select('id,ticker,side,shares,price,total,at').eq('user_id', uid).order('at', { ascending: false }).limit(30)
  return (data as { id: number; ticker: string; side: 'buy' | 'sell' | 'ipo' | 'div' | 'buyout'; shares: number; price: number; total: number; at: string }[]) || []
}
export async function openCompany(name: string, ticker: string, blurb: string) {
  const { data, error } = await sb.rpc('zt_open_company', { p_name: name, p_ticker: ticker, p_blurb: blurb })
  if (error) throw error
  return data as { ticker: string }
}
export async function editCompany(name: string, ticker: string, blurb: string) {
  const { data, error } = await sb.rpc('zt_edit_company', { p_name: name, p_ticker: ticker, p_blurb: blurb })
  if (error) throw error
  return data as { ticker: string }
}
/** auto-sells: 'stop' (stop-loss) sells when the price falls to the trigger, 'take' (take-profit) when it rises to it.
 * The market fills them on its next tick and sends you an alert. Up to 10 at once. */
export type Order = { id: number; ticker: string; kind: 'stop' | 'take'; trigger_price: number; shares: number; created_at: string }
export async function loadOrders(uid: string) {
  const { data } = await sb.from('zt_stock_orders').select('id,ticker,kind,trigger_price,shares,created_at').eq('user_id', uid).order('id')
  return ((data as Order[]) || []).map((o) => ({ ...o, trigger_price: +o.trigger_price, shares: +o.shares }))
}
export async function setOrder(ticker: string, kind: 'stop' | 'take', trigger: number, shares: number) {
  const { error } = await sb.rpc('zt_stock_order_set', { p_ticker: ticker, p_kind: kind, p_trigger: trigger, p_shares: shares })
  if (error) throw error
}
export async function cancelOrder(id: number) {
  const { error } = await sb.rpc('zt_stock_order_cancel', { p_id: id })
  if (error) throw error
}
export async function trade(ticker: string, side: 'buy' | 'sell', shares: number, expect: number) {
  const { data, error } = await sb.rpc('zt_trade_stock', { p_ticker: ticker, p_side: side, p_shares: shares, p_expect: expect })
  if (error) throw error
  return data as { price: number; total: number; fee: number }
}
/** buyouts: level 8 to make an offer on a gang company, 12 for a big ZSX one. ZEET is never for sale.
 * The coins are held while the owner decides; a no, a cancel or 3 days without an answer gives them back. */
export const BUYOUT_LEVEL = { gang: 8, house: 12 }
export const buyoutMin = (c: Pick<Company, 'house' | 'price' | 'sale_price'>) => (c.house ? Math.round((c.sale_price || 4000) * 0.5) : Math.max(250, Math.round(c.price * 50)))
export type Buyout = { id: number; ticker: string; offer: number; status: 'pending' | 'accepted' | 'denied' | 'cancelled' | 'expired'; created_at: string; buyer_id: string; seller_id: string | null; buyer_name: string; seller_name: string; mine: boolean }
export async function loadBuyouts() {
  const { data } = await sb.rpc('zt_my_buyouts')
  return ((data as Buyout[]) || []).map((b) => ({ ...b, offer: +b.offer }))
}
export async function offerBuyout(ticker: string, offer: number) {
  const { error } = await sb.rpc('zt_buyout_offer', { p_ticker: ticker, p_offer: offer })
  if (error) throw error
}
export async function answerBuyout(id: number, accept: boolean) {
  const { error } = await sb.rpc('zt_buyout_answer', { p_id: id, p_accept: accept })
  if (error) throw error
}
export async function cancelBuyout(id: number) {
  const { error } = await sb.rpc('zt_buyout_cancel', { p_id: id })
  if (error) throw error
}
export async function buyHouseCompany(ticker: string) {
  const { error } = await sb.rpc('zt_buy_house_company', { p_ticker: ticker })
  if (error) throw error
}
export async function nameIsClean(t: string) {
  const { data } = await sb.rpc('zt_clean_name', { t })
  return data !== false
}
export type StockInfo = { ath: number | null; atl: number | null; week_ago: number | null; month_ago: number | null; trades: number; trades_today: number; holders: number; fees_earned: number | null; div_today: number | null }
export async function loadInfo(ticker: string) {
  const { data } = await sb.rpc('zt_stock_info', { p_ticker: ticker })
  const d = (data || {}) as Record<string, unknown>
  const n = (v: unknown) => (v == null ? null : +v)
  return { ath: n(d.ath), atl: n(d.atl), week_ago: n(d.week_ago), month_ago: n(d.month_ago), trades: +(d.trades as number || 0), trades_today: +(d.trades_today as number || 0), holders: +(d.holders as number || 0), fees_earned: n(d.fees_earned), div_today: n(d.div_today) } as StockInfo
}
/** 7-day mini lines for the board, by ticker */
export async function loadSparks() {
  const { data } = await sb.rpc('zt_stock_sparks')
  return new Map(((data as { ticker: string; pts: (number | string)[] }[]) || []).map((r) => [r.ticker, (r.pts || []).map(Number)]))
}
/** the tickers you're watching (on this device) */
const WATCH = 'zeet:zsx-watch'
export const watchList = (): string[] => { try { return JSON.parse(localStorage.getItem(WATCH) || '[]') } catch { return [] } }
export function toggleWatch(t: string) {
  const l = watchList(), on = l.includes(t)
  localStorage.setItem(WATCH, JSON.stringify(on ? l.filter((x) => x !== t) : [...l, t].slice(-50)))
  return !on
}
/** how many shares you can afford right now (fee included), up to the trade limit */
export function maxBuy(c: Pick<Company, 'price' | 'house' | 'ticker'>, zc: number) {
  let lo = 0, hi = limitOf(c)
  while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (quote(c, 'buy', m).total <= zc) lo = m; else hi = m - 1 }
  return lo
}
