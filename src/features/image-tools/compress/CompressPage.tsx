import { Minimize2 } from 'lucide-react'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { ImageToolPage } from '../shared/ImageToolPage'
import { CompressOptions } from './CompressOptions'
import { CompressPreview } from './CompressPreview'
import { COMPRESS_LABELS, COMPRESS_MODES, COMPRESS_ZIP_NAME, DEFAULT_COMPRESS } from './settings'
import { useCompressTool } from './useCompressTool'

export function CompressPage() {
  const tool = useCompressTool()
  const { batch, settings, canEncodeWebp, updateSettings } = tool
  const { summary, webpSupported } = batch

  return (
    <ImageToolPage
      title="Comprimir imagem"
      description="Reduza o tamanho das fotos ou prepare-as no tamanho e no formato ideais para sites, lojas e blogs."
      labels={COMPRESS_LABELS}
      actionIcon={Minimize2}
      batch={batch}
      onStart={tool.compress}
      zipName={COMPRESS_ZIP_NAME}
      shortcuts={<ToolShortcuts label="Modo" options={COMPRESS_MODES} value={settings.mode} onChange={(mode) => updateSettings({ mode: mode ?? DEFAULT_COMPRESS.mode })} />}
      renderPreview={(item) => <CompressPreview item={item} file={batch.getFile(item.id)} settings={settings} canEncodeWebp={canEncodeWebp} />}
      options={<CompressOptions settings={settings} onChange={updateSettings} formats={summary.formats} webpSupported={webpSupported} disabled={summary.isProcessing} />}
    />
  )
}
