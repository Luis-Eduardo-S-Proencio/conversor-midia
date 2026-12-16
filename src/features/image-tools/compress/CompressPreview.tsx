import { ArrowRight } from 'lucide-react'
import { FilePreview } from '../../../components/tool/FilePreview'
import { Icon } from '../../../components/ui/Icon'
import { describeSizeChange, formatBytes, formatDimensions } from '../../../core/format'
import { DetailCompare } from '../shared/DetailCompare'
import type { BatchItem } from '../shared/batch-state'
import type { DetailState } from '../shared/useDetail'
import { TRANSPARENCY_UNSUPPORTED, compressPlan, keepsOriginal, type CompressPlan } from './compress-file'
import type { CompressSettings } from './settings'

function SizeLine({ item, plan, state }: { item: BatchItem; plan: CompressPlan; state: DetailState }) {
  // O tamanho da escolha de antes não é o da de agora.
  const size = state.stale ? undefined : state.detail?.size
  const kept = size !== undefined && keepsOriginal(plan, item.size, size)
  const change = size === undefined ? undefined : describeSizeChange(item.size, size)
  return (
    // Anunciado ao mudar de opção, sem ser a região de status da página (que fala do lote).
    <div aria-live="polite" className="grid gap-0.5 rounded-md border border-border bg-surface-1 px-3 py-2">
      <p className="flex min-h-6 flex-wrap items-baseline gap-x-2 text-sm text-fg-muted tabular-nums">
        <span className="text-fg">Esta foto</span>
        {size === undefined || !change ? (
          <span>{state.error && !state.stale ? 'sem prévia' : 'calculando…'}</span>
        ) : kept ? (
          <span>já está otimizada: a original será mantida{plan.keep === 'clean' ? ', sem os metadados' : ''}.</span>
        ) : (
          <>
            <span>{formatBytes(item.size)}</span>
            <Icon icon={ArrowRight} size="sm" className="self-center text-fg-subtle" />
            <span className="font-semibold text-fg">{formatBytes(size)}</span>
            <span className={change.kind === 'smaller' ? 'ml-auto font-semibold text-success' : 'ml-auto'}>{change.value}</span>
          </>
        )}
      </p>
      {plan.recipe.resize && (
        <p className="text-xs text-fg-subtle tabular-nums">{`Sai com ${formatDimensions(plan.recipe.resize.width, plan.recipe.resize.height)}.`}</p>
      )}
    </div>
  )
}

interface CompressPreviewProps {
  item: BatchItem
  file: File | undefined
  settings: CompressSettings
  canEncodeWebp: boolean
}

/** A foto escolhida, com o tamanho que o arquivo terá e o antes e depois em tamanho real. */
export function CompressPreview({ item, file, settings, canEncodeWebp }: CompressPreviewProps) {
  if (!item.image || !item.previewUrl) return null
  const plan = compressPlan(item.image, settings, canEncodeWebp)
  if (!plan) {
    return (
      <div className="grid gap-3">
        <FilePreview src={item.previewUrl} alt={`Pré-visualização de ${item.name}`} />
        <p className="text-sm text-fg-muted">{TRANSPARENCY_UNSUPPORTED}</p>
      </div>
    )
  }
  const { recipe } = plan
  return (
    <DetailCompare
      key={item.id}
      photo={item.id}
      name={item.name}
      file={file}
      previewUrl={item.previewUrl}
      size={recipe.resize ?? { width: item.image.width, height: item.image.height }}
      recipe={{ encode: recipe }}
      summary={(state) => <SizeLine item={item} plan={plan} state={state} />}
    />
  )
}
