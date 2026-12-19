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
import { IMPROVE_LABELS, IMPROVE_MODES, IMPROVE_ZIP_NAME, improveSettings, upscalesWithAi, type ImproveOptionValues } from './settings'
import { useImproveTool, type UpscaleDownload } from './useImproveTool'

function SizeChange({ from, to }: { from: Dimensions; to: Dimensions }) {
  return <p className="text-sm text-fg-muted tabular-nums">{`De ${formatDimensions(from.width, from.height)} para ${formatDimensions(to.width, to.height)}`}</p>
}

/**
 * A foto escolhida, com o antes e depois em tamanho real. Com a inteligência artificial, só a foto e as medidas: o
 * modelo leva alguns segundos por pedaço, e o resultado aparece no fim. Grande demais para o aumento, só a foto.
 */
function ImprovePreview({ item, file, values }: { item: BatchItem; file: File | undefined; values: ImproveOptionValues }) {
  const { image, previewUrl } = item
  if (!image || !previewUrl) return null
  const settings = improveSettings(values)
  const alt = `Pré-visualização de ${item.name}`
  if (!fitsImproved(image, settings.factor)) return <FilePreview src={previewUrl} alt={alt} />
  const size = improvedSize(image, settings.factor)
  if (upscalesWithAi(values)) {
    return (
      <div className="grid gap-3">
        <FilePreview src={previewUrl} alt={alt} />
        <SizeChange from={image} to={size} />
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
      recipe={{ improve: settings }}
      summary={() => settings.factor > 1 && <SizeChange from={image} to={size} />}
    />
  )
}

/** A pergunta antes de baixar o modelo pela primeira vez, como no Remover fundo. */
function downloadDescription({ bytes, stored }: UpscaleDownload): string {
  const need = `Para ampliar com inteligência artificial, este navegador precisa baixar uma vez o modelo: ${formatBytes(bytes)}.${bytes > 20_000_000 ? ' Prefira uma rede Wi-Fi.' : ''}`
  const kept = stored ? 'Ele fica guardado no aparelho e não precisará ser baixado novamente.' : 'Este navegador não permite guardar o modelo (talvez seja uma janela anônima): ele será baixado novamente a cada uso.'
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
        description="Aumente a nitidez, reduza o ruído e amplie em até 4 vezes, uma ou várias fotos de uma vez."
        labels={IMPROVE_LABELS}
        actionIcon={Focus}
        batch={batch}
        onStart={tool.improve}
        zipName={IMPROVE_ZIP_NAME}
        problem={tool.problem}
        hideSizes
        shortcuts={<ToolShortcuts label="Começar por" options={IMPROVE_MODES} value={tool.mode} onChange={tool.startWith} />}
        renderPreview={(item) => <ImprovePreview item={item} file={batch.getFile(item.id)} values={values} />}
        options={<ImproveOptions values={values} onChange={tool.updateValues} images={tool.images} aiAvailable={tool.aiAvailable} device={tool.device} webpSupported={webpSupported} disabled={summary.isProcessing} />}
      />
      <ConfirmDialog
        open={download !== undefined}
        title="Baixar o modelo de ampliação?"
        description={download && downloadDescription(download)}
        confirmLabel="Baixar e ampliar"
        cancelLabel="Agora não"
        onConfirm={tool.confirmDownload}
        onCancel={tool.declineDownload}
      />
    </>
  )
}
