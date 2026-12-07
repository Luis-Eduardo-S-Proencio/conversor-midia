/** Elementos e marca d'água do Editar imagem, desenhados no quadro já no tamanho final. */
import { lengthInContent, pointInContent, sizeInContent, type DrawElement, type FramePlan, type LineElement, type PhotoElement, type ShapeElement, type TextElement, type WatermarkEdit } from '../../core/image/photo-edit'
import { fontOf } from '../../core/video/text'
import { decodeImage } from '../decode-image'
import { textFontLoader } from '../text-font-files'
import type { Surface } from './surface'

type Context = Surface['context']

const loadFont = textFontLoader((globalThis as { fonts?: FontFaceSet }).fonts)

const radians = (degrees: number) => (degrees * Math.PI) / 180

function drawText(context: Context, plan: FramePlan, item: TextElement): void {
  const size = lengthInContent(plan, item.size)
  const font = fontOf(item.font)
  const center = pointInContent(plan, item.x, item.y)
  context.translate(center.x, center.y)
  context.rotate(radians(item.rotation))
  context.font = `${font.weight ?? (item.bold ? 800 : 500)} ${size}px ${font.family}`
  context.textBaseline = 'middle'
  context.textAlign = item.align
  const lines = item.text.split('\n')
  const step = size * 1.2
  const widest = Math.max(...lines.map((line) => context.measureText(line).width))
  const left = -widest / 2
  if (item.background) {
    const pad = size * 0.35
    context.fillStyle = item.background
    context.beginPath()
    context.roundRect(left - pad, (-lines.length * step) / 2 - pad * 0.4, widest + pad * 2, lines.length * step + pad * 0.8, size * 0.2)
    context.fill()
  }
  const x = item.align === 'left' ? left : item.align === 'right' ? -left : 0
  for (const [index, line] of lines.entries()) {
    const y = (index - (lines.length - 1) / 2) * step
    if (item.outline) {
      context.strokeStyle = item.outline
      context.lineWidth = size * 0.14
      context.lineJoin = 'round'
      context.strokeText(line, x, y)
    }
    context.fillStyle = item.color
    context.fillText(line, x, y)
  }
}

function drawShape(context: Context, plan: FramePlan, item: ShapeElement): void {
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

function drawLine(context: Context, plan: FramePlan, item: LineElement): void {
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
  context.moveTo(0, 0)
  // A haste acaba dentro da ponta: a tampa redonda não passa do bico.
  context.lineTo(Math.max(0, length - head * 0.8), 0)
  context.stroke()
  if (head === 0) return
  context.beginPath()
  context.moveTo(length, 0)
  context.lineTo(length - head, -head * 0.5)
  context.lineTo(length - head, head * 0.5)
  context.closePath()
  context.fill()
}

/** Traço à mão: curvas que passam pelo meio de cada par de pontos, sem quinas. */
function drawStroke(context: Context, plan: FramePlan, item: DrawElement): void {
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

export async function drawElements({ context }: Surface, plan: FramePlan, elements: readonly PhotoElement[]): Promise<void> {
  for (const item of elements) {
    if (item.kind === 'text') await loadFont(item.font)
    context.save()
    context.globalAlpha = item.opacity
    if (item.kind === 'text') drawText(context, plan, item)
    else if (item.kind === 'draw') drawStroke(context, plan, item)
    else if ('x1' in item) drawLine(context, plan, item)
    else drawShape(context, plan, item)
    context.restore()
  }
}

/** Uma vez, no lugar pedido, ou repetida pela foto toda. */
export async function drawWatermark({ canvas, context }: Surface, edit: WatermarkEdit): Promise<void> {
  if (edit.mark === 'text') await loadFont(edit.font)
  const bitmap = edit.mark === 'image' && edit.image ? await decodeImage(edit.image) : null
  const width = (canvas.width * edit.scale) / 100
  let height: number
  let paint: () => void
  if (bitmap) {
    height = (width * bitmap.height) / bitmap.width
    paint = () => context.drawImage(bitmap, -width / 2, -height / 2, width, height)
  } else {
    const font = fontOf(edit.font)
    const css = (size: number) => `${font.weight ?? 700} ${size}px ${font.family}`
    context.font = css(100)
    height = Math.max(6, (100 * width) / Math.max(1, context.measureText(edit.text).width))
    paint = () => {
      context.font = css(height)
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = edit.color
      context.fillText(edit.text, 0, 0)
    }
  }
  const angle = radians(edit.rotation)
  const boxWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height
  const boxHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height
  const stamp = (x: number, y: number) => {
    context.save()
    context.globalAlpha = edit.opacity / 100
    context.imageSmoothingQuality = 'high'
    context.translate(x, y)
    context.rotate(-angle)
    paint()
    context.restore()
  }
  if (edit.layout === 'tile') {
    for (let row = 0, y = boxHeight * 0.8; y < canvas.height + boxHeight; row += 1, y += boxHeight * 1.8) {
      for (let x = row % 2 === 0 ? boxWidth * 0.7 : 0; x < canvas.width + boxWidth; x += boxWidth * 1.4) stamp(x, y)
    }
  } else {
    const margin = Math.min(canvas.width, canvas.height) * 0.03
    const [vertical, horizontal] = edit.place.split('-')
    const x = horizontal === 'left' ? margin + boxWidth / 2 : horizontal === 'right' ? canvas.width - margin - boxWidth / 2 : canvas.width / 2
    const y = vertical === 'top' ? margin + boxHeight / 2 : vertical === 'bottom' ? canvas.height - margin - boxHeight / 2 : canvas.height / 2
    stamp(x, y)
  }
  bitmap?.close()
}
