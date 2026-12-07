import { CircleCheck, Download, SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DownloadActions } from '../../components/tool/DownloadActions'
import { useRemainingTime, useWakeLock } from '../../components/tool/processing'
import { ResultSummary } from '../../components/tool/ResultSummary'
import { Alert } from '../../components/ui/Alert'
import { BottomSheet } from '../../components/ui/BottomSheet'
import { Button } from '../../components/ui/Button'
import { Icon } from '../../components/ui/Icon'
import { MetaChips } from '../../components/ui/MetaChips'
import { ProgressBar } from '../../components/ui/ProgressBar'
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
  const { phase, progress, result, error } = exporter
  const busy = phase === 'processing'
  const heading = useRef<HTMLHeadingElement>(null)
  const [zipping, setZipping] = useState(false)
  useWakeLock(busy)
  const remaining = useRemainingTime(busy && progress > 0 ? progress : undefined, busy)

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
      {busy ? (
        <div className="grid gap-4 pt-1">
          <ProgressBar label={exporter.busyLabel} value={progress > 0 ? progress * 100 : undefined} hint={remaining ? `Faltam ${remaining.replace('quase pronto', 'poucos segundos')}` : undefined} />
          <Button size="lg" block onClick={exporter.cancel}>
            Cancelar
          </Button>
        </div>
      ) : phase === 'done' && result ? (
        <div className="grid gap-4">
          <div className="grid gap-1">
            <h3 ref={heading} tabIndex={-1} className="flex items-center gap-2 text-section text-fg">
              <Icon icon={CircleCheck} className="text-success" />
              {exporter.doneLabel}
            </h3>
            {result.files.length === 1 && <p className="text-caption font-normal break-all text-fg-muted">{result.files[0]?.name}</p>}
          </div>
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
          {options}
          {phase === 'failed' && (
            <Alert variant="error" title="Não deu certo">
              {error}
            </Alert>
          )}
          <div className="grid gap-2">
            <Button variant="primary" size="lg" block icon={Download} disabled={blocker !== undefined} onClick={exporter.start}>
              Exportar
            </Button>
            {blocker && <p className="text-caption font-normal text-fg-subtle">{blocker}</p>}
          </div>
        </div>
      )}
    </BottomSheet>
  )
}
