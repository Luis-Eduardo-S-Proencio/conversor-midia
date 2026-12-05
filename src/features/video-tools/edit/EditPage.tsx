import { useRef, useState } from 'react'
import { toolById } from '../../../app/tool-catalog'
import { VIDEO_KINDS } from '../../../core/file-kind'
import { UserError } from '../../../core/user-error'
import { MAX_CLIPS } from '../../../core/video/clips'
import { videoErrorMessage } from '../../../core/video/messages'
import { VideoJobError, createVideoWorkerClient, supportsVideoWorker } from '../../../workers/video-client'
import type { VideoInfo } from '../../../workers/video-protocol'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import type { Inspected } from '../../kit/types'
import { acceptFor } from '../../kit/useKitFiles'
import { videoInput } from '../../media-tools/common'
import { VideoEditor, type VideoEditorHandle } from './VideoEditor'

const TOOL = toolById('video-edit')
/** Até 20 vídeos, um depois do outro (Unir); o MKV entra também, como no Converter e no Comprimir. */
const INPUT = videoInput(MAX_CLIPS, { kinds: [...VIDEO_KINDS, 'mkv'] })
const ACCEPT = acceptFor(INPUT)
const SUPPORTED = supportsVideoWorker()

/** Abre o vídeo no Worker (num só para isso, encerrado no fim): formato, duração, medidas e o que o navegador consegue. */
async function inspectVideo(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<VideoInfo>> {
  const client = createVideoWorkerClient()
  try {
    const { info } = await client.run({ kind: 'inspect', file }, { signal })
    return { info }
  } catch (error) {
    if (error instanceof VideoJobError) throw new UserError(videoErrorMessage(error.code))
    throw error
  } finally {
    client.dispose()
  }
}

/**
 * Editar vídeo: escolher os vídeos e, com eles abertos, o editor em tela cheia. O editor abre quando nenhum dos
 * escolhidos ainda está abrindo; os que entram depois vão para o fim do vídeo.
 */
export function EditPage() {
  const editor = useRef<VideoEditorHandle>(null)
  const files = useEditorFiles<VideoInfo>({ kind: 'video', input: INPUT, inspect: inspectVideo, supported: SUPPORTED, onSettled: (all) => editor.current?.receive(all) })
  const { files: all, ready, opened, problems, add, replace, clearRejected, setLocked } = files
  const [started, setStarted] = useState(false)
  const settled = ready.length > 0 && !opened.some((item) => item.status === 'opening')
  if (!started && settled) setStarted(true)
  if (started && ready.length === 0) setStarted(false)
  const editing = started && ready.length > 0
  return (
    <EditorPage
      editor={
        editing ? (
          <VideoEditor key={ready[0]?.id} ref={editor} files={all} problems={problems} onDismissProblems={clearRejected} accept={ACCEPT} canAdd={opened.length < MAX_CLIPS} onAdd={add} onReplace={replace} onBusy={setLocked} />
        ) : null
      }
      title={TOOL.title}
      backTo="/videos"
      media="video"
      lead="Corte, divida, una vídeos, mude a velocidade, toque ao contrário, congele, mexa no som, ponha textos, legendas, imagens e efeitos e acerte o enquadramento, vendo na hora como fica."
      input={INPUT}
      supported={SUPPORTED}
      problems={problems}
      opening={opened.length > 0}
      onFiles={add}
      pickerButton={files.pickerButton}
      buttonLabel="Selecionar vídeos"
      dragLabel="Arraste vídeos para cá"
      dragging={files.dragging}
      announcement={files.announcement}
    />
  )
}
