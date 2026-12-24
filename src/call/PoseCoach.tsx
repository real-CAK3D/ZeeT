// Form coach: tracks your body with dots on your joints, counts reps and holds, and gives form tips out loud.
// Runs fully on your phone (Google's MediaPipe pose model, served from ZeeT itself): the video never leaves your device.
// Flow: pick a workout or one exercise → set the phone up → calibrate (step into view) → coaching, with rests between moves.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Camera, Film, Circle, Square, Download, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react'
import type { PoseLandmarker as PL, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { useBack } from '../lib/back'
import { say, loadVoiceMode, saveVoiceMode, praise, coachTip, slowTip, type VoiceMode } from './poseVoice'
import { LIB, PLANS, CATS, byId, at, type Cat, type Def, type Frame, type Step } from './poseLib'

// joints that get joined with lines (MediaPipe's 33-point body)
const BONES: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32], [27, 29], [28, 30], [29, 31], [30, 32]]
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]
const FIT: Record<Def['fit'], number[]> = { full: [11, 12, 23, 24, 25, 26, 27, 28], upper: [11, 12, 13, 14, 15, 16], floor: [11, 12, 23, 24, 27, 28] }
const REST = 10

let loader: Promise<PL> | null = null
function getModel() {
  loader ??= (async () => {
    const v = await import('@mediapipe/tasks-vision')
    const files = await v.FilesetResolver.forVisionTasks('/pose')
    const make = (model: string, delegate: 'GPU' | 'CPU') => v.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `/pose/${model}.task`, delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.6
    })
    for (const [m, d] of [['pose_landmarker_full', 'GPU'], ['pose_landmarker_full', 'CPU'], ['pose_landmarker_lite', 'CPU']] as const) {
      try { return await make(m, d) } catch { /* try the next one */ }
    }
    throw new Error('no model')
  })()
  loader.catch(() => { loader = null })
  return loader
}

function speak(t: string, mode: VoiceMode, kind: 'count' | 'tip' | 'info' = 'info') { say(t, mode, kind) }

type Result = { ex: string; done: number; clean: number; target?: number; secs?: number; goal?: number }

export function PoseCoach({ open, onClose, stream, onRep }: { open: boolean; onClose: () => void; stream?: MediaStream | null; onRep?: () => void }) {
  if (!open) return null
  return createPortal(<Coach onClose={onClose} stream={stream} onRep={onRep} />, document.body)
}

