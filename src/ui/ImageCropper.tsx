// Crop + position a picture before it's uploaded: drag to move, pinch / slider to zoom, rotate.
// Uses react-easy-crop (MIT, https://github.com/ValentinH/react-easy-crop).
import { useState } from 'react'
import Cropper, { type Area } from 'react-easy-crop'
import { RotateCw } from 'lucide-react'
import { Sheet } from './kit'
import { Ico } from './icons'

export type CropKind = 'avatar' | 'header'
const SHAPE: Record<CropKind, { aspect: number; out: number; round: boolean; title: string }> = {
  avatar: { aspect: 1, out: 512, round: true, title: 'Crop your profile picture' },
  // the profile card header is about 3.2 : 1
  header: { aspect: 3.2, out: 1600, round: false, title: 'Crop your header' }
}

function load(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => res(img)
    img.onerror = () => rej(new Error('Could not open that picture'))
    img.src = src
  })
}

/** draws the chosen area (with rotation) to a JPEG/WebP blob */
async function render(src: string, area: Area, rotation: number, outW: number, aspect: number) {
  const img = await load(src)
  const rad = (rotation * Math.PI) / 180
  // draw the rotated image onto a big canvas, then cut the area out of it
  const sin = Math.abs(Math.sin(rad))
  const cos = Math.abs(Math.cos(rad))
  const bw = img.width * cos + img.height * sin
  const bh = img.width * sin + img.height * cos
  const big = document.createElement('canvas')
  big.width = bw
  big.height = bh
  const b = big.getContext('2d')!
  b.translate(bw / 2, bh / 2)
  b.rotate(rad)
  b.drawImage(img, -img.width / 2, -img.height / 2)
  const out = document.createElement('canvas')
  out.width = Math.min(outW, Math.round(area.width))
  out.height = Math.round(out.width / aspect)
  const o = out.getContext('2d')!
  o.imageSmoothingQuality = 'high'
  o.drawImage(big, area.x, area.y, area.width, area.height, 0, 0, out.width, out.height)
  return new Promise<Blob>((res, rej) => out.toBlob((bl) => (bl ? res(bl) : rej(new Error('Could not save the crop'))), 'image/webp', 0.88))
}

export function ImageCropper({ src, kind, onDone, onClose }: { src: string; kind: CropKind; onDone: (b: Blob) => Promise<void> | void; onClose: () => void }) {
  const s = SHAPE[kind]
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [area, setArea] = useState<Area | null>(null)
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!area) return
    setBusy(true)
    try {
      await onDone(await render(src, area, rotation, s.out, s.aspect))
      onClose()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open onClose={onClose} title={s.title} portal>
      <div className={'cropper' + (s.round ? ' round' : '')}>
        <Cropper
          image={src}
          crop={crop}
          zoom={zoom}
          rotation={rotation}
          aspect={s.aspect}
          cropShape={s.round ? 'round' : 'rect'}
          showGrid={!s.round}
          minZoom={1}
          maxZoom={5}
          zoomSpeed={0.15}
          restrictPosition
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onRotationChange={setRotation}
          onCropComplete={(_, px) => setArea(px)}
        />
      </div>
      <div className="tiny sub" style={{ textAlign: 'center', margin: '8px 0' }}>Drag to move it. Pinch or use the slider to zoom.</div>
      <label className="holoed-knob">
        <span className="row between small"><span>Zoom</span><b>{zoom.toFixed(1)}×</b></span>
        <input type="range" min={1} max={5} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
      </label>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => setRotation((r) => (r + 90) % 360)}><Ico i={RotateCw} /> Rotate</button>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary grow" disabled={busy || !area} onClick={save}>{busy ? 'Saving…' : 'Use this'}</button>
      </div>
    </Sheet>
  )
}
