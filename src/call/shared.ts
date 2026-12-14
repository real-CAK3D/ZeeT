// Shared room state: every client runs the same reducer over the same actions,
// so polls, timers, todos, the whiteboard etc. stay in sync without a server.
export type Poll = { id: string; q: string; options: string[]; votes: Record<string, number>; closed: boolean; by: string; anon: boolean; at: number }
export type Phase = { label: string; secs: number; color?: string }
export type Timer = { kind: 'pomodoro' | 'interval' | 'countdown'; phases: Phase[]; rounds: number; startedAt: number; pausedAt: number | null; pausedTotal: number; by: string } | null
export type Todo = { id: string; text: string; done: boolean; by: string }
export type Stroke = { id: string; by: string; color: string; size: number; pts: number[]; erase?: boolean }
export type Watch = { videoId: string; playing: boolean; t: number; at: number; by: string } | null
export type Spin = { options: string[]; result: number; at: number; by: string } | null
export type Roll = { by: string; name: string; faces: number; values: number[]; at: number } | null
export type Ready = { id: string; by: string; yes: string[]; at: number } | null
export type Goal = { uid: string; text: string; done: boolean }

export type Shared = {
  polls: Poll[]
  timer: Timer
  todos: Todo[]
  strokes: Stroke[]
  watch: Watch
  spin: Spin
  roll: Roll
  ready: Ready
  reps: Record<string, number>
  /** how each person's count was made: by their camera, or tapped (honor system) */
  repsBy?: Record<string, 'cam' | 'tap'>
  groups: Record<string, string> | null // breakout rooms: uid -> group name
  spotlight: string | null
  focus: boolean
  recording: string[]
  activity: string | null // what the room is doing: 'whiteboard' | 'watch' | 'timer' ...
  stage: { speakers: string[] } | null // stage mode: only hosts + invited speakers can talk
}

export const emptyShared = (): Shared => ({
  polls: [],
  timer: null,
  todos: [],
  strokes: [],
  watch: null,
  spin: null,
  roll: null,
  ready: null,
  reps: {},
  groups: null,
  spotlight: null,
  focus: false,
  recording: [],
  activity: null,
  stage: null
})

export type Action =
  | { t: 'poll/create'; poll: Poll }
  | { t: 'poll/vote'; id: string; uid: string; choice: number }
  | { t: 'poll/close'; id: string }
  | { t: 'poll/delete'; id: string }
  | { t: 'timer/set'; timer: Timer }
  | { t: 'todo/add'; todo: Todo }
  | { t: 'todo/toggle'; id: string }
  | { t: 'todo/del'; id: string }
  | { t: 'wb/stroke'; stroke: Stroke }
  | { t: 'wb/clear' }
  | { t: 'wb/undo'; by: string }
  | { t: 'watch/set'; watch: Watch }
  | { t: 'spin/set'; spin: Spin }
  | { t: 'roll/set'; roll: Roll }
  | { t: 'ready/start'; ready: Ready }
  | { t: 'ready/yes'; id: string; uid: string }
  | { t: 'reps/set'; uid: string; count: number; by?: 'cam' | 'tap' }
  | { t: 'groups/set'; groups: Record<string, string> | null }
  | { t: 'spotlight/set'; uid: string | null }
  | { t: 'focus/set'; on: boolean }
  | { t: 'recording/set'; uid: string; on: boolean }
  | { t: 'activity/set'; activity: string | null }
  | { t: 'stage/set'; on: boolean }
  | { t: 'stage/speaker'; uid: string; on: boolean }

export function reduce(s: Shared, a: Action): Shared {
  switch (a.t) {
    case 'poll/create':
      return s.polls.some((p) => p.id === a.poll.id) ? s : { ...s, polls: [...s.polls, a.poll].slice(-20) }
    case 'poll/vote':
      return { ...s, polls: s.polls.map((p) => (p.id === a.id && !p.closed ? { ...p, votes: { ...p.votes, [a.uid]: a.choice } } : p)) }
    case 'poll/close':
      return { ...s, polls: s.polls.map((p) => (p.id === a.id ? { ...p, closed: true } : p)) }
    case 'poll/delete':
      return { ...s, polls: s.polls.filter((p) => p.id !== a.id) }
    case 'timer/set':
      return { ...s, timer: a.timer }
    case 'todo/add':
      return { ...s, todos: [...s.todos, a.todo].slice(-100) }
    case 'todo/toggle':
      return { ...s, todos: s.todos.map((t) => (t.id === a.id ? { ...t, done: !t.done } : t)) }
    case 'todo/del':
      return { ...s, todos: s.todos.filter((t) => t.id !== a.id) }
    case 'wb/stroke':
      return { ...s, strokes: [...s.strokes, a.stroke].slice(-800) }
    case 'wb/clear':
      return { ...s, strokes: [] }
    case 'wb/undo': {
      const i = s.strokes.map((x) => x.by).lastIndexOf(a.by)
      return i < 0 ? s : { ...s, strokes: s.strokes.filter((_, j) => j !== i) }
    }
    case 'watch/set':
      return { ...s, watch: a.watch }
    case 'spin/set':
      return { ...s, spin: a.spin }
    case 'roll/set':
      return { ...s, roll: a.roll }
    case 'ready/start':
      return { ...s, ready: a.ready }
    case 'ready/yes':
      return s.ready && s.ready.id === a.id && !s.ready.yes.includes(a.uid) ? { ...s, ready: { ...s.ready, yes: [...s.ready.yes, a.uid] } } : s
    case 'reps/set':
      return {
        ...s,
        reps: { ...s.reps, [a.uid]: a.count },
        // a reset clears the mark; any tapped rep makes the whole count "tapped"
        repsBy: { ...(s.repsBy || {}), [a.uid]: a.count === 0 ? 'cam' : a.by === 'tap' || s.repsBy?.[a.uid] === 'tap' ? 'tap' : a.by || 'tap' }
      }
    case 'groups/set':
      return { ...s, groups: a.groups }
    case 'spotlight/set':
      return { ...s, spotlight: a.uid }
    case 'focus/set':
      return { ...s, focus: a.on }
    case 'recording/set':
      return { ...s, recording: a.on ? [...new Set([...s.recording, a.uid])] : s.recording.filter((x) => x !== a.uid) }
    case 'activity/set':
      return { ...s, activity: a.activity }
    case 'stage/set':
      return { ...s, stage: a.on ? s.stage || { speakers: [] } : null }
    case 'stage/speaker':
      if (!s.stage) return s
      return { ...s, stage: { speakers: a.on ? [...new Set([...s.stage.speakers, a.uid])] : s.stage.speakers.filter((x) => x !== a.uid) } }
  }
  return s
}

/** Where a timer is right now */
export function timerNow(t: NonNullable<Timer>, now = Date.now()) {
  const elapsed = ((t.pausedAt ?? now) - t.startedAt - t.pausedTotal) / 1000
  const cycle = t.phases.reduce((a, p) => a + p.secs, 0)
  const total = cycle * t.rounds
  if (elapsed >= total) return { done: true, phase: t.phases[t.phases.length - 1], phaseIdx: t.phases.length - 1, round: t.rounds, left: 0, phaseLen: 1, elapsed }
  const round = Math.floor(elapsed / cycle) + 1
  let inCycle = elapsed % cycle
  let idx = 0
  while (inCycle >= t.phases[idx].secs) {
    inCycle -= t.phases[idx].secs
    idx++
  }
  const ph = t.phases[idx]
  return { done: false, phase: ph, phaseIdx: idx, round, left: ph.secs - inCycle, phaseLen: ph.secs, elapsed }
}
