/**
 * Motor do Editar imagem: aplica a receita inteira de uma vez, na ordem fixa (giro e recorte, tamanho, cor, efeitos,
 * privacidade, elementos e bordas). A prévia usa o mesmo caminho, com a foto e o plano reduzidos.
 */
import { isFullCrop } from '../../core/image/crop'
import { blurPixels, pixelate } from '../../core/image/filters'
import { lookMatrix } from '../../core/image/look'
import { isUpright, orientationMatrix } from '../../core/image/orientation'
import { sizeInContent, watermarkApplies, type FramePlan, type HideRegion, type PhotoEdit } from '../../core/image/photo-edit'
import type { Dimensions } from '../../core/image/resize'
import { applyColorMatrix } from '../../core/video/effects'
import { createCanvas } from '../decode-image'
import { drawScaled } from '../draw-scaled'
import { drawElements, drawWatermark } from './draw-elements'
import { eachPixelRow, free, withPixels, type Surface } from './surface'

export interface PhotoSource {
  /** A foto decodificada, inteira ou reduzida. */
  image: ImageBitmap | OffscreenCanvas
  /** Medidas da foto inteira. */
  size: Dimensions
}

/** A parte da foto que aparece, já girada, pixel a pixel (sem reamostrar). */
function cutOut({ image }: PhotoSource, edit: PhotoEdit, { crop, oriented }: FramePlan): Surface {
  const turned = edit.orientation.quarterTurns % 2 === 1
  const shareX = (turned ? image.height : image.width) / oriented.width
  const shareY = (turned ? image.width : image.height) / oriented.height
  const surface = createCanvas(Math.max(1, Math.round(crop.width * shareX)), Math.max(1, Math.round(crop.height * shareY)))
  const [a, b, c, d, e, f] = orientationMatrix(edit.orientation, image)
  surface.context.setTransform(a, b, c, d, e - crop.x * shareX, f - crop.y * shareY)
  surface.context.drawImage(image, 0, 0)
  surface.context.setTransform(1, 0, 0, 1, 0, 0)
  return surface
}

/** Giro, recorte e tamanho: a foto nas medidas em que entra no quadro. */
function pictureOf(source: PhotoSource, edit: PhotoEdit, plan: FramePlan): Surface {
  const { width, height } = plan.picture
  const whole = isUpright(edit.orientation) && isFullCrop(plan.crop, plan.oriented)
  const cut = whole ? null : cutOut(source, edit, plan)
  if (cut && cut.canvas.width === width && cut.canvas.height === height) return cut
  const picture = createCanvas(width, height)
  drawScaled(cut?.canvas ?? source.image, picture.context, { x: 0, y: 0, width, height }, createCanvas)
  if (cut) free(cut)
  return picture
}

/** Desfoque no fim do controle, em fração do lado menor. */
const FULL_BLUR = 0.03
/** Acima disto, o desfoque é feito numa cópia menor: o resultado é o mesmo, com muito menos memória. */
const BLUR_PIXELS = 4_000_000
/** Raio (em pixels da cópia) que basta para o desfoque ficar liso. */
const BLUR_RADIUS = 4

function blurWhole(surface: Surface, amount: number): void {
  const { canvas, context } = surface
  const radius = (amount / 100) * FULL_BLUR * Math.min(canvas.width, canvas.height)
  const shrink = Math.max(1, radius / BLUR_RADIUS, Math.sqrt((canvas.width * canvas.height) / BLUR_PIXELS))
  const small = createCanvas(Math.max(1, Math.round(canvas.width / shrink)), Math.max(1, Math.round(canvas.height / shrink)))
  drawScaled(canvas, small.context, { x: 0, y: 0, width: small.canvas.width, height: small.canvas.height }, createCanvas)
  withPixels(small, (image) => blurPixels(image, Math.max(1, radius / shrink)))
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(small.canvas, 0, 0, canvas.width, canvas.height)
  free(small)
}

