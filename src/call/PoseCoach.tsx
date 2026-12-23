// Form coach: tracks your body with dots on your joints, counts reps and gives posture tips.
// Runs fully on your phone (Google's MediaPipe pose model, served from ZeeT itself): the video never leaves your device.
// Flow: pick an exercise → set the phone up → calibrate (step into view) → live coaching, with optional recording.
// It also works on a saved video instead of the live camera.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Camera, Film, Circle, Square, Download, RotateCcw } from 'lucide-react'
import type { PoseLandmarker as PL, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { useBack } from '../lib/back'

type Ex = 'squat' | 'pushup' | 'plank' | 'lunge' | 'jacks' | 'free'
const EX: Record<Ex, { name: string; view: 'side' | 'front'; setup: string; need: number[] }> = {
  squat: { name: 'Squats', view: 'side', setup: 'Stand side-on to the phone, feet hip-width apart.', need: [11, 12, 23, 24, 25, 26, 27, 28] },
  pushup: { name: 'Push-ups', view: 'side', setup: 'Get on the floor side-on to the phone, the phone low near the floor.', need: [11, 12, 13, 14, 15, 16, 23, 24, 27, 28] },
  plank: { name: 'Plank', view: 'side', setup: 'Side-on to the phone, the phone low near the floor.', need: [11, 12, 23, 24, 27, 28] },
  lunge: { name: 'Lunges', view: 'side', setup: 'Stand side-on to the phone with room to step forward.', need: [23, 24, 25, 26, 27, 28] },
  jacks: { name: 'Jumping jacks', view: 'front', setup: 'Face the phone with room to spread your arms and legs.', need: [11, 12, 15, 16, 23, 24, 27, 28] },
  free: { name: 'Just track me', view: 'front', setup: 'Any angle. Get your whole body in view.', need: [11, 12, 23, 24, 27, 28] }
}
// joints that get joined with lines (MediaPipe's 33-point body)
const BONES: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32], [27, 29], [28, 30], [0, 11], [0, 12]]
const JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]

/** the angle at b, in degrees, made by a-b-c */
function ang(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark) {
  const r = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x)
  let d = Math.abs((r * 180) / Math.PI)
  if (d > 180) d = 360 - d
  return d
}

