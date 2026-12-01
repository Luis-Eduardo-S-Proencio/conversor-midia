import { CircleCheck, Download, FileText, RefreshCw } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { ActionBar } from '../../../components/layout/ActionBar'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { CompareView } from '../../../components/tool/CompareView'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { saveBlob } from '../../../components/tool/download'
import { Dropzone } from '../../../components/tool/Dropzone'
import { FileListItem, type FileItemState } from '../../../components/tool/FileListItem'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { FilePreview } from '../../../components/tool/FilePreview'
import { LeaveGuard } from '../../../components/tool/LeaveGuard'
import { PageDropOverlay } from '../../../components/tool/PageDropOverlay'
import { useRemainingTime, useWakeLock } from '../../../components/tool/processing'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { usePageFileDrop } from '../../../components/tool/usePageFileDrop'
import { Alert } from '../../../components/ui/Alert'
import { Button, IconButton } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import type { MetaItem } from '../../../components/ui/MetaChips'
import { ProgressBar } from '../../../components/ui/ProgressBar'
import { PDF_LIMITS } from '../../../core/document/inspect'
import { formatBytes } from '../../../core/format'
import { supportsDocumentWorker } from '../../../workers/document-client'
import { PDF_ACCEPT } from '../../open/accept'
import { DocumentPreview } from './DocumentPreview'
import { usePdfToWord, type PdfToolState } from './usePdfToWord'

const TITLE = 'PDF para Word'

function metaItems({ file, pages }: PdfToolState): MetaItem[] {
  return [
    { label: 'Formato', value: 'PDF' },
    ...(pages === undefined ? [] : [{ label: 'Páginas', value: pages === 1 ? '1 página' : `${pages} páginas` }]),
    ...(file ? [{ label: 'Tamanho', value: formatBytes(file.size) }] : []),
  ]
}

const ITEM_STATES: Record<PdfToolState['phase'], FileItemState> = {
  empty: 'pending',
  opening: 'pending',
  rejected: 'error',
  ready: 'ready',
  processing: 'ready',
  done: 'done',
  failed: 'error',
}

