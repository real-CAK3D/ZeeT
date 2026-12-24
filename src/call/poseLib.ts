// The Form coach's exercise library: how each move is counted from your joints, and what form tips it gives.
// Angles use the model's 3D body points (so they hold up from any angle); "higher/lower" checks use the picture.
import type { NormalizedLandmark as L } from '@mediapipe/tasks-vision'

export type Frame = {
  lm: L[] // picture points, 0..1 (mirrored for the selfie camera)
  w: L[] // 3D points in meters, hips in the middle
  side: 0 | 1 // the side of the body that faces the camera best (0 = left)
  ax: number // picture width / height
  torso: number // shoulder-to-hip length in picture units, for scaling
}
export type Cat = 'calisthenics' | 'legs' | 'core' | 'cardio' | 'strength' | 'stretch' | 'free'
export const CATS: { id: Cat; name: string }[] = [
  { id: 'calisthenics', name: 'Calisthenics' },
  { id: 'legs', name: 'Legs' },
  { id: 'core', name: 'Core' },
  { id: 'cardio', name: 'Cardio' },
  { id: 'strength', name: 'Weights' },
  { id: 'stretch', name: 'Stretch' },
  { id: 'free', name: 'Free' }
]
type Fault = { when: (f: Frame, working: boolean) => boolean; tip: string }
export type Def = {
  id: string
  name: string
  cat: Cat
  view: 'side' | 'front' | 'any'
  /** what has to be in view: whole body standing, upper body, or whole body on the floor */
  fit: 'full' | 'upper' | 'floor'
  setup: string
  kind: 'reps' | 'alt' | 'seq' | 'hold' | 'free'
  /** reps: in the working part of the move / back to the start (one rep = go then back) */
  go?: (f: Frame) => boolean
  back?: (f: Frame) => boolean
  /** a number shown on screen during the rep, like the knee angle */
  measure?: (f: Frame) => number
  at?: Part
  depth?: { best: 'min' | 'max'; ok: (v: number) => boolean; tip: string }
  /** alt: each side counts on its own (high knees, mountain climbers) */
  sideUp?: (f: Frame, s: 0 | 1) => boolean
  sideDown?: (f: Frame, s: 0 | 1) => boolean
  /** seq: the steps of one rep, in order (burpees) */
  steps?: ((f: Frame) => boolean)[]
  /** hold: true while the position is right */
  good?: (f: Frame) => boolean
  faults?: Fault[]
  cue?: string
  /** reps only count while this is true (push-ups: body flat, hands down), so standing around never counts */
  pos?: (f: Frame) => boolean
  /** a rep faster than this (ms, down and up) gets a "slow down" (default 1100) */
  minRepMs?: number
}

const IDX = { S: [11, 12], E: [13, 14], W: [15, 16], H: [23, 24], K: [25, 26], A: [27, 28], Hl: [29, 30], T: [31, 32] } as const
export type Part = keyof typeof IDX
export const at = (p: Part, s: 0 | 1) => IDX[p][s]

function ang3(a: L, b: L, c: L) {
  const u = [a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)], v = [c.x - b.x, c.y - b.y, (c.z ?? 0) - (b.z ?? 0)]
  const n = Math.hypot(u[0], u[1], u[2]) * Math.hypot(v[0], v[1], v[2]) || 1
  return (Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / n))) * 180) / Math.PI
}
/** the angle a-b-c in degrees on one side of the body (3D) */
const A = (f: Frame, a: Part, b: Part, c: Part, s: 0 | 1 = f.side) => ang3(f.w[IDX[a][s]], f.w[IDX[b][s]], f.w[IDX[c][s]])
const both = (f: Frame, a: Part, b: Part, c: Part) => [A(f, a, b, c, 0), A(f, a, b, c, 1)]
const avg = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length
const P = (f: Frame, p: Part, s: 0 | 1 = f.side) => f.lm[IDX[p][s]]
/** picture-height distance, in torso lengths (positive = a is lower than b) */
const below = (f: Frame, a: L, b: L) => (a.y - b.y) / (f.torso || 0.3)
/** how far the torso leans from straight up, in degrees (0 = upright, 90 = flat) */
const lean = (f: Frame) => {
  const s = P(f, 'S'), h = P(f, 'H')
  return (Math.atan2(Math.abs((s.x - h.x) * f.ax), Math.abs(h.y - s.y)) * 180) / Math.PI
}
const flat = (f: Frame) => lean(f) > 55
const upright = (f: Frame) => lean(f) < 30
const line = (f: Frame) => A(f, 'S', 'H', 'A') // 180 = shoulder, hip and ankle in a straight line
const sagging = (f: Frame) => { const s = P(f, 'S'), h = P(f, 'H'), a = P(f, 'A'); return h.y > (s.y + a.y) / 2 }
const nose = (f: Frame) => f.lm[0]
/** hands on the floor: both wrists lower than the shoulders */
const handsDown = (f: Frame) => P(f, 'W', 0).y > P(f, 'S', 0).y && P(f, 'W', 1).y > P(f, 'S', 1).y
/** standing: ankles well below the hips */
const standing = (f: Frame) => below(f, P(f, 'A'), P(f, 'H')) > 0.45

