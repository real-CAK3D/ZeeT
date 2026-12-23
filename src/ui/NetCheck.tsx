import { useState } from 'react'
import { Ico } from './icons'
import { netCheck, pingWord, type NetReport, type PingResult } from '../lib/ping'

function Line({ label, desc, r }: { label: string; desc: string; r: PingResult }) {
  const w = pingWord(r?.median)
  return (
    <div className="netline">
      <div className="grow"><b>{label}</b><div className="tiny sub">{desc}</div></div>
      <div className="right">
        <span className={'netpill ' + w.tone}>{w.word}</span>
        <div className="tiny sub">{r ? `${r.median} ms · ±${r.jitter}${r.lost ? ` · ${r.lost} lost` : ''}` : 'failed'}</div>
      </div>
    </div>
  )
}

/** Settings → Calls: test the connection to ZeeT */
export function NetCheck() {
  const [busy, setBusy] = useState(false)
  const [r, setR] = useState<NetReport | null>(null)
  const run = async () => { setBusy(true); try { setR(await netCheck()) } finally { setBusy(false) } }
  return (
    <div className="col" style={{ gap: 8 }}>
      <button className="btn" disabled={busy} onClick={run}><Ico e="📶" /> {busy ? 'Checking…' : r ? 'Check again' : 'Check my connection'}</button>
      {r && (
        <div className="card col" style={{ gap: 8 }}>
          <div className="small">{r.online ? 'Online' : 'Offline'}{r.type ? ` · ${r.type}` : ''}{r.speed ? ` · about ${r.speed}` : ''}</div>
          <Line label="ZeeT website" desc="Loading the app" r={r.site} />
          <Line label="ZeeT server" desc="Profiles, posts, Aura" r={r.server} />
          <Line label="Live line" desc="Chats, rings, calls starting" r={r.live} />
          <div className="tiny sub">ms = how long a round trip takes. Lower is better. ± is how much it jumps around.</div>
        </div>
      )}
    </div>
  )
}