function hide({ canvas, context }: Surface, plan: FramePlan, region: HideRegion, strength: number): void {
  const size = sizeInContent(plan, region.width, region.height)
  const corner = sizeInContent(plan, region.x - plan.crop.x / plan.oriented.width, region.y - plan.crop.y / plan.oriented.height)
  // Para fora, até o pixel inteiro: nada da borda fica à mostra.
  const left = Math.floor(corner.width)
  const top = Math.floor(corner.height)
  const right = Math.ceil(corner.width + size.width)
  const bottom = Math.ceil(corner.height + size.height)
  const x = Math.max(0, left)
  const y = Math.max(0, top)
  const width = Math.min(canvas.width, right) - x
  const height = Math.min(canvas.height, bottom) - y
  if (width < 1 || height < 1) return
  const patch = createCanvas(width, height)
  if (region.mode === 'solid') {
    patch.context.fillStyle = region.color
    patch.context.fillRect(0, 0, width, height)
  } else {
    const pixels = context.getImageData(x, y, width, height)
    const side = Math.min(right - left, bottom - top)
    if (region.mode === 'pixelate') pixelate(pixels, Math.max(4, Math.round(side * (0.06 + strength * 0.2))))
    else {
      // O desfoque sozinho pode ser desfeito em parte: antes, um mosaico fino apaga o detalhe.
      pixelate(pixels, Math.max(3, Math.round(side * 0.05)))
      blurPixels(pixels, Math.max(2, side * (0.04 + strength * 0.14)))
    }
    patch.context.putImageData(pixels, 0, 0)
  }
  context.save()
  context.beginPath()
  if (region.ellipse) context.ellipse((left + right) / 2, (top + bottom) / 2, (right - left) / 2, (bottom - top) / 2, 0, 0, Math.PI * 2)
  else context.rect(left, top, right - left, bottom - top)
  context.clip()
  context.drawImage(patch.canvas, x, y)
  context.restore()
  free(patch)
}

/** A foto no quadro: com sobra em volta, sobre uma cor ou sobre ela mesma borrada. */
function inFrame(picture: Surface, edit: PhotoEdit, plan: FramePlan): Surface {
  const { content } = plan
  if (picture.canvas.width === content.width && picture.canvas.height === content.height) return picture
  const frame = createCanvas(content.width, content.height)
  const { context } = frame
  const banded = edit.size.mode === 'social' && edit.size.fit !== 'cover'
  // Reduzida dentro da moldura, a sobra é da cor dela.
  if (!banded || edit.size.fit === 'contain') {
    context.fillStyle = banded ? edit.size.color : edit.border.color
    context.fillRect(0, 0, content.width, content.height)
  } else {
    const small = createCanvas(96, Math.max(1, Math.round((96 * content.height) / content.width)))
    const { canvas } = picture
    const scale = Math.max(small.canvas.width / canvas.width, small.canvas.height / canvas.height)
    const [width, height] = [canvas.width * scale, canvas.height * scale]
    small.context.imageSmoothingQuality = 'high'
    small.context.drawImage(canvas, (small.canvas.width - width) / 2, (small.canvas.height - height) / 2, width, height)
    withPixels(small, (image) => blurPixels(image, 5))
    context.imageSmoothingQuality = 'high'
    context.drawImage(small.canvas, 0, 0, content.width, content.height)
    context.fillStyle = 'rgb(0 0 0 / 0.18)'
    context.fillRect(0, 0, content.width, content.height)
    free(small)
  }
  context.drawImage(picture.canvas, plan.picture.x, plan.picture.y)
  free(picture)
  return frame
}

function framed(content: Surface, edit: PhotoEdit, { border, output }: FramePlan): Surface {
  if (!border) return content
  const { line, radius, inner } = border
  const frame = createCanvas(output.width, output.height)
  const { context } = frame
  if (line > 0) {
    context.fillStyle = edit.border.color
    context.beginPath()
    context.roundRect(0, 0, output.width, output.height, radius > 0 ? radius + line : 0)
    context.fill()
  }
  // O corte vale só para a foto: preso no contexto, ele deixaria de fora o fundo branco que o JPG recebe depois.
  context.save()
  context.beginPath()
  context.roundRect(line, line, inner.width, inner.height, radius)
  context.clip()
  context.drawImage(content.canvas, border.x, border.y)
  context.restore()
  free(content)
  return frame
}

/** `onDrawn`: a foto original já foi lida e pode sair da memória. Quem recebe o canvas o libera. */
export async function renderPhoto(source: PhotoSource, edit: PhotoEdit, plan: FramePlan, onDrawn?: () => void): Promise<Surface> {
  let current = pictureOf(source, edit, plan)
  onDrawn?.()
  try {
    const matrix = lookMatrix(edit.look)
    if (matrix) eachPixelRow(current, (data) => applyColorMatrix(data, matrix))
    if (edit.blur > 0) blurWhole(current, edit.blur)
    for (const region of edit.regions) hide(current, plan, region, edit.strength / 100)
    current = inFrame(current, edit, plan)
    await drawElements(current, plan, edit.elements)
    if (watermarkApplies(edit.watermark)) await drawWatermark(current, edit.watermark)
    current = framed(current, edit, plan)
    return current
  } catch (error) {
    free(current)
    throw error
  }
}
