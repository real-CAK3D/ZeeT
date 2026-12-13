// Live holo card editor, like the customiser on React Bits' HoloCard page: drag the sliders and the
// card updates as you go. Saved on your profile so everyone sees your card this way.
import { useState } from 'react'
import HoloFlip, { type HoloPreset } from '../fx/HoloFlip'
import { app, updateProfile, toast } from '../lib/app'
import { HOLO_DEFAULT, holoTune, type HoloTune } from '../lib/holo'
import { Avatar, Name, Sheet } from './kit'
import { Ico } from './icons'
import { levelFor } from '../lib/theme'
import { titleFor } from '../lib/levels'
import { RotateCcw } from 'lucide-react'

const FOILS = ['#e2e6ec', '#f5d08a', '#b9f3ff', '#ffc6f1', '#c9b6ff', '#b8ffcf']

type Knob = { k: keyof HoloTune; label: string; hint: string; min: number; max: number; step: number; fmt?: (v: number) => string }
const pct = (v: number) => Math.round(v * 100) + '%'
const GROUPS: { title: string; knobs: Knob[] }[] = [
  { title: 'Shine', knobs: [
    { k: 'shine', label: 'Holo strength', hint: 'How bright the rainbow foil is', min: 0, max: 1, step: 0.01, fmt: pct },
    { k: 'size', label: 'Pattern size', hint: 'Bigger or tighter foil pattern', min: 0.5, max: 2, step: 0.05, fmt: (v) => v.toFixed(2) + '×' },
    { k: 'glare', label: 'Glare', hint: 'The light streak that follows your finger', min: 0, max: 1, step: 0.01, fmt: pct },
  ] },
  { title: 'Border', knobs: [
    { k: 'border', label: 'Border width', hint: 'The foil frame around the card', min: 0, max: 10, step: 0.5, fmt: (v) => v + 'px' },
    { k: 'edge', label: 'Border sparkle', hint: 'Glints running along the frame', min: 0, max: 1, step: 0.01, fmt: pct },
  ] },
  { title: 'Motion', knobs: [
    { k: 'tilt', label: 'Tilt', hint: 'How far the card leans when you move it', min: 0, max: 20, step: 1, fmt: (v) => v + '°' },
  ] },
]

export function HoloEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = app.use((s) => s.me)!
  const [t, setT] = useState<HoloTune>(() => holoTune(me.holo))
  const [busy, setBusy] = useState(false)
  const preset = (me.flair?.holo_fx?.replace('ho_', '') as HoloPreset | undefined) || 'rainbow'
  const set = (k: keyof HoloTune, v: number | string) => setT((x) => ({ ...x, [k]: v }))
  const lvl = levelFor(me.xp)
  // looks like the real card: banner strip, avatar on its edge, name and title under it
  const face = (
    <div className="holoed-face" style={{ ['--pc' as string]: me.color }}>
      <div className="holoed-banner" />
      <div className="holoed-ava"><Avatar emoji={me.avatar} color={me.color} size={68} url={me.avatar_url} flair={me.flair} uid={me.id} /><span className="pc-lvl">{lvl}</span></div>
      <b className="holoed-name"><Name p={me} /></b>
      <div className="tiny sub">@{me.handle}</div>
      <div className="holoed-title">{titleFor(lvl)} · {me.xp.toLocaleString()} XP</div>
      <div className="holoed-tip tiny">Drag or tilt to see the foil</div>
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
    <Sheet open={open} onClose={onClose} title="Holo card editor" portal>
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
            radius={26}
            hoverScale={1}
            shadow={false}
            idle
          />
        </div>
        <div className="holoed-controls">
          <div className="holoed-pattern small">Foil pattern <b>{preset}</b> <span className="sub">· more patterns in the Swag shop</span></div>
          {GROUPS.map((gp) => (
            <section key={gp.title} className="holoed-group">
              <h4>{gp.title}</h4>
              {gp.knobs.map((n) => (
                <label key={n.k} className="holoed-knob">
                  <span className="row between"><span>{n.label}</span><b>{n.fmt ? n.fmt(t[n.k] as number) : t[n.k]}</b></span>
                  <input type="range" min={n.min} max={n.max} step={n.step} value={t[n.k] as number} onChange={(e) => set(n.k, Number(e.target.value))} aria-describedby={'hk-' + n.k} />
                  <span id={'hk-' + n.k} className="tiny sub">{n.hint}</span>
                </label>
              ))}
            </section>
          ))}
          <section className="holoed-group">
            <h4>Foil color</h4>
            <div className="row wrap" style={{ gap: 10 }}>
              {FOILS.map((c) => (
                <button key={c} className={'swatch' + (t.foil === c ? ' on' : '')} style={{ background: c }} aria-label={'Foil ' + c} onClick={() => set('foil', c)} />
              ))}
              <input type="color" className="swatch-pick" value={t.foil} onChange={(e) => set('foil', e.target.value)} aria-label="Pick any foil color" />
            </div>
          </section>
          <div className="row holoed-save">
            <button className="btn" onClick={() => setT({ ...HOLO_DEFAULT })}><Ico i={RotateCcw} /> Reset</button>
            <button className="btn primary grow" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save my card'}</button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