function Coach({ onClose, stream, onRep }: { onClose: () => void; stream?: MediaStream | null; onRep?: () => void }) {
  useBack(true, onClose)
  const [tab, setTab] = useState<'plans' | Cat>('plans')
  const [plan, setPlan] = useState<{ name: string; steps: Step[] }>({ name: 'Squats', steps: [{ ex: 'squat' }] })
  const [stage, setStage] = useState<'pick' | 'setup' | 'calib' | 'live' | 'rest' | 'done'>('pick')
  const [src, setSrc] = useState<'cam' | 'file'>('cam')
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [hint, setHint] = useState('')
  const [good, setGood] = useState(0)
  const [hud, setHud] = useState({ n: 0, clean: 0, hold: 0 })
  const [tip, setTip] = useState<{ t: string; bad: boolean } | null>(null)
  const [stepI, setStepI] = useState(0)
  const [results, setResults] = useState<Result[]>([])
  const [restLeft, setRestLeft] = useState(REST)
  const [voice, setVoice] = useState<VoiceMode>(loadVoiceMode)
  const [rec, setRec] = useState(false)
  const [clip, setClip] = useState<{ url: string; ext: string } | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const ownStream = useRef<MediaStream | null>(null)
  const live = useRef({ stage, def: byId(plan.steps[0].ex), step: plan.steps[0] as Step, voice })
  live.current = { stage, def: byId(plan.steps[stepI]?.ex || 'free'), step: plan.steps[stepI] || { ex: 'free' }, voice }
  const counter = useRef(newCounter())
  const measureNow = useRef<number | null>(null)
  const startedAt = useRef(0)
  const mirror = src === 'cam'
  const running = stage === 'calib' || stage === 'live' || stage === 'rest'

  const close = () => { recorder.current?.stop(); if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); onClose() }
  const start = (name: string, steps: Step[]) => { setPlan({ name, steps }); setStepI(0); setResults([]); setStage('setup') }

  // finish the current move, then rest or wrap up
  const finishStep = () => {
    const c = counter.current, st = live.current.step, d = live.current.def
    if (live.current.stage !== 'live') return
    if (d.kind !== 'free') setResults((r) => [...r, { ex: st.ex, done: c.n, clean: c.clean, target: st.reps, secs: Math.round(c.holdMs / 1000), goal: st.secs }])
    if (stepI + 1 < plan.steps.length) {
      setRestLeft(REST)
      setStage('rest')
      speak(`Nice. Rest. Up next, ${byId(plan.steps[stepI + 1].ex).name}`, live.current.voice)
    } else {
      setStage('done')
      speak('Workout done. W!', live.current.voice)
    }
  }
  const finishRef = useRef(finishStep)
  finishRef.current = finishStep

  // rest countdown → next move
  useEffect(() => {
    if (stage !== 'rest') return
    if (restLeft <= 0) {
      counter.current = newCounter()
      setHud({ n: 0, clean: 0, hold: 0 })
      setTip(null)
      setStepI((i) => i + 1)
      setStage('live')
      return
    }
    if (restLeft <= 3) speak(String(restLeft), live.current.voice)
    const t = setTimeout(() => setRestLeft((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [stage, restLeft])

  // camera or video → model → every frame: draw, calibrate or count
  useEffect(() => {
    if (!running) return
    let raf = 0, stop = false, model: PL | null = null
    let goodSince = 0, lastTip = 0, lastT = -1, lastHud = 0
    let smooth: NormalizedLandmark[] | null = null, smoothW: NormalizedLandmark[] | null = null, lostAt = 0
    const v = video.current!, c = canvas.current!, g = c.getContext('2d')!
    ;(async () => {
      setLoading(true)
      try {
        if (src === 'cam') {
          let s = stream && stream.getVideoTracks().some((t) => t.readyState === 'live') ? stream : null
          if (!s) { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); ownStream.current = s }
          v.srcObject = s
        } else if (fileUrl) { v.srcObject = null; v.src = fileUrl; v.loop = true }
        v.muted = true
        await v.play().catch(() => {})
        model = await getModel()
      } catch (e) {
        setErr((e as Error)?.name === 'NotAllowedError' ? 'Camera is blocked for ZeeT. Allow it in your settings.' : "Couldn't start the tracker on this phone.")
      }
      setLoading(false)
      startedAt.current = performance.now()
      const frame = () => {
        if (stop) return
        raf = requestAnimationFrame(frame)
        if (!model || v.readyState < 2) return
        const w = v.videoWidth, h = v.videoHeight
        if (!w) return
        if (c.width !== w) { c.width = w; c.height = h }
        const now = performance.now()
        const ts = v.srcObject ? now : v.currentTime * 1000
        if (ts <= lastT) return
        lastT = ts
        const r = model.detectForVideo(v, ts)
        const raw = r.landmarks[0]?.map((p) => (mirror ? { ...p, x: 1 - p.x } : p))
        const rawW = r.worldLandmarks[0]?.map((p) => (mirror ? { ...p, x: -p.x } : p))
        // steady the points a little (less shaking, still quick to follow)
        if (raw && rawW) {
          smooth = ema(smooth, raw, 0.55)
          smoothW = ema(smoothW, rawW, 0.55)
          lostAt = 0
        } else if (!lostAt) lostAt = now
        if (lostAt && now - lostAt > 400) { smooth = smoothW = null }
        g.save()
        if (mirror) { g.translate(w, 0); g.scale(-1, 1) }
        g.drawImage(v, 0, 0, w, h)
        g.restore()
        const L = live.current
        const f = smooth && smoothW ? toFrame(smooth, smoothW, w / h) : null
        let bad = false
        if (f && L.stage === 'live') bad = coach(f, now)
        if (f) draw(g, f, w, h, bad, L.stage === 'live' ? L.def : null, measureNow.current)
        if (L.stage === 'calib') calibrate(f, now)
        if (L.stage === 'live' && now - lastHud > 150) {
          lastHud = now
          const k = counter.current
          setHud((o) => (o.n === k.n && o.clean === k.clean && o.hold === Math.floor(k.holdMs / 1000) ? o : { n: k.n, clean: k.clean, hold: Math.floor(k.holdMs / 1000) }))
        }
      }
      frame()
    })()

    /** a form tip on screen, spoken softly now and then (never a nonstop nag) */
    const tipOut = (t: string, now: number, bad: boolean, speakIt: boolean) => {
      setTip({ t, bad })
      lastTip = now
      if (speakIt) speak(t, live.current.voice, 'tip')
    }

    function calibrate(f: Frame | null, now: number) {
      const d = live.current.def
      let msg = ''
      if (!f) msg = 'Step into view'
      else {
        const lm = f.lm
        const need = FIT[d.fit]
        const seen = need.filter((i) => (lm[i]?.visibility ?? 0) > 0.6).length
        const ys = need.map((i) => lm[i].y), xs = need.map((i) => lm[i].x)
        const mid = (Math.min(...xs) + Math.max(...xs)) / 2
        const tall = Math.max(...ys) - Math.min(...lm.map((p) => p.y))
        const sw = (Math.abs(lm[11].x - lm[12].x) * f.ax) / (f.torso || 0.3)
        if (d.fit === 'full' && (Math.max(...ys) > 0.97 || ((lm[27].visibility ?? 0) < 0.5 && (lm[28].visibility ?? 0) < 0.5))) msg = 'Take a step back, your feet need to be in view'
        else if (d.fit === 'floor' && seen < need.length) msg = 'Move the phone back so all of you fits, head to feet'
        else if (d.fit === 'upper' && seen < need.length) msg = 'Step back so both arms fit in view'
        else if (d.fit === 'full' && tall > 0.95) msg = 'Take a step back'
        else if (d.fit === 'full' && tall < 0.45) msg = 'Take a step closer'
        else if (d.fit !== 'floor' && mid < 0.28) msg = mirror ? 'Move a little to your right' : 'Get in the middle of the picture'
        else if (d.fit !== 'floor' && mid > 0.72) msg = mirror ? 'Move a little to your left' : 'Get in the middle of the picture'
        else if (d.fit !== 'floor' && d.view === 'side' && sw > 0.75) msg = 'Turn side-on to the phone'
        else if (d.fit !== 'floor' && d.view === 'front' && sw < 0.4) msg = 'Face the phone'
      }
      if (msg) { goodSince = 0; setHint(msg); setGood(0); return }
      if (!goodSince) goodSince = now
      const k = Math.min(1, (now - goodSince) / 2000)
      setGood(k)
      setHint(k < 1 ? 'Perfect, hold still…' : 'Calibrated')
      if (k >= 1) {
        counter.current = newCounter()
        live.current.stage = 'live'
        setStage('live')
        speak(`Calibrated. ${d.name}. Go!`, live.current.voice)
      }
    }

    /** count and coach one frame; returns true if the form is off right now.
     *  Rules that keep it honest: the joints the move needs must be clearly seen, you must be in the move's position
     *  (push-ups: flat with hands down), each phase must show for a few frames in a row, a form problem must last
     *  half a second before it counts (a baggy shirt flickering doesn't), and super-fast reps get "slow down". */
    function coach(f: Frame, now: number) {
      const d = live.current.def, st = live.current.step, c = counter.current, mode = live.current.voice
      if (d.kind === 'free') return false
      const need = FIT[d.fit]
      const seen = need.filter((i) => (f.lm[i]?.visibility ?? 0) > 0.55).length
      if (seen < need.length - 1) {
        c.working = false; c.goN = c.backN = 0; c.faultTip = ''
        if (now - c.lostAt > 8000) { c.lostAt = now; tipOut("I can't see all of you, stay in the picture", now, false, false) }
        return false
      }
      const inPos = !d.pos || d.pos(f)
      // a form problem only counts once it has lasted a moment (and only while you're mid-rep, except holds)
      const fault = (c.working || d.kind === 'hold') && inPos ? d.faults?.find((x) => x.when(f, c.working)) : undefined
      if (fault) { if (c.faultTip !== fault.tip) { c.faultTip = fault.tip; c.faultSince = now } }
      else c.faultTip = ''
      const faultNow = !!fault && now - c.faultSince > (d.kind === 'hold' ? 900 : 500)
      if (faultNow && c.working) c.faulted = fault!.tip

      const rep = (clean: boolean, note?: string, speakNote = true) => {
        c.n++
        if (clean) { c.clean++; c.run++ } else c.run = 0
        onRep?.()
        navigator.vibrate?.(20)
        let line = note
        if (!line && clean && mode === 'coach') {
          if (st.reps && st.reps >= 6 && c.n === st.reps - 3) line = '3 more'
          else if (st.reps && st.reps >= 10 && c.n === Math.floor(st.reps / 2)) line = 'Halfway there'
          else if (c.run > 0 && c.run % 4 === 0) line = c.run === 4 && d.cue ? d.cue : praise()
        }
        speak(line && speakNote && mode === 'coach' ? `${c.n}. ${line}` : String(c.n), mode, 'count')
        if (line) { setTip({ t: line, bad: !clean }); lastTip = now }
        if (st.reps && c.n >= st.reps && !c.doneHold) { c.doneHold = true; setTimeout(() => finishRef.current(), 700) }
      }
      /** a tip after a rep: said the first time, then only every few reps if it keeps happening */
      const repTip = (tip: string) => {
        const times = (c.tips[tip] = (c.tips[tip] || 0) + 1)
        const speakIt = times === 1 || c.n - (c.tipRep[tip] ?? -9) >= 3
        if (speakIt) c.tipRep[tip] = c.n + 1
        return { text: coachTip(tip, times), speakIt }
      }

      if (d.kind === 'reps' && d.go && d.back) {
        const m = d.measure?.(f)
        measureNow.current = m ?? null
        if (!inPos) { c.working = false; c.goN = c.backN = 0; return false }
        if (!c.working) {
          c.goN = d.go(f) ? c.goN + 1 : 0
          if (c.goN >= 3) { c.working = true; c.goAt = now; c.best = m ?? null; c.faulted = ''; c.goN = 0 }
        } else {
          if (m != null && c.best != null) c.best = d.depth?.best === 'max' ? Math.max(c.best, m) : Math.min(c.best, m)
          c.backN = d.back(f) ? c.backN + 1 : 0
          if (c.backN >= 3) {
            c.working = false; c.backN = 0
            const tempo = c.lastRep ? now - c.lastRep : (now - c.goAt) * 2
            if (now - c.goAt < 200) return false // a flicker, not a rep
            c.lastRep = now
            const deep = !d.depth || c.best == null || d.depth.ok(c.best)
            if (!deep) { const t = repTip(d.depth!.tip); rep(false, t.text, t.speakIt) }
            else if (c.faulted) { const t = repTip(c.faulted); rep(false, t.text, t.speakIt) }
            else if (tempo < (d.minRepMs ?? 1100)) {
              const speakIt = c.n - c.slowRep >= 3
              if (speakIt) c.slowRep = c.n + 1
              rep(false, slowTip(), speakIt)
            } else rep(true)
          }
        }
      } else if (d.kind === 'alt' && d.sideUp && d.sideDown) {
        if (!inPos) return false
        for (const s of [0, 1] as const) {
          if (c.alt[s] === 'down') {
            c.altN[s] = d.sideUp(f, s) ? c.altN[s] + 1 : 0
            if (c.altN[s] >= 2 && now - c.altAt[s] > 250) { c.alt[s] = 'up'; c.altN[s] = 0; c.altAt[s] = now; rep(!faultNow) }
          } else if (d.sideDown(f, s)) c.alt[s] = 'down'
        }
      } else if (d.kind === 'seq' && d.steps) {
        c.goN = d.steps[c.seq]?.(f) ? c.goN + 1 : 0
        if (c.goN >= 3) {
          c.goN = 0
          c.seq++
          if (c.seq >= d.steps.length) { c.seq = 1; rep(true) }
        }
      } else if (d.kind === 'hold' && d.good) {
        if (faultNow && now - lastTip > 7000) {
          const times = (c.tips[fault!.tip] = (c.tips[fault!.tip] || 0) + 1)
          tipOut(coachTip(fault!.tip, times), now, true, true)
        }
        if (d.good(f)) {
          if (!c.holdFrom) c.holdFrom = now
          const ms = c.holdAcc + now - c.holdFrom
          const s = Math.floor(ms / 1000)
          if (s !== Math.floor(c.holdMs / 1000) && s > 0) {
            const left = st.secs ? st.secs - s : 0
            if (st.secs && left > 0 && left <= 3) speak(String(left), mode, 'count')
            else if (s % 10 === 0) speak(mode === 'coach' && s >= 20 ? `${s} seconds, ${praise().toLowerCase()}` : `${s} seconds`, mode, 'count')
          }
          c.holdMs = ms
          if (st.secs && ms >= st.secs * 1000 && !c.doneHold) { c.doneHold = true; navigator.vibrate?.([40, 40, 40]); setTimeout(() => finishRef.current(), 300) }
        } else if (c.holdFrom) { c.holdAcc = c.holdMs; c.holdFrom = 0 }
      }
      return faultNow
    }
    return () => {
      stop = true
      cancelAnimationFrame(raf)
      ownStream.current?.getTracks().forEach((t) => t.stop())
      ownStream.current = null
    }
  }, [running, src, fileUrl])

  const startRec = () => {
    const c = canvas.current
    if (!c || typeof MediaRecorder === 'undefined') return setErr("This phone can't record here.")
    const chunks: Blob[] = []
    const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || ''
    const r = new MediaRecorder(c.captureStream(30), type ? { mimeType: type } : undefined)
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => { setClip({ url: URL.createObjectURL(new Blob(chunks, { type: r.mimeType })), ext: r.mimeType.includes('mp4') ? 'mp4' : 'webm' }); setRec(false) }
    r.start(1000)
    recorder.current = r
    setRec(true)
  }
  // voice: full coach → counts only → off
  const toggleVoice = () => {
    const v: VoiceMode = voice === 'coach' ? 'count' : voice === 'count' ? 'off' : 'coach'
    setVoice(v)
    saveVoiceMode(v)
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
    if (v !== 'off') say(v === 'coach' ? 'Coach voice on' : 'Counting only', v)
  }

  const def = byId(plan.steps[stepI]?.ex || 'free')
  const step = plan.steps[stepI]
  const nextStep = plan.steps[stepI + 1]
  const next = nextStep && byId(nextStep.ex)
  const multi = plan.steps.length > 1
  const firstDef = byId(plan.steps[0].ex)
  const views = new Set(plan.steps.map((s) => byId(s.ex).view))

  return (
    <div className="pose">
      <div className="pose-top">
        <b className="grow">Form coach{stage !== 'pick' ? ` · ${plan.name}` : ''}</b>
        {stage !== 'pick' && <button className="chip pose-voice" aria-label={'Voice: ' + (voice === 'coach' ? 'coach' : voice === 'count' ? 'counts only' : 'off')} onClick={toggleVoice}>{voice === 'off' ? <VolumeX size={16} /> : <Volume2 size={16} />} {voice === 'coach' ? 'Coach' : voice === 'count' ? 'Counts' : 'Muted'}</button>}
        <button className="iconbtn" aria-label="Close form coach" onClick={close}><X size={20} /></button>
      </div>

      {stage === 'pick' && (
        <div className="pose-body col" style={{ gap: 10 }}>
          <div className="small sub">Dots on your joints, rep counts and form tips, out loud. It all runs on your phone; the video never leaves it.</div>
          <div className="pose-tabs">
            <button className={'chip' + (tab === 'plans' ? ' on' : '')} onClick={() => setTab('plans')}>Workouts</button>
            {CATS.map((c) => <button key={c.id} className={'chip' + (tab === c.id ? ' on' : '')} onClick={() => setTab(c.id)}>{c.name}</button>)}
          </div>
          {tab === 'plans' ? (
            <div className="col" style={{ gap: 8 }}>
              {PLANS.map((p) => (
                <button key={p.id} className="card pose-plan" onClick={() => start(p.name, p.steps)}>
                  <b>{p.name}</b><span className="tiny sub">{p.desc} · {p.steps.length} moves</span>
                  <span className="tiny">{p.steps.map((s) => `${byId(s.ex).name} ${s.reps ? '×' + s.reps : s.secs + 's'}`).join(' · ')}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="pose-grid">
              {LIB.filter((d) => d.cat === tab).map((d) => (
                <button key={d.id} className="card pose-ex" onClick={() => start(d.name, [{ ex: d.id }])}>
                  <b>{d.name}</b><span className="tiny sub">{d.kind === 'hold' ? 'Hold' : d.kind === 'free' ? 'Dots only' : 'Reps'} · {d.view === 'side' ? 'side view' : d.view === 'front' ? 'front view' : 'any angle'}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {stage === 'setup' && (
        <div className="pose-body col" style={{ gap: 12 }}>
          <h3>Set up your phone</h3>
          <ol className="pose-steps">
            <li>Prop the phone up, standing straight (not tilted back){firstDef.fit === 'floor' ? ', low near the floor' : ', about waist height'}.</li>
            <li>Point it at an open spot. Step back about 2 to 3 big steps (2–3 m){firstDef.fit === 'upper' ? ' so your arms and hips fit' : ' so your head and feet both fit'}.</li>
            <li>{firstDef.setup}</li>
            {multi && views.size > 1 && <li>Some moves need you side-on, some facing the phone. ZeeT tells you in the rest between moves.</li>}
            <li>Good light helps. Avoid a bright window right behind you. Turn your volume up to hear your count.</li>
          </ol>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary grow" onClick={() => { setSrc('cam'); setStage('calib') }}><Camera size={16} /> Start with my camera</button>
            <label className="btn grow"><Film size={16} /> Use a video
              <input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFileUrl(URL.createObjectURL(f)); setSrc('file'); setStage('calib') } }} />
            </label>
          </div>
          <button className="btn" onClick={() => setStage('pick')}>Back</button>
        </div>
      )}

      {running && (
        <div className="pose-stage">
          <video ref={video} playsInline muted className="pose-src" />
          <canvas ref={canvas} className="pose-canvas" />
          {loading && <div className="pose-msg">Loading the tracker…</div>}
          {err && <div className="pose-msg">{err}</div>}
          {stage === 'calib' && !loading && !err && (
            <div className="pose-msg">
              <b>{hint || 'Step into view'}</b>
              <div className="pose-bar"><div style={{ width: good * 100 + '%' }} /></div>
            </div>
          )}
          {stage === 'live' && def.kind !== 'free' && (
            <>
              <div className="pose-step">
                {multi && <span className="tiny">{stepI + 1} of {plan.steps.length}</span>}
                <b>{def.name}</b>
              </div>
              <div className="pose-hud">
                {def.kind === 'hold'
                  ? <><b>{hud.hold}<small>{step?.secs ? `/${step.secs}` : ''}s</small></b><span className="tiny">holding</span></>
                  : <><b>{hud.n}<small>{step?.reps ? `/${step.reps}` : ''}</small></b><span className="tiny">{hud.n ? `${hud.clean} clean` : 'reps'}</span></>}
              </div>
              {tip && <div className={'pose-tip' + (tip.bad ? ' bad' : '')}>{tip.t}</div>}
            </>
          )}
          {stage === 'rest' && next && nextStep && (
            <div className="pose-rest">
              <div className="tiny">Rest</div>
              <b className="pose-rest-n">{restLeft}</b>
              <div>Up next: <b>{next.name}</b> {nextStep.reps ? `×${nextStep.reps}` : `${nextStep.secs}s`}</div>
              <div className="small">{next.view === 'side' ? 'Turn side-on to the phone. ' : next.view === 'front' ? 'Face the phone. ' : ''}{next.setup}</div>
              <button className="btn" onClick={() => setRestLeft(0)}><SkipForward size={16} /> Go now</button>
            </div>
          )}
          {(stage === 'live' || stage === 'rest') && (
            <div className="pose-ctrls row" style={{ gap: 8 }}>
              <button className="btn" onClick={() => { counter.current = newCounter(); setHud({ n: 0, clean: 0, hold: 0 }); setTip(null); setStage('calib') }}><RotateCcw size={16} /> Recalibrate</button>
              {stage === 'live' && def.kind !== 'free' && <button className="btn" onClick={() => finishStep()}><SkipForward size={16} /> {multi && stepI + 1 < plan.steps.length ? 'Next move' : 'Finish'}</button>}
              {!rec
                ? <button className="btn primary" onClick={startRec}><Circle size={16} /> Record</button>
                : <button className="btn primary" onClick={() => recorder.current?.stop()}><Square size={16} /> Stop</button>}
              {clip && <a className="btn" href={clip.url} download={`zeet-form.${clip.ext}`}><Download size={16} /> Save clip</a>}
            </div>
          )}
        </div>
      )}

      {stage === 'done' && (
        <div className="pose-body col" style={{ gap: 10 }}>
          <h3>Workout done. W!</h3>
          <div className="small sub">{Math.max(1, Math.round((performance.now() - startedAt.current) / 60000))} min · {results.reduce((s, r) => s + r.done, 0)} reps · {results.reduce((s, r) => s + (r.secs || 0), 0)}s of holds</div>
          <div className="card col" style={{ gap: 6 }}>
            {results.map((r, i) => {
              const d = byId(r.ex)
              const pct = r.done ? Math.round((r.clean / r.done) * 100) : 0
              return (
                <div key={i} className="netline">
                  <b className="grow">{d.name}</b>
                  {d.kind === 'hold'
                    ? <span>{r.secs}s{r.goal ? ` / ${r.goal}s` : ''}</span>
                    : <span>{r.done}{r.target ? ` / ${r.target}` : ''} · <span className={'netpill ' + (pct >= 80 ? 'good' : pct >= 50 ? 'ok' : 'bad')}>{pct}% clean</span></span>}
                </div>
              )
            })}
            {!results.length && <div className="small sub">Nothing counted this time.</div>}
          </div>
          {clip && <a className="btn" href={clip.url} download={`zeet-form.${clip.ext}`}><Download size={16} /> Save clip</a>}
          <button className="btn primary" onClick={() => { setStepI(0); setResults([]); counter.current = newCounter(); setHud({ n: 0, clean: 0, hold: 0 }); setStage('calib') }}>Run it back</button>
          <button className="btn" onClick={() => setStage('pick')}>Pick another</button>
        </div>
      )}
    </div>
  )
}

function newCounter() {
  return {
    n: 0, clean: 0, run: 0, working: false, faulted: '', best: null as number | null,
    goN: 0, backN: 0, goAt: 0, lastRep: 0, slowRep: -9, lostAt: 0,
    faultTip: '', faultSince: 0, tips: {} as Record<string, number>, tipRep: {} as Record<string, number>,
    alt: ['down', 'down'] as ('up' | 'down')[], altN: [0, 0], altAt: [0, 0], seq: 0,
    holdMs: 0, holdAcc: 0, holdFrom: 0, doneHold: false
  }
}

function ema(prev: NormalizedLandmark[] | null, next: NormalizedLandmark[], a: number): NormalizedLandmark[] {
  if (!prev || prev.length !== next.length) return next.map((p) => ({ ...p }))
  return next.map((p, i) => ({ x: prev[i].x + (p.x - prev[i].x) * a, y: prev[i].y + (p.y - prev[i].y) * a, z: (prev[i].z ?? 0) + ((p.z ?? 0) - (prev[i].z ?? 0)) * a, visibility: p.visibility }) as NormalizedLandmark)
}

function toFrame(lm: NormalizedLandmark[], w: NormalizedLandmark[], ax: number): Frame {
  const vis = (s: 0 | 1) => [11, 13, 23, 25, 27].reduce((t, i) => t + (lm[i + s]?.visibility ?? 0), 0)
  const side: 0 | 1 = vis(0) >= vis(1) ? 0 : 1
  const sx = (lm[11].x + lm[12].x) / 2, sy = (lm[11].y + lm[12].y) / 2, hx = (lm[23].x + lm[24].x) / 2, hy = (lm[23].y + lm[24].y) / 2
  return { lm, w, side, ax, torso: Math.hypot((sx - hx) * ax, sy - hy) }
}

function draw(g: CanvasRenderingContext2D, f: Frame, w: number, h: number, bad: boolean, def: Def | null, val: number | null) {
  const lm = f.lm
  const r = Math.max(5, w / 110)
  g.lineWidth = r * 0.9
  g.lineCap = 'round'
  g.strokeStyle = bad ? 'rgba(248,113,113,.95)' : 'rgba(255,255,255,.9)'
  for (const [a, b] of BONES) {
    if ((lm[a].visibility ?? 0) < 0.4 || (lm[b].visibility ?? 0) < 0.4) continue
    g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke()
  }
  for (const i of JOINTS) {
    const p = lm[i]
    if ((p.visibility ?? 0) < 0.4) continue
    g.beginPath(); g.arc(p.x * w, p.y * h, i === 0 ? r * 1.3 : r, 0, Math.PI * 2)
    g.fillStyle = i === 0 ? '#facc15' : i % 2 ? '#d946ef' : '#22d3ee' // left side pink, right side cyan
    g.fill(); g.lineWidth = r * 0.4; g.strokeStyle = '#fff'; g.stroke()
  }
  // the angle that counts, next to its joint
  if (def?.at && val != null) {
    const p = lm[at(def.at, f.side)]
    if ((p.visibility ?? 0) < 0.4) return
    const fs = Math.max(18, w / 26)
    g.font = `800 ${fs}px system-ui, sans-serif`
    const t = `${Math.round(val)}°`
    const tw = g.measureText(t).width
    const tx = Math.min(w - tw - 10, Math.max(10, p.x * w + r * 2)), ty = Math.min(h - 10, Math.max(fs + 6, p.y * h - r * 2))
    g.fillStyle = 'rgba(0,0,0,.6)'
    g.fillRect(tx - 6, ty - fs, tw + 12, fs * 1.3)
    g.fillStyle = '#fff'
    g.fillText(t, tx, ty)
  }
}
