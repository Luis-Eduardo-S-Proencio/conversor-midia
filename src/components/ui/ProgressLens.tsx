import { cx } from './cx'
import { Shutter } from './Shutter'

/** Com mais partes que isto, cada uma ficaria curta demais: o anel volta a ser inteiro. */
const MAX_PARTS = 12
/** O vão entre as partes de um lote, em centésimos da volta. */
const GAP = 1.6
const CENTER = 60
const RADIUS = 54

interface ProgressLensProps {
  /** Nome da operação, para o leitor de tela. */
  label: string
  /** De 0 a 100. Sem valor, indeterminada: um trecho do anel gira e o obturador abre e fecha. */
  value?: number
  /** Em quantas partes iguais o trabalho se divide (arquivos de um lote): uma parte do anel por arquivo. */
  parts?: number
  className?: string
}

function Arc({ start = 0, length, className }: { start?: number; length: number; className: string }) {
  return <circle cx={CENTER} cy={CENTER} r={RADIUS} pathLength={100} strokeDasharray={`${length} 100`} strokeDashoffset={-start} className={className} />
}

/**
 * O progresso em destaque: o anel se fecha com a porcentagem em volta do símbolo da marca, que abre junto (`Shutter`).
 * Num lote, uma parte do anel por arquivo. É o `progressbar` da operação; o número fica fora dele, maior.
 */
export function ProgressLens({ label, value, parts = 1, className }: ProgressLensProps) {
  const measured = value !== undefined
  const position = measured ? Math.min(100, Math.max(0, value)) : 0
  const split = measured && parts > 1 && parts <= MAX_PARTS
  const span = 100 / parts - GAP
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={measured ? 0 : undefined}
      aria-valuemax={measured ? 100 : undefined}
      aria-valuenow={measured ? Math.floor(position) : undefined}
      className={cx('lens relative grid shrink-0 place-items-center', className)}
    >
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false" className={cx('absolute inset-0 size-full -rotate-90', !measured && 'animate-spin')}>
        {split ? (
          Array.from({ length: parts }, (_, index) => {
            const share = Math.min(1, Math.max(0, (position / 100) * parts - index))
            const current = share < 1 && Math.floor((position / 100) * parts + 1e-6) === index
            const start = (index * 100) / parts + GAP / 2
            return (
              <g key={index} data-part={share >= 1 ? 'done' : current ? 'current' : 'waiting'}>
                <Arc start={start} length={span} className="stroke-surface-hover" />
                {current && <Arc start={start} length={span} className="track-waiting stroke-accent" />}
                {share > 0 && <Arc start={start} length={span * share} className="lens-arc stroke-accent" />}
              </g>
            )
          })
        ) : (
          <>
            <Arc length={100} className="stroke-surface-hover" />
            {(!measured || position > 0) && <Arc length={measured ? position : 18} className="lens-arc stroke-accent [stroke-linecap:round]" />}
          </>
        )}
      </svg>
      <Shutter value={measured ? position : undefined} className="text-accent" />
    </div>
  )
}
