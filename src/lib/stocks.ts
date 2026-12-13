// The ZeeT Stock Exchange (ZSX): pretend companies, shares bought and sold with aura. Nothing here is real money.
import { sb } from './supabase'

export type Company = { ticker: string; name: string; blurb: string | null; owner_id: string; owner_name: string; price: number; open_price: number; high: number; low: number; volume: number; shares_out: number; created_at: string }
export type Holding = { ticker: string; shares: number; cost: number }
export type PricePoint = { at: string; price: number }

/** the same price walk the server uses: each share bought moves the price up 0.5%, each sold down 0.5%, plus a 2% fee */
export const STEP = 1.005
export const FEE = 0.02
export const OPEN_COST = 5000
export function quote(price: number, side: 'buy' | 'sell', shares: number) {
  let p = price, gross = 0
  for (let i = 0; i < shares; i++) {
    if (side === 'buy') { gross += p; p *= STEP } else { p = Math.max(1, p / STEP); gross += p }
  }
  const fee = Math.ceil(gross * FEE)
  const total = side === 'buy' ? Math.ceil(gross) + fee : Math.floor(gross) - fee
  return { total, fee, after: Math.round(p * 100) / 100 }
}
export const dayChange = (c: Pick<Company, 'price' | 'open_price'>) => (c.open_price ? (c.price - c.open_price) / c.open_price : 0)
export const pct = (x: number) => (x >= 0 ? '+' : '') + (x * 100).toFixed(1) + '%'
export const money = (n: number) => (Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: n < 1000 ? 2 : 0, maximumFractionDigits: 2 })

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
  return ((data as Company[]) || []).map((c) => ({ ...c, price: +c.price, open_price: +c.open_price, high: +c.high, low: +c.low }))
}
export async function loadHoldings(uid: string) {
  const { data } = await sb.from('zt_holdings').select('ticker,shares,cost').eq('user_id', uid)
  return (data as Holding[]) || []
}
export type Range = 1 | 7 | 30 | 3650
export async function loadHistory(ticker: string, days: Range = 30) {
  const { data } = await sb.rpc('zt_stock_history', { p_ticker: ticker, p_days: days })
  return ((data as PricePoint[]) || []).map((p) => ({ at: p.at, price: +p.price }))
}
export async function loadMyTrades(uid: string) {
  const { data } = await sb.from('zt_stock_trades').select('id,ticker,side,shares,price,total,at').eq('user_id', uid).order('at', { ascending: false }).limit(30)
  return (data as { id: number; ticker: string; side: 'buy' | 'sell' | 'ipo'; shares: number; price: number; total: number; at: string }[]) || []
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
export async function trade(ticker: string, side: 'buy' | 'sell', shares: number, expect: number) {
  const { data, error } = await sb.rpc('zt_trade_stock', { p_ticker: ticker, p_side: side, p_shares: shares, p_expect: expect })
  if (error) throw error
  return data as { price: number; total: number; fee: number }
}
export async function nameIsClean(t: string) {
  const { data } = await sb.rpc('zt_clean_name', { t })
  return data !== false
}
export type StockInfo = { ath: number | null; atl: number | null; week_ago: number | null; month_ago: number | null; trades: number; trades_today: number; holders: number; fees_earned: number | null }
export async function loadInfo(ticker: string) {
  const { data } = await sb.rpc('zt_stock_info', { p_ticker: ticker })
  const d = (data || {}) as Record<string, unknown>
  const n = (v: unknown) => (v == null ? null : +v)
  return { ath: n(d.ath), atl: n(d.atl), week_ago: n(d.week_ago), month_ago: n(d.month_ago), trades: +(d.trades as number || 0), trades_today: +(d.trades_today as number || 0), holders: +(d.holders as number || 0), fees_earned: n(d.fees_earned) } as StockInfo
}
/** 7-day mini lines for the board, by ticker */
export async function loadSparks() {
  const { data } = await sb.rpc('zt_stock_sparks')
  return new Map(((data as { ticker: string; pts: (number | string)[] }[]) || []).map((r) => [r.ticker, (r.pts || []).map(Number)]))
}
export type Tape = { ticker: string; side: 'buy' | 'sell' | 'ipo'; shares: number; price: number; at: string }
/** the latest trades on the whole exchange, anonymous */
export async function loadTape(limit = 15) {
  const { data } = await sb.rpc('zt_stock_tape', { p_limit: limit })
  return ((data as Tape[]) || []).map((t) => ({ ...t, price: +t.price, shares: +t.shares }))
}
/** the tickers you're watching (on this device) */
const WATCH = 'zeet:zsx-watch'
export const watchList = (): string[] => { try { return JSON.parse(localStorage.getItem(WATCH) || '[]') } catch { return [] } }
export function toggleWatch(t: string) {
  const l = watchList(), on = l.includes(t)
  localStorage.setItem(WATCH, JSON.stringify(on ? l.filter((x) => x !== t) : [...l, t].slice(-50)))
  return !on
}
/** how many shares you can afford right now (fee included), up to the 100-share limit */
export function maxBuy(price: number, points: number) {
  let lo = 0, hi = 100
  while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (quote(price, 'buy', m).total <= points) lo = m; else hi = m - 1 }
  return lo
}
