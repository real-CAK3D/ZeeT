// Live holo card editor, like the customiser on React Bits' HoloCard page: drag the sliders and the
// card updates as you go. Saved on your profile so everyone sees your card this way.
import { useState } from 'react'
import HoloFlip, { type HoloPreset } from '../fx/HoloFlip'
import { app, updateProfile, toast } from '../lib/app'
import { HOLO_DEFAULT, holoTune, type HoloTune } from '../lib/holo'
import { Avatar, Name, Sheet } from './kit'
import { Ico } from './icons'
import { RotateCcw } from 'lucide-react'

const FOILS = ['#e2e6ec', '#f5d08a', '#b9f3ff', '#ffc6f1', '#c9b6ff', '#b8ffcf']

type Knob = { k: keyof HoloTune; label: string; min: number; max: number; step: number; fmt?: (v: number) => string }
const KNOBS: Knob[] = [
  { k: 'shine', label: 'Holo strength', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
  { k: 'size', label: 'Pattern size', min: 0.5, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
  { k: 'glare', label: 'Glare', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
  { k: 'border', label: 'Border width', min: 0, max: 10, step: 0.5, fmt: (v) => v + 'px' },
  { k: 'edge', label: 'Border shine', min: 0, max: 1, step: 0.01, fmt: (v) => Math.round(v * 100) + '%' },
  { k: 'tilt', label: 'Tilt', min: 0, max: 20, step: 1, fmt: (v) => v + '°' }
]

export function HoloEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [t, setT] = useState<HoloTune>(() => holoTune(me.holo))
  const [busy, setBusy] = useState(false)
  const preset = (me.flair?.holo_fx?.replace('ho_', '') as HoloPreset | undefined) || 'rainbow'
  const set = (k: keyof HoloTune, v: number | string) => setT((x) => ({ ...x, [k]: v }))
  const face = (
    <div className="holoed-face" style={{ ['--pc' as string]: me.color }}>
      <Avatar emoji={me.avatar} color={me.color} size={74} url={me.avatar_url} flair={me.flair} uid={me.id} />
      <Name p={me} />
      <div className="tiny sub">Drag or tilt your phone</div>
    </div>
  )
  async function save() {
    setBusy(true)
    await updateProfile({ holo: t })
    setBusy(false)
    toast('Holo card saved', '🃏')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="🃏 Holo card editor" portal>
      <div className="holoed">
        <div className="holoed-preview">
          <HoloFlip
            front={face}
            back={face}
            art={{ image: me.header_url, glow: me.color }}
            preset={preset}
            intensity={t.shine}
            scale={t.size}
            glare={t.glare}
            frame={t.border}
            edgeSparkle={t.edge}
            foilColor={t.foil}
            tiltMax={t.tilt}
            radius={24}
            hoverScale={1}
            shadow={false}
            idle
          />
        </div>
        <div className="col" style={{ gap: 10 }}>
          <div className="tiny sub">Pattern: <b>{preset}</b>. Get more holo patterns in the Swag shop.</div>
          {KNOBS.map((n) => (
            <label key={n.k} className="holoed-knob">
              <span className="row between small">
                <span>{n.label}</span>
                <b>{n.fmt ? n.fmt(t[n.k] as number) : t[n.k]}</b>
              </span>
              <input type="range" min={n.min} max={n.max} step={n.step} value={t[n.k] as number} onChange={(e) => set(n.k, Number(e.target.value))} />
            </label>
          ))}
          <div className="small">Foil colour</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {FOILS.map((c) => (
              <button key={c} className={'swatch' + (t.foil === c ? ' on' : '')} style={{ background: c }} aria-label={'Foil ' + c} onClick={() => set('foil', c)} />
            ))}
            <input type="color" className="swatch-pick" value={t.foil} onChange={(e) => set('foil', e.target.value)} aria-label="Pick any foil colour" />
          </div>
          <div className="row">
            <button className="btn" onClick={() => setT({ ...HOLO_DEFAULT })}><Ico i={RotateCcw} /> Reset</button>
            <button className="btn primary grow" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save my card'}</button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
