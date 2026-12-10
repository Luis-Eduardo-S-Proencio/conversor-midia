import { FileText } from 'lucide-react'
import { CompareView } from '../../../components/tool/CompareView'
import { Icon } from '../../../components/ui/Icon'
import { ResultView } from '../../kit/ResultView'
import type { ResultPreviewProps } from '../../kit/types'
import { isImageSize, isWordPreview, type ConvertInfo, type ConvertSettings } from './conversions'
import { DocumentPreview } from './DocumentPreview'
import { ImagePagesPreview } from './ImagePagesPreview'

/** A primeira página do PDF aberto, para comparar; sem o canvas do Worker para desenhá-la, só o ícone (como antes). */
function Original({ url, name }: { url: string | undefined; name: string }) {
  if (url) {
    return (
      <div className="grid min-h-48 place-items-center rounded-lg border border-border bg-bg p-3 sm:p-4">
        <img src={url} alt={`Primeira página de ${name}`} decoding="async" draggable={false} className="max-h-[70dvh] w-full max-w-2xl rounded-sm bg-paper object-contain" />
      </div>
    )
  }
  return (
    <div className="grid min-h-48 place-items-center rounded-lg border border-border bg-bg p-6 text-fg-subtle">
      <Icon icon={FileText} size="lg" />
    </div>
  )
}

/**
 * O resultado do Converter PDF: no Word, o começo do documento gerado e o original; nas fotos num PDF só, as páginas
 * pelo mesmo plano do arquivo, com as miniaturas (desenhar o PDF decodificaria cada foto inteira de novo: 9 fotos de
 * 12 MP numa página são mais de 400 MB, logo depois de montar o arquivo); nos outros, a prévia de sempre.
 */
export function ConvertResult<O extends ConvertSettings>({ result, files, options }: ResultPreviewProps<O, ConvertInfo>) {
  const [item] = files
  const [docx] = result.files
  const photos = files.length > 0 && files.every((file) => isImageSize(file.info))
  if (photos && result.files.length === 1 && docx?.blob.type === 'application/pdf') return <ImagePagesPreview files={files} options={options} />
  if (!isWordPreview(result.extra) || !item || !docx) return <ResultView result={result} />
  const { preview, imageUrls } = result.extra
  return (
    <CompareView
      resultKey={docx.url}
      result={<DocumentPreview preview={preview} imageUrls={imageUrls} name={docx.name} />}
      original={<Original url={item.thumbnailUrl} name={item.file.name} />}
    />
  )
}
