import { Focus } from 'lucide-react'
import { FilePreview } from '../../../components/tool/FilePreview'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { formatBytes, formatDimensions } from '../../../core/format'
import { fitsImproved, improvedSize } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { DetailCompare } from '../shared/DetailCompare'
import { ImageToolPage } from '../shared/ImageToolPage'
import type { BatchItem } from '../shared/batch-state'
import { ImproveOptions } from './ImproveOptions'
import { RealSizeCompare } from './RealSizeCompare'
import { IMPROVE_LABELS, IMPROVE_MODES, IMPROVE_ZIP_NAME, factorFor, improveRequest, improvesWithAi, type ImproveOptionValues } from './settings'
import { useImproveTool, type UpscaleDownload } from './useImproveTool'

/** `most`: o tamanho automático pode parar antes, numa imagem que já veio esticada. */
function SizeChange({ from, to, most = false }: { from: Dimensions; to: Dimensions; most?: boolean }) {
  return <p className="text-sm text-fg-muted tabular-nums">{`De ${formatDimensions(from.width, from.height)} para ${most ? 'até ' : ''}${formatDimensions(to.width, to.height)}`}</p>
}

/**
 * A foto escolhida, com o antes e depois em tamanho real. Com a inteligência artificial, só a foto e as medidas: o
 * modelo leva alguns segundos por pedaço, e o resultado aparece no fim. Grande demais para o aumento, só a foto.
 */
function ImprovePreview({ item, file, values }: { item: BatchItem; file: File | undefined; values: ImproveOptionValues }) {
  const { image, previewUrl } = item
  if (!image || !previewUrl) return null
  const request = improveRequest(values, image)
  const factor = factorFor(values.factor, image)
  const alt = `Pré-visualização de ${item.name}`
  if (!fitsImproved(image, factor)) return <FilePreview src={previewUrl} alt={alt} />
  const size = improvedSize(image, factor)
  if (improvesWithAi(values)) {
    return (
      <div className="grid gap-3">
        <FilePreview src={previewUrl} alt={alt} />
        {factor > 1 && <SizeChange from={image} to={size} most={values.factor === 'auto'} />}
      </div>
    )
  }
  return (
    <DetailCompare
      key={item.id}
      photo={item.id}
      name={item.name}
      file={file}
      previewUrl={previewUrl}
      size={size}
      recipe={{ improve: request }}
      summary={() => factor > 1 && <SizeChange from={image} to={size} />}
    />
  )
}

/** A pergunta antes de baixar o modelo pela primeira vez, como no Remover fundo. */
function downloadDescription({ bytes, stored }: UpscaleDownload): string {
  const need = `Para melhorar com inteligência artificial, este navegador precisa baixar uma vez os modelos: ${formatBytes(bytes)}.${bytes > 20_000_000 ? ' Prefira uma rede Wi-Fi.' : ''}`
  const kept = stored ? 'Eles ficam guardados no aparelho e não precisarão ser baixados novamente.' : 'Este navegador não permite guardar os modelos (talvez seja uma janela anônima): eles serão baixados novamente a cada uso.'
  return `${need} ${kept} Sua foto não é enviada: todo o processamento ocorre no aparelho.`
}

export function ImprovePage() {
  const tool = useImproveTool()
  const { batch, values, download } = tool
  const { summary, webpSupported } = batch

  return (
    <>
      <ImageToolPage
        title="Melhorar imagem"
        labels={IMPROVE_LABELS}
        actionIcon={Focus}
        batch={batch}
        onStart={tool.improve}
        zipName={IMPROVE_ZIP_NAME}
        problem={tool.problem}
        hideSizes
        shortcuts={<ToolShortcuts label="Começar por" options={IMPROVE_MODES} value={tool.mode} onChange={tool.startWith} />}
        renderComparison={(item) =>
          item.previewUrl && item.output?.url && <RealSizeCompare key={item.output.url} file={batch.getFile(item.id)} previewUrl={item.previewUrl} resultUrl={item.output.url} name={item.name} />
        }
        renderPreview={(item) => <ImprovePreview item={item} file={batch.getFile(item.id)} values={values} />}
        options={<ImproveOptions values={values} onChange={tool.updateValues} images={tool.images} aiAvailable={tool.aiAvailable} device={tool.device} webpSupported={webpSupported} disabled={summary.isProcessing} />}
      />
      <ConfirmDialog
        open={download !== undefined}
        title="Baixar os modelos de inteligência artificial?"
        description={download && downloadDescription(download)}
        confirmLabel="Baixar e melhorar"
        cancelLabel="Agora não"
        onConfirm={tool.confirmDownload}
        onCancel={tool.declineDownload}
      />
    </>
  )
}
