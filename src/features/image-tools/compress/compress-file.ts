import { safeBaseName } from '../../../core/file-name'
import { compressionFormat, sourceExtension } from '../../../core/image/formats'
import type { InspectedImage } from '../../../core/image/inspect'
import { reencodeQuality } from '../../../core/image/jpeg-quality'
import { outputFileName } from '../../../core/image/output-name'
import { resizedDimensions } from '../../../core/image/resize'
import type { ImageWorkerClient } from '../../../workers/image-client'
import type { EncodeRecipe } from '../../../workers/image-protocol'
import { runImageTool } from '../../../workers/image-tools-client'
import { BatchItemError, type BatchOutput } from '../shared/batch-process'
import { saveTarget } from '../shared/save-format'
import { balancedQuality, type CompressSettings } from './settings'

export const KEPT_ORIGINAL_NOTE = 'A imagem já estava otimizada, por isso a original foi mantida, com os metadados.'
export const KEPT_CLEAN_NOTE = 'A imagem já estava otimizada, por isso a original foi mantida, sem os metadados.'

export const TRANSPARENCY_UNSUPPORTED =
  'Este navegador não consegue comprimir imagens com transparência. Use o Chrome, o Edge ou o Firefox.'

/** O que se grava de uma imagem muito comprimida e reduzida: menos que isto estragaria o que a redução melhora. */
const LEAST_QUALITY = 0.6

export interface CompressPlan {
  recipe: EncodeRecipe
  /** Se a versão nova não ficar menor, a original continua valendo: como está ou sem os metadados. */
  keep?: 'as-is' | 'clean'
  note?: string
}

/**
 * Como esta imagem é gravada, para a prévia e para o arquivo; `null` quando não há como (transparência sem WEBP).
 * O fundo só importaria com transparência indo para JPG: branco.
 */
export function compressPlan(image: InspectedImage, settings: CompressSettings, canEncodeWebp: boolean): CompressPlan | null {
  if (settings.mode === 'balanced') {
    const target = compressionFormat(image.format, image.hasAlpha, canEncodeWebp)
    return target && { recipe: { target, quality: balancedQuality(settings) / 100, background: '#ffffff' }, keep: 'as-is' }
  }
  const { target, note } = saveTarget(settings.format, image, canEncodeWebp)
  const { side } = settings
  const resize = side > 0 && Math.max(image.width, image.height) > side ? resizedDimensions(image, { mode: 'fit', width: side, height: side }) : undefined
  const quality = reencodeQuality(settings.siteQuality / 100, image, target, LEAST_QUALITY)
  return {
    recipe: { target, quality, background: '#ffffff', ...(resize && { resize }) },
    // No mesmo formato e tamanho, regravar só pode deixar mais pesada. (Do AVIF não se tiram só os metadados.)
    ...(!resize && target === image.format && target !== 'avif' && { keep: 'clean' as const }),
    ...(note !== undefined && { note }),
  }
}

/** O resultado desta imagem: o arquivo novo ou a original, quando ela já é menor. */
export const keepsOriginal = ({ keep }: CompressPlan, originalSize: number, newSize: number): boolean => keep !== undefined && newSize >= originalSize

interface CompressInput {
  file: File
  image: InspectedImage
  settings: CompressSettings
  canEncodeWebp: boolean
  client: ImageWorkerClient
  signal: AbortSignal
}

/**
 * Comprime um arquivo pelo Worker. Nunca entrega algo maior que o original no mesmo formato e tamanho: se a versão
 * nova não ganhar espaço, o original volta (intacto ou, para sites, sem os metadados) e o motivo é informado.
 */
export async function compressFile({ file, image, settings, canEncodeWebp, client, signal }: CompressInput): Promise<BatchOutput> {
  const plan = compressPlan(image, settings, canEncodeWebp)
  if (!plan) throw new BatchItemError(TRANSPARENCY_UNSUPPORTED)
  const suffix = settings.mode === 'sites' ? '-web' : ''

  const output = await client.run({ kind: 'convert', file, ...plan.recipe }, signal)
  if (!keepsOriginal(plan, file.size, output.blob.size)) return { blob: output.blob, name: outputFileName(file.name, plan.recipe.target, suffix), note: plan.note }

  // O nome e o tipo são os do conteúdo: a extensão do arquivo e o tipo informado pelo sistema podem estar errados.
  const name = `${safeBaseName(file.name, 'imagem')}${suffix}.${sourceExtension(image.format)}`
  if (plan.keep === 'as-is') return { blob: new Blob([file], { type: `image/${image.format}` }), name, note: KEPT_ORIGINAL_NOTE }
  const clean = await runImageTool('strip', { file }, { signal })
  return { blob: clean.blob, name, note: KEPT_CLEAN_NOTE }
}
