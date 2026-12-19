import { RotateCcw } from 'lucide-react'
import type { RefObject } from 'react'
import { ResultHeading } from '../../../components/tool/ResultHeading'
import { ResultSummary } from '../../../components/tool/ResultSummary'
import { Button } from '../../../components/ui/Button'
import type { BatchItem } from './batch-state'
import type { BatchLabels } from './constants'

interface BatchResultProps {
  items: readonly BatchItem[]
  labels: BatchLabels
  headingRef: RefObject<HTMLHeadingElement | null>
  hideSizes: boolean
  /** Processa de novo só o que falhou; o que ficou pronto continua. */
  onRetry: () => void
}

/** Resumo depois do processamento: quantas deram certo e a variação total de tamanho. */
export function BatchResult({ items, labels, headingRef, hideSizes, onRetry }: BatchResultProps) {
  const done = items.filter((item) => item.status === 'done' && item.output)
  const failed = items.filter((item) => item.status === 'failed').length
  const before = done.reduce((total, item) => total + item.size, 0)
  const after = done.reduce((total, item) => total + (item.output?.size ?? 0), 0)

  return (
    <div className="grid gap-4">
      <ResultHeading headingRef={headingRef} title={done.length === 1 ? `Imagem ${labels.done}` : `${done.length} imagens ${labels.done}s`} />
      {failed > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-danger">
            {failed === 1 ? '1 arquivo não pôde ser processado.' : `${failed} arquivos não puderam ser processados.`}
          </p>
          <Button size="sm" icon={RotateCcw} onClick={onRetry}>
            Tentar novamente
          </Button>
        </div>
      )}
      {!hideSizes && before > 0 && <ResultSummary beforeBytes={before} afterBytes={after} />}
    </div>
  )
}
