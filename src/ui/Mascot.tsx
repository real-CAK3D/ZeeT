/** just his head, for avatars (command cards, the bot sheet) */
export function BotFace({ size = 28, eyes = 'happy', title }: { size?: number; eyes?: Eyes; title?: string }) {
  return <span className="bot-av" style={{ width: size, height: size }}><Mascot face pose="idle" eyes={eyes} size={size} title={title} /></span>
}

// The ZeeT Bot: crown, headphones, black visor with glowing eyes, purple hoodie, cargo pants, sneakers.
// Drawn in SVG from separate parts so the arms, legs, head and eyes can move on their own.
// (A 3D model can replace this later; the poses and eye names stay the same.)
import { useId } from 'react'

export type Pose = 'idle' | 'walk' | 'wave' | 'point' | 'pointup' | 'talk' | 'cheer' | 'think' | 'sleep'
export type Eyes = 'normal' | 'happy' | 'wink' | 'surprised' | 'sleepy' | 'love' | 'sad' | 'look' | 'angry'

const PINK = '#ff3df2'

function EyePair({ e }: { e: Eyes }) {
  const stroke = { fill: 'none', stroke: PINK, strokeWidth: 5, strokeLinecap: 'round' as const }
  const L = (d: string) => <path d={d} fill={PINK} />
  switch (e) {
    case 'happy':
      return (<><path d="M72 97 Q83 84 94 97" {...stroke} /><path d="M106 97 Q117 84 128 97" {...stroke} /></>)
    case 'wink':
      return (<><path d="M72 97 Q83 84 94 97" {...stroke} />{L('M130 86 L106 93 Q110 101 120 100 Q129 97 130 86 Z')}</>)
    case 'surprised':
      return (<><circle cx="83" cy="92" r="8.5" fill={PINK} /><circle cx="117" cy="92" r="8.5" fill={PINK} /><circle cx="80" cy="89" r="2.4" fill="#fff" /><circle cx="114" cy="89" r="2.4" fill="#fff" /></>)
    case 'sleepy':
      return (<><path d="M72 95 Q83 100 94 95" {...stroke} strokeWidth={4} /><path d="M106 95 Q117 100 128 95" {...stroke} strokeWidth={4} /></>)
    case 'love':
      return (<>{L('M83 101 L73 91 Q70 85 76 83 Q81 82 83 87 Q85 82 90 83 Q96 85 93 91 Z')}{L('M117 101 L107 91 Q104 85 110 83 Q115 82 117 87 Q119 82 124 83 Q130 85 127 91 Z')}</>)
    case 'sad':
      return (<>{L('M70 93 L94 87 Q93 99 83 100 Q72 99 70 93 Z')}{L('M130 93 L106 87 Q107 99 117 100 Q128 99 130 93 Z')}</>)
    case 'look':
      return (<><ellipse cx="88" cy="87" rx="6.5" ry="8" fill={PINK} /><ellipse cx="120" cy="87" rx="6.5" ry="8" fill={PINK} /></>)
    case 'angry':
      return (<>{L('M68 84 L95 95 Q90 102 80 101 Q70 97 68 84 Z')}{L('M132 84 L105 95 Q110 102 120 101 Q130 97 132 84 Z')}</>)
    default:
      return (<>{L('M70 86 L94 93 Q90 101 80 100 Q71 97 70 86 Z')}{L('M130 86 L106 93 Q110 101 120 100 Q129 97 130 86 Z')}</>)
  }
}

function Leg({ x, cls }: { x: number; cls: string }) {
  return (
    <g className={cls}>
      <path d={`M${x - 14} 168 h28 v40 q0 6 -6 6 h-16 q-6 0 -6 -6 z`} fill="#2b1446" />
      <path d={`M${x - 14} 182 h28 M${x - 14} 196 h28`} stroke="#c026d3" strokeWidth="3" />
      <rect x={x + (x < 100 ? -16 : 6)} y="184" width="10" height="10" rx="2" fill="#1f0d33" stroke="#7e22ce" strokeWidth="1.2" />
      <rect x={x - 22} y="206" width="44" height="21" rx="10" fill="#1d1230" />
      <ellipse cx={x} cy="220" rx="15" ry="5.5" fill="#ececf2" />
      <path d={`M${x - 7} 211 h14 M${x - 6} 215 h12`} stroke="#e040fb" strokeWidth="2" strokeLinecap="round" />
      <rect x={x - 24} y="225" width="48" height="7" rx="3.5" fill="#e040fb" />
    </g>
  )
}

function Arm({ x, cls }: { x: number; cls: string }) {
  return (
    <g className={cls}>
      <rect x={x - 11} y="128" width="22" height="40" rx="11" fill="#6d28d9" />
      <path d={`M${x - 11} 140 h22 M${x - 11} 151 h22`} stroke="#1a1024" strokeWidth="4" />
      <path d={`M${x - 11} 145 h22`} stroke="#e040fb" strokeWidth="2" />
      <path d={`M${x - 6} 132 l2 -4 2 2.5 2 -3.5 2 3.5 2 -2.5 2 4 z`} fill="#f5c542" />
      <rect x={x - 12} y="164" width="24" height="6" rx="3" fill="#111018" />
      <circle cx={x} cy="177" r="11" fill="#f4f4f8" />
      <path d={`M${x - 7} 179 q7 6 14 0`} fill="none" stroke="#1a1024" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  )
}

