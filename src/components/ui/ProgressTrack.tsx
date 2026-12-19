import { cx } from './cx'

/** Com mais partes que isto, cada uma ficaria fina demais: a barra volta a ser inteira. */
const MAX_PARTS = 12

interface ProgressTrackProps {
  /** Nome da operação, para o leitor de tela. */
  label?: string
  labelledBy?: string
  /** De 0 a 100. Sem valor, indeterminada. */
  value?: number
  /** Em quantas partes iguais o trabalho se divide (arquivos de um lote). */
  parts?: number
  className?: string
}

/**
 * A trilha do progresso: o preenchimento no acento e, na ponta, a mesma agulha das linhas do tempo dos editores. Num
 * lote, uma parte por arquivo. Só `transform`: não recalcula o layout. Sem número de verdade, um trecho que se estica e
 * se recolhe, sem agulha (não há posição a mostrar).
 */
export function ProgressTrack({ label, labelledBy, value, parts = 1, className }: ProgressTrackProps) {
  const measured = value !== undefined
  const position = measured ? Math.min(100, Math.max(0, value)) : 0
  const percent = Math.floor(position)
  const split = measured && parts > 1 && parts <= MAX_PARTS
  return (
    <div
      role="progressbar"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-valuemin={measured ? 0 : undefined}
      aria-valuemax={measured ? 100 : undefined}
      aria-valuenow={measured ? percent : undefined}
      className={cx('relative h-1.5', className)}
    >
      {split ? (
        <div className="flex size-full gap-1">
          {Array.from({ length: parts }, (_, index) => {
            const share = Math.min(1, Math.max(0, (position / 100) * parts - index))
            const current = share < 1 && Math.floor((position / 100) * parts + 1e-6) === index
            return (
              <div key={index} data-part={share >= 1 ? 'done' : current ? 'current' : 'waiting'} className="relative flex-1 overflow-hidden rounded-full bg-surface-hover">
                {current && <div className="track-waiting absolute inset-0 bg-accent" />}
                <div className="track-fill absolute inset-0 bg-accent" style={{ transform: `translateX(${share * 100 - 100}%)` }} />
              </div>
            )
          })}
        </div>
      ) : (
        <div className="size-full overflow-hidden rounded-full bg-surface-hover">
          {measured ? <div className="track-fill size-full rounded-full bg-accent" style={{ transform: `translateX(${position - 100}%)` }} /> : <div className="track-search size-full rounded-full bg-accent" />}
        </div>
      )}
      {measured && !split && (
        // Uma camada da largura da trilha, deslocada até a posição: a agulha anda sem mexer no layout.
        <div className="absolute inset-x-0 -inset-y-1 overflow-x-clip">
          <div className="track-fill size-full" style={{ transform: `translateX(${position}%)` }}>
            <span className="absolute inset-y-0 left-0 w-[3px] -translate-x-1/2 rounded-full bg-fg" />
          </div>
        </div>
      )}
    </div>
  )
}
