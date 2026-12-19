import { Download, SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DownloadActions } from '../../components/tool/DownloadActions'
import { OperationError } from '../../components/tool/OperationError'
import { OperationSlot } from '../../components/tool/OperationPanel'
import { useWakeLock } from '../../components/tool/processing'
import { ResultHeading } from '../../components/tool/ResultHeading'
import { ResultSummary } from '../../components/tool/ResultSummary'
import { Alert } from '../../components/ui/Alert'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { cx } from '../../components/ui/cx'
import { MetaChips } from '../../components/ui/MetaChips'
import { PANEL_DELAY, useDelayedFlag } from '../../components/ui/useDelayedFlag'
import { runUtil } from '../../workers/util-client'
import { ResultView } from '../kit/ResultView'
import type { Exporter } from './useExport'

interface ExportSheetProps {
  open: boolean
  onClose: () => void
  exporter: Exporter
  /** Opções de formato e qualidade. */
  options: ReactNode
  /** Por que não dá para exportar agora; o botão fica desligado. */
  blocker?: string
}

/**
 * Exportar: opções, processamento com progresso e cancelamento e o resultado com baixar e compartilhar. Enquanto
 * processa, o painel não fecha por engano (só por Cancelar).
 */
export function ExportSheet({ open, onClose, exporter, options, blocker }: ExportSheetProps) {
  const { phase, operation, result, error } = exporter
  const busy = phase === 'processing'
  const heading = useRef<HTMLHeadingElement>(null)
  const [zipping, setZipping] = useState(false)
  useWakeLock(busy)
  // As opções só saem de cena quando o painel de progresso entra: uma exportação rápida não troca a tela duas vezes.
  const expanded = useDelayedFlag(busy, PANEL_DELAY)

  // Ao terminar, o foco vai ao resultado, onde estão os botões de baixar.
  useEffect(() => {
    if (exporter.completedRuns > 0) heading.current?.focus()
  }, [exporter.completedRuns])

  async function bundle() {
    setZipping(true)
    try {
      const blob = await runUtil('zip', { entries: (result?.files ?? []).map((file) => ({ path: file.name, data: file.blob })) })
      return { blob, name: result?.zipName ?? 'arquivos.zip' }
    } finally {
      setZipping(false)
    }
  }

  const getFiles = () => result?.files.map((file) => new File([file.blob], file.name, { type: file.blob.type })) ?? []

  return (
    <BottomSheet
      open={open}
      onClose={() => !busy && onClose()}
      title="Exportar"
      closeLabel="Fechar"
      locked={busy}
      // Pronto, o Baixar fica no rodapé fixo, sempre à vista: a prévia de todas as páginas de um PDF o empurrava para baixo.
      footer={
        !busy && phase === 'done' && result ? (
          <DownloadActions getFiles={getFiles} bundle={bundle} downloadLabel={result.files.length > 1 ? `Baixar ${result.files.length} arquivos em ZIP` : 'Baixar'} size="lg" stacked />
        ) : undefined
      }
    >
      {phase === 'done' && result ? (
        <div className="grid animate-enter gap-4">
          <ResultHeading level={3} headingRef={heading} title={exporter.doneLabel} fileName={result.files.length === 1 ? result.files[0]?.name : undefined} />
          <ResultView result={result} short />
          {result.beforeBytes !== undefined && result.beforeBytes > 0 && <ResultSummary beforeBytes={result.beforeBytes} afterBytes={result.files.reduce((sum, file) => sum + file.blob.size, 0)} />}
          {result.details && <MetaChips items={result.details} />}
          {result.notes && result.notes.length > 0 && (
            <Alert variant="warning" title="Confira o resultado" live={false}>
              <ul className="grid gap-1.5">
                {result.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Alert>
          )}
          <Button variant="ghost" size="lg" block icon={SlidersHorizontal} disabled={zipping} onClick={exporter.discard}>
            Alterar opções
          </Button>
        </div>
      ) : (
        <div className="grid gap-5">
          {/* Continuam montadas: cancelar volta a elas como estavam. Começou, não mudam mais. */}
          <div className={cx('grid gap-5', expanded && 'hidden')} inert={busy}>
            {options}
          </div>
          {phase === 'failed' && <OperationError onRetry={blocker === undefined ? exporter.start : undefined}>{error}</OperationError>}
          <OperationSlot operation={operation} onCancel={exporter.cancel} size="lg">
            {(starting) => (
              <div className="grid gap-2">
                <Button variant="primary" size="lg" block icon={Download} loading={starting} disabled={blocker !== undefined} onClick={exporter.start}>
                  Exportar
                </Button>
                {blocker && <p className="text-caption font-normal text-fg-subtle">{blocker}</p>}
              </div>
            )}
          </OperationSlot>
        </div>
      )}
    </BottomSheet>
  )
}
