/**
 * Elementos e marca d'água do Editar imagem, pintados num contexto 2D. O mesmo código no Worker (arquivo final, no
 * quadro em tamanho real) e na tela (a camada por cima da prévia, desenhada na hora, sem esperar o Worker): por isso
 * aqui não há nada só de Worker (abrir arquivo, carregar fonte). Quem chama já carregou as fontes e o logo.
 */
import { lengthInContent, pointInContent, sizeInContent, type DrawElement, type FramePlan, type LineElement, type PhotoElement, type ShapeElement, type TextElement, type WatermarkEdit } from '../../core/image/photo-edit'
import type { Dimensions } from '../../core/image/resize'
import { fontOf } from '../../core/video/text'
import { paintText } from './paint-text'
import { stampCenter, stampSize, tileCenters } from '../../core/image/watermark'

export type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const radians = (degrees: number) => (degrees * Math.PI) / 180

function placeText(context: Context2D, plan: FramePlan, item: TextElement): void {
  const center = pointInContent(plan, item.x, item.y)
  context.translate(center.x, center.y)
  context.rotate(radians(item.rotation))
  paintText(context, item, lengthInContent(plan, item.size))
}

function paintShape(context: Context2D, plan: FramePlan, item: ShapeElement): void {
  const center = pointInContent(plan, item.x, item.y)
  const { width, height } = sizeInContent(plan, item.width, item.height)
  context.translate(center.x, center.y)
  context.rotate(radians(item.rotation))
  context.beginPath()
  if (item.kind === 'ellipse') context.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI * 2)
  else context.rect(-width / 2, -height / 2, width, height)
  if (item.filled) {
    context.fillStyle = item.color
    context.fill()
    return
  }
  context.strokeStyle = item.color
  context.lineWidth = Math.max(1, lengthInContent(plan, item.thickness))
  context.lineJoin = 'round'
  context.stroke()
}

/** Ponta da seta, em vezes a espessura; numa seta curta, no máximo esta parte dela. */
const HEAD_LENGTH = 4
const HEAD_SHARE = 0.6

function paintLine(context: Context2D, plan: FramePlan, item: LineElement): void {
  const from = pointInContent(plan, item.x1, item.y1)
  const to = pointInContent(plan, item.x2, item.y2)
  const thickness = Math.max(1, lengthInContent(plan, item.thickness))
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  context.translate(from.x, from.y)
  context.rotate(Math.atan2(to.y - from.y, to.x - from.x))
  context.strokeStyle = context.fillStyle = item.color
  context.lineWidth = thickness
  context.lineCap = 'round'
  const head = item.kind === 'arrow' ? Math.min(thickness * HEAD_LENGTH, length * HEAD_SHARE) : 0
  context.beginPath()
  if (head === 0) {
    context.moveTo(0, 0)
    context.lineTo(length, 0)
    context.stroke()
    return
  }
  // A haste e a ponta numa forma só: pintadas uma sobre a outra, o encontro escurecia com a seta meio transparente.
  const neck = length - head
  context.arc(0, 0, thickness / 2, Math.PI / 2, (Math.PI * 3) / 2)
  context.lineTo(neck, -thickness / 2)
  context.lineTo(neck, -head / 2)
  context.lineTo(length, 0)
  context.lineTo(neck, head / 2)
  context.lineTo(neck, thickness / 2)
  context.closePath()
  context.fill()
}

/** Traço à mão: curvas que passam pelo meio de cada par de pontos, sem quinas. */
function paintStroke(context: Context2D, plan: FramePlan, item: DrawElement): void {
  const points: Array<{ x: number; y: number }> = []
  for (let index = 0; index + 1 < item.points.length; index += 2) points.push(pointInContent(plan, item.points[index] ?? 0, item.points[index + 1] ?? 0))
  const [first] = points
  const last = points.at(-1)
  if (!first || !last) return
  const thickness = Math.max(1, lengthInContent(plan, item.thickness))
  context.beginPath()
  // Só um toque: um ponto (uma linha de comprimento zero não aparece).
  if (points.every(({ x, y }) => x === first.x && y === first.y)) {
    context.fillStyle = item.color
    context.arc(first.x, first.y, thickness / 2, 0, Math.PI * 2)
    context.fill()
    return
  }
  context.strokeStyle = item.color
  context.lineWidth = thickness
  context.lineCap = context.lineJoin = 'round'
  context.moveTo(first.x, first.y)
  for (const [index, point] of points.slice(1, -1).entries()) {
    const next = points[index + 2] ?? point
    context.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2)
  }
  context.lineTo(last.x, last.y)
  context.stroke()
}

/** Os elementos, na ordem da lista (o último fica por cima), no quadro de `plan`. */
export function paintElements(context: Context2D, plan: FramePlan, elements: readonly PhotoElement[]): void {
  for (const item of elements) {
    context.save()
    context.globalAlpha = item.opacity
    if (item.kind === 'text') placeText(context, plan, item)
    else if (item.kind === 'draw') paintStroke(context, plan, item)
    else if ('x1' in item) paintLine(context, plan, item)
    else paintShape(context, plan, item)
    context.restore()
  }
}

/** A fonte da marca de texto, no tamanho pedido. */
function watermarkFont(edit: Pick<WatermarkEdit, 'font'>, size: number): string {
  const font = fontOf(edit.font)
  return `${font.weight ?? 700} ${size}px ${font.family}`
}

/** Altura ÷ largura do texto da marca, medido na fonte dela (já carregada). */
export function textProportion(context: Context2D, edit: Pick<WatermarkEdit, 'font' | 'text'>): number {
  context.save()
  context.font = watermarkFont(edit, 100)
  const width = context.measureText(edit.text).width
  context.restore()
  return 100 / Math.max(1, width)
}

export interface WatermarkLogo {
  image: CanvasImageSource
  width: number
  height: number
}

/** Uma vez, no lugar pedido, ou repetida pela foto toda, no quadro `area` (sem a moldura). */
export function paintWatermark(context: Context2D, area: Dimensions, edit: WatermarkEdit, logo: WatermarkLogo | null): void {
  const natural = logo ? logo.height / logo.width : textProportion(context, edit)
  const stamp = stampSize(area, edit, natural)
  const fontSize = stamp.width * natural
  const paint = logo
    ? () => context.drawImage(logo.image, -stamp.width / 2, -stamp.height / 2, stamp.width, stamp.height)
    : () => {
        context.scale(1, stamp.height / fontSize)
        context.font = watermarkFont(edit, fontSize)
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillStyle = edit.color
        context.fillText(edit.text, 0, 0)
      }
  const angle = radians(edit.rotation)
  const centers = edit.layout === 'tile' ? tileCenters(area, stamp) : [stampCenter(area, edit, stamp)]
  for (const { x, y } of centers) {
    context.save()
    context.globalAlpha = edit.opacity / 100
    context.imageSmoothingQuality = 'high'
    context.translate(x, y)
    // Positiva sobe para a direita: no canvas, o giro positivo desce.
    context.rotate(-angle)
    paint()
    context.restore()
  }
}
