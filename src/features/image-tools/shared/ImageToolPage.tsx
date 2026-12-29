import { Eye, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ActionBar } from '../../../components/layout/ActionBar'
import { ToolStage } from '../../../components/layout/ToolStage'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { saveBlob } from '../../../components/tool/download'
import { Dropzone } from '../../../components/tool/Dropzone'
import { LeaveGuard } from '../../../components/tool/LeaveGuard'
import { PageDropOverlay } from '../../../components/tool/PageDropOverlay'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { OperationError } from '../../../components/tool/OperationError'
import { useOperationTime, useWakeLock } from '../../../components/tool/processing'
import { usePageFileDrop } from '../../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../../components/tool/usePasteFiles'
import { LEAVE_UNSAVED, useUnsavedResult } from '../../../components/tool/useUnsavedResult'
import { Alert } from '../../../components/ui/Alert'
import { Button } from '../../../components/ui/Button'
import { supportsImageWorker } from '../../../workers/image-client'
import { canReuse } from '../../open/reuse'
import { useOpenFilesSource } from '../../shared/file-handoff'
import { BatchActions, BatchFollowUps } from './BatchActions'
import { batchOperation } from './batch-operation'
import { BatchFiles } from './BatchFiles'
import { BatchResult } from './BatchResult'
import type { BatchItem } from './batch-state'
import { ACCEPTED_LABEL, ACCEPTED_TYPES, type BatchLabels } from './constants'
import type { ImageBatch } from './useImageBatch'

interface ImageToolPageProps {
  title: string
  labels: BatchLabels
  actionIcon: LucideIcon
  batch: ImageBatch
  /** Conteúdo do painel de opções (só as opções desta ferramenta). */
  options: ReactNode
  onStart: () => void
  zipName: string
  /** Cor que o resultado terá onde a imagem é transparente, mostrada na prévia do arquivo único. */
  backdrop?: string
  /** Prévia própria da ferramenta para a imagem mostrada (ex.: antes e depois em tamanho real). */
  renderPreview?: (item: BatchItem) => ReactNode
  /** Comparação própria da ferramenta para uma imagem pronta (ver `BatchFiles`). */
  renderComparison?: (item: BatchItem) => ReactNode
  /** Atalhos da própria ferramenta, embaixo da área de abrir (ex.: formatos do Converter). */
  shortcuts?: ReactNode
  /** O que falta nas opções para começar. */
  problem?: string
  /** O tamanho do arquivo não é o assunto da ferramenta: o resultado não o compara com o de antes. */
  hideSizes?: boolean
}

/**
 * Esqueleto de toda ferramenta de imagens: seleção → prévia → opções → processamento → resultado.
 * Cuida de foco, anúncios para leitor de tela, arrastar e soltar na página e da barra de ação no celular.
 */
