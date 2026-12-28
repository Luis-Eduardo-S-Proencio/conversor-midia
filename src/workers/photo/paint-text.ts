/** O texto do Editar imagem num contexto 2D: o mesmo desenho na tela, no arquivo e nos estilos prontos do painel. */
import type { TextElement } from '../../core/image/photo-edit'
import { TEXT_LOOK, canvasFont, layoutText, lineShare, type TextLayout, type TextPiece } from '../../core/image/text-shape'

type Context2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type PaintedText = Omit<TextElement, 'id' | 'kind' | 'x' | 'y' | 'size'>

/** Onde ficam os traços, a partir do meio da letra, e a grossura deles, em vezes o tamanho. */
const UNDERLINE = 0.42
const STRIKE = 0.02
const LINE_THICKNESS = 0.07

const channel = (hex: string, from: number) => Number.parseInt(hex.slice(from, from + 2), 16)

/** A cor entre duas, de 0 a 1. */
function mixed(from: string, to: string, share: number): string {
  const part = Math.min(1, Math.max(0, share))
  return `rgb(${[1, 3, 5].map((at) => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * part)).join(' ')})`
}

/** Quantos pixels da tela mede cada unidade do contexto: a sombra não acompanha a escala dele. */
function scaleOf(context: Context2D): number {
  const { a, b } = context.getTransform()
  return Math.hypot(a, b)
}

function eachPiece(context: Context2D, pieces: readonly TextPiece[], paint: (piece: TextPiece) => void): void {
  for (const piece of pieces) {
    context.save()
    context.translate(piece.x, piece.y)
    context.rotate(piece.angle)
    paint(piece)
    context.restore()
  }
}

/** As letras e os traços delas: primeiro todos os contornos, para o de uma letra não cobrir a vizinha. */
function paintLetters(context: Context2D, item: PaintedText, size: number, layout: TextLayout): void {
  const { pieces, width } = layout
  const heights = [...(item.underline ? [UNDERLINE * size] : []), ...(item.strike ? [STRIKE * size] : [])]
  const thickness = LINE_THICKNESS * size
  const lines = (piece: TextPiece, paint: (x: number, y: number, width: number, height: number) => void) => {
    for (const y of heights) {
      const share = lineShare(piece, y)
      if (piece.width > 0) paint((-piece.width / 2) * share, y - thickness / 2, piece.advance * share, thickness)
    }
  }
  if (item.outline || item.hollow) {
    context.strokeStyle = item.outline ?? item.color
    context.lineWidth = Math.max(0.5, (item.outlineWidth ?? TEXT_LOOK.outlineWidth) * size)
    context.lineJoin = 'round'
    eachPiece(context, pieces, (piece) => {
      context.strokeText(piece.text, 0, 0)
      lines(piece, (...box) => context.strokeRect(...box))
    })
  }
  if (item.hollow) return
  const { color, gradient } = item
  const curved = pieces.some(({ radius }) => radius !== 0)
  eachPiece(context, pieces, (piece) => {
    context.fillStyle = color
    if (gradient && curved) context.fillStyle = mixed(color, gradient, piece.share)
    else if (gradient) {
      const across = context.createLinearGradient(-width / 2 - piece.x, 0, width / 2 - piece.x, 0)
      across.addColorStop(0, color)
      across.addColorStop(1, gradient)
      context.fillStyle = across
    }
    context.fillText(piece.text, 0, 0)
    lines(piece, (...box) => context.fillRect(...box))
  })
}

function paintBlock(context: Context2D, item: PaintedText, size: number, layout: TextLayout): void {
  context.font = canvasFont(item, size)
  context.textBaseline = 'middle'
  context.textAlign = 'center'
  if (item.background) {
    const pad = size * 0.35
    const height = layout.height + pad * 0.8
    const radius = Math.min((item.backgroundRadius ?? TEXT_LOOK.backgroundRadius) * size, height / 2)
    context.save()
    context.globalAlpha *= item.backgroundOpacity ?? TEXT_LOOK.backgroundOpacity
    context.fillStyle = item.background
    context.beginPath()
    context.roundRect(-layout.width / 2 - pad, -height / 2, layout.width + pad * 2, height, radius)
    context.fill()
    context.restore()
  }
  if (item.shadow) {
    const { color, blur, distance } = item.shadow
    const scale = scaleOf(context)
    context.save()
    context.shadowColor = color
    context.shadowBlur = blur * size * 1.6 * scale
    context.shadowOffsetX = context.shadowOffsetY = distance * size * scale
    // Sem distância, é um brilho: uma passada só quase não aparece em volta da letra.
    for (let pass = distance === 0 ? 3 : 1; pass > 0; pass--) paintLetters(context, item, size, layout)
    context.restore()
  }
  paintLetters(context, item, size, layout)
}

function newLayer(width: number, height: number): { image: OffscreenCanvas | HTMLCanvasElement; context: Context2D } | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    const image = new OffscreenCanvas(width, height)
    const context = image.getContext('2d')
    return context && { image, context }
  }
  if (typeof document === 'undefined') return null
  const image = Object.assign(document.createElement('canvas'), { width, height })
  const context = image.getContext('2d')
  return context && { image, context }
}

/**
 * O texto em volta da origem do contexto, já no lugar e no giro dele, com a letra em `size` pixels. Meio
 * transparente, ele é montado à parte e entra de uma vez: senão, o contorno e a sombra apareceriam por dentro da letra.
 */
export function paintText(context: Context2D, item: PaintedText, size: number): void {
  const font = canvasFont(item, size)
  context.font = font
  const layout = layoutText(item, size, (text) => context.measureText(text).width)
  const alpha = context.globalAlpha
  if (alpha === 1 || (!item.outline && !item.shadow && !item.background)) return paintBlock(context, item, size, layout)
  const transform = context.getTransform()
  // Do centro até onde a sombra, o contorno e o fundo podem chegar.
  const reach = Math.ceil((Math.hypot(layout.width, layout.height) / 2 + size * 2) * scaleOf(context))
  const left = Math.max(0, Math.floor(transform.e) - reach)
  const top = Math.max(0, Math.floor(transform.f) - reach)
  const width = Math.min(context.canvas.width, Math.ceil(transform.e) + reach) - left
  const height = Math.min(context.canvas.height, Math.ceil(transform.f) + reach) - top
  if (width <= 0 || height <= 0) return
  const layer = newLayer(width, height)
  if (!layer) return paintBlock(context, item, size, layout)
  layer.context.setTransform(transform.a, transform.b, transform.c, transform.d, transform.e - left, transform.f - top)
  paintBlock(layer.context, item, size, layout)
  context.save()
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.drawImage(layer.image, left, top)
  context.restore()
  // O navegador demora a liberar um canvas solto: vazio, ele já não pesa.
  layer.image.width = layer.image.height = 0
}