export const LIB: Def[] = [
  // ---------- calisthenics ----------
  {
    id: 'pushup', name: 'Push-ups', cat: 'calisthenics', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Side-on to the phone, the phone low near the floor.',
    measure: (f) => A(f, 'S', 'E', 'W'), at: 'E',
    go: (f) => A(f, 'S', 'E', 'W') < 105, back: (f) => A(f, 'S', 'E', 'W') > 150,
    depth: { best: 'min', ok: (v) => v < 95, tip: 'Go lower, chest toward the floor' },
    faults: [{ when: (f) => line(f) < 145, tip: 'Keep your body in one straight line' }],
    pos: (f) => lean(f) > 50 && handsDown(f),
    cue: 'Clean rep'
  },
  {
    id: 'kneepushup', name: 'Knee push-ups', cat: 'calisthenics', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Side-on to the phone, knees on the floor.',
    measure: (f) => A(f, 'S', 'E', 'W'), at: 'E',
    go: (f) => A(f, 'S', 'E', 'W') < 105, back: (f) => A(f, 'S', 'E', 'W') > 150,
    depth: { best: 'min', ok: (v) => v < 95, tip: 'Go lower, chest toward the floor' },
    faults: [{ when: (f) => A(f, 'S', 'H', 'K') < 140, tip: 'Hips in line with your shoulders and knees' }],
    pos: (f) => lean(f) > 45 && handsDown(f)
  },
  {
    id: 'pike', name: 'Pike push-ups', cat: 'calisthenics', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Side-on, hips high like an upside-down V.',
    measure: (f) => A(f, 'S', 'E', 'W'), at: 'E',
    go: (f) => A(f, 'S', 'E', 'W') < 110, back: (f) => A(f, 'S', 'E', 'W') > 150,
    depth: { best: 'min', ok: (v) => v < 100, tip: 'Lower your head closer to the floor' },
    faults: [{ when: (f) => A(f, 'S', 'H', 'A') > 125, tip: 'Hips higher, make a V shape' }],
    pos: (f) => lean(f) > 30 && handsDown(f)
  },
  {
    id: 'dip', name: 'Dips', cat: 'calisthenics', view: 'side', fit: 'upper', kind: 'reps',
    setup: 'Side-on to the phone, on bars or a sturdy chair.',
    measure: (f) => A(f, 'S', 'E', 'W'), at: 'E',
    go: (f) => A(f, 'S', 'E', 'W') < 110, back: (f) => A(f, 'S', 'E', 'W') > 155,
    depth: { best: 'min', ok: (v) => v < 100, tip: 'Go down till your arms make a right angle' },
    cue: 'Clean dip'
  },
  {
    id: 'pullup', name: 'Pull-ups / chin-ups', cat: 'calisthenics', view: 'front', fit: 'upper', kind: 'reps',
    setup: 'Face the phone from below the bar, with your hands and head in view.',
    go: (f) => nose(f).y < Math.min(P(f, 'W', 0).y, P(f, 'W', 1).y) + 0.02,
    back: (f) => avg(both(f, 'S', 'E', 'W')) > 150,
    measure: (f) => avg(both(f, 'S', 'E', 'W')), at: 'E',
    faults: [{ when: (f, w) => w && Math.abs(P(f, 'W', 0).y - P(f, 'W', 1).y) > 0.12, tip: 'Pull with both arms evenly' }],
    cue: 'Chin over the bar, nice',
    minRepMs: 1400
  },
  {
    id: 'burpee', name: 'Burpees', cat: 'calisthenics', view: 'side', fit: 'full', kind: 'seq',
    setup: 'Side-on to the phone with room to drop to the floor.',
    steps: [
      (f) => upright(f) && A(f, 'H', 'K', 'A') > 150,
      (f) => flat(f) && line(f) > 150,
      (f) => upright(f) && nose(f).y > Math.max(P(f, 'W', 0).y, P(f, 'W', 1).y)
    ],
    cue: 'Burpee'
  },
  {
    id: 'lsit', name: 'L-sit', cat: 'calisthenics', view: 'side', fit: 'full', kind: 'hold',
    setup: 'Side-on, hands on the floor, parallettes or a chair.',
    good: (f) => A(f, 'S', 'H', 'K') < 115 && A(f, 'H', 'K', 'A') > 155,
    faults: [
      { when: (f) => A(f, 'H', 'K', 'A') <= 155, tip: 'Straighten your legs' },
      { when: (f) => A(f, 'S', 'H', 'K') >= 115, tip: 'Lift your legs higher' }
    ]
  },
  // ---------- legs ----------
  {
    id: 'squat', name: 'Squats', cat: 'legs', view: 'side', fit: 'full', kind: 'reps',
    setup: 'Stand side-on to the phone, feet hip-width apart.',
    measure: (f) => A(f, 'H', 'K', 'A'), at: 'K',
    go: (f) => A(f, 'H', 'K', 'A') < 120, back: (f) => A(f, 'H', 'K', 'A') > 160,
    depth: { best: 'min', ok: (v) => v < 100, tip: 'Go a bit lower, thighs to parallel' },
    faults: [{ when: (f, w) => w && lean(f) > 55, tip: 'Chest up, keep your back straighter' }],
    pos: standing,
    cue: 'Nice depth'
  },
  {
    id: 'jumpsquat', name: 'Jump squats', cat: 'legs', view: 'side', fit: 'full', kind: 'reps',
    setup: 'Side-on to the phone, room above your head.',
    measure: (f) => A(f, 'H', 'K', 'A'), at: 'K',
    go: (f) => A(f, 'H', 'K', 'A') < 120, back: (f) => A(f, 'H', 'K', 'A') > 165,
    depth: { best: 'min', ok: (v) => v < 110, tip: 'Sink lower before you jump' },
    faults: [{ when: (f, w) => w && lean(f) > 50, tip: 'Chest up' }],
    cue: 'Explode'
  },
  {
    id: 'lunge', name: 'Lunges', cat: 'legs', view: 'side', fit: 'full', kind: 'reps',
    setup: 'Stand side-on to the phone with room to step forward.',
    measure: (f) => Math.min(...both(f, 'H', 'K', 'A')), at: 'K',
    go: (f) => Math.min(...both(f, 'H', 'K', 'A')) < 115, back: (f) => Math.min(...both(f, 'H', 'K', 'A')) > 155,
    depth: { best: 'min', ok: (v) => v < 105, tip: 'Drop your back knee lower' },
    faults: [{ when: (f, w) => w && lean(f) > 30, tip: 'Stay tall through your chest' }]
  },
  {
    id: 'wallsit', name: 'Wall sit', cat: 'legs', view: 'side', fit: 'full', kind: 'hold',
    setup: 'Back flat on a wall, side-on to the phone.',
    good: (f) => { const k = A(f, 'H', 'K', 'A'); return k > 75 && k < 115 },
    faults: [
      { when: (f) => A(f, 'H', 'K', 'A') >= 115, tip: 'Slide down till your knees make a right angle' },
      { when: (f) => A(f, 'H', 'K', 'A') <= 75, tip: 'Come up a little' }
    ]
  },
  {
    id: 'calf', name: 'Calf raises', cat: 'legs', view: 'side', fit: 'full', kind: 'reps',
    setup: 'Stand side-on, the phone low so your feet are clear.',
    go: (f) => f.w[at('T', f.side)].y - f.w[at('Hl', f.side)].y > 0.045,
    back: (f) => f.w[at('T', f.side)].y - f.w[at('Hl', f.side)].y < 0.02,
    cue: 'Squeeze at the top'
  },
  {
    id: 'bridge', name: 'Glute bridges', cat: 'legs', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Lie on your back side-on to the phone, knees bent.',
    measure: (f) => A(f, 'S', 'H', 'K'), at: 'H',
    go: (f) => A(f, 'S', 'H', 'K') > 160, back: (f) => A(f, 'S', 'H', 'K') < 135,
    cue: 'Squeeze your glutes at the top'
  },
  // ---------- core ----------
  {
    id: 'plank', name: 'Plank', cat: 'core', view: 'side', fit: 'floor', kind: 'hold',
    setup: 'Side-on to the phone, the phone low near the floor.',
    good: (f) => flat(f) && line(f) > 160,
    faults: [{ when: (f) => line(f) <= 160, tip: 'x' }]
  },
  {
    id: 'sideplank', name: 'Side plank', cat: 'core', view: 'front', fit: 'floor', kind: 'hold',
    setup: 'Face the phone, propped on one forearm.',
    good: (f) => lean(f) > 45 && line(f) > 160,
    faults: [{ when: (f) => line(f) <= 160, tip: 'Lift your hips, make a straight line' }]
  },
  {
    id: 'situp', name: 'Sit-ups', cat: 'core', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Lie on your back side-on to the phone, knees bent.',
    measure: (f) => A(f, 'S', 'H', 'K'), at: 'H',
    go: (f) => A(f, 'S', 'H', 'K') < 75, back: (f) => A(f, 'S', 'H', 'K') > 115,
    cue: 'Nice and controlled'
  },
  {
    id: 'legraise', name: 'Leg raises', cat: 'core', view: 'side', fit: 'floor', kind: 'reps',
    setup: 'Lie on your back side-on to the phone.',
    measure: (f) => A(f, 'S', 'H', 'A'), at: 'H',
    go: (f) => A(f, 'S', 'H', 'A') < 115, back: (f) => A(f, 'S', 'H', 'A') > 160,
    faults: [{ when: (f, w) => w && A(f, 'H', 'K', 'A') < 145, tip: 'Keep your legs straight' }]
  },
  {
    id: 'climber', name: 'Mountain climbers', cat: 'core', view: 'side', fit: 'floor', kind: 'alt',
    setup: 'Plank side-on to the phone.',
    sideUp: (f, s) => A(f, 'S', 'H', 'K', s) < 100, sideDown: (f, s) => A(f, 'S', 'H', 'K', s) > 140,
    faults: [{ when: (f) => !flat(f), tip: 'Stay low in your plank' }]
  },
  // ---------- cardio ----------
  {
    id: 'jacks', name: 'Jumping jacks', cat: 'cardio', view: 'front', fit: 'full', kind: 'reps',
    setup: 'Face the phone with room to spread your arms and legs.',
    go: (f) => nose(f).y > Math.max(P(f, 'W', 0).y, P(f, 'W', 1).y) && Math.abs(P(f, 'A', 0).x - P(f, 'A', 1).x) > Math.abs(P(f, 'H', 0).x - P(f, 'H', 1).x) * 1.6,
    back: (f) => P(f, 'W', 0).y > P(f, 'S', 0).y && P(f, 'W', 1).y > P(f, 'S', 1).y,
    faults: [{ when: (f, w) => !w && nose(f).y > P(f, 'W', 0).y && Math.abs(P(f, 'A', 0).x - P(f, 'A', 1).x) < Math.abs(P(f, 'H', 0).x - P(f, 'H', 1).x) * 1.3, tip: 'Jump your feet out wider' }]
  },
  {
    id: 'highknees', name: 'High knees', cat: 'cardio', view: 'front', fit: 'full', kind: 'alt',
    setup: 'Face the phone, room to run in place.',
    sideUp: (f, s) => below(f, P(f, 'K', s), P(f, 'H', s)) < 0.25, sideDown: (f, s) => below(f, P(f, 'K', s), P(f, 'H', s)) > 0.6,
    cue: 'Knees up'
  },
  {
    id: 'skater', name: 'Squat jacks', cat: 'cardio', view: 'front', fit: 'full', kind: 'reps',
    setup: 'Face the phone, feet together.',
    go: (f) => avg(both(f, 'H', 'K', 'A')) < 130 && Math.abs(P(f, 'A', 0).x - P(f, 'A', 1).x) > Math.abs(P(f, 'H', 0).x - P(f, 'H', 1).x) * 1.5,
    back: (f) => avg(both(f, 'H', 'K', 'A')) > 160,
    depth: { best: 'min', ok: () => true, tip: '' }
  },
  // ---------- weights (or water bottles) ----------
  {
    id: 'curl', name: 'Bicep curls', cat: 'strength', view: 'any', fit: 'upper', kind: 'reps',
    setup: 'Stand with your arms and hips in view.',
    measure: (f) => Math.min(...both(f, 'S', 'E', 'W')), at: 'E',
    go: (f) => Math.min(...both(f, 'S', 'E', 'W')) < 60, back: (f) => Math.min(...both(f, 'S', 'E', 'W')) > 145,
    depth: { best: 'min', ok: (v) => v < 50, tip: 'Curl all the way up' },
    faults: [{ when: (f, w) => w && Math.max(...both(f, 'H', 'S', 'E')) > 40, tip: 'Keep your elbows by your sides' }]
  },
  {
    id: 'press', name: 'Shoulder press', cat: 'strength', view: 'front', fit: 'upper', kind: 'reps',
    setup: 'Face the phone, weights at your shoulders.',
    go: (f) => P(f, 'W', 0).y < nose(f).y && P(f, 'W', 1).y < nose(f).y && avg(both(f, 'S', 'E', 'W')) > 150,
    back: (f) => avg(both(f, 'S', 'E', 'W')) < 100,
    faults: [{ when: (f, w) => w && Math.abs(P(f, 'W', 0).y - P(f, 'W', 1).y) > 0.1, tip: 'Push both arms up evenly' }],
    cue: 'Locked out'
  },
  {
    id: 'lateral', name: 'Lateral raises', cat: 'strength', view: 'front', fit: 'upper', kind: 'reps',
    setup: 'Face the phone, arms by your sides.',
    measure: (f) => avg(both(f, 'H', 'S', 'E')), at: 'S',
    go: (f) => avg(both(f, 'H', 'S', 'E')) > 75, back: (f) => avg(both(f, 'H', 'S', 'E')) < 30,
    faults: [
      { when: (f, w) => w && avg(both(f, 'H', 'S', 'E')) > 110, tip: 'Stop at shoulder height' },
      { when: (f, w) => w && Math.min(...both(f, 'S', 'E', 'W')) < 130, tip: 'Keep your arms almost straight' }
    ]
  },
  {
    id: 'hinge', name: 'Deadlifts / hip hinge', cat: 'strength', view: 'side', fit: 'full', kind: 'reps',
    setup: 'Stand side-on to the phone.',
    measure: (f) => A(f, 'S', 'H', 'K'), at: 'H',
    go: (f) => A(f, 'S', 'H', 'K') < 115, back: (f) => A(f, 'S', 'H', 'K') > 165,
    faults: [{ when: (f, w) => w && A(f, 'H', 'K', 'A') < 125, tip: "Push your hips back, don't squat it" }],
    cue: 'Stand tall and squeeze'
  },
  // ---------- stretch ----------
  {
    id: 'warrior', name: 'Warrior II', cat: 'stretch', view: 'front', fit: 'full', kind: 'hold',
    setup: 'Face the phone, feet wide, arms out.',
    good: (f) => { const k = both(f, 'H', 'K', 'A'); return Math.min(...k) < 125 && Math.max(...k) > 160 && armsOut(f) },
    faults: [
      { when: (f) => Math.min(...both(f, 'H', 'K', 'A')) >= 125, tip: 'Bend your front knee more' },
      { when: (f) => !armsOut(f), tip: 'Arms straight out at shoulder height' }
    ]
  },
  {
    id: 'tree', name: 'Tree pose', cat: 'stretch', view: 'front', fit: 'full', kind: 'hold',
    setup: 'Face the phone, stand on one leg.',
    good: (f) => Math.abs(P(f, 'A', 0).y - P(f, 'A', 1).y) / (f.torso || 0.3) > 0.4 && Math.max(...both(f, 'H', 'K', 'A')) > 165,
    faults: [{ when: (f) => Math.abs(P(f, 'A', 0).y - P(f, 'A', 1).y) / (f.torso || 0.3) <= 0.4, tip: 'Lift your foot to your calf or thigh' }]
  },
  {
    id: 'dog', name: 'Downward dog', cat: 'stretch', view: 'side', fit: 'floor', kind: 'hold',
    setup: 'Side-on to the phone, hips high.',
    good: (f) => A(f, 'S', 'H', 'K') < 105 && A(f, 'H', 'K', 'A') > 150 && A(f, 'S', 'E', 'W') > 150,
    faults: [
      { when: (f) => A(f, 'H', 'K', 'A') <= 150, tip: 'Straighten your legs, heels toward the floor' },
      { when: (f) => A(f, 'S', 'E', 'W') <= 150, tip: 'Straighten your arms' },
      { when: (f) => A(f, 'S', 'H', 'K') >= 105, tip: 'Push your hips up and back' }
    ]
  },
  { id: 'free', name: 'Just track me', cat: 'free', view: 'any', fit: 'upper', kind: 'free', setup: 'Any angle. Get in view.' }
]
function armsOut(f: Frame) {
  return [0, 1].every((s) => Math.abs(P(f, 'W', s as 0 | 1).y - P(f, 'S', s as 0 | 1).y) / (f.torso || 0.3) < 0.3) && Math.min(...both(f, 'S', 'E', 'W')) > 150
}
// the plank fault needs to say which way
LIB.find((d) => d.id === 'plank')!.faults = [
  { when: (f) => line(f) <= 160 && sagging(f), tip: 'Hips are sagging, squeeze your core' },
  { when: (f) => line(f) <= 160 && !sagging(f), tip: 'Hips too high, flatten out' }
]
LIB.find((d) => d.id === 'pushup')!.faults = [
  { when: (f) => line(f) < 155 && sagging(f), tip: 'Hips are sagging, squeeze your core' },
  { when: (f) => line(f) < 155 && !sagging(f), tip: 'Hips too high, flatten out' }
]
LIB.find((d) => d.id === 'skater')!.depth = undefined

