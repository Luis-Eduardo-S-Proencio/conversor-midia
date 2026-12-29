import type { InspectedImage } from '../../../core/image/inspect'
import type { ImproveSettings } from '../../../core/image/improve'
import { outputFileName } from '../../../core/image/output-name'
import type { UpscaleDevice } from '../../../core/image/upscale-model'
import { UserError } from '../../../core/user-error'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { TaskSession } from '../../../workers/rpc-client'
import type { UpscaleTasks } from '../../../workers/upscale.worker'
import type { UpscaleInput, UpscaleOutput } from '../../../workers/upscale/upscale'
import { BatchItemError, type BatchOutput } from '../shared/batch-process'
import { saveTarget } from '../shared/save-format'
import { factorFor, improveRequest, improvesWithAi, type ImproveOptionValues } from './settings'

/** O quanto o modelo pesa no progresso de cada foto (gravar leva o resto). */
const MODEL_SHARE = 0.9

interface ImproveInput {
  file: File
  image: InspectedImage
  values: ImproveOptionValues
  canEncodeWebp: boolean
  client: ImageWorkerClient
  /** O Worker dos modelos, aberto para o lote inteiro, com a inteligência artificial. */
  upscaler?: TaskSession<UpscaleTasks>
  /** Onde o modelo roda. */
  device?: UpscaleDevice
  signal: AbortSignal
  onProgress: (share: number) => void
}

/** A foto refeita pelo modelo. Falha prevista (memória, modelo que não abre) vai para a pessoa como está. */
async function upscaleWithModel(upscaler: TaskSession<UpscaleTasks>, input: UpscaleInput, signal: AbortSignal, onProgress: (share: number) => void): Promise<UpscaleOutput> {
  try {
    return await upscaler.call('upscale', input, { signal, onProgress: (share) => onProgress(MODEL_SHARE * share) })
  } catch (error) {
    if (error instanceof UserError) throw new BatchItemError(error.message)
    throw error
  }
}

/** Como a imagem foi tratada: a pessoa confere se o tipo reconhecido é o certo. */
function treatmentNote({ kind, stretch }: UpscaleOutput, chosen: boolean): string {
  const type = chosen ? '' : `Tipo reconhecido: ${kind === 'photo' ? 'foto' : 'desenho ou texto'}. `
  return `${type}${stretch > 1 ? 'A imagem estava ampliada além da resolução real, e o detalhe foi refeito a partir dela.' : ''}`.trim()
}

/** Contorno que a nitidez depois do modelo realça: fino, porque ele já o deixa firme. */
const EXTRA_RADIUS = 2

/**
 * Melhora um arquivo pelo Worker. O fundo só importa com transparência indo para JPG: branco. Com a inteligência
 * artificial, o modelo refaz a imagem (e já tira o ruído) e o Worker de imagens só aplica a nitidez, se pedida, e grava. A qualidade é
 * a escolhida, e não a da original: os pixels são novos, e gravá-los na compressão baixa de antes traria o defeito de volta.
 */
export async function improveFile({ file, image, values, canEncodeWebp, client, upscaler, device = 'cpu', signal, onProgress }: ImproveInput): Promise<BatchOutput> {
  const { target, note } = saveTarget(values.format, image, canEncodeWebp)
  const quality = values.quality / 100
  const name = outputFileName(file.name, target, '-melhorada')
  if (!upscaler || !improvesWithAi(values)) {
    const output = await client.run({ kind: 'convert', file, target, quality, background: '#ffffff', improve: improveRequest(values, image) }, signal)
    return { blob: output.blob, name, note }
  }
  const { kind, texture, tone, extra } = values
  const input: UpscaleInput = { file, factor: factorFor(values.factor, image), autoFactor: values.factor === 'auto', ...(kind !== 'auto' && { kind }), texture, tone, device }
  const improved = await upscaleWithModel(upscaler, input, signal, onProgress)
  const source = improved.image
  try {
    const sharpen: ImproveSettings | undefined = extra > 0 ? { denoise: 0, factor: 1, crisp: 0, sharpen: extra / 100, radius: EXTRA_RADIUS, limited: true } : undefined
    const output = await client.run({ kind: 'convert', file, source, target, quality, background: '#ffffff', ...(sharpen && { improve: sharpen }) }, signal)
    return { blob: output.blob, name, note: [treatmentNote(improved, kind !== 'auto'), note].filter(Boolean).join(' ') || undefined }
  } finally {
    // Já passada ao Worker de imagens, fechar não faz nada; se o pedido nem saiu (cancelado), libera a memória aqui.
    source.close()
  }
}
