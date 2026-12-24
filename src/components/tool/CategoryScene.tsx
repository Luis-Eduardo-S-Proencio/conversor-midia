import { useId, type CSSProperties } from 'react'
import type { Category } from '../../app/tool-catalog'

const TONE = 'var(--color-tone)'
const PAPER = 'var(--scene-paper)'
const EDGE = 'var(--scene-edge)'
const LINE = 'var(--scene-line)'
const SHEET = 'var(--scene-sheet)'
const INK = 'var(--scene-ink)'
const SHADE = 'var(--scene-shade)'

/** As duas cores da categoria, em diagonal. */
function ToneGradient({ id, ...line }: { id: string; x1?: number; x2?: number }) {
  const across = line.x1 === undefined ? { x1: 0, y1: 0, x2: 1, y2: 1 } : { ...line, y1: 0, y2: 0, gradientUnits: 'userSpaceOnUse' }
  return (
    <linearGradient id={id} {...across}>
      <stop offset="0" stopColor="var(--stage-start)" />
      <stop offset="1" stopColor="var(--stage-end)" />
    </linearGradient>
  )
}

const FAR_HILLS = 'M40 190 128 104l52 52 40-34 130 104H40z'
const NEAR_HILLS = 'M40 226 150 150l70 46 60-36 90 66z'

/** A mesma foto antes e depois, com a divisória do meio. */
function ImageScene({ id }: { id: string }) {
  return (
    <>
      <defs>
        <ToneGradient id={`${id}-sky`} />
        <clipPath id={`${id}-photo`}>
          <rect x="66" y="24" width="268" height="182" rx="16" />
        </clipPath>
        <clipPath id={`${id}-after`}>
          <rect className="scene-slide" x="196" y="0" width="240" height="230" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-photo)`}>
        <rect x="66" y="24" width="268" height="182" fill="var(--scene-back)" />
        <g opacity=".55">
          <circle cx="262" cy="78" r="21" fill="var(--scene-soft)" />
          <path d={FAR_HILLS} fill="var(--scene-soft)" />
          <path d={NEAR_HILLS} fill="var(--scene-soft-2)" />
        </g>
        <g clipPath={`url(#${id}-after)`}>
          <rect x="66" y="24" width="268" height="182" fill={`url(#${id}-sky)`} />
          <circle cx="262" cy="78" r="21" fill={SHEET} opacity=".95" />
          <path d={FAR_HILLS} fill={SHEET} opacity=".34" />
          <path d={NEAR_HILLS} fill={SHADE} opacity=".5" />
        </g>
      </g>
      <rect x="66.5" y="24.5" width="267" height="181" rx="15.5" fill="none" stroke={EDGE} />
      <g className="scene-slide">
        <path d="M196 24v182" stroke={SHEET} strokeWidth="2" />
        <circle cx="196" cy="115" r="15" fill={SHEET} />
        <path d="m192 110-5 5 5 5m8-10 5 5-5 5" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path
        d="M56 46V28a14 14 0 0 1 14-14h18M344 46V28a14 14 0 0 0-14-14h-18M56 184v18a14 14 0 0 0 14 14h18M344 184v18a14 14 0 0 1-14 14h-18"
        fill="none"
        stroke={TONE}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  )
}

