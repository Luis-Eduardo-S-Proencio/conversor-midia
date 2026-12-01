import { useCallback, useEffect, useRef, useState } from 'react'
import { toolById } from '../../../app/tool-catalog'
import { TopAppBar } from '../../../components/layout/TopAppBar'
import { Dropzone } from '../../../components/tool/Dropzone'
import { PageDropOverlay } from '../../../components/tool/PageDropOverlay'
import { ToolMenuButton } from '../../../components/tool/ToolMenuButton'
import { usePageFileDrop } from '../../../components/tool/usePageFileDrop'
import { usePasteFiles } from '../../../components/tool/usePasteFiles'
import { Alert } from '../../../components/ui/Alert'
import type { FileKind } from '../../../core/file-kind'
import { inspectImageFile } from '../../../core/image/inspect'
import { rejectionMessage } from '../../../core/image/messages'
import { UserError } from '../../../core/user-error'
import type { Inspected } from '../../kit/types'
import { acceptFor, inputHint, useKitFiles } from '../../kit/useKitFiles'
import { useHandedOffFiles, useOpenFilesSource } from '../../shared/file-handoff'
import { imageInput, inspectImage } from '../kit/common'
import type { PhotoInfo } from './export-photos'
import { PhotoEditor } from './PhotoEditor'

const TOOL = toolById('image-edit')
const INPUT = imageInput(20)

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
  const [announcement, setAnnouncement] = useState('')
  const locked = useRef(false)
  const pickerButton = useRef<HTMLButtonElement>(null)
  const hadPhotos = useRef(false)
  const { files, notice, addFiles, removeFile, clearFiles, clearRejected, readyFiles } = useKitFiles<PhotoInfo>({ input: INPUT, inspect: inspectPhoto, announce: setAnnouncement, isLocked: () => locked.current, onListChange: () => {} })

  const setLocked = useCallback((busy: boolean) => {
    locked.current = busy
  }, [])

  const photos = files.filter((file) => file.status === 'ready')
  const opened = files.filter((file) => file.status !== 'rejected')
  const rejected = files.filter((file) => file.status === 'rejected')
  const problems = [...rejected.map(({ file, message }) => `${file.name}: ${message ?? ''}`), ...(notice ? [notice] : [])]
  const editing = photos.length > 0

  // As recusadas de antes não contam no limite nem continuam na tela.
  const add = useCallback(
    (incoming: File[]) => {
      clearRejected()
      addFiles(incoming)
    },
    [clearRejected, addFiles],
  )

  const dragging = usePageFileDrop(add, SUPPORTED)
  usePasteFiles(add, SUPPORTED)
  useHandedOffFiles('image', SUPPORTED ? addFiles : () => {}, clearFiles)
  useOpenFilesSource('image', () => readyFiles().map(({ file }) => file))

  // Entrando no editor (ou saindo dele), o botão focado some: o foco vai para o começo da tela nova.
  useEffect(() => {
    if (editing === hadPhotos.current) return
    hadPhotos.current = editing
    if (editing) document.getElementById('conteudo')?.focus({ preventScroll: true })
    else pickerButton.current?.focus()
  }, [editing])

  return (
    <>
      {editing ? (
        <PhotoEditor photos={photos} files={opened} problems={problems} onDismissProblems={clearRejected} input={INPUT} onAdd={add} onRemove={removeFile} onBusy={setLocked} />
      ) : (
        <>
          <title>{`${TOOL.title} · Media Tools`}</title>
          <TopAppBar title={TOOL.title} backTo="/imagens" actions={<ToolMenuButton media="image" />} />
          <div className="mx-auto grid w-full max-w-editor gap-4 px-(--gutter) pt-2 pb-6">
            <p className="max-w-text text-secondary text-fg-muted">Recorte, ajuste cores, escreva, desenhe, esconda partes e ponha bordas, tudo junto, em uma ou várias fotos.</p>
            {!SUPPORTED ? (
              <Alert variant="error" title="Navegador sem suporte" live={false}>
                Este navegador não tem os recursos necessários para processar arquivos. Use uma versão recente do Chrome, Edge, Firefox ou Safari.
              </Alert>
            ) : (
              <>
                {problems.length > 0 && (
                  <Alert variant="error" title="Não deu para abrir">
                    <ul className="grid gap-1">
                      {problems.map((text) => (
                        <li key={text}>{text}</li>
                      ))}
                    </ul>
                  </Alert>
                )}
                <Dropzone
                  buttonRef={pickerButton}
                  accept={acceptFor(INPUT)}
                  onFiles={add}
                  buttonLabel="Selecionar imagens"
                  dragLabel="Arraste imagens para cá"
                  disabled={opened.length > 0}
                  hint={opened.length > 0 ? 'Abrindo…' : inputHint(INPUT)}
                  className="lg:min-h-80"
                />
              </>
            )}
          </div>
        </>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <PageDropOverlay active={dragging} label="Solte para abrir" />
    </>
  )
}
