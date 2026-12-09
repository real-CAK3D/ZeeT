// Holo card tuning: what the live editor saves on your profile, so everyone sees your card the way you set it.
export type HoloTune = { shine: number; size: number; glare: number; border: number; edge: number; foil: string; tilt: number }

// softer than React Bits' demo: a gentle foil, no glitter edge
export const HOLO_DEFAULT: HoloTune = { shine: 0.32, size: 1, glare: 0.22, border: 3, edge: 0.35, foil: '#e2e6ec', tilt: 12 }

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
export function holoTune(raw?: Partial<HoloTune> | null): HoloTune {
  const r = raw || {}
  return {
    shine: num(r.shine, 0, 1, HOLO_DEFAULT.shine),
    size: num(r.size, 0.5, 2, HOLO_DEFAULT.size),
    glare: num(r.glare, 0, 1, HOLO_DEFAULT.glare),
    border: num(r.border, 0, 10, HOLO_DEFAULT.border),
    edge: num(r.edge, 0, 1, HOLO_DEFAULT.edge),
    foil: typeof r.foil === 'string' && /^#[0-9a-f]{6}$/i.test(r.foil) ? r.foil : HOLO_DEFAULT.foil,
    tilt: num(r.tilt, 0, 20, HOLO_DEFAULT.tilt)
  }
}