/** O vídeo e, embaixo, a linha do tempo com o trecho marcado e a agulha. */
function VideoScene({ id }: { id: string }) {
  return (
    <>
      <defs>
        <ToneGradient id={`${id}-frame`} />
        <clipPath id={`${id}-screen`}>
          <rect x="98" y="10" width="204" height="122" rx="16" />
        </clipPath>
        <clipPath id={`${id}-strip`}>
          <rect x="34" y="156" width="332" height="52" rx="12" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-screen)`}>
        <rect x="98" y="10" width="204" height="122" fill={`url(#${id}-frame)`} />
        <path d="M90 140 160 82l40 32 34-24 76 50z" fill={SHADE} opacity=".42" />
        <circle cx="262" cy="42" r="13" fill={SHEET} opacity=".85" />
      </g>
      <rect x="98.5" y="10.5" width="203" height="121" rx="15.5" fill="none" stroke={EDGE} />
      <circle cx="200" cy="71" r="23" fill={SHEET} />
      <path d="m193 60 17 11-17 11z" fill={INK} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <g clipPath={`url(#${id}-strip)`}>
        <rect x="34" y="156" width="332" height="52" fill="var(--scene-back)" />
        {[0, 1, 2, 3, 4, 5, 6].map((frame) => (
          <g key={frame} transform={`translate(${34 + frame * 48} 156)`}>
            <rect width="46" height="52" fill={`url(#${id}-frame)`} opacity={frame > 0 && frame < 6 ? 0.9 : 0.22} />
            <path d={`M0 52 ${14 + (frame % 3) * 5} ${28 + (frame % 2) * 6} 32 44l14-10v18z`} fill={SHADE} opacity=".4" />
          </g>
        ))}
      </g>
      <rect x="82" y="154" width="240" height="56" rx="12" fill="none" stroke={SHEET} strokeWidth="3" />
      <path d="M88.5 173v18M315.5 173v18" stroke={SHEET} strokeWidth="3" strokeLinecap="round" />
      <g className="scene-needle">
        <path d="M168 146v70" stroke={TONE} strokeWidth="3" strokeLinecap="round" />
        <circle cx="168" cy="146" r="6" fill={TONE} />
      </g>
    </>
  )
}

/** Um grupo que se inclina, com a base parada em `x` e `y`. */
const tilt = (degrees: number, x: number, y: number) => ({ '--tilt': `${degrees}deg`, transformOrigin: `${x}px ${y}px` }) as CSSProperties

const TextLine = ({ x, y, width }: { x: number; y: number; width: number }) => <rect x={x} y={y} width={width} height="5" rx="2.5" fill={LINE} />

function Badge({ x, y, label, color }: { x: number; y: number; label: string; color: string }) {
  return (
    <>
      <rect x={x + 12} y={y + 12} width="40" height="20" rx="6" fill={color} />
      <text x={x + 32} y={y + 26.5} textAnchor="middle" fontSize="11" fontWeight="700" fill={SHEET}>
        {label}
      </text>
    </>
  )
}

const Page = ({ x, y }: { x: number; y: number }) => <rect x={x} y={y} width="120" height="156" rx="13" fill={PAPER} stroke={EDGE} />

/** Um documento, uma planilha e, na frente, um PDF marcado e assinado. */
function DocumentScene() {
  return (
    <>
      <g className="scene-tilt" style={tilt(-12, 126, 190)}>
        <Page x={66} y={40} />
        {[88, 100, 112, 124, 136].map((y, index) => (
          <TextLine key={y} x={80} y={y} width={index % 2 ? 78 : 92} />
        ))}
        <Badge x={66} y={40} label="DOC" color="var(--scene-word)" />
      </g>
      <g className="scene-tilt" style={tilt(12, 274, 190)}>
        <Page x={214} y={40} />
        {[88, 106, 124, 142, 160].flatMap((y) =>
          [227, 259, 291].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="29" height="14" rx="3" fill={LINE} opacity={y === 88 ? 1 : 0.55} />),
        )}
        <Badge x={214} y={40} label="XLS" color="var(--scene-excel)" />
      </g>
      <Page x={140} y={26} />
      <TextLine x={154} y={72} width={92} />
      <TextLine x={154} y={84} width={82} />
      <TextLine x={154} y={96} width={92} />
      <rect x="151" y="105" width="70" height="11" rx="3" fill="var(--stage-start)" opacity=".55" />
      <TextLine x={154} y={108} width={60} />
      <TextLine x={154} y={120} width={88} />
      <path d="M158 156c10-22 16-16 13-4s6 6 12-4 10 0 9 5 10-2 15-5 8 3 20-2" fill="none" stroke={TONE} strokeWidth="3" strokeLinecap="round" />
      <TextLine x={154} y={166} width={70} />
      <Badge x={140} y={26} label="PDF" color="var(--scene-pdf)" />
    </>
  )
}

/** A altura de cada barra da onda, sempre a mesma. */
const WAVE = Array.from({ length: 44 }, (_, index) => {
  const height = 14 + Math.abs(Math.sin(index * 0.62) * 46 + Math.sin(index * 1.71) * 26 + Math.cos(index * 0.23) * 22)
  return { x: Math.round((22 + index * 8.3) * 10) / 10, height: Math.round(height * 10) / 10 }
})

