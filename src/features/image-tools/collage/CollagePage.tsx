import { CircleCheck, ImagePlus, LayoutDashboard, LayoutGrid, Pencil, Plus, Shapes, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { ActionBar } from '../../../components/layout/ActionBar'
import { ToolStage } from '../../../components/layout/ToolStage'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { DownloadActions } from '../../../components/tool/DownloadActions'
import { Dropzone } from '../../../components/tool/Dropzone'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { LeaveGuard } from '../../../components/tool/LeaveGuard'
import { PageDropOverlay } from '../../../components/tool/PageDropOverlay'
import { ResultImage } from '../../../components/tool/ResultMedia'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { useWakeLock } from '../../../components/tool/processing'
import { usePageFileDrop } from '../../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../../components/tool/usePasteFiles'
import { Alert } from '../../../components/ui/Alert'
import { BusyNote } from '../../../components/ui/BusyNote'
import { Button } from '../../../components/ui/Button'
import { Icon } from '../../../components/ui/Icon'
import { MetaChips } from '../../../components/ui/MetaChips'
import { OperationSlot } from '../../../components/tool/OperationPanel'
import { OperationStage } from '../../../components/tool/OperationStage'
import { useOperationTime } from '../../../components/tool/processing'
import { COLLAGE_LIMITS } from '../../../core/image/collage'
import { formatBytes } from '../../../core/format'
import type { Operation } from '../../../core/operation'
import { supportsImageWorker } from '../../../workers/image-client'
import { ReuseResultButton } from '../../open/ReuseResultButton'
import { useOpenFilesSource } from '../../shared/file-handoff'
import { ACCEPTED_LABEL, ACCEPTED_TYPES } from '../shared/constants'
import { CollageCanvas } from './CollageCanvas'
import { CollageOptions } from './CollageOptions'
import { useCollage, type Collage } from './useCollage'

const TITLE = 'Criar colagem'

const MODES: readonly { icon: LucideIcon; title: string; text: string }[] = [
  { icon: LayoutGrid, title: 'Grade', text: 'Modelos prontos de 2 a 15 fotos, com borda, cantos e cor personalizáveis.' },
  { icon: Shapes, title: 'Livre', text: 'Fotos livres sobre um fundo: mova, gire e redimensione cada uma.' },
]

/** Ação principal de cada fase. Na barra do celular (`lg`), o resultado fica só com Baixar e o ícone de compartilhar. */
function CollageActions({ collage, operation, size }: { collage: Collage; operation: Operation | null; size: 'md' | 'lg' }) {
  if (collage.phase === 'done') {
    return <DownloadActions getFiles={collage.getResultFiles} downloadLabel="Baixar colagem" size={size} stacked={size === 'md'} inline={size === 'lg'} />
  }
  const missing = collage.photos.length < COLLAGE_LIMITS.minPhotos && !collage.preparing
  return (
    <OperationSlot onStage operation={operation} onCancel={collage.cancel} size={size}>
      {(starting) => (
        <div className="grid gap-2">
          <Button variant="primary" size={size} block icon={LayoutDashboard} loading={starting} disabled={!starting && !collage.canCreate} onClick={() => void collage.create()}>
            {collage.preparing ? 'Preparando…' : TITLE}
          </Button>
          {missing && <p className="text-center text-xs text-fg-muted">Abra pelo menos 2 fotos para montar a colagem.</p>}
        </div>
      )}
    </OperationSlot>
  )
}

/** O que fazer depois de baixar, no cartão do resultado (em toda largura). */
function CollageFollowUps({ collage, onReset }: { collage: Collage; onReset: () => void }) {
  return (
    <div className="grid gap-2">
      <ReuseResultButton kind="image" getFiles={collage.getResultFiles} size="md" />
      <Button variant="ghost" block icon={Pencil} onClick={collage.edit}>
        Editar colagem
      </Button>
      <Button variant="ghost" block icon={ImagePlus} onClick={onReset}>
        Nova colagem
      </Button>
    </div>
  )
}

/**
 * Quando ainda não há o que mostrar no quadro: preparando, ou nenhuma foto pôde ser aberta. Nesse caso o motivo de
 * cada uma aparece aqui mesmo, como nas outras ferramentas (antes, só na aba Fotos).
 */
function EmptyStage({ preparing, rejected }: { preparing: boolean; rejected: readonly { id: string; name: string; message?: string }[] }) {
  if (!preparing && rejected.length > 0) {
    return (
      <Alert variant="error" title={rejected.length > 1 ? 'Nenhuma foto pôde ser aberta' : 'A foto não pôde ser aberta'}>
        <ul className="grid gap-1">
          {rejected.map((item) => (
            <li key={item.id} className="break-words">{`${item.name}: ${item.message ?? 'arquivo recusado.'}`}</li>
          ))}
        </ul>
      </Alert>
    )
  }
  return (
    <div className="grid min-h-64 place-items-center rounded-lg text-center">
      <BusyNote>Preparando as fotos…</BusyNote>
    </div>
  )
}

/**
 * Criar colagem: de 2 a 15 fotos numa imagem só, em grade (modelos prontos) ou livre (fotos soltas).
 * A prévia é a própria colagem, com as mesmas contas do arquivo; o arquivo sai do Worker de imagens.
 */
export function CollagePage() {
  const collage = useCollage()
  const { batch, phase, result, photos } = collage
  const supported = supportsImageWorker()
  const optionsHeadingId = useId()
  const [canvasNote, setCanvasNote] = useState('')
  const pickerButton = useRef<HTMLButtonElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const focusPickerWhenEmpty = useRef(false)
  const busy = phase === 'rendering'
  const items = batch.items
  // Uma imagem só, gravada de uma vez: não há porcentagem.
  const hint = useOperationTime({ progress: undefined, active: busy })
  const operation = busy ? { id: collage.runId, title: 'Montando a colagem', subject: `${photos.length} fotos`, hint } : null

  const dragging = usePageFileDrop(collage.addFiles, supported && !busy)
  usePasteFiles(collage.addFiles, supported && items.length === 0)
  useWakeLock(busy)
  // Indo para outra ferramenta de imagem, as fotos abertas vão junto.
  useOpenFilesSource('image', batch.getOriginalFiles)

  // Pronta: o foco vai para o resultado, onde estão os botões de baixar.
  useEffect(() => {
    if (collage.completedRuns > 0) resultHeading.current?.focus()
  }, [collage.completedRuns])

  // A lista esvaziou: o foco vai para "Selecionar fotos", não para o topo da página.
  useEffect(() => {
    if (items.length > 0 || !focusPickerWhenEmpty.current) return
    focusPickerWhenEmpty.current = false
    pickerButton.current?.focus()
  }, [items.length])

  function handleRemove(id: string) {
    if (items.length === 1) focusPickerWhenEmpty.current = true
    batch.remove(id)
  }

  function handleReset() {
    focusPickerWhenEmpty.current = true
    collage.reset()
  }

  const actions = (size: 'md' | 'lg') => <CollageActions collage={collage} operation={operation} size={size} />

  return (
    <>
      <title>{`${TITLE} · Moldak`}</title>
      <ToolStage category="image" empty={items.length === 0}>
        <TopAppBar title={TITLE} backTo="/imagens" actions={<ToolMenuButton media="image" />} />
        <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-4 pb-6 lg:grid-cols-[minmax(0,1fr)_var(--panel-w)] lg:gap-x-6">
          {!supported ? (
            <div className="lg:col-span-2">
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar imagens. Use uma versão recente do Chrome, Edge,
                Firefox ou Safari.
              </Alert>
            </div>
          ) : items.length === 0 ? (
            <div className="grid min-w-0 content-start gap-5 lg:col-span-2">
              <Dropzone
                category="image"
                buttonRef={pickerButton}
                accept={ACCEPTED_TYPES}
                onFiles={collage.addFiles}
                multiple
                buttonLabel="Selecionar fotos"
                dragLabel="Arraste as fotos para cá"
                hint={`${ACCEPTED_LABEL}, de ${COLLAGE_LIMITS.minPhotos} a ${COLLAGE_LIMITS.maxPhotos} fotos.`}
              />
              <ul className="grid gap-3 sm:grid-cols-2" aria-label="Dois jeitos de montar">
                {MODES.map((mode) => (
                  <li key={mode.title} className="flex gap-3.5 rounded-lg border border-border bg-surface-1 p-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-md bg-surface-3 text-fg">
                      <Icon icon={mode.icon} />
                    </span>
                    <div className="grid gap-0.5">
                      <p className="text-label text-fg">{mode.title}</p>
                      <p className="text-secondary text-fg-muted">{mode.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              <section
                aria-label={phase === 'done' ? 'Resultado' : 'Colagem'}
                className="min-w-0 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start"
              >
                {/* Acima da colagem, e não só na aba Fotos: quem escolheu 16 precisa ver que uma ficou de fora. */}
                {phase !== 'done' && batch.notice && <Alert variant="warning" title={batch.notice} live={false} className="mb-3" />}
                {phase === 'done' && result ? (
                  <ResultImage key={result.url} src={result.url} name={result.name} />
                ) : photos.length === 0 ? (
                  <EmptyStage preparing={collage.preparing} rejected={items.filter((item) => item.status === 'rejected')} />
                ) : (
                  <OperationStage operation={operation} onCancel={collage.cancel} look="live">
                    <CollageCanvas collage={collage} disabled={busy} onAnnounce={setCanvasNote} />
                  </OperationStage>
                )}
                {phase === 'editing' && photos.length === 1 && !collage.preparing && (
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-3 rounded-lg border border-border bg-surface-1 p-3">
                    <p className="text-sm text-fg-muted">Falta pelo menos mais uma foto.</p>
                    <FilePickerButton accept={ACCEPTED_TYPES} multiple onFiles={collage.addFiles} icon={Plus} size="sm">
                      Adicionar fotos
                    </FilePickerButton>
                  </div>
                )}
              </section>

              <section
                aria-labelledby={phase === 'done' ? undefined : optionsHeadingId}
                aria-label={phase === 'done' ? 'Baixar o resultado' : undefined}
                className="grid content-start gap-5 rounded-xl border border-border bg-surface-1 p-4 md:p-5 lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:self-start"
              >
                {phase === 'done' && result ? (
                  <div className="grid gap-3">
                    <h2 ref={resultHeading} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold tracking-tight focus:outline-none">
                      <Icon icon={CircleCheck} className="text-success" />
                      Colagem pronta
                    </h2>
                    <MetaChips
                      animate
                      items={[
                        { label: 'Formato', value: 'JPG' },
                        { label: 'Medidas', value: `${result.width} × ${result.height}` },
                        { label: 'Tamanho', value: formatBytes(result.size) },
                      ]}
                    />
                    <p className="text-secondary text-fg-muted">Confira o resultado. Para fazer alterações, toque em Editar colagem.</p>
                  </div>
                ) : (
                  <>
                    <h2 id={optionsHeadingId} className="text-lg font-bold tracking-tight">
                      Opções
                    </h2>
                    <CollageOptions collage={collage} onRemove={handleRemove} />
                  </>
                )}
                {collage.error && (
                  <Alert variant="error" title="Não foi possível criar a colagem">
                    {collage.error}
                  </Alert>
                )}
                <div className="hidden gap-2 md:grid">{actions('md')}</div>
                {phase === 'done' && result && <CollageFollowUps collage={collage} onReset={handleReset} />}
              </section>
            </>
          )}

          {supported && items.length > 0 && <ActionBar className="md:hidden">{actions('lg')}</ActionBar>}
        </div>
      </ToolStage>

      <p role="status" className="sr-only">
        {batch.announcement}
      </p>
      <p role="status" className="sr-only">
        {collage.announcement}
      </p>
      <p role="status" className="sr-only">
        {canvasNote}
      </p>
      <PageDropOverlay active={dragging} label="Solte as fotos para abrir" />
      <LeaveGuard
        active={busy}
        title="Cancelar a colagem?"
        description="A colagem ainda está sendo criada. Se sair agora, ela será cancelada."
        confirmLabel="Sair e cancelar"
        cancelLabel="Continuar aqui"
      />
    </>
  )
}
