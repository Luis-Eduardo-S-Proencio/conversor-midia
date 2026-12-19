import type { MetaItem } from '../../../components/ui/MetaChips'
import { safeBaseName } from '../../../core/file-name'
import { UserError } from '../../../core/user-error'
import { videoErrorMessage } from '../../../core/video/messages'
import { videoOutputName } from '../../../core/video/output-name'
import { leadClip, lookOf, outputSuffix, projectChanges, projectEdges, renderPlans, type VideoProject } from '../../../core/video/project'
import { coverName, coverTime, frameName, frameTimes, type CoverChoice, type FramesChoice, type StillsResult } from '../../../core/video/stills'
import { formatTime } from '../../../core/video/time'
import { editedDuration, tidyPieces, type Piece } from '../../../core/video/timeline'
import { VideoJobError, createVideoWorkerClient, type VideoWorkerClient } from '../../../workers/video-client'
import type { FramesOutput } from '../../../workers/video-protocol'
import type { RunResult } from '../../kit/types'
import type { RunTask } from '../../kit/useRun'
import type { ClipFile } from './clip-files'

export interface VideoExport {
  project: VideoProject
  /** Cada vídeo do projeto, pelo identificador. */
  files: ReadonlyMap<string, ClipFile>
}

/** "praia-parte-1.mp4": o número com tantos algarismos quanto o das partes, como no Dividir vídeo de antes. */
const partSuffix = (index: number, parts: number) => `-parte-${String(index + 1).padStart(String(parts).length, '0')}`

/** Os arquivos na ordem da fila: o Worker conta os tempos dos pedaços por ela. */
function queueOf({ project, files }: VideoExport): Blob[] {
  return project.clips.map((clip) => {
    const source = files.get(clip.id)
    if (!source) throw new Error(`Vídeo sem arquivo: ${clip.id}`)
    return source.file
  })
}

/** O vídeo que dá o nome (e, no vídeo, o formato) ao que sai: o primeiro que toca. */
function leadOf({ project, files }: VideoExport, pieces: readonly Piece[]): ClipFile {
  const lead = files.get(leadClip(project, pieces)?.id ?? '')
  if (!lead) throw new Error('Projeto sem vídeo')
  return lead
}

/** Um Worker só da exportação (cancelar o encerra e libera a memória); a falha prevista vira a mensagem dela. */
async function withClient<T>(work: (client: VideoWorkerClient) => Promise<T>): Promise<T> {
  const client = createVideoWorkerClient()
  try {
    return await work(client)
  } catch (error) {
    if (error instanceof VideoJobError) throw new UserError(videoErrorMessage(error.code))
    throw error
  } finally {
    client.dispose()
  }
}

/**
 * Grava o projeto: um arquivo, ou um por parte (Dividir em partes), cada um de uma vez pela tarefa `render`. O nome
 * conta o que mudou ("-invertido", "-unido"; várias coisas, "-editado"), como as ferramentas que o editor reuniu, e
 * vem do primeiro vídeo que toca, como o formato.
 */
export async function exportVideo(source: VideoExport, { signal, onProgress, onStep }: RunTask): Promise<RunResult> {
  const { project } = source
  const plans = renderPlans(project)
  const total = plans.reduce((sum, plan) => sum + plan.duration, 0)
  const suffix = outputSuffix(projectChanges(project))
  const queue = queueOf(source)
  const files: RunResult['files'] = []
  let copied = true
  await withClient(async (client) => {
    let done = 0
    for (const [index, plan] of plans.entries()) {
      if (plans.length > 1) onStep(`Gravando a parte ${index + 1} de ${plans.length}`)
      const output = await client.run(
        { kind: 'render', files: queue, pieces: plan.pieces, ...(plan.look && { look: plan.look }), frame: plan.frame, sound: plan.sound },
        { signal, onProgress: (value) => onProgress(total > 0 ? (done + value * plan.duration) / total : 0) },
      )
      done += plan.duration
      copied &&= output.copied
      const lead = leadOf(source, plan.pieces)
      files.push({ name: videoOutputName(lead.file.name, lead.info.format, plans.length > 1 ? partSuffix(index, plans.length) : suffix), blob: output.blob })
    }
  })
  const details: MetaItem[] = [
    { label: 'Vídeo final', value: formatTime(total) },
    ...(plans.length > 1 ? [{ label: 'Partes', value: `${plans.length} partes` }] : []),
    ...(copied ? [{ label: 'Imagem', value: 'Copiada, sem recodificação' }] : []),
  ]
  return { files, zipName: `${safeBaseName(leadOf(source, plans[0]?.pieces ?? []).file.name, 'video')}-partes.zip`, details }
}

/** Imagens do vídeo editado nos instantes pedidos, com tudo o que foi mudado nele. */
async function stills(source: VideoExport, times: StillsResult, format: FramesChoice['format'], side: number, { signal, onProgress }: RunTask): Promise<{ output: FramesOutput; base: string }> {
  if (!times.ok) throw new UserError(times.message)
  const { project } = source
  const pieces = tidyPieces(project.cut.pieces, projectEdges(project))
  const look = lookOf(project, pieces)
  const queue = queueOf(source)
  const output = await withClient((client) => client.run({ kind: 'frames', files: queue, pieces, ...(look && { look }), frame: project.frame, times: times.times, format, side }, { signal, onProgress }))
  return { output, base: safeBaseName(leadOf(source, pieces).file.name, 'video') }
}

/** Duração do vídeo editado inteiro (os quadros não levam em conta a divisão em arquivos). */
const editedTotal = (project: VideoProject) => editedDuration(tidyPieces(project.cut.pieces, projectEdges(project)))

/** Quadros do vídeo editado (era Extrair quadros): uma imagem por instante, num ZIP quando há mais de uma. */
export async function exportFrames(source: VideoExport, choice: FramesChoice, task: RunTask): Promise<RunResult> {
  const { output, base } = await stills(source, frameTimes(choice, editedTotal(source.project)), choice.format, 0, task)
  const count = output.images.length
  return {
    files: output.images.map(({ blob }, index) => ({ name: frameName(base, index, count, choice.format), blob })),
    zipName: `${base}-quadros.zip`,
    details: [
      { label: 'Quadros', value: count === 1 ? '1 quadro' : `${count} quadros` },
      { label: 'Medidas', value: `${output.width} × ${output.height}` },
    ],
  }
}

/** A capa do vídeo editado (era Criar miniatura): o quadro de um momento, no tamanho pedido. */
export async function exportCover(source: VideoExport, choice: CoverChoice, task: RunTask): Promise<RunResult> {
  const { output, base } = await stills(source, coverTime(choice.at, editedTotal(source.project)), choice.format, choice.side, task)
  const [image] = output.images
  if (!image) throw new UserError('Esse momento não pôde ser lido.')
  return { files: [{ name: coverName(base, choice.format), blob: image.blob }], details: [{ label: 'Medidas', value: `${output.width} × ${output.height}` }] }
}
