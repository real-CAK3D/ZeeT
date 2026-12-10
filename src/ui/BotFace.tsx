// ZeeT Bot's face: the hi3d render (public/bot/face.webp) in a circle, with his real eyes blinking.
// The blink is a black lid that slides down over each eye on the visor, clipped to the eye's outline
// (traced from the render). While he talks, his eyes glow a little brighter.
// Coordinates are in a 100x100 box over the 512px crop.
import { useId, useMemo } from 'react'

const EYE_L = '32.8,58.4 33.6,58 35.4,58 39.1,60.4 49.6,68.4 54.1,72.3 54.5,73.4 54.5,74.8 54.3,75 49,75.2 42.6,74.8 39.5,74.2 37.1,72.3 35,69.3 33.6,65.2 32.8,60.9'
const EYE_R = '61.1,74.4 61.5,73.4 62.1,73 74,65.4 79.1,62.3 80.7,62.3 80.9,64.1 80.3,65.8 79.1,68.8 76.8,72.9 74.8,75.4 73.2,76.4 70.9,77.1 66.8,77.3 63.9,77 61.3,76.2'
const LID_L = { x: 31, y: 56.5, w: 25, h: 20.5 }
const LID_R = { x: 59.5, y: 60.5, w: 23, h: 18.5 }
const PINK = '#ff3df2'
const VISOR = '#121215'

export function BotFace({ size = 28, talking, title, className }: { size?: number; talking?: boolean; title?: string; className?: string }) {
  const id = useId().replace(/:/g, '')
  // each face blinks on its own beat, so a chat full of cards doesn't blink in sync
  const delay = useMemo(() => -Math.random() * 5 + 's', [])
  return (
    <span
      className={'bf' + (talking ? ' talking' : '') + (className ? ' ' + className : '')}
      style={{ width: size, height: size, ['--blink-delay' as string]: delay }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <img src={size > 96 ? '/bot/face.webp' : '/bot/face-192.webp'} alt="" draggable={false} />
      <svg viewBox="0 0 100 100" className="bf-fx">
        <defs>
          <clipPath id={`cl${id}`}><polygon points={EYE_L} /></clipPath>
          <clipPath id={`cr${id}`}><polygon points={EYE_R} /></clipPath>
        </defs>
        <g className="bf-shine">
          <polygon points={EYE_L} fill={PINK} />
          <polygon points={EYE_R} fill={PINK} />
        </g>
        <g clipPath={`url(#cl${id})`}><rect className="bf-lid" x={LID_L.x} y={LID_L.y} width={LID_L.w} height={LID_L.h} fill={VISOR} /></g>
        <g clipPath={`url(#cr${id})`}><rect className="bf-lid" x={LID_R.x} y={LID_R.y} width={LID_R.w} height={LID_R.h} fill={VISOR} /></g>
      </svg>
    </span>
  )
}
