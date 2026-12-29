/** Estudar a imagem antes de melhorar, nos Workers: as amostras em tamanho real e a cópia pequena para a cor e a luz. */
import { measureImage, sampleAreas, type ImageFeatures } from '../../core/image/analysis'
import { toneFixFor, type ToneFix } from '../../core/image/tone'
import { free, surfaceFrom } from './surface'

type Source = ImageBitmap | OffscreenCanvas

/** Cópia pequena, só para contar os tons. */
const TONE_SIDE = 256

export function studyImage(source: Source): ImageFeatures {
  return measureImage(
    sampleAreas(source.width, source.height).map(({ x, y, width, height }) => {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('Canvas indisponível.')
      context.drawImage(source, x, y, width, height, 0, 0, width, height)
      const pixels = context.getImageData(0, 0, width, height)
      canvas.width = canvas.height = 0
      return pixels
    }),
  )
}

export function studyTone(source: Source): ToneFix | null {
  const scale = Math.min(1, TONE_SIDE / Math.max(source.width, source.height))
  const small = surfaceFrom(source, source.width * scale, source.height * scale)
  try {
    return toneFixFor(small.context.getImageData(0, 0, small.canvas.width, small.canvas.height))
  } finally {
    free(small)
  }
}
