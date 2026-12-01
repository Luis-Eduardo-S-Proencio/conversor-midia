import { Focus } from 'lucide-react'
import { FilePreview } from '../../../components/tool/FilePreview'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { formatDimensions } from '../../../core/format'
import { fitsImproved, improvedSize } from '../../../core/image/improve'
import { DetailCompare } from '../shared/DetailCompare'
import { ImageToolPage } from '../shared/ImageToolPage'
import type { BatchItem } from '../shared/batch-state'
import { ImproveOptions } from './ImproveOptions'
import { IMPROVE_LABELS, IMPROVE_MODES, IMPROVE_ZIP_NAME, improveSettings, type ImproveOptionValues } from './settings'
import { useImproveTool } from './useImproveTool'

/** A foto escolhida, com o antes e depois em tamanho real. Grande demais para o aumento, só a foto. */
function ImprovePreview({ item, file, values }: { item: BatchItem; file: File | undefined; values: ImproveOptionValues }) {
  if (!item.image || !item.previewUrl) return null
  const settings = improveSettings(values)
  if (!fitsImproved(item.image, settings.factor)) return <FilePreview src={item.previewUrl} alt={`Pré-visualização de ${item.name}`} />
  const size = improvedSize(item.image, settings.factor)
  return (
    <DetailCompare
      key={item.id}
      photo={item.id}
      name={item.name}
      file={file}
      previewUrl={item.previewUrl}
      size={size}
      recipe={{ improve: settings }}
      summary={() =>
        settings.factor > 1 && (
          <p className="text-sm text-fg-muted tabular-nums">{`De ${formatDimensions(item.image?.width ?? size.width, item.image?.height ?? size.height)} para ${formatDimensions(size.width, size.height)}`}</p>
        )
      }
    />
  )
}

export function ImprovePage() {
  const tool = useImproveTool()
  const { batch, values } = tool
  const { summary, webpSupported } = batch

  return (
    <ImageToolPage
      title="Melhorar imagem"
      description="Realce a nitidez, tire o ruído e amplie em até 4 vezes, uma foto ou várias de uma vez."
      labels={IMPROVE_LABELS}
      actionIcon={Focus}
      batch={batch}
      onStart={tool.improve}
      zipName={IMPROVE_ZIP_NAME}
      problem={tool.problem}
      hideSizes
      shortcuts={<ToolShortcuts label="Começar por" options={IMPROVE_MODES} value={tool.mode} onChange={tool.startWith} />}
      renderPreview={(item) => <ImprovePreview item={item} file={batch.getFile(item.id)} values={values} />}
      options={<ImproveOptions values={values} onChange={tool.updateValues} images={tool.images} webpSupported={webpSupported} disabled={summary.isProcessing} />}
    />
  )
}
