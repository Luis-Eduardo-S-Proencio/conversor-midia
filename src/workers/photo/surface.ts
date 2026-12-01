/** Canvas dos Workers de imagem: criar, copiar, mexer nos pixels e liberar. */
import { createCanvas } from '../decode-image'

export type Surface = ReturnType<typeof createCanvas>

export function surfaceFrom(source: ImageBitmap | OffscreenCanvas, width = source.width, height = source.height): Surface {
  const surface = createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)))
  surface.context.imageSmoothingQuality = 'high'
  surface.context.drawImage(source, 0, 0, surface.canvas.width, surface.canvas.height)
  return surface
}

/** Zerar as medidas libera a memória do canvas na hora, sem esperar a coleta. */
export function free({ canvas }: Surface): void {
  canvas.width = canvas.height = 0
}

export function withPixels({ canvas, context }: Surface, work: (image: ImageData) => void): void {
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  work(image)
  context.putImageData(image, 0, 0)
}

const ROWS = 256

/** Conta pixel a pixel, em faixas: não copia a imagem inteira de uma vez. */
export function eachPixelRow({ canvas, context }: Surface, work: (data: Uint8ClampedArray) => void): void {
  for (let y = 0; y < canvas.height; y += ROWS) {
    const image = context.getImageData(0, y, canvas.width, Math.min(ROWS, canvas.height - y))
    work(image.data)
    context.putImageData(image, 0, y)
  }
}
