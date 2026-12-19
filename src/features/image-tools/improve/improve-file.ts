import type { InspectedImage } from '../../../core/image/inspect'
import { reencodeQuality } from '../../../core/image/jpeg-quality'
import { outputFileName } from '../../../core/image/output-name'
import type { UpscaleDevice } from '../../../core/image/upscale-model'
import { UserError } from '../../../core/user-error'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { TaskSession } from '../../../workers/rpc-client'
import type { UpscaleTasks } from '../../../workers/upscale.worker'
import { BatchItemError, type BatchOutput } from '../shared/batch-process'
import { saveTarget } from '../shared/save-format'
import { improveSettings, upscalesWithAi, type ImproveOptionValues } from './settings'

/** Regravar na qualidade muito baixa da original traria de volta o defeito que se tirou. */
const LEAST_QUALITY = 0.6

/** O quanto o modelo pesa no progresso de cada foto (gravar leva o resto). */
const MODEL_SHARE = 0.9

interface ImproveInput {
  file: File
  image: InspectedImage
  values: ImproveOptionValues
  canEncodeWebp: boolean
  client: ImageWorkerClient
  /** O Worker do modelo, aberto para o lote inteiro, quando a ampliação é pela inteligência artificial. */
  upscaler?: TaskSession<UpscaleTasks>
  /** Onde o modelo roda. */
  device?: UpscaleDevice
  signal: AbortSignal
  onProgress: (share: number) => void
}

/** A foto ampliada pelo modelo. Falha prevista (memória, modelo que não abre) vai para a pessoa como está. */
async function upscaleWithModel(upscaler: TaskSession<UpscaleTasks>, input: { file: File; factor: number; device: UpscaleDevice }, signal: AbortSignal, onProgress: (share: number) => void): Promise<ImageBitmap> {
  try {
    const { image } = await upscaler.call('upscale', input, { signal, onProgress: (share) => onProgress(MODEL_SHARE * share) })
    return image
  } catch (error) {
    if (error instanceof UserError) throw new BatchItemError(error.message)
    throw error
  }
}

/**
 * Melhora um arquivo pelo Worker. O fundo só importa com transparência indo para JPG: branco. Com a inteligência
 * artificial, o modelo amplia (e já tira o ruído) e o Worker de imagens só aplica a nitidez, se pedida, e grava.
 */
export async function improveFile({ file, image, values, canEncodeWebp, client, upscaler, device = 'cpu', signal, onProgress }: ImproveInput): Promise<BatchOutput> {
  const { target, note } = saveTarget(values.format, image, canEncodeWebp)
  const quality = reencodeQuality(values.quality / 100, image, target, LEAST_QUALITY)
  const name = outputFileName(file.name, target, '-melhorada')
  if (!upscaler || !upscalesWithAi(values)) {
    const output = await client.run({ kind: 'convert', file, target, quality, background: '#ffffff', improve: improveSettings(values) }, signal)
    return { blob: output.blob, name, note }
  }
  const source = await upscaleWithModel(upscaler, { file, factor: Number(values.factor), device }, signal, onProgress)
  try {
    const sharpen = values.sharpen > 0 ? improveSettings({ ...values, factor: '1', denoise: 0 }) : undefined
    const output = await client.run({ kind: 'convert', file, source, target, quality, background: '#ffffff', ...(sharpen && { improve: sharpen }) }, signal)
    return { blob: output.blob, name, note }
  } finally {
    // Já passada ao Worker de imagens, fechar não faz nada; se o pedido nem saiu (cancelado), libera a memória aqui.
    source.close()
  }
}