/** A onda do som, com o trecho marcado e a agulha. */
function AudioScene({ id }: { id: string }) {
  return (
    <>
      <defs>
        <ToneGradient id={`${id}-wave`} x1={104} x2={288} />
      </defs>
      <rect x="103" y="28" width="186" height="174" rx="16" fill={TONE} opacity=".13" />
      <path d="M103 44v142M289 44v142" stroke={TONE} strokeWidth="3" strokeLinecap="round" />
      <circle cx="103" cy="115" r="7" fill={TONE} />
      <circle cx="289" cy="115" r="7" fill={TONE} />
      {WAVE.map(({ x, height }, index) => (
        <rect
          key={x}
          className="scene-bar"
          style={{ '--i': index % 9 } as CSSProperties}
          x={x}
          y={115 - height}
          width="4.5"
          height={height * 2}
          rx="2.25"
          fill={x > 106 && x < 286 ? `url(#${id}-wave)` : 'var(--scene-soft)'}
        />
      ))}
      <g className="scene-needle">
        <path d="M196 22v186" stroke="var(--color-fg)" strokeWidth="2" />
        <circle cx="196" cy="22" r="5" fill="var(--color-fg)" />
      </g>
    </>
  )
}

/** Um desenho com cara de QR Code: não leva a lugar nenhum. */
const QR = [
  '1111111011010111',
  '1000001010110100',
  '1011101001101011',
  '1011101011001101',
  '1011101000111010',
  '1000001011010111',
  '1111111010101011',
  '0000000011100100',
  '1101011101011011',
  '0110100010110101',
  '1011011100101110',
  '0101100111010011',
  '1111111001101101',
  '1000001010011010',
  '1011101011010110',
  '1000001001101011',
]
const QR_PATH = QR.flatMap((row, y) => [...row].map((cell, x) => (cell === '1' ? `M${61 + x * 7.5} ${45 + y * 7.5}h7.7v7.7h-7.7z` : ''))).join('')

const BARS = [3, 1, 2, 1, 4, 1, 1, 3, 2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 1, 1, 2, 3]
const BARS_PATH = BARS.map((width, index) => {
  const before = BARS.slice(0, index).reduce((sum, bar) => sum + bar * 1.7 + 3.2, 212)
  return `M${before.toFixed(1)} 110h${(width * 1.7).toFixed(1)}v38h-${(width * 1.7).toFixed(1)}z`
}).join('')

/** O QR Code, a senha, o código de barras e a régua. */
function UtilityScene() {
  return (
    <>
      <g className="scene-tilt" style={tilt(-6, 120, 190)}>
        <rect x="46" y="30" width="150" height="150" rx="20" fill={SHEET} />
        <path d={QR_PATH} fill={INK} />
      </g>
      <rect x="212" y="34" width="156" height="50" rx="16" fill={PAPER} stroke={EDGE} />
      {[234, 250, 266, 282, 298, 314].map((x) => (
        <circle key={x} cx={x} cy="59" r="4.5" fill="var(--color-fg)" />
      ))}
      <path d="m336 59 6 6 11-12" fill="none" stroke="var(--color-success)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="196" y="98" width="172" height="62" rx="16" fill={SHEET} />
      <path d={BARS_PATH} fill={INK} />
      <rect x="212" y="174" width="156" height="36" rx="12" fill={PAPER} stroke={EDGE} />
      {Array.from({ length: 15 }, (_, index) => (
        <path key={index} d={`M${(226 + index * 9.2).toFixed(1)} 175v${index % 5 ? 9 : 16}`} stroke="var(--color-fg)" strokeOpacity=".7" strokeWidth="1.7" />
      ))}
    </>
  )
}

const SCENES = { image: ImageScene, video: VideoScene, document: DocumentScene, audio: AudioScene, utility: UtilityScene } satisfies Record<Category, unknown>

/**
 * O desenho da categoria no computador (23/12/2026, "Cena própria", escolhida pelo usuário entre cinco), nas cores
 * dela: na página da categoria e na área de abrir das ferramentas. O painel em volta é o `group`: sob o ponteiro, o
 * desenho se mexe. Decorativo.
 */
export function CategoryScene({ category, className }: { category: Category; className?: string }) {
  const Scene = SCENES[category]
  return (
    <svg viewBox="0 0 400 230" aria-hidden="true" focusable="false" className={className}>
      <Scene id={useId()} />
    </svg>
  )
}
