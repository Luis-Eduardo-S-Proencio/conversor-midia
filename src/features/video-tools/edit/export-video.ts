import type { MetaItem } from '../../../components/ui/MetaChips'
import { safeBaseName } from '../../../core/file-name'
import { UserError } from '../../../core/user-error'
import { videoErrorMessage } from '../../../core/video/messages'
import { videoOutputName } from '../../../core/video/output-name'
import { outputSuffix, projectChanges, renderPlans, type VideoProject } from '../../../core/video/project'
import { formatTime } from '../../../core/video/time'
import { VideoJobError, createVideoWorkerClient } from '../../../workers/video-client'
import type { VideoInfo } from '../../../workers/video-protocol'
import type { RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'

export interface VideoExport {
  file: File
  info: VideoInfo
  project: VideoProject
}

/** "praia-parte-1.mp4": o número com tantos algarismos quanto o das partes, como no Dividir vídeo de antes. */
const partSuffix = (index: number, parts: number) => `-parte-${String(index + 1).padStart(String(parts).length, '0')}`

/**
 * Grava o projeto: um arquivo, ou um por parte (Dividir em partes), cada um de uma vez pela tarefa `render`, num
 * Worker só da exportação (cancelar o encerra e libera a memória). O nome conta o que mudou ("-invertido",
 * "-sem-audio"; várias coisas, "-editado"), como as ferramentas que o editor reuniu.
 */
export async function exportVideo({ file, info, project }: VideoExport, { signal, onProgress }: RunTask): Promise<RunResult> {
  const plans = renderPlans(project, info.duration)
  const total = plans.reduce((sum, plan) => sum + plan.duration, 0)
  const suffix = outputSuffix(projectChanges(project, info.duration, info.hasAudio))
  const client = createVideoWorkerClient()
  const files: RunResult['files'] = []
  let copied = true
  try {
    let done = 0
    for (const [index, plan] of plans.entries()) {
      const output = await client.run(
        { kind: 'render', file, pieces: plan.pieces, ...(plan.look && { look: plan.look }), sound: plan.sound },
        { signal, onProgress: (value) => onProgress(total > 0 ? (done + value * plan.duration) / total : 0) },
      )
      done += plan.duration
      copied &&= output.copied
      files.push({ name: videoOutputName(file.name, info.format, plans.length > 1 ? partSuffix(index, plans.length) : suffix), blob: output.blob })
    }
  } catch (error) {
    if (error instanceof VideoJobError) throw new UserError(videoErrorMessage(error.code))
    throw error
  } finally {
    client.dispose()
  }
  const details: MetaItem[] = [
    { label: 'Vídeo final', value: formatTime(total) },
    ...(plans.length > 1 ? [{ label: 'Partes', value: `${plans.length} partes` }] : []),
    ...(copied ? [{ label: 'Imagem', value: 'Copiada, sem refazer' }] : []),
  ]
  return { files, zipName: `${safeBaseName(file.name, 'video')}-partes.zip`, details }
}
