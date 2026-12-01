import type { InspectedImage } from '../../../core/image/inspect'
import { reencodeQuality } from '../../../core/image/jpeg-quality'
import { outputFileName } from '../../../core/image/output-name'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { BatchOutput } from '../shared/batch-process'
import { saveTarget } from '../shared/save-format'
import { improveSettings, type ImproveOptionValues } from './settings'

/** Regravar na qualidade muito baixa da original traria de volta o defeito que se tirou. */
const LEAST_QUALITY = 0.6

interface ImproveInput {
  file: File
  image: InspectedImage
  values: ImproveOptionValues
  canEncodeWebp: boolean
  client: ImageWorkerClient
  signal: AbortSignal
}

/** Melhora um arquivo pelo Worker. O fundo só importa com transparência indo para JPG: branco. */
export async function improveFile({ file, image, values, canEncodeWebp, client, signal }: ImproveInput): Promise<BatchOutput> {
  const { target, note } = saveTarget(values.format, image, canEncodeWebp)
  const quality = reencodeQuality(values.quality / 100, image, target, LEAST_QUALITY)
  const output = await client.run({ kind: 'convert', file, target, quality, background: '#ffffff', improve: improveSettings(values) }, signal)
  return { blob: output.blob, name: outputFileName(file.name, target, '-melhorada'), note }
}
