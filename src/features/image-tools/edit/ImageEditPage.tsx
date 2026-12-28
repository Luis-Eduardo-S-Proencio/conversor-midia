import { useCallback, useState } from 'react'
import { toolById } from '../../../app/tool-catalog'
import type { FileKind } from '../../../core/file-kind'
import { inspectImageFile } from '../../../core/image/inspect'
import { rejectionMessage } from '../../../core/image/messages'
import { UserError } from '../../../core/user-error'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import { MANY, type Inspected } from '../../kit/types'
import { DraftNotice } from '../../shared/DraftNotice'
import { useFoundDraft } from '../../shared/useDraft'
import { imageInput, inspectImage } from '../kit/common'
import { recoverState, type EditorState } from './edit-state'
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
    // Cabeçalho fora do comum (câmeras e apps de edição): quem diz se a foto abre é o navegador, logo abaixo.
    if (!inspection.ok && inspection.reason.code !== 'corrupt') throw new UserError(rejectionMessage(inspection.reason))
  }
  return inspectImage(file, kind, signal)
}

/** Editar imagem: escolher as fotos e, com a primeira aberta, o editor em tela cheia. */
export function ImageEditPage() {
  const [recovered, setRecovered] = useState<EditorState>()
  const files = useEditorFiles<PhotoInfo>({ kind: 'image', input: INPUT, inspect: inspectPhoto, supported: SUPPORTED })
  const { ready, opened, problems, add, removeFile, clearRejected, setLocked } = files
  const draft = useFoundDraft<EditorState>(TOOL.id, SUPPORTED && opened.length === 0, ({ files: kept, state }) => {
    const ids = add(kept.map(({ file }) => file))
    setRecovered(recoverState(state, new Map(kept.flatMap(({ id }, index) => (ids[index] ? [[id, ids[index]]] : [])))))
  })
  const forget = useCallback(() => setRecovered(undefined), [])
  return (
    <EditorPage
      notice={draft.offered && <DraftNotice draft={draft.offered} onResume={draft.resume} onDiscard={draft.discard} />}
      editor={files.editing ? <PhotoEditor recovered={recovered} onClose={forget} photos={ready as readonly PhotoFile[]} files={opened} problems={problems} onDismissProblems={clearRejected} input={INPUT} onAdd={add} onRemove={removeFile} onBusy={setLocked} /> : null}
      title={TOOL.title}
      backTo="/imagens"
      media="image"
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
