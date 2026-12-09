import { settings, type Settings } from '../lib/settings'
import { audioCtx } from '../lib/sounds'

// phones shoot 1080p+ these days: medium is 720p, high is full HD; low still saves data
const SIZES = { low: { width: 640, height: 360, frameRate: 20 }, medium: { width: 1280, height: 720, frameRate: 30 }, high: { width: 1920, height: 1080, frameRate: 30 } }

export function videoConstraints(s: Settings = settings.get()): MediaTrackConstraints {
  const q = s.dataSaver ? SIZES.low : SIZES[s.videoQuality]
  return {
    deviceId: s.camId ? { ideal: s.camId } : undefined,
    width: { ideal: q.width },
    height: { ideal: q.height },
    frameRate: { ideal: q.frameRate, max: 30 },
    aspectRatio: { ideal: 16 / 9 },
    ...({ resizeMode: 'none' } as MediaTrackConstraints), // real camera frames, not browser-downscaled ones
    facingMode: s.camId ? undefined : 'user'
  }
}
export function audioConstraints(s: Settings = settings.get()): MediaTrackConstraints {
  return {
    deviceId: s.micId ? { ideal: s.micId } : undefined,
    noiseSuppression: s.noiseSuppression,
    echoCancellation: s.echoCancellation,
    autoGainControl: s.autoGain
  }
}