let loader: Promise<PL> | null = null
function getModel() {
  loader ??= (async () => {
    const v = await import('@mediapipe/tasks-vision')
    const files = await v.FilesetResolver.forVisionTasks('/pose')
    const opts = (delegate: 'GPU' | 'CPU') => ({ baseOptions: { modelAssetPath: '/pose/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO' as const, numPoses: 1 })
    try { return await v.PoseLandmarker.createFromOptions(files, opts('GPU')) } catch { return await v.PoseLandmarker.createFromOptions(files, opts('CPU')) }
  })()
  loader.catch(() => { loader = null })
  return loader
}

export function PoseCoach({ open, onClose, stream, onRep }: { open: boolean; onClose: () => void; stream?: MediaStream | null; onRep?: () => void }) {
  if (!open) return null
  return createPortal(<Coach onClose={onClose} stream={stream} onRep={onRep} />, document.body)
}

function Coach({ onClose, stream, onRep }: { onClose: () => void; stream?: MediaStream | null; onRep?: () => void }) {
  useBack(true, onClose)
  const [ex, setEx] = useState<Ex>('squat')
  const [step, setStep] = useState<'pick' | 'setup' | 'calib' | 'live'>('pick')
  const [src, setSrc] = useState<'cam' | 'file'>('cam')
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [hint, setHint] = useState('')
  const [good, setGood] = useState(0) // calibration progress 0..1
  const [reps, setReps] = useState(0)
  const [tip, setTip] = useState('')
  const [hold, setHold] = useState(0)
  const [rec, setRec] = useState<'off' | 'on'>('off')
  const [clip, setClip] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const ownStream = useRef<MediaStream | null>(null)
  const stepRef = useRef(step)
  stepRef.current = step
  const mirror = src === 'cam'

  const close = () => { recorder.current?.stop(); onClose() }

  // start the camera or the chosen video, load the model, then track every frame
  useEffect(() => {
    if (step !== 'calib' && step !== 'live') return
    let raf = 0, stop = false
    let model: PL | null = null
    let phase: 'up' | 'down' = 'up', minA = 180, goodSince = 0, holdStart = 0, lastTip = 0
    const v = video.current!, c = canvas.current!, g = c.getContext('2d')!
    ;(async () => {
      setLoading(true)
      try {
        if (src === 'cam') {
          let s = stream && stream.getVideoTracks().some((t) => t.readyState === 'live') ? stream : null
          if (!s) { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false }); ownStream.current = s }
          v.srcObject = s
        } else if (fileUrl) { v.srcObject = null; v.src = fileUrl; v.loop = true }
        v.muted = true
        await v.play().catch(() => {})
        model = await getModel()
      } catch (e) {
        setErr(String((e as Error)?.name === 'NotAllowedError' ? 'Camera is blocked for ZeeT. Allow it in your settings.' : "Couldn't start the tracker on this phone."))
      }
      setLoading(false)
      let lastT = -1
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
        const lm0 = r.landmarks[0]
        const lm = lm0?.map((p) => (mirror ? { ...p, x: 1 - p.x } : p))
        g.save()
        if (mirror) { g.translate(w, 0); g.scale(-1, 1) }
        g.drawImage(v, 0, 0, w, h)
        g.restore()
        if (lm) draw(g, lm, w, h)
        const st = stepRef.current
        if (st === 'calib') calibrate(lm, now)
        else if (st === 'live' && lm) coach(lm, now)
      }
      frame()
    })()

    // calibration: the whole body in view, not too close or far, roughly centred, then hold still for 2 s
    function calibrate(lm: NormalizedLandmark[] | undefined, now: number) {
      let msg = ''
      if (!lm) msg = 'Step into view'
      else {
        const need = EX[ex].need
        const seen = need.filter((i) => (lm[i]?.visibility ?? 0) > 0.6).length
        const xs = JOINTS.map((i) => lm[i].x), ys = JOINTS.map((i) => lm[i].y)
        const top = Math.min(...ys), bottom = Math.max(...ys), mid = (Math.min(...xs) + Math.max(...xs)) / 2
        const tall = bottom - top
        const lying = ex === 'pushup' || ex === 'plank'
        if (bottom > 0.98 || top < 0.02 || ((lm[27].visibility ?? 0) < 0.5 && (lm[28].visibility ?? 0) < 0.5)) msg = 'Take a step back, your feet need to be in view'
        else if (!lying && tall > 0.92) msg = 'Take a step back'
        else if (!lying && tall < 0.4) msg = 'Take a step closer'
        else if (mid < 0.3) msg = 'Move a little to your left'
        else if (mid > 0.7) msg = 'Move a little to your right'
        else if (seen < need.length) msg = EX[ex].view === 'side' ? 'Turn side-on to the phone' : 'Face the phone'
      }
      if (msg) { goodSince = 0; setHint(msg); setGood(0); return }
      if (!goodSince) goodSince = now
      const k = Math.min(1, (now - goodSince) / 2000)
      setGood(k)
      setHint(k < 1 ? 'Perfect, hold still…' : 'Calibrated')
      if (k >= 1) setStep('live')
    }

    // live coaching: count reps from joint angles and give one short tip at a time
    function coach(lm: NormalizedLandmark[], now: number) {
      const L = (lm[23].visibility ?? 0) + (lm[25].visibility ?? 0) >= (lm[24].visibility ?? 0) + (lm[26].visibility ?? 0)
      const S = lm[L ? 11 : 12], E = lm[L ? 13 : 14], W = lm[L ? 15 : 16], H = lm[L ? 23 : 24], K = lm[L ? 25 : 26], A = lm[L ? 27 : 28]
      const say = (t: string) => { if (now - lastTip > 1800) { lastTip = now; setTip(t) } }
      const rep = () => { setReps((n) => n + 1); onRep?.(); navigator.vibrate?.(20) }
      const body = ang(S, H, A) // 180 = straight line from shoulder to ankle
      if (ex === 'squat' || ex === 'lunge') {
        const knee = ang(H, K, A)
        const lean = (Math.atan2(Math.abs(S.x - H.x), Math.abs(H.y - S.y)) * 180) / Math.PI
        minA = Math.min(minA, knee)
        if (phase === 'up' && knee < 120) phase = 'down'
        if (phase === 'down' && knee > 160) {
          phase = 'up'
          rep()
          say(minA > 105 ? 'Go a bit lower next time' : 'Nice depth!')
          minA = 180
        }
        if (phase === 'down' && ex === 'squat' && lean > 50) say('Chest up, keep your back straighter')
        else if (phase === 'down' && ex === 'lunge' && knee < 70) say("Don't let the knee go past your toes")
      } else if (ex === 'pushup') {
        const elbow = ang(S, E, W)
        minA = Math.min(minA, elbow)
        if (body < 155) say(H.y > (S.y + A.y) / 2 ? "Hips are sagging, squeeze your core" : 'Hips too high, flatten out')
        if (phase === 'up' && elbow < 110) phase = 'down'
        if (phase === 'down' && elbow > 155) { phase = 'up'; rep(); say(minA > 100 ? 'Go lower, chest toward the floor' : 'Clean rep!'); minA = 180 }
      } else if (ex === 'plank') {
        if (body > 160) { if (!holdStart) holdStart = now; setHold(Math.floor((now - holdStart) / 1000)); say('Solid line, hold it') }
        else { holdStart = 0; say(H.y > (S.y + A.y) / 2 ? 'Lift your hips a little' : 'Lower your hips a little') }
      } else if (ex === 'jacks') {
        const up = lm[15].y < lm[0].y && lm[16].y < lm[0].y
        const wide = Math.abs(lm[27].x - lm[28].x) > Math.abs(lm[23].x - lm[24].x) * 1.8
        if (phase === 'up' && up && wide) phase = 'down'
        if (phase === 'down' && !up && !wide) { phase = 'up'; rep() }
        if (up && !wide) say('Jump your feet out wider')
      }
    }
    return () => {
      stop = true
      cancelAnimationFrame(raf)
      ownStream.current?.getTracks().forEach((t) => t.stop())
      ownStream.current = null
    }
  }, [step === 'pick' || step === 'setup', src, fileUrl, ex])

  const startRec = () => {
    const c = canvas.current
    if (!c || typeof MediaRecorder === 'undefined') return setErr("This phone can't record here.")
    const chunks: Blob[] = []
    const type = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || ''
    const r = new MediaRecorder(c.captureStream(30), type ? { mimeType: type } : undefined)
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => { setClip(URL.createObjectURL(new Blob(chunks, { type: r.mimeType }))); setRec('off') }
    r.start(1000)
    recorder.current = r
    setRec('on')
  }

  return (
    <div className="pose">
      <div className="pose-top">
        <b className="grow">Form coach{step !== 'pick' ? ` · ${EX[ex].name}` : ''}</b>
        <button className="iconbtn" aria-label="Close form coach" onClick={close}><X size={20} /></button>
      </div>

      {step === 'pick' && (
        <div className="pose-body col" style={{ gap: 10 }}>
          <div className="small sub">Dots on your joints, rep counts and posture tips. It all runs on your phone; the video never leaves it.</div>
          <div className="pose-grid">
            {(Object.keys(EX) as Ex[]).map((k) => (
              <button key={k} className={'card pose-ex' + (ex === k ? ' on' : '')} onClick={() => setEx(k)}><b>{EX[k].name}</b><span className="tiny sub">{EX[k].view === 'side' ? 'Side view' : 'Front view'}</span></button>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn primary grow" onClick={() => { setSrc('cam'); setStep('setup') }}><Camera size={16} /> Use my camera</button>
            <label className="btn grow"><Film size={16} /> Use a video
              <input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFileUrl(URL.createObjectURL(f)); setSrc('file'); setStep('setup') } }} />
            </label>
          </div>
        </div>
      )}

      {step === 'setup' && (
        <div className="pose-body col" style={{ gap: 12 }}>
          <h3>Set up your phone</h3>
          {src === 'cam' ? (
            <ol className="pose-steps">
              <li>Prop the phone up, standing straight (not tilted back), about waist height{EX[ex].need.includes(13) ? ', or low near the floor for floor moves' : ''}.</li>
              <li>Point it at an open spot. Step back about 2 to 3 big steps (2–3 m) so your head and feet both fit.</li>
              <li>{EX[ex].setup}</li>
              <li>Good light helps. Avoid a bright window right behind you.</li>
            </ol>
          ) : <div className="small sub">Best with a video filmed {EX[ex].view === 'side' ? 'from the side' : 'from the front'} with the whole body in view.</div>}
          <button className="btn primary" onClick={() => setStep('calib')}>Next: calibrate</button>
          <button className="btn" onClick={() => setStep('pick')}>Back</button>
        </div>
      )}

      {(step === 'calib' || step === 'live') && (
        <div className="pose-stage">
          <video ref={video} playsInline muted className="pose-src" />
          <canvas ref={canvas} className="pose-canvas" />
          {loading && <div className="pose-msg">Loading the tracker…</div>}
          {err && <div className="pose-msg">{err}</div>}
          {step === 'calib' && !loading && !err && (
            <div className="pose-msg">
              <b>{hint || 'Step into view'}</b>
              <div className="pose-bar"><div style={{ width: good * 100 + '%' }} /></div>
            </div>
          )}
          {step === 'live' && (
            <>
              <div className="pose-hud">
                {ex === 'plank' ? <b>{hold}s</b> : ex !== 'free' ? <b>{reps}</b> : null}
                {ex !== 'free' && <span className="tiny">{ex === 'plank' ? 'holding' : 'reps'}</span>}
              </div>
              {tip && <div className="pose-tip">{tip}</div>}
              <div className="pose-ctrls row" style={{ gap: 8 }}>
                <button className="btn" onClick={() => { setReps(0); setHold(0); setTip(''); setStep('calib') }}><RotateCcw size={16} /> Recalibrate</button>
                {rec === 'off'
                  ? <button className="btn primary" onClick={startRec}><Circle size={16} /> Record</button>
                  : <button className="btn primary" onClick={() => recorder.current?.stop()}><Square size={16} /> Stop</button>}
                {clip && <a className="btn" href={clip} download={`zeet-form-${ex}.${clip && recorder.current?.mimeType.includes('mp4') ? 'mp4' : 'webm'}`}><Download size={16} /> Save clip</a>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function draw(g: CanvasRenderingContext2D, lm: NormalizedLandmark[], w: number, h: number) {
  const r = Math.max(4, w / 120)
  g.lineWidth = r * 0.9
  g.lineCap = 'round'
  g.strokeStyle = 'rgba(255,255,255,.85)'
  for (const [a, b] of BONES) {
    if ((lm[a].visibility ?? 0) < 0.4 || (lm[b].visibility ?? 0) < 0.4) continue
    g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke()
  }
  for (const i of JOINTS) {
    const p = lm[i]
    if ((p.visibility ?? 0) < 0.4) continue
    g.beginPath(); g.arc(p.x * w, p.y * h, r, 0, Math.PI * 2)
    g.fillStyle = i % 2 ? '#d946ef' : '#22d3ee' // left side pink, right side cyan
    g.fill(); g.lineWidth = r * 0.4; g.strokeStyle = '#fff'; g.stroke()
  }
}
