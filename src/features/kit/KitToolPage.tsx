import { ArrowDown, ArrowUp, Plus, RefreshCw, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Fragment, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react'
import { categoryInfo, toolById, type Category } from '../../app/tool-catalog'
import { ACTION_ON_TOP } from '../../components/layout/action-on-top'
import { ActionBar } from '../../components/layout/ActionBar'
import { ToolStage } from '../../components/layout/ToolStage'
import { TopAppBar } from '../../components/layout/TopAppBar'
import { DownloadActions } from '../../components/tool/DownloadActions'
import { Dropzone } from '../../components/tool/Dropzone'
import { FileListItem, type FileItemState } from '../../components/tool/FileListItem'
import { FilePickerButton } from '../../components/tool/FilePickerButton'
import { LeaveGuard } from '../../components/tool/LeaveGuard'
import { PageDropOverlay } from '../../components/tool/PageDropOverlay'
import { ResultHeading } from '../../components/tool/ResultHeading'
import { ResultSummary } from '../../components/tool/ResultSummary'
import { StickyStage } from '../../components/tool/StickyStage'
import { ToolMenuButton } from '../../components/tool/ToolMenuButton'
import { OperationError } from '../../components/tool/OperationError'
import { OperationStage } from '../../components/tool/OperationStage'
import { OperationSlot } from '../../components/tool/OperationPanel'
import { useOperationTime, useWakeLock } from '../../components/tool/processing'
import { usePageFileDrop } from '../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../components/tool/usePasteFiles'
import { LEAVE_UNSAVED, useUnsavedResult } from '../../components/tool/useUnsavedResult'
import { Alert } from '../../components/ui/Alert'
import { Button, IconButton } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { cx } from '../../components/ui/cx'
import { MetaChips } from '../../components/ui/MetaChips'
import { useMediaQuery } from '../../components/ui/useMediaQuery'
import { useOverflowsY } from '../../components/ui/useOverflowsY'
import { FILE_KINDS } from '../../core/file-kind'
import { formatBytes } from '../../core/format'
import { subjectOf } from '../../core/operation'
import { runUtil } from '../../workers/util-client'
import { canPreview } from './can-preview'
import { OptionFields } from './OptionFields'
import { ResultView } from './ResultView'
import { labelOf, type ConfirmRequest, type InputSpec, type KitFile, type Label, type ToolDefinition } from './types'
import { acceptFor, inputHint, maxFiles } from './useKitFiles'
import { useKitTool } from './useKitTool'
import { measuredOf, operationOf } from './useRun'

const ITEM_STATES: Record<KitFile['status'], FileItemState> = { opening: 'pending', ready: 'ready', rejected: 'error' }

/** O mesmo nome em todas as ferramentas: "Escolher outra imagem", "Escolher outros arquivos"; sem arquivo, "Recomeçar". */
function againLabel(noun: { one: string; many: string; female?: boolean }, several: boolean, opensFiles: boolean): string {
  if (!opensFiles) return 'Recomeçar'
  return several ? `Escolher ${noun.female ? 'outras' : 'outros'} ${noun.many}` : `Escolher ${noun.female ? 'outra' : 'outro'} ${noun.one}`
}

/** Os dados numa linha só ("JPG · 1600 × 1067 · 221 KB"), como nas outras ferramentas: em pílulas, no celular, viravam três linhas. */
function metaOf(item: KitFile<unknown>) {
  return [...(item.kind === 'unknown' ? [] : [FILE_KINDS[item.kind].label]), ...(item.meta ?? []).map((meta) => meta.value), formatBytes(item.file.size)].join(' · ')
}

/** Ler e processar arquivos acontece em Workers, com o canvas deles (Safari a partir do 16.4). */
const SUPPORTED = () => typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** A área de abrir: botão, dica de formatos e onde soltar. */
function InputZone({ category, input, buttonRef, onFiles }: { category: Category; input: InputSpec; buttonRef: Ref<HTMLButtonElement>; onFiles: (files: File[]) => void }) {
  const { noun, max = 1 } = input
  const several = max > 1
  return (
    <Dropzone
      category={category}
      buttonRef={buttonRef}
      accept={acceptFor(input)}
      onFiles={onFiles}
      multiple={several}
      buttonLabel={`Selecionar ${several ? noun.many : noun.one}`}
      dragLabel={several ? `Arraste ${noun.many} para cá` : `Arraste ${noun.female ? 'uma' : 'um'} ${noun.one} para cá`}
      hint={inputHint(input)}
    />
  )
}

/**
 * Tela padrão das ferramentas do kit: escolher (botão, arrastar, colar), conferir, ajustar as opções, processar
 * com progresso e cancelamento, ver o resultado, baixar e recomeçar. Cuida do foco, dos anúncios para leitor
 * de tela e da barra de ação no celular.
 */
export function KitToolPage<O extends object, I>({ tool }: { tool: ToolDefinition<O, I> }) {
  const entry = toolById(tool.id)
  const category = categoryInfo(entry.media)
  const kit = useKitTool(tool)
  const { files, phase, result } = kit
  const { input } = tool
  const optionsId = useId()
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const focusPicker = useRef(false)
  const [zipping, setZipping] = useState(false)
  const [confirming, setConfirming] = useState<{ request: ConfirmRequest; onConfirm: () => void; destructive?: boolean } | null>(null)
  /** O trabalho feito na tela (uma gravação) que já foi baixado. */
  const [savedWork, setSavedWork] = useState<unknown>(null)

  const busy = phase === 'processing'
  const done = phase === 'done' && result !== null
  const empty = input !== undefined && files.length === 0
  const max = input ? maxFiles(input, files) : 1
  const min = input?.min ?? 1
  // O botão que começa nunca sai da vista: na barra do alto, com o celular deitado, e no pé do cartão, na janela baixa do
  // computador. Só no áudio, onde o usuário escolheu isto (31/12/2026), como nos vídeos.
  const actionInView = entry.media === 'audio'
  const [panel, panelRolls] = useOverflowsY()
  const startOnTop = useMediaQuery(ACTION_ON_TOP) && actionInView && !empty && !done
  const pinned = actionInView && !done
  const [supported] = useState(tool.supported ?? SUPPORTED)
  const dragging = usePageFileDrop(kit.addFiles, supported && input !== undefined && !busy)
  usePasteFiles(kit.addFiles, supported && input !== undefined && !busy)
  useWakeLock(busy)
  const hint = useOperationTime({ progress: measuredOf(kit.progress), active: busy, stage: kit.stage })

  // Ao terminar, leva o foco ao resultado, onde estão os botões de baixar.
  useEffect(() => {
    if (kit.completedRuns === 0) return
    const heading = resultHeading.current
    // Quem começou pela barra do alto pode estar no começo da tela: o resultado sobe inteiro, com Baixar à vista.
    const onTop = actionInView && window.matchMedia(ACTION_ON_TOP).matches
    heading?.focus({ preventScroll: onTop })
    if (onTop) heading?.closest('section')?.scrollIntoView({ block: 'start' })
  }, [kit.completedRuns, actionInView])

  // O botão focado some ao limpar: o foco vai para o de escolher, não para o topo.
  useEffect(() => {
    if (!empty || !focusPicker.current) return
    focusPicker.current = false
    pickerButton.current?.focus()
  }, [empty])

  /** Pergunta antes, quando a ferramenta pede (ex.: baixar o modelo); senão, começa já. */
  async function requestStart() {
    const request = tool.confirm ? await tool.confirm(kit.options, kit.ready) : null
    if (request) setConfirming({ request, onConfirm: () => void kit.start() })
    else void kit.start()
  }

  function reset() {
    focusPicker.current = true
    kit.reset()
  }

  const work = tool.unsavedWork?.(kit.options) ?? null
  const unsavedWork = work && work.key !== savedWork ? work : null

  function handleReset() {
    if (unsavedWork) setConfirming({ request: unsavedWork.discard, onConfirm: reset, destructive: true })
    else reset()
  }

  const fields = typeof tool.fields === 'function' ? tool.fields({ options: kit.options, files: kit.ready }) : (tool.fields ?? [])
  const { Workspace } = tool
  const hideFileList = typeof tool.hideFileList === 'function' ? tool.hideFileList(kit.ready) : tool.hideFileList === true
  const noun = input?.noun ?? { one: 'arquivo', many: 'arquivos' }
  const asked = empty ? tool.asks?.(kit.options) : null
  const label = (text: Label<O, I>) => labelOf(text, kit.options, kit.ready)
  const caveat = tool.caveat ? label(tool.caveat) : ''
  const warning = done ? null : (tool.warning?.(kit.options, kit.ready) ?? null)
  const { ResultPreview } = tool
  const title = tool.title ? label(tool.title) : entry.title
  const icon = tool.icon?.(kit.options) ?? entry.icon
  const showWorkspace = Workspace !== undefined && (input === undefined || kit.ready.length >= min)
  const missing = input !== undefined && kit.ready.length < min ? (min > 1 ? `Escolha pelo menos ${min} ${noun.many}.` : null) : kit.problem

  const operation = operationOf(kit, label(tool.busyLabel), { subject: subjectOf(kit.ready.map((item) => item.file.name), noun), hint })
  const getFiles = () => result?.files.map((file) => new File([file.blob], file.name, { type: file.blob.type })) ?? []
  const { unsaved, markSaved, markChanged } = useUnsavedResult(done && result.files.length > 0 && !tool.disposableResult)

  function handleSaved() {
    markSaved()
    if (work) setSavedWork(work.key)
  }

  function handleReplace(index: number, blob: Blob) {
    kit.replaceFile(index, blob)
    markChanged()
  }

  const missingNote = missing && <p className="text-xs text-fg-subtle">{missing}</p>

  async function bundle() {
    setZipping(true)
    try {
      const blob = await runUtil('zip', { entries: (result?.files ?? []).map((file) => ({ path: file.name, data: file.blob })) })
      return { blob, name: result?.zipName ?? 'arquivos.zip' }
    } finally {
      setZipping(false)
    }
  }

  /** `inBar`: na barra do alto, só a largura do nome; o motivo de estar desligado continua no cartão. */
  const actions = (size: 'md' | 'lg', inBar = false) => {
    if (done) {
      // Só o download: no celular ele fica sozinho na barra fixa (Baixar e o ícone de compartilhar, numa linha);
      // recomeçar fica no cartão do resultado, em toda largura.
      if (result.files.length === 0) return null
      const many = result.files.length > 1
      return (
        <DownloadActions
          getFiles={getFiles}
          bundle={bundle}
          downloadLabel={many ? `Baixar ${result.files.length} arquivos em ZIP` : tool.downloadLabel ? label(tool.downloadLabel) : 'Baixar'}
          size={size}
          stacked={size === 'md'}
          inline={size === 'lg'}
          onSaved={handleSaved}
        />
      )
    }
    return (
      <OperationSlot onStage operation={operation} onCancel={kit.cancel} size={size}>
        {(starting) => (
          <div className="grid gap-2">
            <Button loading={starting} variant={(typeof tool.secondaryAction === 'function' ? tool.secondaryAction(kit.options) : tool.secondaryAction) ? 'secondary' : 'primary'} size={size} block={!inBar} icon={tool.actionIcon ?? icon} disabled={!starting && !kit.canStart} onClick={() => void requestStart()}>
              {label(tool.action)}
            </Button>
            {!inBar && missingNote}
          </div>
        )}
      </OperationSlot>
    )
  }

  // O progresso fica no lugar da área de trabalho; sem ela (áudio, reparar), acima da lista de arquivos.
  const stage = (area?: ReactNode) => (
    <OperationStage operation={operation} onCancel={kit.cancel} look={entry.media === 'image' ? 'picture' : undefined}>
      {area}
    </OperationStage>
  )
  const workspace =
    showWorkspace && Workspace ? (
      // Continua montada com o resultado na tela: voltar às opções não perde o que foi feito.
      (typeof tool.stickyWorkspace === 'function' ? tool.stickyWorkspace(kit.options, kit.ready) : tool.stickyWorkspace) ? (
        <StickyStage key="trabalho" className={done ? 'hidden' : undefined}>
          {stage(<Workspace files={kit.ready} options={kit.options} onChange={kit.updateOptions} busy={busy} unsaved={unsavedWork !== null} />)}
        </StickyStage>
      ) : (
        <div key="trabalho" className={cx('min-w-0', done && 'hidden')}>
          {stage(<Workspace files={kit.ready} options={kit.options} onChange={kit.updateOptions} busy={busy} unsaved={unsavedWork !== null} />)}
        </div>
      )
    ) : (
      <Fragment key="trabalho">{stage()}</Fragment>
    )

  const fileList = files.length > 0 && !(hideFileList && kit.ready.length === files.length) && (
    <ul key="arquivos" aria-label="Arquivos escolhidos" className="grid gap-px overflow-hidden rounded-lg border border-border bg-border">
      {files.map((item, index) => {
        const problem = item.status === 'ready' ? (tool.fileProblem?.(item, kit.options) ?? null) : null
        return (
          <FileListItem
            key={item.id}
            name={item.file.name}
            meta={metaOf(item)}
            thumbnailUrl={item.thumbnailUrl}
            showThumbnail={item.thumbnailUrl !== undefined}
            state={problem ? 'error' : ITEM_STATES[item.status]}
            statusLabel={item.status === 'opening' ? 'Abrindo…' : undefined}
            message={problem ?? item.message}
            actions={
              // Mais de um na lista (mesmo onde agora cabe um só): cada um pode sair.
              (max > 1 || files.length > 1 || item.status === 'rejected') && (
                <>
                  {input?.ordered && files.length > 1 && (
                    <>
                      <IconButton icon={ArrowUp} label={`Subir ${item.file.name}`} tooltipAlign="end" disabled={busy || index === 0} onClick={() => kit.moveFile(item.id, -1)} />
                      <IconButton icon={ArrowDown} label={`Descer ${item.file.name}`} tooltipAlign="end" disabled={busy || index === files.length - 1} onClick={() => kit.moveFile(item.id, 1)} />
                    </>
                  )}
                  <IconButton icon={Trash2} label={`Remover ${item.file.name}`} tooltipAlign="end" disabled={busy} onClick={() => kit.removeFile(item.id)} />
                </>
              )
            }
          />
        )
      })}
    </ul>
  )

  // A prévia do arquivo não diz o tamanho dele (o cartão sem prévia e a lista de vários, sim).
  const [onlyFile] = result?.files.length === 1 ? result.files : []
  const sizeItem = onlyFile && canPreview(onlyFile) && result?.beforeBytes === undefined ? [{ label: 'Tamanho', value: formatBytes(onlyFile.blob.size) }] : []
  const details = [...(result?.details ?? []), ...sizeItem]
  const beforeBytes = result?.beforeBytes
  const afterBytes = result?.files.reduce((sum, file) => sum + file.blob.size, 0) ?? 0

  return (
    <>
      <title>{`${title} · Moldak`}</title>
      <ToolStage category={entry.media} empty={empty}>
        <TopAppBar title={title} icon={icon} backTo={category.to} note={caveat} actions={
            <>
              <ToolMenuButton media={entry.media} />
              {supported && startOnTop && <div className="mr-3 ml-1">{actions('md', true)}</div>}
            </>
          }
        />
        {/* Arquivo e painel de opções lado a lado a partir de 1024 px. */}
        <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:gap-x-6">
          {input && !supported ? (
            <div className="lg:col-span-2">
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar arquivos. Use uma versão recente do Chrome, Edge, Firefox ou Safari.
              </Alert>
            </div>
          ) : empty && input ? (
            <div className="grid min-w-0 content-start gap-5 lg:col-span-2">
              <InputZone category={entry.media} input={asked ? { ...asked, max: asked.max ?? 1 } : { ...input, max }} buttonRef={pickerButton} onFiles={kit.addFiles} />
            </div>
          ) : (
            <>
              {/* Sem moldura nem recuo: o palco é preto como a página, e o recuo só desalinhava as bordas com o cartão ao lado.
                  Até 1024 px, as duas caixas somem (`contents`): a prévia presa (`StickyStage`) precisa da grade da página
                  inteira como pai, para continuar presa enquanto as opções passam embaixo dela. */}
              <div className="min-w-0 max-lg:contents">
                <div className="grid min-w-0 gap-4 max-lg:contents">
                  {/* Botões pequenos: o título da área manda na linha, e trocar ou limpar ficam à mão sem disputar com ele
                      (no toque, continuam com 44 px). */}
                  <div className={cx('flex flex-wrap items-center justify-between gap-x-3 gap-y-2', input && 'min-h-11')}>
                    <h2 className="text-lg font-bold tracking-tight first-letter:uppercase">
                      {done ? 'Resultado' : input ? (max > 1 ? noun.many : noun.one) : (tool.stageTitle ?? 'Prévia')}
                    </h2>
                    {input && (
                      <div className="flex flex-wrap gap-1">
                        {(max === 1 || files.length < max) && (
                          <FilePickerButton size="sm" accept={acceptFor(input)} icon={max > 1 ? Plus : RefreshCw} multiple={max > 1} onFiles={kit.addFiles} disabled={busy}>
                            {max > 1 ? 'Adicionar' : `Trocar ${noun.one}`}
                          </FilePickerButton>
                        )}
                        <Button variant="ghost" size="sm" onClick={handleReset} disabled={busy}>
                          Limpar
                        </Button>
                      </div>
                    )}
                  </div>

                  {kit.notice && (
                    <Alert variant="warning" title="Confira os arquivos" live={false}>
                      {kit.notice}
                    </Alert>
                  )}

                  {warning && (
                    <Alert variant="warning" title={warning.title}>
                      {warning.text}
                    </Alert>
                  )}

                  {done && (ResultPreview ? <ResultPreview result={result} files={kit.ready} options={kit.options} onReplace={handleReplace} /> : <ResultView result={result} />)}
                  {/* Com chave, trocar a ordem não desmonta a área de trabalho (as miniaturas seriam desenhadas de novo). */}
                  {tool.fileListFirst ? [fileList, workspace] : [workspace, fileList]}
                </div>
              </div>

              <section
                ref={actionInView ? panel : undefined}
                aria-labelledby={done ? undefined : optionsId}
                aria-label={done ? 'Baixar o resultado' : undefined}
                // Sem opções, sem cartão: o botão fica sozinho (um cartão vazio dizendo "Pronto para começar" contradizia o
                // arquivo recusado, com o botão desligado). O título continua para quem navega por títulos.
                className={cx(
                  'grid content-start gap-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:max-h-[calc(100dvh-var(--header-h)-2rem)] lg:self-start lg:overflow-y-auto',
                  (done || fields.length > 0) && 'rounded-xl border border-border bg-surface-1 p-4 md:p-5',
                )}
              >
                {done ? (
                  <div className="grid animate-enter gap-4">
                    <ResultHeading headingRef={resultHeading} title={label(tool.doneLabel)} fileName={result.files.length === 1 ? result.files[0]?.name : undefined} />
                    {beforeBytes !== undefined && beforeBytes > 0 && <ResultSummary beforeBytes={beforeBytes} afterBytes={afterBytes} />}
                    {details.length > 0 && <MetaChips items={details} />}
                    {result.notes && result.notes.length > 0 && (
                      <Alert variant="warning" title="Confira o resultado" live={false}>
                        <ul className="grid gap-1.5">
                          {result.notes.map((note) => (
                            <li key={note}>{note}</li>
                          ))}
                        </ul>
                      </Alert>
                    )}
                  </div>
                ) : (
                  <>
                    <h2 id={optionsId} className={fields.length > 0 ? 'text-lg font-bold tracking-tight' : 'sr-only'}>
                      {fields.length > 0 ? 'Opções' : 'Começar'}
                    </h2>
                    {fields.length > 0 && <OptionFields fields={fields} options={kit.options} onChange={kit.updateOptions} disabled={busy} />}
                    {caveat && <p className="text-xs text-fg-subtle">{caveat}</p>}
                    {phase === 'failed' && (
                      <OperationError onRetry={kit.canStart ? () => void requestStart() : undefined}>{kit.error}</OperationError>
                    )}
                  </>
                )}
                <div
                  data-pinned={(pinned && panelRolls) || undefined}
                  className={cx(
                    'hidden gap-2 md:not-empty:grid',
                    // O `-bottom-5` desconta o espaço interno do cartão, de onde o navegador mede o `sticky`.
                    pinned && 'lg:sticky lg:-bottom-5 lg:z-10 lg:-mx-5 lg:-mt-3 lg:-mb-5 lg:border-t lg:border-transparent lg:bg-surface-1 lg:px-5 lg:pt-[11px] lg:pb-5 lg:data-pinned:border-border',
                  )}
                >
                  {startOnTop ? missingNote : actions('md')}
                </div>
                {done && (
                  <div className="grid gap-2">
                    <Button variant="ghost" block icon={RotateCcw} disabled={zipping} onClick={handleReset}>
                      {tool.againLabel ? label(tool.againLabel) : againLabel(noun, max > 1, input !== undefined)}
                    </Button>
                    <Button variant="ghost" icon={SlidersHorizontal} onClick={kit.dropResult}>
                      Alterar opções
                    </Button>
                  </div>
                )}
              </section>
            </>
          )}

          {!empty && !(done && result.files.length === 0) && <ActionBar className="md:hidden">{actions('lg')}</ActionBar>}
        </div>
      </ToolStage>

      <p role="status" className="sr-only">
        {kit.announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte para abrir" />
      <ConfirmDialog
        open={confirming !== null}
        title={confirming?.request.title ?? ''}
        description={confirming?.request.description}
        confirmLabel={confirming?.request.confirmLabel ?? ''}
        cancelLabel={confirming?.request.cancelLabel}
        destructive={confirming?.destructive}
        onConfirm={() => {
          setConfirming(null)
          confirming?.onConfirm()
        }}
        onCancel={() => setConfirming(null)}
      />
      {busy ? (
        <LeaveGuard active bySearch title="Cancelar o processamento?" description="O processamento ainda não terminou. Se sair agora, ele será cancelado." confirmLabel="Sair e cancelar" cancelLabel="Continuar aqui" />
      ) : unsavedWork && !done ? (
        <LeaveGuard active bySearch {...unsavedWork.leave} />
      ) : (
        <LeaveGuard active={unsaved} bySearch letHandOffThrough {...LEAVE_UNSAVED} />
      )}
    </>
  )
}