export async function getMic() {
  const st = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints() })
  return st.getAudioTracks()[0]
}
export async function getCam(facing?: 'user' | 'environment') {
  const c = videoConstraints()
  if (facing) {
    c.deviceId = undefined
    c.facingMode = { ideal: facing }
  }
  const st = await navigator.mediaDevices.getUserMedia({ video: c })
  const t = st.getVideoTracks()[0]
  if (t && 'contentHint' in t) t.contentHint = 'detail' // keep faces sharp: drop frames before resolution
  // phone cameras: keep focus and exposure adjusting (helps the washed-out, foggy look)
  t?.applyConstraints({ advanced: [{ focusMode: 'continuous', exposureMode: 'continuous', whiteBalanceMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
  return t
}
export async function listDevices() {
  const all = await navigator.mediaDevices.enumerateDevices()
  return {
    cams: all.filter((d) => d.kind === 'videoinput'),
    mics: all.filter((d) => d.kind === 'audioinput'),
    speakers: all.filter((d) => d.kind === 'audiooutput')
  }
}

// ---------- voice effects ----------
export type VoicePipe = { track: MediaStreamTrack; stop: () => void }
export function voiceFx(mic: MediaStreamTrack, fx: Settings['voiceFx']): VoicePipe | null {
  if (fx === 'none') return null
  const c = audioCtx()
  const src = c.createMediaStreamSource(new MediaStream([mic]))
  const dest = c.createMediaStreamDestination()
  const nodes: AudioNode[] = [src]
  const oscs: OscillatorNode[] = []
  const ringMod = (freq: number) => {
    const g = c.createGain()
    g.gain.value = 0
    const o = c.createOscillator()
    o.frequency.value = freq
    o.connect(g.gain)
    o.start()
    oscs.push(o)
    return g
  }
  if (fx === 'robot') {
    nodes.push(ringMod(55))
  } else if (fx === 'alien') {
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 400
    nodes.push(ringMod(320), hp)
  } else if (fx === 'radio') {
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1700
    bp.Q.value = 1.2
    const ws = c.createWaveShaper()
    const curve = new Float32Array(256)
    for (let i = 0; i < 256; i++) {
      const x = (i / 128) - 1
      curve[i] = Math.tanh(x * 4)
    }
    ws.curve = curve
    nodes.push(bp, ws)
  } else if (fx === 'cave') {
    const delay = c.createDelay()
    delay.delayTime.value = 0.18
    const fb = c.createGain()
    fb.gain.value = 0.45
    const mix = c.createGain()
    src.connect(mix)
    src.connect(delay)
    delay.connect(fb).connect(delay)
    delay.connect(mix)
    mix.connect(dest)
    return { track: dest.stream.getAudioTracks()[0], stop: () => { src.disconnect(); delay.disconnect(); mix.disconnect() } }
  }
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1])
  nodes[nodes.length - 1].connect(dest)
  // ring modulator: route source into the modulated gain
  return {
    track: dest.stream.getAudioTracks()[0],
    stop: () => {
      oscs.forEach((o) => o.stop())
      nodes.forEach((n) => n.disconnect())
    }
  }
}

// ---------- background blur / replace (MediaPipe selfie segmentation, loaded on demand) ----------
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
let segPromise: Promise<any> | null = null
function loadSegmenter() {
  if (!segPromise) {
    segPromise = (async () => {
      const vision: any = await import(/* @vite-ignore */ `${MP}/vision_bundle.mjs`)
      const files = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`)
      return vision.ImageSegmenter.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true
      })
    })().catch((e) => {
      segPromise = null
      throw e
    })
  }
  return segPromise
}

export type VideoPipe = { track: MediaStreamTrack; stop: () => void }
export async function backgroundFx(cam: MediaStreamTrack, mode: Settings['bgEffect'], color: string): Promise<VideoPipe | null> {
  if (mode === 'none') return null
  const seg = await loadSegmenter()
  const s = cam.getSettings()
  const w = s.width || 640
  const h = s.height || 480
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = new MediaStream([cam])
  await video.play()
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')!
  const person = document.createElement('canvas')
  person.width = w
  person.height = h
  const pctx = person.getContext('2d')!
  const maskC = document.createElement('canvas')
  const mctx = maskC.getContext('2d')!
  let running = true
  let lastTs = -1
  const blurPx = mode === 'strong-blur' ? 22 : 10
  const frame = () => {
    if (!running) return
    if (video.readyState >= 2) {
      let ts = performance.now()
      if (ts <= lastTs) ts = lastTs + 1
      lastTs = ts
      seg.segmentForVideo(video, ts, (res: any) => {
        const m = res.confidenceMasks?.[0]
        if (!m) return
        const mw = m.width
        const mh = m.height
        const data = m.getAsFloat32Array()
        if (maskC.width !== mw) {
          maskC.width = mw
          maskC.height = mh
        }
        const img = mctx.createImageData(mw, mh)
        for (let i = 0; i < data.length; i++) img.data[i * 4 + 3] = data[i] * 255
        mctx.putImageData(img, 0, 0)
        m.close?.()
        // background
        if (mode === 'color') {
          ctx.fillStyle = color
          ctx.fillRect(0, 0, w, h)
        } else {
          ctx.filter = `blur(${blurPx}px)`
          ctx.drawImage(video, 0, 0, w, h)
          ctx.filter = 'none'
        }
        // person cut-out
        pctx.globalCompositeOperation = 'copy'
        pctx.drawImage(video, 0, 0, w, h)
        pctx.globalCompositeOperation = 'destination-in'
        pctx.drawImage(maskC, 0, 0, w, h)
        ctx.drawImage(person, 0, 0)
      })
    }
    setTimeout(frame, 1000 / 24)
  }
  frame()
  const track = out.captureStream(24).getVideoTracks()[0]
  return {
    track,
    stop: () => {
      running = false
      track.stop()
      video.srcObject = null
    }
  }
}

// ---------- level meter ----------
export function levelMeter(stream: MediaStream) {
  const c = audioCtx()
  const src = c.createMediaStreamSource(stream)
  const an = c.createAnalyser()
  an.fftSize = 512
  src.connect(an)
  const buf = new Uint8Array(an.fftSize)
  return {
    read() {
      an.getByteTimeDomainData(buf)
      let sum = 0
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128
        sum += v * v
      }
      return Math.sqrt(sum / buf.length)
    },
    stop() {
      src.disconnect()
    }
  }
}