export function ImageToolPage({
  title,
  labels,
  actionIcon,
  batch,
  options,
  onStart,
  zipName,
  backdrop,
  renderPreview,
  renderComparison,
  shortcuts,
  problem,
  hideSizes = false,
}: ImageToolPageProps) {
  const { items, summary } = batch
  const optionsHeadingId = useId()
  const filesHeading = useRef<HTMLHeadingElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const compareRef = useRef<HTMLDivElement>(null)
  const focusPickerWhenEmpty = useRef(false)
  const supported = supportsImageWorker()
  const [onlyItem] = items
  const singleResult = items.length === 1 && onlyItem?.status === 'done' && Boolean(onlyItem.output?.url)

  const dragging = usePageFileDrop(batch.addFiles, supported && !summary.isProcessing)
  usePasteFiles(batch.addFiles, supported && items.length === 0)
  // Processando: a tela fica acesa, o tempo que falta aparece e sair pede confirmação.
  const busy = summary.isProcessing
  useWakeLock(busy)
  const running = batchOperation(batch.progress, items, labels.progress)
  // As partes de um lote têm o mesmo peso: a primeira que termina já dá o ritmo.
  const hint = useOperationTime({ progress: running?.value, active: busy, stage: running?.stage, samples: 1 })
  const operation = running && busy ? { id: batch.runs, ...running, hint } : null
  // Indo para outra ferramenta de imagem ("Outras ferramentas"), as imagens abertas vão junto.
  useOpenFilesSource('image', batch.getOriginalFiles)
  const { unsaved, markSaved } = useUnsavedResult(summary.hasResults)

  // Ao terminar, leva o foco ao resultado, onde estão os botões de download.
  useEffect(() => {
    if (batch.completedRuns > 0) resultHeading.current?.focus()
  }, [batch.completedRuns])

  // O botão focado some ao esvaziar a lista: o foco vai para "Selecionar imagens", não para o topo.
  useEffect(() => {
    if (items.length > 0 || !focusPickerWhenEmpty.current) return
    focusPickerWhenEmpty.current = false
    pickerButton.current?.focus()
  }, [items.length])

  function handleReset() {
    focusPickerWhenEmpty.current = true
    batch.reset()
  }

  function handleRemove(id: string) {
    if (items.length === 1) {
      focusPickerWhenEmpty.current = true
      batch.remove(id)
      return
    }
    batch.remove(id)
    filesHeading.current?.focus()
  }

  /** Leva até a comparação (no celular ela fica acima do painel) e escolhe "Como ficou", que recebe o foco. */
  function showResult() {
    const comparison = compareRef.current
    if (!comparison) return
    comparison.scrollIntoView({ block: 'start' })
    comparison.querySelector<HTMLElement>('[role="radio"]')?.click()
  }

  function handleDownload(id: string) {
    const file = batch.getResultFile(id)
    if (!file) return
    saveBlob(file, file.name)
    markSaved()
  }

  const actions = (size: 'md' | 'lg') => (
    <BatchActions
      summary={summary}
      operation={operation}
      labels={labels}
      icon={actionIcon}
      size={size}
      problem={problem}
      onStart={onStart}
      onCancel={batch.cancel}
      getFiles={batch.getResultFiles}
      bundle={() => batch.createZip(zipName)}
      onSaved={markSaved}
    />
  )

  return (
    <>
      <title>{`${title} · Moldak`}</title>
      <ToolStage category="image" empty={items.length === 0}>
        <TopAppBar title={title} backTo="/imagens" actions={<ToolMenuButton media="image" />} />
        {/* Prévia e painel de opções lado a lado a partir de 1024 px. */}
        <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:gap-x-6">
          {!supported ? (
            <div className="lg:col-span-2">
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar imagens. Use uma versão recente do Chrome, Edge,
                Firefox ou Safari.
              </Alert>
            </div>
          ) : items.length === 0 ? (
            // Vazio: só a área de abrir (a largura toda) e, embaixo, os atalhos da ferramenta.
            <div className="grid min-w-0 content-start gap-5 lg:col-span-2">
              <Dropzone
                category="image"
                buttonRef={pickerButton}
                accept={ACCEPTED_TYPES}
                onFiles={batch.addFiles}
                buttonLabel="Selecionar imagens"
                dragLabel="Arraste imagens para cá"
                hint={`${ACCEPTED_LABEL}, várias de uma vez.`}
              />
              {shortcuts}
            </div>
          ) : (
            <>
              {/* Sem moldura nem recuo: o palco é preto como a página, e o recuo só desalinhava as bordas com o cartão ao lado.
                  Até 1024 px, a caixa some (`contents`): a prévia presa (StickyStage) precisa da grade da página como pai. */}
              <div className="min-w-0 max-lg:contents">
                <BatchFiles
                  items={items}
                  busy={summary.isProcessing}
                  operation={operation}
                  onCancel={batch.cancel}
                  notice={batch.notice}
                  headingRef={filesHeading}
                  backdrop={backdrop}
                  renderPreview={renderPreview}
                  renderComparison={renderComparison}
                  progressVerb={labels.progress}
                  compareRef={compareRef}
                  onAdd={batch.addFiles}
                  onRemove={handleRemove}
                  onClear={handleReset}
                  onDownload={handleDownload}
                />
              </div>
              <section
                aria-labelledby={summary.hasResults ? undefined : optionsHeadingId}
                aria-label={summary.hasResults ? 'Baixar o resultado' : undefined}
                className="grid content-start gap-5 rounded-xl border border-border bg-surface-1 p-4 md:p-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start"
              >
                {summary.hasResults ? (
                  <>
                    <BatchResult items={items} labels={labels} headingRef={resultHeading} hideSizes={hideSizes} onRetry={onStart} />
                    {/* Só com a prévia acima do painel: lado a lado, o resultado já está à vista e o botão não faria nada. */}
                    {singleResult && (
                      <Button icon={Eye} onClick={showResult} className="lg:hidden">
                        Ver resultado
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <h2 id={optionsHeadingId} className="text-lg font-bold tracking-tight">
                      Opções
                    </h2>
                    {options}
                    {/* Falhou tudo: o motivo está em cada arquivo. (Com algum pronto, o aviso fica no cartão do resultado.) */}
                    {summary.failed > 0 && !busy && (
                      <OperationError onRetry={summary.canStart && problem === undefined ? onStart : undefined}>
                        {summary.failed === 1 ? 'A imagem não pôde ser processada. O motivo está junto do arquivo.' : `${summary.failed} imagens não puderam ser processadas. O motivo está junto de cada arquivo.`}
                      </OperationError>
                    )}
                  </>
                )}
                <div className="hidden gap-2 md:grid">{actions('md')}</div>
                {summary.hasResults && (
                  // Depois do download (no celular, ele fica sozinho na barra fixa), o que fazer em seguida.
                  <div className="grid gap-2">
                    <BatchFollowUps
                      done={summary.done}
                      getFiles={batch.getResultFiles}
                      reusable={canReuse('image', items.flatMap((item) => (item.status === 'done' && item.output ? [item.output.name] : [])))}
                      onReset={handleReset}
                    />
                    <Button variant="ghost" icon={SlidersHorizontal} onClick={batch.invalidateResults}>
                      Alterar opções
                    </Button>
                  </div>
                )}
              </section>
            </>
          )}

          {supported && items.length > 0 && <ActionBar className="md:hidden">{actions('lg')}</ActionBar>}
        </div>
      </ToolStage>

      <p role="status" className="sr-only">
        {batch.announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte as imagens para abrir" />
      {busy ? (
        <LeaveGuard
          active
          title="Cancelar o processamento?"
          description="As imagens ainda estão sendo processadas. Se sair agora, o processamento será cancelado."
          confirmLabel="Sair e cancelar"
          cancelLabel="Continuar aqui"
        />
      ) : (
        <LeaveGuard active={unsaved} letHandOffThrough {...LEAVE_UNSAVED} />
      )}
    </>
  )
}