export const byId = (id: string) => LIB.find((d) => d.id === id)!

export type Step = { ex: string; reps?: number; secs?: number }
export type Plan = { id: string; name: string; desc: string; steps: Step[] }
export const PLANS: Plan[] = [
  { id: 'starter', name: 'Calisthenics starter', desc: 'Full body, about 6 min', steps: [{ ex: 'squat', reps: 12 }, { ex: 'pushup', reps: 8 }, { ex: 'lunge', reps: 10 }, { ex: 'plank', secs: 30 }, { ex: 'bridge', reps: 12 }] },
  { id: 'upper', name: 'Upper body', desc: 'Push, pull and dips', steps: [{ ex: 'pushup', reps: 10 }, { ex: 'pike', reps: 8 }, { ex: 'dip', reps: 8 }, { ex: 'pullup', reps: 5 }, { ex: 'pushup', reps: 8 }] },
  { id: 'legday', name: 'Leg day', desc: 'No weights needed', steps: [{ ex: 'squat', reps: 15 }, { ex: 'jumpsquat', reps: 10 }, { ex: 'lunge', reps: 12 }, { ex: 'wallsit', secs: 40 }, { ex: 'calf', reps: 20 }] },
  { id: 'core', name: 'Core crusher', desc: 'Abs and stability', steps: [{ ex: 'plank', secs: 40 }, { ex: 'situp', reps: 15 }, { ex: 'legraise', reps: 10 }, { ex: 'climber', reps: 24 }, { ex: 'sideplank', secs: 25 }] },
  { id: 'cardio', name: 'Cardio blast', desc: 'Get your heart rate up', steps: [{ ex: 'jacks', reps: 30 }, { ex: 'highknees', reps: 30 }, { ex: 'burpee', reps: 8 }, { ex: 'climber', reps: 20 }, { ex: 'skater', reps: 15 }] },
  { id: 'weights', name: 'Dumbbell basics', desc: 'Use weights or water bottles', steps: [{ ex: 'curl', reps: 12 }, { ex: 'press', reps: 10 }, { ex: 'lateral', reps: 10 }, { ex: 'hinge', reps: 12 }] },
  { id: 'flow', name: 'Stretch & flow', desc: 'Cool down, 3 holds', steps: [{ ex: 'warrior', secs: 30 }, { ex: 'tree', secs: 30 }, { ex: 'dog', secs: 30 }] }
]