export function Mascot({ pose = 'idle', eyes = 'normal', size = 96, flip, className, title, face }: { pose?: Pose; eyes?: Eyes; size?: number; flip?: boolean; className?: string; title?: string; face?: boolean }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg
      className={'zb ' + pose + (flip ? ' flip' : '') + (className ? ' ' + className : '')}
      viewBox={face ? '36 14 128 128' : '0 0 200 250'}
      width={size}
      height={face ? size : size * 1.25}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={'gold' + id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d49b1a" />
        </linearGradient>
        <linearGradient id={'hood' + id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b1a5c" />
          <stop offset="1" stopColor="#1f0d33" />
        </linearGradient>
        <radialGradient id={'helm' + id} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d4d4de" />
        </radialGradient>
      </defs>
      <ellipse className="zb-shadow" cx="100" cy="236" rx="50" ry="7" fill="#000" opacity="0.28" />
      <g className="zb-all">
        <g className="zb-breathe">
          <Leg x={84} cls="zb-leg-l" />
          <Leg x={116} cls="zb-leg-r" />
          {/* hoodie */}
          <path d="M58 132 Q58 122 70 120 L130 120 Q142 122 142 132 L146 176 Q146 184 138 184 L62 184 Q54 184 54 176 Z" fill={`url(#hood${id})`} />
          <path d="M86 122 L114 122 L112 184 L88 184 Z" fill="#111018" />
          <path d="M86 124 L88 184 M114 124 L112 184" stroke="#d946ef" strokeWidth="2.2" />
          <path d="M84 126 L86 182 M116 126 L114 182" stroke="#c9c9d6" strokeWidth="1.4" strokeDasharray="2 2" />
          <rect x="91" y="146" width="18" height="12" rx="3.5" fill="none" stroke={PINK} strokeWidth="2" />
          <path d="M97.5 149 l6 3 -6 3 z" fill={PINK} />
          <path d="M94 158 l-2 4 5 -3" fill={PINK} />
          <path d="M93 143 l2 -5 2.5 3 2.5 -4.5 2.5 4.5 2.5 -3 2 5 z" fill={`url(#gold${id})`} />
          <rect x="55" y="176" width="90" height="9" rx="4.5" fill="#a21caf" />
          <path d="M64 124 Q100 144 136 124 Q130 110 100 110 Q70 110 64 124 Z" fill="#7e22ce" />
          <path d="M70 124 Q100 138 130 124" fill="none" stroke="#c084fc" strokeWidth="2" opacity="0.7" />
          <Arm x={62} cls="zb-arm-l" />
          <Arm x={138} cls="zb-arm-r" />
          {/* head */}
          <g className="zb-head">
            <ellipse cx="100" cy="82" rx="46" ry="42" fill="#16121f" />
            <path d="M58 72 Q60 44 100 42 Q140 44 142 72 L142 96 Q138 122 100 124 Q62 122 58 96 Z" fill={`url(#helm${id})`} />
            <path d="M70 60 Q100 52 130 60" fill="none" stroke="#b8b8c8" strokeWidth="1.5" />
            <path d="M64 78 Q100 70 136 78 Q138 100 124 112 Q100 124 76 112 Q62 100 64 78 Z" fill="#0d0b14" />
            <path d="M70 80 Q84 76 96 77" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.18" />
            <g className="zb-eyes">
              <EyePair e={eyes} />
            </g>
            <path d="M50 92 Q48 30 100 28 Q152 30 150 92" fill="none" stroke="#7e22ce" strokeWidth="11" strokeLinecap="round" />
            <path d="M53 80 Q52 36 100 34 Q148 36 147 80" fill="none" stroke="#a855f7" strokeWidth="3" strokeDasharray="6 5" />
            {/* crown */}
            <path d="M72 50 L69 26 L84 38 L92 19 L100 33 L108 19 L116 38 L131 26 L128 50 Z" fill={`url(#gold${id})`} stroke="#b7791f" strokeWidth="1.5" strokeLinejoin="round" />
            <rect x="71" y="44" width="58" height="8" rx="3" fill={`url(#gold${id})`} stroke="#b7791f" strokeWidth="1.2" />
            <path d="M86 44 l3 -4 3 4 -3 4 z M97 43 l3 -4.5 3 4.5 -3 4.5 z M108 44 l3 -4 3 4 -3 4 z" fill="#9333ea" />
            {[[69, 24], [92, 17], [108, 17], [131, 24]].map(([cx, cy]) => (
              <g key={cx}>
                <circle cx={cx} cy={cy} r="4.6" fill="#3b0764" />
                <circle cx={cx - 1.4} cy={cy - 1.4} r="1.4" fill="#c084fc" />
              </g>
            ))}
            {/* ear cups */}
            {[52, 148].map((cx) => (
              <g key={cx}>
                <circle cx={cx} cy="90" r="15" fill="#f2f2f6" stroke="#7e22ce" strokeWidth="4" />
                <circle cx={cx} cy="90" r="8.5" fill="#3b0764" />
                <rect x={cx - 5} y="86.5" width="10" height="7" rx="2" fill="none" stroke={PINK} strokeWidth="1.4" />
                <path d={`M${cx - 1.5} 88 l3.5 2 -3.5 2 z`} fill={PINK} />
              </g>
            ))}
          </g>
        </g>
      </g>
      {pose === 'sleep' && (
        <g className="zb-zzz" fill="#c084fc" fontWeight="900" fontFamily="system-ui, sans-serif">
          <text x="150" y="40" fontSize="16">z</text>
          <text x="162" y="24" fontSize="20">z</text>
        </g>
      )}
    </svg>
  )
}
