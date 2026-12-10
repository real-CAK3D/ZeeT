// Little map avatars, drawn with DiceBear (only the CC0 / public-domain styles, so no credit is needed).
import { createAvatar } from '@dicebear/core'
import * as lorelei from '@dicebear/lorelei'
import * as notionists from '@dicebear/notionists'
import * as openPeeps from '@dicebear/open-peeps'
import * as pixelArt from '@dicebear/pixel-art'

/** photo: show the profile picture (e.g. a Bitmoji) on the map instead of the drawn avatar */
export type MapAvatar = { style: StyleId; seed: string; parts: Record<string, string>; bg: string; photo?: boolean }
export type StyleId = 'notionists' | 'lorelei' | 'openPeeps' | 'pixelArt'

const STYLES = { notionists, lorelei, openPeeps, pixelArt } as const
export const STYLE_LABEL: Record<StyleId, string> = { notionists: 'Sketch', lorelei: 'Cute', openPeeps: 'Doodle', pixelArt: 'Pixel' }

// the parts you can flip through for each style (the most fun ones, not every knob)
const PARTS: Record<StyleId, [key: string, label: string][]> = {
  notionists: [['hair', 'Hair'], ['eyes', 'Eyes'], ['brows', 'Brows'], ['lips', 'Mouth'], ['nose', 'Nose'], ['glasses', 'Glasses'], ['beard', 'Beard'], ['body', 'Fit']],
  lorelei: [['hair', 'Hair'], ['eyes', 'Eyes'], ['eyebrows', 'Brows'], ['mouth', 'Mouth'], ['nose', 'Nose'], ['glasses', 'Glasses'], ['earrings', 'Earrings'], ['head', 'Face']],
  openPeeps: [['head', 'Hair'], ['face', 'Face'], ['facialHair', 'Beard'], ['accessories', 'Glasses']],
  pixelArt: [['hair', 'Hair'], ['eyes', 'Eyes'], ['mouth', 'Mouth'], ['glasses', 'Glasses'], ['hat', 'Hat'], ['beard', 'Beard'], ['clothing', 'Fit']]
}
// parts that can also be switched off
const OPTIONAL = new Set(['glasses', 'beard', 'earrings', 'facialHair', 'accessories', 'hat'])

export function partsFor(style: StyleId) {
  const props = (STYLES[style] as any).schema.properties as Record<string, any>
  return PARTS[style]
    .filter(([k]) => props[k]?.items?.enum)
    .map(([key, label]) => ({ key, label, values: [...(OPTIONAL.has(key) ? ['none'] : []), ...(props[key].items.enum as string[])] }))
}

export const BGS = ['transparent', 'b026ff', '22d3ee', 'f472b6', 'facc15', '4ade80', 'fb923c', '1f2937']

export function defaultAvatar(seed: string): MapAvatar {
  return { style: 'notionists', seed, parts: {}, bg: 'b026ff' }
}

const cache = new Map<string, string>()
/** data: URI for an <img>. `wave` swaps in a waving pose (notionists) for the zoomed-in hello. */
export function avatarUri(a: MapAvatar, wave = false): string {
  const key = JSON.stringify(a) + wave
  const hit = cache.get(key)
  if (hit) return hit
  const opts: Record<string, unknown> = { seed: a.seed, size: 128 }
  if (a.bg && a.bg !== 'transparent') {
    opts.backgroundColor = [a.bg]
    opts.radius = 50
  }
  for (const [k, v] of Object.entries(a.parts || {})) {
    if (v === 'none') opts[k + 'Probability'] = 0
    else {
      opts[k] = [v]
      if (OPTIONAL.has(k)) opts[k + 'Probability'] = 100
    }
  }
  if (a.style === 'notionists') {
    opts.gesture = wave ? ['waveLongArms'] : []
    opts.gestureProbability = wave ? 100 : 0
  }
  let uri: string
  try {
    // a friend's saved avatar could hold a style or part we don't know: fall back instead of crashing the map
    uri = createAvatar((STYLES[a.style] || STYLES.notionists) as any, opts).toDataUri()
  } catch {
    uri = createAvatar(STYLES.notionists as any, { seed: key }).toDataUri()
  }
  if (cache.size > 300) cache.clear()
  cache.set(key, uri)
  return uri
}

/** "nearby" mode: round to ~1 km so the exact spot never leaves the phone */
export function fuzz(lat: number, lng: number, precise: boolean) {
  if (precise) return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 }
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 }
}
