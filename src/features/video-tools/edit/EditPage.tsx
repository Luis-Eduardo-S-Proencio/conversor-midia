import { toolById } from '../../../app/tool-catalog'
import { UserError } from '../../../core/user-error'
import { videoErrorMessage } from '../../../core/video/messages'
import { VideoJobError, createVideoWorkerClient, supportsVideoWorker } from '../../../workers/video-client'
import type { VideoInfo } from '../../../workers/video-protocol'
import { EditorPage } from '../../editor/EditorPage'
import { useEditorFiles } from '../../editor/useEditorFiles'
import type { Inspected } from '../../kit/types'
import { acceptFor } from '../../kit/useKitFiles'
import { videoInput } from '../../media-tools/common'
import { VideoEditor } from './VideoEditor'

const TOOL = toolById('video-edit')
const INPUT = videoInput(1)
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

/** Editar vídeo: escolher o vídeo e, com ele aberto, o editor em tela cheia. */
export function EditPage() {
  const files = useEditorFiles<VideoInfo>({ kind: 'video', input: INPUT, inspect: inspectVideo, supported: SUPPORTED })
  const { ready, opened, problems, add, setLocked } = files
  const [item] = ready
  return (
    <EditorPage
      editor={item?.info ? <VideoEditor key={item.id} file={item.file} info={item.info} accept={ACCEPT} onReplace={add} onBusy={setLocked} /> : null}
      title={TOOL.title}
      backTo="/videos"
      media="video"
      lead="Corte, divida, mude a velocidade, toque ao contrário, congele, mexa no som e ponha textos e efeitos, vendo na hora como fica."
      input={INPUT}
      supported={SUPPORTED}
      problems={problems}
      opening={opened.length > 0}
      onFiles={add}
      pickerButton={files.pickerButton}
      buttonLabel="Selecionar vídeo"
      dragLabel="Arraste um vídeo para cá"
      dragging={files.dragging}
      announcement={files.announcement}
    />
  )
}
