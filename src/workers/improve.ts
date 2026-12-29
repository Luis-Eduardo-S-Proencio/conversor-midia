/** Melhorar imagem no Worker: ruído, ampliação e nitidez, nesta ordem, por cálculo. */
import type { DetailView } from '../core/image/detail'
import { detailArea } from '../core/image/detail'
import { DENOISE_REACH, FLATTEN_REACH, denoise, flattenColors, sharpen, sharpenReach } from '../core/image/filters'
import { improveSource, improvedSize, upscaleSteps, type ImproveSettings, type PixelArea } from '../core/image/improve'
import { createCanvas } from './decode-image'
import { applyTone } from '../core/image/tone'
import { eachPixelRow, free, inBands, surfaceFrom, type Surface } from './photo/surface'

function sharpenSurface(surface: Surface, amount: number, radius: number, limited: boolean): void {
  inBands(surface, sharpenReach(radius), (image) => sharpen(image, amount, radius, limited))
}

/** Devolve a superfície melhorada (a mesma ou outra; a recebida é liberada quando não é a devolvida). */
export function improve(surface: Surface, { denoise: noise, flatten = 0, factor, crisp, sharpen: amount, radius, limited = false, tone }: ImproveSettings): Surface {
  // Antes de ampliar: depois, o grão viraria mancha, maior e mais difícil de separar do detalhe.
  if (noise > 0) inBands(surface, DENOISE_REACH, (image) => denoise(image, noise))
  if (flatten > 0) inBands(surface, FLATTEN_REACH, (image) => flattenColors(image, flatten))
  let current = surface
  for (const step of upscaleSteps(factor)) {
    const larger = surfaceFrom(current.canvas, current.canvas.width * step, current.canvas.height * step)
    free(current)
    if (crisp > 0) sharpenSurface(larger, crisp, step >= 1.5 ? 1.5 : 1, limited)
    current = larger
  }
  if (amount > 0) sharpenSurface(current, amount, radius, limited)
  if (tone) eachPixelRow(current, (data) => applyTone(data, tone))
  return current
}

export interface Detail {
  before: ImageBitmap
  after: ImageBitmap
  /** Medidas do resultado inteiro. */
  width: number
  height: number
  /** A parte mostrada, nele. */
  area: PixelArea
}

/** Copia uma parte da imagem (em medidas dela, que podem ser quebradas) para um pedaço do tamanho pedido. */
export function cutOut(source: ImageBitmap | OffscreenCanvas, from: PixelArea, width: number, height: number): ImageBitmap {
  const tile = createCanvas(width, height)
  tile.context.imageSmoothingQuality = 'high'
  tile.context.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, width, height)
  return tile.canvas.transferToImageBitmap()
}

/** Um pedaço do resultado em tamanho real, antes e depois, sem melhorar a imagem inteira. */
export function improveDetail(source: ImageBitmap, settings: ImproveSettings, view: DetailView): Detail {
  const size = improvedSize(source, settings.factor)
  const area = detailArea(size, view)
  const from = improveSource(source, settings, area)
  const piece = createCanvas(from.width, from.height)
  piece.context.drawImage(source, from.x, from.y, from.width, from.height, 0, 0, from.width, from.height)
  const improved = improve(piece, settings)
  const { factor } = settings
  const inside = { x: area.x - from.x * factor, y: area.y - from.y * factor, width: area.width, height: area.height }
  const after = cutOut(improved.canvas, inside, area.width, area.height)
  free(improved)
  // Antes: a foto como está, só mostrada maior quando há ampliação.
  const before = cutOut(source, { x: area.x / factor, y: area.y / factor, width: area.width / factor, height: area.height / factor }, area.width, area.height)
  return { before, after, width: size.width, height: size.height, area }
}
