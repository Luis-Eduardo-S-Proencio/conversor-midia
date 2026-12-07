import { sameFormat, type ImageFormat } from '../../../core/image/formats'
import type { InspectedImage } from '../../../core/image/inspect'
import { webpFallbackNote } from '../../../core/image/messages'

/** Formatos de saída das ferramentas que mudam a imagem sem ser para converter. */
export type SaveFormat = 'same' | ImageFormat | 'avif'

export const SAVE_FORMATS: ReadonlyArray<{ value: SaveFormat; label: string }> = [
  { value: 'same', label: 'Formato original' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WEBP' },
  { value: 'avif', label: 'AVIF' },
]

export interface SaveTarget {
  target: Exclude<SaveFormat, 'same'>
  /** O WEBP pedido saiu em outro formato, porque este navegador não o gera. */
  note?: string
}

/** Em que formato esta imagem sai. */
export function saveTarget(format: SaveFormat, image: InspectedImage, canEncodeWebp: boolean): SaveTarget {
  const wantsWebp = format === 'webp' || (format === 'same' && image.format === 'webp')
  if (wantsWebp && !canEncodeWebp) {
    const target = sameFormat('webp', image.hasAlpha, false)
    return { target, note: webpFallbackNote(target) }
  }
  return { target: format === 'same' ? sameFormat(image.format, image.hasAlpha, canEncodeWebp) : format }
}

/** A qualidade só vale para algum dos arquivos? (PNG não tem perdas.) */
export const hasQuality = (format: SaveFormat): boolean => format !== 'png'
