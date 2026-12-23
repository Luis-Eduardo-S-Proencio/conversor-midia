import { ArrowLeftRight } from 'lucide-react'
import { ToolShortcuts } from '../../../components/tool/ToolShortcuts'
import { OUTPUT_FORMATS, OUTPUT_FORMAT_INFO } from '../../../core/image/formats'
import { ImageToolPage } from '../shared/ImageToolPage'
import { ConvertOptions } from './ConvertOptions'
import { CONVERT_LABELS, CONVERT_ZIP_NAME } from './settings'
import { useConvertTool } from './useConvertTool'

/** Todos os destinos, já escolhidos antes de abrir as imagens. */
const QUICK_FORMATS = OUTPUT_FORMATS.map((value) => ({ value, label: OUTPUT_FORMAT_INFO[value].label }))

export function ConvertPage() {
  const tool = useConvertTool()
  const { summary, webpSupported } = tool.batch

  return (
    <ImageToolPage
      title="Converter imagem"
      description="Converta fotos para JPG, PNG, WEBP, AVIF, BMP, TIFF, ICO ou PDF, uma ou várias de uma vez."
      labels={CONVERT_LABELS}
      actionIcon={ArrowLeftRight}
      batch={tool.batch}
      onStart={tool.convert}
      zipName={CONVERT_ZIP_NAME}
      backdrop={tool.backdrop}
      shortcuts={
        <ToolShortcuts
          label="Converter para"
          options={QUICK_FORMATS}
          value={tool.chosenTarget}
          onChange={(target) => tool.updateSettings({ target })}
        />
      }
      options={
        <ConvertOptions
          settings={tool.settings}
          onChange={tool.updateSettings}
          webpSupported={webpSupported}
          hasTransparency={summary.hasTransparency}
          disabled={summary.isProcessing}
        />
      }
    />
  )
}
