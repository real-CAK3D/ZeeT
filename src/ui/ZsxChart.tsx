// A live market chart: candles (or a line when there are lots of them), a separate volume strip underneath
// (never a second y-axis), the period's high and low marked, the live price pinned on the right, and a crosshair
// with the candle's open/high/low/close on hover or touch. Up candles are hollow, down candles are filled, so
// direction never depends on colour alone.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadCandles, money, type Candle, type Range } from '../lib/stocks'

export const RANGES: Range[] = ['1H', '1D', '1W', '1M', 'ALL']
const RANGE_NAME: Record<Range, string> = { '1H': 'last hour', '1D': 'last day', '1W': 'last week', '1M': 'last month', ALL: 'all time' }

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(320)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

const tFmt = (iso: string, range: Range) => {
  const d = new Date(iso)
  if (range === '1H' || range === '1D') return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (range === '1W') return d.toLocaleDateString(undefined, { weekday: 'short', hour: 'numeric' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** loads its own candles and refreshes them every 15 seconds while on screen */
export function ZsxChart({ ticker, range, refPrice, live = true, height = 190, poke }: { ticker: string; range: Range; refPrice?: number; live?: boolean; height?: number; poke?: unknown }) {
  const [data, setData] = useState<Candle[] | null>(null)
  useEffect(() => {
    let dead = false
    const load = () => loadCandles(ticker, range).then((d) => { if (!dead) setData(d) }, () => {})
    setData(null)
    load()
    const t = live ? setInterval(() => { if (!document.hidden) load() }, 15000) : 0
    return () => { dead = true; if (t) clearInterval(t) }
  }, [ticker, range, live])
  // a trade just happened: pull fresh candles now
  useEffect(() => { if (poke !== undefined) loadCandles(ticker, range).then(setData, () => {}) }, [poke])
  if (!data) return <div className="zsx-chart2 loading" style={{ height: height + 44 }} aria-busy="true" />
  if (data.length < 2) return <div className="zsx-chart2 empty tiny sub" style={{ height: height + 44 }}>The chart fills in as the market trades.</div>
  return <Plot data={data} range={range} refPrice={refPrice} height={height} label={`${ticker} price, ${RANGE_NAME[range]}`} />
}

function Plot({ data, range, refPrice, height, label }: { data: Candle[]; range: Range; refPrice?: number; height: number; label: string }) {
  const [box, W] = useWidth<HTMLDivElement>()
  const [hov, setHov] = useState<number | null>(null)
  const [mode, setMode] = useState<'auto' | 'candles' | 'line'>('auto')
  const H = height, VH = 40, padR = 58, padT = 14, padB = 14
  const n = data.length
  const pw = W - padR
  const slot = pw / n
  const candles = mode === 'candles' || (mode === 'auto' && slot >= 4)
  const { lo, hi, iHi, iLo, vMax } = useMemo(() => {
    let lo = Infinity, hi = -Infinity, iHi = 0, iLo = 0, vMax = 1
    data.forEach((k, i) => {
      if (k.h > hi) { hi = k.h; iHi = i }
      if (k.l < lo) { lo = k.l; iLo = i }
      vMax = Math.max(vMax, k.v)
    })
    return { lo, hi, iHi, iLo, vMax }
  }, [data])
  const yLo = Math.min(lo, refPrice ?? lo), yHi = Math.max(hi, refPrice ?? hi)
  const pad = (yHi - yLo) * 0.08 || yHi * 0.01 || 1
  const a = yLo - pad, b = yHi + pad
  const y = (p: number) => padT + (1 - (p - a) / (b - a)) * (H - padT - padB)
  const x = (i: number) => i * slot + slot / 2
  const last = data[n - 1]
  const first = data[0]
  const up = last.c >= (refPrice ?? first.o)
  const col = up ? 'var(--zsx-up)' : 'var(--zsx-down)'
  const ticks = [0, 0.5, 1].map((f) => a + pad + f * (b - a - 2 * pad))
  const line = data.map((k, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(k.c).toFixed(1)).join(' ')
  const bw = Math.max(1, Math.min(10, slot - 2))  // 2px gap between candles
  const pick = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    const i = Math.floor((clientX - r.left) / slot)
    setHov(i >= 0 && i < n ? i : null)
  }
  const h = hov != null ? data[hov] : null
  const lbl = (i: number) => Math.min(pw - 34, Math.max(34, x(i)))
  return (
    <div className="zsx-chart2" ref={box}>
      <div className="zsx-chart-tools">
        <span className="tiny sub">{tFmt(first.t, range)} to now</span>
        <div className="seg tiny" role="group" aria-label="Chart style">
          <button className={candles ? 'on' : ''} aria-pressed={candles} onClick={() => setMode('candles')}>Candles</button>
          <button className={!candles ? 'on' : ''} aria-pressed={!candles} onClick={() => setMode('line')}>Line</button>
        </div>
      </div>
      <svg width={W} height={H + VH + 18} role="img" aria-label={`${label}: from ${money(first.o)} to ${money(last.c)}, high ${money(hi)}, low ${money(lo)}`}
        onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHov(null)} style={{ touchAction: 'pan-y', display: 'block' }}>
        <defs><linearGradient id={'zg' + label.length} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={col} stopOpacity=".28" /><stop offset="1" stopColor={col} stopOpacity="0" /></linearGradient></defs>
        {/* recessive grid + price labels on the right */}
        {ticks.map((p, i) => (
          <g key={i}>
            <line x1={0} x2={pw} y1={y(p)} y2={y(p)} className="zsx-grid" />
            <text x={W - 4} y={y(p) + 4} textAnchor="end" className="zsx-axis">{money(p)}</text>
          </g>
        ))}
        {refPrice != null && <line x1={0} x2={pw} y1={y(refPrice)} y2={y(refPrice)} className="zsx-ref" />}
        {candles ? data.map((k, i) => {
          const u = k.c >= k.o, c = u ? 'var(--zsx-up)' : 'var(--zsx-down)'
          const top = y(Math.max(k.o, k.c)), bot = y(Math.min(k.o, k.c))
          return (
            <g key={k.t} opacity={hov == null || hov === i ? 1 : 0.55}>
              <line x1={x(i)} x2={x(i)} y1={y(k.h)} y2={y(k.l)} stroke={c} strokeWidth={1} />
              <rect x={x(i) - bw / 2} y={top} width={bw} height={Math.max(1, bot - top)} rx={Math.min(2, bw / 4)} fill={u ? 'var(--zsx-bg, #0b0b12)' : c} stroke={c} strokeWidth={1.2} />
            </g>
          )
        }) : (
          <>
            <path d={line + ` L${x(n - 1)} ${H - padB} L${x(0)} ${H - padB} Z`} fill={`url(#zg${label.length})`} />
            <path d={line} fill="none" stroke={col} strokeWidth={2} strokeLinejoin="round" />
          </>
        )}
        {/* the period's high and low */}
        <g className="zsx-mark">
          <circle cx={x(iHi)} cy={y(hi)} r={3} />
          <text x={lbl(iHi)} y={Math.max(10, y(hi) - 6)} textAnchor="middle">H {money(hi)}</text>
          <circle cx={x(iLo)} cy={y(lo)} r={3} />
          <text x={lbl(iLo)} y={Math.min(H - 2, y(lo) + 14)} textAnchor="middle">L {money(lo)}</text>
        </g>
        {/* live price */}
        <line x1={x(n - 1)} x2={pw} y1={y(last.c)} y2={y(last.c)} stroke={col} strokeDasharray="3 3" strokeWidth={1} />
        <circle cx={x(n - 1)} cy={y(last.c)} r={3.5} fill={col} className="zsx-livedot" />
        <rect x={pw + 2} y={y(last.c) - 9} width={padR - 4} height={18} rx={5} fill={col} />
        <text x={pw + 2 + (padR - 4) / 2} y={y(last.c) + 4} textAnchor="middle" className="zsx-axis live">{money(last.c)}</text>
        {/* volume strip, its own scale */}
        <g transform={`translate(0 ${H + 4})`}>
          {data.map((k, i) => {
            const vh = (k.v / vMax) * VH
            return <rect key={k.t} x={x(i) - Math.max(0.5, bw / 2)} y={VH - vh} width={Math.max(1, bw)} height={vh} rx={Math.min(2, bw / 4)} fill={k.c >= k.o ? 'var(--zsx-up)' : 'var(--zsx-down)'} opacity={hov === i ? 0.9 : 0.35} />
          })}
          <text x={W - 4} y={10} textAnchor="end" className="zsx-axis">vol</text>
        </g>
        <text x={2} y={H + VH + 16} className="zsx-axis">{tFmt(first.t, range)}</text>
        <text x={pw / 2} y={H + VH + 16} textAnchor="middle" className="zsx-axis">{tFmt(data[Math.floor(n / 2)].t, range)}</text>
        <text x={pw} y={H + VH + 16} textAnchor="end" className="zsx-axis">{tFmt(last.t, range)}</text>
        {h && hov != null && <line x1={x(hov)} x2={x(hov)} y1={padT / 2} y2={H + VH + 4} className="zsx-cross" />}
      </svg>
      {h && hov != null && (
        <div className="zsx-tip" style={{ left: Math.min(W - 150, Math.max(0, x(hov) - 75)) }}>
          <b>{tFmt(h.t, range)}</b>
          <span>Open <i>{money(h.o)}</i></span><span>High <i>{money(h.h)}</i></span>
          <span>Low <i>{money(h.l)}</i></span><span>Close <i>{money(h.c)}</i></span>
          <span>Volume <i>{h.v.toLocaleString()}</i></span>
        </div>
      )}
    </div>
  )
}

export function RangeTabs({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="seg small zsx-range" role="tablist" aria-label="Chart range">
      {RANGES.map((r) => <button key={r} role="tab" aria-selected={value === r} className={value === r ? 'on' : ''} onClick={() => onChange(r)}>{r === 'ALL' ? 'All' : r}</button>)}
    </div>
  )
}
