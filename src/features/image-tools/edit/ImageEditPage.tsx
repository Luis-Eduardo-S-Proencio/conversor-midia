import { toolById } from '../../../app/tool-catalog'
import type { FileKind } from '../../../core/file-kind'
import { inspectImageFile } from '../../../core/image/inspect'
import { rejectionMessage } from '../../../core/image/messages'
import { UserError } from '../../../core/user-error'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { MANY, type Inspected } from '../../kit/types'
import { imageInput, inspectImage } from '../kit/common'
import type { PhotoFile, PhotoInfo } from './export-photos'
import { PhotoEditor } from './PhotoEditor'

const TOOL = toolById('image-edit')
const INPUT = imageInput(MANY)

/** Editar acontece num Worker, com o canvas dele (Safari a partir do 16.4). */
const SUPPORTED = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** Medidas e limites pelo cabeçalho, antes de decodificar (formatos que ele cobre); depois, a foto de verdade. */
async function inspectPhoto(file: File, kind: FileKind, signal: AbortSignal): Promise<Inspected<PhotoInfo>> {
  if (kind === 'jpeg' || kind === 'png' || kind === 'webp') {
    const inspection = await inspectImageFile(file)
    if (!inspection.ok) throw new UserError(rejectionMessage(inspection.reason))
  }
  return inspectImage(file, kind, signal)
}

/** Editar imagem: escolher as fotos e, com a primeira aberta, o editor em tela cheia. */
export function ImageEditPage() {
  const files = useEditorFiles<PhotoInfo>({ kind: 'image', input: INPUT, inspect: inspectPhoto, supported: SUPPORTED })
  const { ready, opened, problems, add, removeFile, clearRejected, setLocked } = files
  return (
    <EditorPage
      editor={files.editing ? <PhotoEditor photos={ready as readonly PhotoFile[]} files={opened} problems={problems} onDismissProblems={clearRejected} input={INPUT} onAdd={add} onRemove={removeFile} onBusy={setLocked} /> : null}
      title={TOOL.title}
      backTo="/imagens"
      media="image"
      lead="Recorte, ajuste cores, adicione textos e desenhos, oculte partes e aplique bordas, em uma ou várias fotos."
      input={INPUT}
      supported={SUPPORTED}
      problems={problems}
      opened={opened}
      readingStep="Preparando a imagem para edição"
      onFiles={add}
      pickerButton={files.pickerButton}
      buttonLabel="Selecionar imagens"
      dragLabel="Arraste imagens para cá"
      dragging={files.dragging}
      announcement={files.announcement}
    />
  )
}
