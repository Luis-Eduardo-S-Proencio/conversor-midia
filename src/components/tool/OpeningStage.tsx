import { PHONE_HOME } from '../../pages/home/home-layout'
import { cx } from '../ui/cx'
import { ProgressTrack } from '../ui/ProgressTrack'
import { Shutter } from '../ui/Shutter'
import { useMediaQuery } from '../ui/useMediaQuery'

interface OpeningStageProps {
  /** "Abrindo o vídeo". */
  title: string
  /** O nome do arquivo, ou quantos são. */
  subject?: string
  /** O que está acontecendo agora, de verdade. */
  step: string
  /** Vários arquivos: quantos já abriram. É o único número que existe nesta espera. */
  parts?: { total: number; done: number }
  className?: string
}

/**
 * Um editor se preparando, no lugar (e na altura) da área de abrir. Sem porcentagem: ler um arquivo não diz quanto
 * falta. Com vários, a trilha conta os que já abriram. Some assim que o editor pode aparecer. No celular, no mesmo painel
 * de vidro da área de abrir.
 */
export function OpeningStage({ title, subject, step, parts, className }: OpeningStageProps) {
  const counted = parts && parts.total > 1 ? parts : undefined
  const phone = useMediaQuery(PHONE_HOME)
  return (
    <div
      data-opening=""
      className={cx(
        'grid animate-enter content-center justify-items-center gap-5 px-5 text-center',
        phone ? 'open-panel py-4' : 'min-h-56 rounded-xl border border-border bg-surface-1 py-10',
        className,
      )}
    >
      <span className="grid size-20 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Shutter className="size-16" />
      </span>
      <div className="grid max-w-full min-w-0 gap-1">
        <p className="text-section text-fg">{title}</p>
        {subject && (
          <p className="truncate text-secondary text-fg-muted" title={subject}>
            {subject}
          </p>
        )}
      </div>
      <div className="grid w-full max-w-72 gap-3">
        <ProgressTrack label={title} value={counted && (counted.done / counted.total) * 100} parts={counted?.total} />
        <p className="text-caption font-normal text-fg-muted tabular-nums">{counted ? `${step} (${counted.done} de ${counted.total})` : step}</p>
      </div>
    </div>
  )
}
