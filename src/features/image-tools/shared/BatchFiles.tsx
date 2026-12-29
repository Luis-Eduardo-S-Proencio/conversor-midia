import { Download, Eye, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import { CompareSlider } from '../../../components/tool/CompareSlider'
import { CompareView } from '../../../components/tool/CompareView'
import { FileListItem, type FileItemState, type MessageTone } from '../../../components/tool/FileListItem'
import { FilePickerButton } from '../../../components/tool/FilePickerButton'
import { FilePreview } from '../../../components/tool/FilePreview'
import { ResultImage } from '../../../components/tool/ResultMedia'
import { OperationStage } from '../../../components/tool/OperationStage'
import { StickyStage } from '../../../components/tool/StickyStage'
import { Alert } from '../../../components/ui/Alert'
import { Button, IconButton } from '../../../components/ui/Button'
import { FILE_KINDS } from '../../../core/file-kind'
import { formatBytes, formatFileMeta } from '../../../core/format'
import type { Operation } from '../../../core/operation'
import type { BatchItem } from './batch-state'
import { ACCEPTED_TYPES } from './constants'

const ANIMATION_WARNING = 'Apenas o primeiro quadro da animação será usado.'
const PAGES_WARNING = 'O arquivo tem mais de uma página: apenas a primeira será usada.'

interface ItemView {
  state: FileItemState
  meta: string
  statusLabel?: string
  message?: string
  messageTone?: MessageTone
}

function describeItem(item: BatchItem): ItemView {
  const meta = item.image
    ? formatFileMeta({ format: FILE_KINDS[item.image.format].label, width: item.image.width, height: item.image.height, sizeBytes: item.size })
    : formatBytes(item.size)
  switch (item.status) {
    case 'inspecting':
      return { state: 'pending', meta }
    case 'ready':
      if (item.image?.animated) return { state: 'ready', meta, message: ANIMATION_WARNING, messageTone: 'warning' }
      return item.image?.pages ? { state: 'ready', meta, message: PAGES_WARNING, messageTone: 'warning' } : { state: 'ready', meta }
    case 'queued':
      return { state: 'queued', meta, statusLabel: 'Na fila' }
    case 'processing':
      return { state: 'processing', meta }
    case 'done':
      return {
        state: 'done',
        meta,
        statusLabel: item.output ? formatBytes(item.output.size) : undefined,
        message: item.output?.note,
        messageTone: 'info',
      }
    case 'rejected':
    case 'failed':
      return { state: 'error', meta, message: item.message }
  }
}

interface BatchFilesProps {
  items: readonly BatchItem[]
  busy: boolean
  /** O processamento em andamento, mostrado sobre a prévia; `null`, nenhum. */
  operation: Operation | null
  onCancel: () => void
  notice?: string
  headingRef: RefObject<HTMLHeadingElement | null>
  /** Cor de fundo que o resultado terá onde a imagem é transparente (prévia do arquivo único). */
  backdrop?: string
  /** Prévia própria da ferramenta para a imagem mostrada (ex.: antes e depois em tamanho real), enquanto não processa. */
  renderPreview?: (item: BatchItem) => ReactNode
  /** Comparação própria da ferramenta para um arquivo pronto, no lugar das duas imagens inteiras; a tela já abre nela. */
  renderComparison?: (item: BatchItem) => ReactNode
  /** Gerúndio da ferramenta ("Comprimindo"), para o nome da barra de progresso. */
  progressVerb: string
  /** A comparação do arquivo único, para o botão "Ver resultado" do painel levar até ela. */
  compareRef?: Ref<HTMLDivElement>
  onAdd: (files: File[]) => void
  onRemove: (id: string) => void
  onClear: () => void
  onDownload: (id: string) => void
}

interface ResultComparisonProps {
  item: BatchItem
  /** Nome acessível da prévia original. */
  name: string
  containerRef?: Ref<HTMLDivElement>
  comparison?: ReactNode
}

/** Como ficou e o original, um de cada vez ou sobrepostos. A prévia original sai sem o fundo escolhido: é a imagem de antes. */
function ResultComparison({ item, name, containerRef, comparison }: ResultComparisonProps) {
  const url = item.output?.url
  if (!url || !item.output || !item.previewUrl) return null
  return (
    <CompareView
      resultKey={url}
      containerRef={containerRef}
      result={<ResultImage key={url} src={url} name={item.output.name} />}
      original={<FilePreview src={item.previewUrl} alt={`Pré-visualização de ${name}`} />}
      startWithOverlay={comparison !== undefined}
      overlay={comparison ?? <CompareSlider beforeUrl={item.previewUrl} afterUrl={url} name={item.output.name} />}
    />
  )
}

/** Arquivo único com prévia grande; vários, em lista com miniaturas. Erros aparecem por arquivo. */
export function BatchFiles({
  items,
  busy,
  operation,
  onCancel,
  notice,
  headingRef,
  backdrop,
  renderPreview,
  renderComparison,
  progressVerb,
  compareRef,
  onAdd,
  onRemove,
  onClear,
  onDownload,
}: BatchFilesProps) {
  const viewingHeadingId = useId()
  const viewingHeading = useRef<HTMLHeadingElement>(null)
  const [viewingId, setViewingId] = useState<string>()
  const [shownId, setShownId] = useState<string>()
  const [first] = items
  const single = items.length === 1 && first?.previewUrl ? first : undefined
  // Várias imagens: uma delas aparece grande no palco (a primeira, até tocar em outra miniatura).
  const several = items.length > 1
  const shown = several ? (items.find((item) => item.id === shownId) ?? first) : undefined
  // No lote, a comparação de um arquivo pronto abre acima da lista; some quando o resultado é descartado.
  const viewing = single || operation ? undefined : items.find((item) => item.id === viewingId && item.status === 'done' && item.output?.url)

  const previewOf = (item: BatchItem) =>
    !item.previewUrl ? (
      <OperationStage operation={operation} onCancel={onCancel} />
    ) :
    // A prévia própria (Comprimir, Melhorar) decide o que fica preso no alto do celular; a simples fica inteira.
    item.status === 'ready' && renderPreview ? (
      renderPreview(item)
    ) : (
      <StickyStage>
        <OperationStage operation={operation} onCancel={onCancel} look="picture">
          <FilePreview src={item.previewUrl} alt={`Pré-visualização de ${item.name}`} backdrop={item.image?.hasAlpha ? backdrop : undefined} />
        </OperationStage>
      </StickyStage>
    )

  useEffect(() => {
    if (viewingId) viewingHeading.current?.focus()
  }, [viewingId])

  function closeViewing() {
    setViewingId(undefined)
    headingRef.current?.focus()
  }

  // Um arquivo só, com prévia própria: a lista vem antes, e no celular a prévia fica junto das opções que a mudam.
  const listFirst = single !== undefined && renderPreview !== undefined
  const list = (
    <ul className="grid gap-px overflow-hidden rounded-lg border border-border bg-border">
      {items.map((item) => (
        <FileListItem
          key={item.id}
          name={item.name}
          thumbnailUrl={single ? undefined : item.thumbnailUrl}
          showThumbnail={!single}
          onShow={several ? () => setShownId(item.id) : undefined}
          shown={several && item.id === shown?.id}
          progressLabel={`${progressVerb} ${item.name}`}
          hideProgress={!several}
          {...describeItem(item)}
          actions={
            <>
              {item.status === 'done' && !single && item.output?.url && (
                <IconButton icon={Eye} label={`Ver resultado de ${item.output.name}`} onClick={() => setViewingId(item.id)} />
              )}
              {item.status === 'done' && (
                <IconButton icon={Download} label={`Baixar ${item.output?.name ?? item.name}`} onClick={() => onDownload(item.id)} />
              )}
              {!busy && <IconButton icon={Trash2} label={`Remover ${item.name}`} tooltipAlign="end" onClick={() => onRemove(item.id)} />}
            </>
          }
        />
      ))}
    </ul>
  )

  return (
    // Até 1024 px, a caixa some (`contents`): a prévia presa (StickyStage) precisa da grade da página inteira como pai.
    <div className="grid min-w-0 gap-4 max-lg:contents">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight">
          {/* O mesmo título das outras ferramentas: o que está aberto e, depois de processar, o resultado. */}
          {items.some((item) => item.status === 'done') ? 'Resultado' : several ? 'Imagens' : 'Imagem'}
        </h2>
        <div className="flex flex-wrap gap-2">
          <FilePickerButton accept={ACCEPTED_TYPES} icon={Plus} onFiles={onAdd} disabled={busy}>
            Adicionar
          </FilePickerButton>
          <Button variant="ghost" onClick={onClear} disabled={busy}>
            Limpar
          </Button>
        </div>
      </div>

      {notice && (
        <Alert variant="warning" title="Limite de arquivos" live={false}>
          {notice}
        </Alert>
      )}

      {listFirst && list}

      {single && (single.status === 'done' && single.output?.url ? <ResultComparison item={single} name={single.name} containerRef={compareRef} comparison={renderComparison?.(single)} /> : previewOf(single))}

      {shown && !viewing && previewOf(shown)}

      {/* Um arquivo só, sem prévia que o navegador mostre. */}
      {!single && !several && first && previewOf(first)}

      {viewing && (
        <section aria-labelledby={viewingHeadingId} className="grid gap-3 rounded-lg border border-border bg-surface-1 p-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id={viewingHeadingId} ref={viewingHeading} tabIndex={-1} className="min-w-0 truncate text-sm font-semibold">
              {`Resultado: ${viewing.output?.name ?? viewing.name}`}
            </h3>
            <IconButton icon={X} label="Fechar a comparação" onClick={closeViewing} />
          </div>
          <ResultComparison item={viewing} name={viewing.name} comparison={renderComparison?.(viewing)} />
        </section>
      )}

      {!listFirst && list}
    </div>
  )
}
