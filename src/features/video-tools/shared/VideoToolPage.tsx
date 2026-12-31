import { Download, Eye, Headphones, RefreshCw, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { ActionBar } from '../../../components/layout/ActionBar'
import { ToolStage } from '../../../components/layout/ToolStage'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { CompareView } from '../../../components/tool/CompareView'
import { ResultAudio, ResultVideo } from '../../../components/tool/ResultMedia'
import { saveBlob } from '../../../components/tool/download'
import { Dropzone } from '../../../components/tool/Dropzone'
import { FileListItem, type FileItemState, type MessageTone } from '../../../components/tool/FileListItem'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { ResultHeading } from '../../../components/tool/ResultHeading'
import { ResultSummary } from '../../../components/tool/ResultSummary'
import { LeaveGuard } from '../../../components/tool/LeaveGuard'
import { PageDropOverlay } from '../../../components/tool/PageDropOverlay'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { OperationStage } from '../../../components/tool/OperationStage'
import { OperationError } from '../../../components/tool/OperationError'
import { useOperationTime, useWakeLock } from '../../../components/tool/processing'
import { usePageFileDrop } from '../../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../../components/tool/usePasteFiles'
import { LEAVE_UNSAVED, useUnsavedResult } from '../../../components/tool/useUnsavedResult'
import { Alert } from '../../../components/ui/Alert'
import { Button, IconButton } from '../../../components/ui/Button'
import { BusyNote } from '../../../components/ui/BusyNote'
import { cx } from '../../../components/ui/cx'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { useOverflowsY } from '../../../components/ui/useOverflowsY'
import { formatBytes } from '../../../core/format'
import { incompleteNotice } from '../../../core/video/messages'
import type { Operation } from '../../../core/operation'
import { supportsVideoWorker } from '../../../workers/video-client'
import { useOpenFilesSource } from '../../shared/file-handoff'
import { VideoActions, VideoFollowUps } from './VideoActions'
import { outputTexts, purposeOf, type VideoTool, type VideoToolLabels, type VideoToolState } from './useVideoTool'
import { videoMetaItems } from './video-meta'
import { VideoWorkspaceContext } from './video-workspace'

/** Celular deitado largo demais para a barra de baixo (768 px) e estreito demais para o painel ao lado (1024 px). */
const ACTION_ON_TOP = '(max-height: 29.99rem) and (min-width: 48rem) and (max-width: 63.99rem)'

interface ItemView {
  state: FileItemState
  statusLabel?: string
  message?: string
  messageTone?: MessageTone
}

function describeItem({ phase, message, result }: VideoToolState): ItemView {
  switch (phase) {
    case 'opening':
      return { state: 'pending', statusLabel: 'Abrindo…' }
    case 'rejected':
      return { state: 'error', message }
    case 'done':
      // Observação sobre o resultado (ex.: original mantido) no tom informativo, sem cor de erro.
      return { state: 'done', statusLabel: result ? formatBytes(result.size) : undefined, message: result?.note, messageTone: 'info' }
    default:
      // Processando ou com falha: o progresso e o motivo aparecem junto do botão, não aqui (o arquivo está bom).
      return { state: 'ready' }
  }
}

interface VideoToolPageProps {
  title: string
  labels: VideoToolLabels
  actionIcon: LucideIcon
  tool: VideoTool
  /**
   * Tela própria, na janela inteira, no lugar da barra do alto, da prévia e das opções, a partir do vídeo escolhido
   * (Criar GIF; lê o que é da página por `useVideoWorkspace`). A área de abrir, o soltar e colar, os anúncios e as
   * perguntas ao sair continuam os da página.
   */
  workspace?: ReactNode
  /** Prévia da ferramenta (player ou área de recorte), mostrada com o vídeo aberto. */
  preview?: ReactNode
  /** Opções da ferramenta, mostradas com o vídeo aberto. */
  options?: ReactNode
  /** Detalhes do resultado, abaixo do antes e depois (ex.: duração do trecho). */
  resultDetails?: ReactNode
  /** A ferramenta consegue processar este vídeo neste navegador e com estas opções disponíveis. */
  canStart: boolean
  onStart: () => void
  /** Atalhos da própria ferramenta, embaixo da área de abrir (ex.: destinos do Comprimir). */
  shortcuts?: ReactNode
}

/**
 * Esqueleto das ferramentas de vídeo, um vídeo por vez: seleção → prévia → opções → processamento → resultado.
 * Cuida de foco, anúncios para leitor de tela, arrastar e soltar na página e da barra de ação no celular.
 */
export function VideoToolPage({
  title,
  labels,
  actionIcon,
  tool,
  workspace,
  preview,
  options,
  resultDetails,
  canStart,
  onStart,
  shortcuts,
}: VideoToolPageProps) {
  const { state } = tool
  const optionsHeadingId = useId()
  const fileHeadingId = useId()
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const compareRef = useRef<HTMLDivElement>(null)
  const [panel, panelRolls] = useOverflowsY()
  const focusPickerWhenEmpty = useRef(false)
  const supported = supportsVideoWorker()
  const texts = outputTexts(labels)
  const incomplete = state.info ? incompleteNotice(state.info) : null
  const ResultMedia = labels.output === 'audio' ? ResultAudio : ResultVideo
  const busy = state.phase === 'processing'
  const done = state.phase === 'done'
  // Ali, o botão que começa fica na barra do alto; o resultado e Baixar continuam no painel.
  const startOnTop = useMediaQuery(ACTION_ON_TOP) && state.phase !== 'empty' && !done
  const { unsaved, markSaved } = useUnsavedResult(state.phase === 'done' && state.result !== null)
  const opened = state.phase === 'ready' || state.phase === 'processing' || state.phase === 'done' || state.phase === 'failed'

  const dragging = usePageFileDrop(tool.selectFiles, supported && !busy)
  usePasteFiles(tool.selectFiles, supported && state.phase === 'empty')
  // Processando: a tela fica acesa, o tempo que falta aparece e sair pede confirmação.
  useWakeLock(busy)
  const progress = state.progress > 0 ? state.progress : undefined
  const hint = useOperationTime({ progress, active: busy })
  const operation: Operation | null = busy ? { id: state.runId, title: `${labels.progress} ${texts.object}`, subject: state.file?.name, value: progress, hint } : null
  // Indo para outra ferramenta de vídeo ("Outras ferramentas"), o vídeo aberto vai junto.
  useOpenFilesSource('video', () => {
    const source = tool.getSourceFile()
    return source ? [source] : []
  })

  // Ao terminar, leva o foco ao resultado, onde estão os botões de download.
  useEffect(() => {
    if (tool.completedRuns === 0) return
    const heading = resultHeading.current
    // Com o botão na barra do alto, quem começou pode estar no começo da tela: o resultado sobe inteiro, com Baixar à vista.
    const onTop = window.matchMedia(ACTION_ON_TOP).matches
    heading?.focus({ preventScroll: onTop })
    if (onTop) heading?.closest('section')?.scrollIntoView({ block: 'start' })
  }, [tool.completedRuns])

  // O botão focado some ao limpar: o foco vai para "Selecionar vídeo", não para o topo.
  useEffect(() => {
    if (state.phase !== 'empty' || !focusPickerWhenEmpty.current) return
    focusPickerWhenEmpty.current = false
    pickerButton.current?.focus()
  }, [state.phase])

  function handleReset() {
    focusPickerWhenEmpty.current = true
    tool.reset()
  }

  /** Leva até a comparação (no celular ela fica acima do painel) e escolhe "Como ficou", que recebe o foco. */
  function showResult() {
    const comparison = compareRef.current
    if (!comparison) return
    comparison.scrollIntoView({ block: 'start' })
    comparison.querySelector<HTMLElement>('[role="radio"]')?.click()
  }

  function handleDownload() {
    const file = tool.getResultFile()
    if (!file) return
    saveBlob(file, file.name)
    markSaved()
  }

  const actions = (size: 'md' | 'lg', inBar = false) => (
    <VideoActions
      state={state}
      labels={labels}
      icon={actionIcon}
      size={size}
      inBar={inBar}
      canStart={canStart}
      onStart={onStart}
      onCancel={tool.cancel}
      getFile={tool.getResultFile}
      operation={operation}
      onSaved={markSaved}
    />
  )

  return (
    <>
      <title>{`${title} · Moldak`}</title>
      {workspace && supported && state.phase !== 'empty' ? (
        <VideoWorkspaceContext value={{ operation, resultHeading, onSaved: markSaved, onReset: handleReset }}>{workspace}</VideoWorkspaceContext>
      ) : (
      <ToolStage category="video" empty={state.phase === 'empty'}>
        <TopAppBar title={title} backTo="/videos" actions={
            <>
              <ToolMenuButton media="video" />
              {supported && startOnTop && <div className="mr-3 ml-1">{actions('md', true)}</div>}
            </>
          }
        />
        {/* Prévia e painel de opções lado a lado a partir de 1024 px. */}
        <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:gap-x-6">
          {!supported ? (
            <div className="lg:col-span-2">
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar vídeos. Use uma versão recente do Chrome, Edge,
                Firefox ou Safari.
              </Alert>
            </div>
          ) : state.phase === 'empty' ? (
            // Vazio: só a área de abrir (a largura toda) e, embaixo, os atalhos da ferramenta.
            <div className="grid min-w-0 content-start gap-5 lg:col-span-2">
              <Dropzone
                category="video"
                buttonRef={pickerButton}
                accept={tool.input.accept}
                onFiles={tool.selectFiles}
                multiple={false}
                buttonLabel="Selecionar vídeo"
                dragLabel="Arraste um vídeo para cá"
                hint={`${tool.input.labels}.`}
              />
              {shortcuts}
            </div>
          ) : (
            <>
              {/* Sem moldura nem recuo: o palco é preto como a página, e o recuo só desalinhava as bordas com o cartão ao lado. */}
              <div className="min-w-0">
                <section aria-labelledby={fileHeadingId} className="grid min-w-0 gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id={fileHeadingId} className="text-lg font-bold tracking-tight">
                      {state.phase === 'done' ? 'Resultado' : 'Vídeo'}
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <FilePickerButton accept={tool.input.accept} icon={RefreshCw} multiple={false} onFiles={tool.selectFiles} disabled={busy}>
                        Trocar vídeo
                      </FilePickerButton>
                      <Button variant="ghost" onClick={handleReset} disabled={busy}>
                        Limpar
                      </Button>
                    </div>
                  </div>

                  {state.notice && (
                    <Alert variant="warning" title="Um vídeo por vez" live={false}>
                      {state.notice}
                    </Alert>
                  )}
                  {incomplete && (
                    <Alert variant="warning" title="Vídeo incompleto" live={false}>
                      {incomplete}
                    </Alert>
                  )}

                  {opened &&
                    (state.phase === 'done' && state.result ? (
                      <CompareView
                        resultKey={state.result.url}
                        containerRef={compareRef}
                        result={<ResultMedia key={state.result.url} src={state.result.url} name={state.result.name} />}
                        original={preview}
                      />
                    ) : (
                      <OperationStage operation={operation} onCancel={tool.cancel} look="picture">
                        {preview}
                      </OperationStage>
                    ))}

                  {state.file && (
                    <ul className="grid gap-px overflow-hidden rounded-lg border border-border bg-border">
                      <FileListItem
                        name={state.file.name}
                        meta={videoMetaItems(state.file.size, state.info)
                          .map((item) => item.value)
                          .join(' · ')}
                        showThumbnail={false}
                        {...describeItem(state)}
                        actions={
                          state.phase === 'done' &&
                          state.result && <IconButton icon={Download} label={`Baixar ${state.result.name}`} onClick={handleDownload} />
                        }
                      />
                    </ul>
                  )}
                </section>
              </div>
              <section
                ref={panel}
                aria-labelledby={state.phase === 'done' ? undefined : optionsHeadingId}
                aria-label={state.phase === 'done' ? 'Baixar o resultado' : undefined}
                className={cx(
                  'grid content-start gap-5 rounded-xl border border-border bg-surface-1 p-4 md:p-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start',
                  // Em uma janela baixa, as opções rolam dentro do cartão, e o botão continua à vista no pé dele.
                  !done && 'lg:max-h-[calc(100dvh-var(--header-h)-2rem)] lg:scroll-pb-20 lg:overflow-y-auto lg:[scrollbar-width:thin]',
                )}
              >
                {state.phase === 'done' && state.file && state.result ? (
                  <div className="grid gap-4">
                    <ResultHeading headingRef={resultHeading} title={`${texts.noun} ${labels.done}`} fileName={state.result.name} />
                    {/* Som e GIF não se comparam ao vídeo de onde saíram: a ferramenta mostra o tamanho nos detalhes. */}
                    {(labels.output ?? 'video') === 'video' && <ResultSummary beforeBytes={state.file.size} afterBytes={state.result.size} />}
                    {resultDetails}
                    {/* Só com a prévia acima do painel: lado a lado, o resultado já está à vista e o botão não faria nada. */}
                    <Button icon={labels.output === 'audio' ? Headphones : Eye} onClick={showResult} className="lg:hidden">
                      {texts.view}
                    </Button>
                  </div>
                ) : (
                  <>
                    <h2 id={optionsHeadingId} className="text-lg font-bold tracking-tight">
                      Opções
                    </h2>
                    {opened ? options : state.phase === 'opening' ? <BusyNote>Abrindo o vídeo…</BusyNote> : <p className="text-sm text-fg-muted">{`Escolha outro vídeo para ${purposeOf(labels)}.`}</p>}
                    {state.phase === 'failed' && <OperationError onRetry={canStart ? onStart : undefined}>{state.message}</OperationError>}
                  </>
                )}
                {!startOnTop && (
                  <div
                    data-pinned={(!done && panelRolls) || undefined}
                    className={cx(
                      'hidden gap-2 md:grid',
                      // O `-bottom-5` desconta o espaço interno do cartão, de onde o navegador mede o `sticky`.
                      !done && 'lg:sticky lg:-bottom-5 lg:z-10 lg:-mx-5 lg:-mt-3 lg:-mb-5 lg:border-t lg:border-transparent lg:bg-surface-1 lg:px-5 lg:pt-[11px] lg:pb-5 lg:data-pinned:border-border',
                    )}
                  >
                    {actions('md')}
                  </div>
                )}
                {state.phase === 'done' && (
                  // Depois do download (no celular, ele fica sozinho na barra fixa), o que fazer em seguida.
                  <div className="grid gap-2">
                    <VideoFollowUps labels={labels} getFile={tool.getResultFile} onReset={handleReset} />
                    <Button variant="ghost" icon={SlidersHorizontal} onClick={tool.invalidateResult}>
                      Alterar opções
                    </Button>
                  </div>
                )}
              </section>
            </>
          )}

          {supported && state.phase !== 'empty' && <ActionBar className="md:hidden">{actions('lg')}</ActionBar>}
        </div>
      </ToolStage>
      )}

      <p role="status" className="sr-only">
        {tool.announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte o vídeo para abrir" />
      {busy ? (
        <LeaveGuard
          active
          title="Cancelar o processamento?"
          description="O vídeo ainda está sendo processado. Se sair agora, o processamento será cancelado."
          confirmLabel="Sair e cancelar"
          cancelLabel="Continuar aqui"
        />
      ) : (
        <LeaveGuard active={unsaved} letHandOffThrough {...LEAVE_UNSAVED} />
      )}
    </>
  )
}