/** PDF para Word: escolher o PDF, converter, ver como ficou e baixar o .docx. */
export function PdfToWordPage() {
  const tool = usePdfToWord()
  const { state } = tool
  const panelHeadingId = useId()
  const fileHeadingId = useId()
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const focusPickerWhenEmpty = useRef(false)
  const supported = supportsDocumentWorker()
  const busy = state.phase === 'processing'
  const done = state.phase === 'done' ? state.result : undefined

  const dragging = usePageFileDrop(tool.selectFiles, supported && !busy)
  useWakeLock(busy)
  const remaining = useRemainingTime(busy ? state.progress : undefined, busy)

  // Ao terminar, leva o foco ao resultado, onde estão os botões de download.
  useEffect(() => {
    if (tool.completedRuns > 0) resultHeading.current?.focus()
  }, [tool.completedRuns])

  // O botão focado some ao limpar: o foco vai para "Selecionar PDF", não para o topo.
  useEffect(() => {
    if (state.phase !== 'empty' || !focusPickerWhenEmpty.current) return
    focusPickerWhenEmpty.current = false
    pickerButton.current?.focus()
  }, [state.phase])

  function handleReset() {
    focusPickerWhenEmpty.current = true
    tool.reset()
  }

  function handleDownload() {
    const file = tool.getResultFile()
    if (file) saveBlob(file, file.name)
  }

  const original = state.firstPageUrl ? (
    <FilePreview src={state.firstPageUrl} alt={`Primeira página de ${state.file?.name ?? 'PDF'}`} />
  ) : (
    <div className="grid min-h-48 place-items-center rounded-lg border border-border bg-bg p-6 text-fg-subtle">
      <Icon icon={FileText} size="lg" />
    </div>
  )

  const actions = (size: 'md' | 'lg') => {
    if (busy) {
      return (
        <div className="grid gap-3">
          {/* O leitor de tela recebe só o início e o fim, pela região de status da página. */}
          <ProgressBar label="Convertendo o PDF" value={state.progress * 100} hint={remaining ? `Faltam ${remaining.replace('quase pronto', 'poucos segundos')}` : undefined} />
          <Button size={size} block onClick={tool.cancel}>
            Cancelar
          </Button>
        </div>
      )
    }
    if (done) {
      return (
        <div className="grid gap-2">
          <DownloadActions
            getFiles={() => {
              const file = tool.getResultFile()
              return file ? [file] : []
            }}
            downloadLabel="Baixar Word"
            size={size}
            stacked
          />
          <Button variant="ghost" size={size} block onClick={handleReset}>
            Converter outro PDF
          </Button>
        </div>
      )
    }
    return (
      <Button variant="primary" size={size} block icon={FileText} disabled={state.phase !== 'ready' && state.phase !== 'failed'} onClick={() => void tool.convert()}>
        {state.phase === 'opening' ? 'Abrindo…' : 'Converter'}
      </Button>
    )
  }

  return (
    <>
      <title>{`${TITLE} · Media Tools`}</title>
      <TopAppBar title={TITLE} backTo="/documentos" actions={<ToolMenuButton media="document" />} />
      {/* Documento e painel lado a lado a partir de 1024 px. */}
      <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-2 pb-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:gap-x-6">
        <p className="max-w-text text-secondary text-fg-muted lg:col-span-2">Transforme um PDF num documento do Word (.docx) que dá para editar.</p>

        {!supported ? (
          <div className="lg:col-span-2">
            <Alert variant="error" title="Navegador sem suporte" live={false}>
              Este navegador não tem os recursos necessários para ler PDF. Use uma versão recente do Chrome, Edge, Firefox ou Safari.
            </Alert>
          </div>
        ) : state.phase === 'empty' ? (
          <div className="grid min-w-0 content-start gap-5 lg:col-span-2">
            <Dropzone
              buttonRef={pickerButton}
              accept={PDF_ACCEPT}
              onFiles={tool.selectFiles}
              multiple={false}
              buttonLabel="Selecionar PDF"
              dragLabel="Arraste um PDF para cá"
              hint={`PDF com texto, até ${formatBytes(PDF_LIMITS.maxFileBytes)} e ${PDF_LIMITS.maxPages} páginas`}
              className="lg:min-h-80"
            />
          </div>
        ) : (
          <>
            <div className="min-w-0 rounded-xl bg-stage p-3 sm:p-4">
              <section aria-labelledby={fileHeadingId} className="grid min-w-0 gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id={fileHeadingId} className="text-lg font-bold tracking-tight">
                    Documento
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    <FilePickerButton accept={PDF_ACCEPT} icon={RefreshCw} multiple={false} onFiles={tool.selectFiles} disabled={busy}>
                      Trocar PDF
                    </FilePickerButton>
                    <Button variant="ghost" onClick={handleReset} disabled={busy}>
                      Limpar
                    </Button>
                  </div>
                </div>

                {state.notice && (
                  <Alert variant="warning" title="Um PDF por vez" live={false}>
                    {state.notice}
                  </Alert>
                )}

                {done ? (
                  <CompareView resultKey={done.name + done.size} result={<DocumentPreview preview={done.preview} imageUrls={done.imageUrls} name={done.name} />} original={original} />
                ) : (
                  state.phase !== 'opening' && state.phase !== 'rejected' && original
                )}

                {state.file && (
                  <ul className="grid gap-px overflow-hidden rounded-lg border border-border bg-border">
                    <FileListItem
                      name={state.file.name}
                      metaItems={metaItems(state)}
                      showThumbnail={false}
                      state={ITEM_STATES[state.phase]}
                      statusLabel={state.phase === 'opening' ? 'Abrindo…' : done ? formatBytes(done.size) : undefined}
                      message={state.message}
                      actions={done && <IconButton icon={Download} label={`Baixar ${done.name}`} onClick={handleDownload} />}
                    />
                  </ul>
                )}
              </section>
            </div>

            <section
              aria-labelledby={done ? undefined : panelHeadingId}
              aria-label={done ? 'Resultado' : undefined}
              className="grid content-start gap-5 rounded-xl border border-border bg-surface-1 p-4 md:p-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start"
            >
              {done ? (
                <div className="grid gap-4">
                  <h2 ref={resultHeading} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold tracking-tight">
                    <Icon icon={CircleCheck} className="text-success" />
                    Documento convertido
                  </h2>
                  <p className="truncate text-xs text-fg-muted tabular-nums" title={done.name}>
                    {done.name}
                  </p>
                  {done.notes.length > 0 && (
                    <Alert variant="warning" title="Confira no Word" live={false}>
                      {done.notes.join(' ')}
                    </Alert>
                  )}
                </div>
              ) : (
                <>
                  <h2 id={panelHeadingId} className="text-lg font-bold tracking-tight">
                    Como fica no Word
                  </h2>
                  {state.phase === 'opening' || state.phase === 'rejected' ? (
                    <p className="text-sm text-fg-muted">{state.phase === 'opening' ? 'Abrindo o PDF…' : 'Escolha outro PDF para converter.'}</p>
                  ) : (
                    <p className="text-sm text-fg-muted">
                      Texto, listas, tabelas e figuras ficam editáveis. O PDF não guarda parágrafos nem tabelas: páginas de layout complexo podem precisar de ajuste.
                    </p>
                  )}
                </>
              )}
              <div className="hidden gap-2 md:grid">{actions('md')}</div>
            </section>
          </>
        )}

        {supported && state.phase !== 'empty' && <ActionBar className="md:hidden">{actions('lg')}</ActionBar>}
      </div>

      <p role="status" className="sr-only">
        {tool.announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte o PDF para abrir" />
      <LeaveGuard
        active={busy}
        title="Parar a conversão?"
        description="O PDF ainda está sendo convertido. Se sair agora, a conversão é cancelada."
        confirmLabel="Sair e cancelar"
        cancelLabel="Continuar aqui"
      />
    </>
  )
}
