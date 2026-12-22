/** Degradê do PDF ("shading") recortado na forma, com as cores e a direção do desenho do Office. */
import { PDFDict, PDFName, PDFOperator, PDFOperatorNames, appendBezierCurve, appendQuadraticCurve, clip, closePath, concatTransformationMatrix, endPath, lineTo, moveTo, popGraphicsState, pushGraphicsState, rectangle, type PDFDocument, type PDFPage } from '@cantoo/pdf-lib'
import type { Gradient, Op } from '../../core/office/ops'
import { color } from '../pdf/draw'

type Shape = Extract<Op, { op: 'rect' | 'ellipse' | 'path' }>

/** Círculo por quatro curvas: a distância dos pontos de controle, em raios. */
const CIRCLE = 0.5523

function ellipsePath(width: number, height: number): string {
  const [rx, ry] = [width / 2, height / 2]
  const [cx, cy] = [rx * CIRCLE, ry * CIRCLE]
  return `M 0 ${ry} C 0 ${ry - cy} ${rx - cx} 0 ${rx} 0 C ${rx + cx} 0 ${width} ${ry - cy} ${width} ${ry} C ${width} ${ry + cy} ${rx + cx} ${height} ${rx} ${height} C ${rx - cx} ${height} 0 ${ry + cy} 0 ${ry} Z`
}

/** O contorno em operações do PDF. Os caminhos das formas só têm M, L, C, Q e Z, com tudo separado por espaço. */
function outlineOf(d: string): PDFOperator[] {
  return Array.from(d.matchAll(/([MLCQZ])([^MLCQZ]*)/g), ([, letter, rest]) => {
    const n = (rest ?? '').trim().split(/\s+/).map(Number)
    const at = (index: number) => n[index] ?? 0
    switch (letter) {
      case 'M':
        return moveTo(at(0), at(1))
      case 'L':
        return lineTo(at(0), at(1))
      case 'C':
        return appendBezierCurve(at(0), at(1), at(2), at(3), at(4), at(5))
      case 'Q':
        return appendQuadraticCurve(at(0), at(1), at(2), at(3))
      default:
        return closePath()
    }
  })
}

/** Em quantos trechos cada par de cores é dividido. */
const STEPS = 8

/**
 * A cor no meio do caminho, misturada pela quantidade de luz, como o Office: pelos números da cor, como o PDF faz
 * sozinho, o meio entre duas cores vivas sairia escuro.
 */
const mix = (from: readonly number[], to: readonly number[], share: number): number[] => from.map((value, index) => ((1 - share) * value ** 2.2 + share * (to[index] ?? 0) ** 2.2) ** (1 / 2.2))

/** As cores ao longo da reta, de 0 a 1. */
function ramp(doc: PDFDocument, stops: Gradient['stops']) {
  // Duas cores no mesmo ponto (mudança seca) precisam de posições crescentes no PDF.
  const list = stops.map((stop, index) => ({ color: stop.color, at: Math.min(1 - (stops.length - 1 - index) * 0.0001, stop.at + index * 0.0001) }))
  const [first] = list
  const last = list.at(-1)
  // A reta inteira precisa de cor: antes da primeira e depois da última, a delas.
  if (first && first.at > 0) list.unshift({ at: 0, color: first.color })
  if (last && last.at < 1) list.push({ at: 1, color: last.color })
  const rgb = (hex: string) => {
    const { red, green, blue } = color(hex)
    return [red, green, blue]
  }
  const points = list.flatMap((stop, index) => {
    const next = list[index + 1]
    const color = rgb(stop.color)
    if (!next) return [{ at: stop.at, color }]
    const count = next.at - stop.at > 0.01 ? STEPS : 1
    return Array.from({ length: count }, (_, step) => ({ at: stop.at + ((next.at - stop.at) * step) / count, color: mix(color, rgb(next.color), step / count) }))
  })
  const parts = points.slice(1).map((point, index) => ({ FunctionType: 2, Domain: [0, 1], C0: points[index]?.color ?? point.color, C1: point.color, N: 1 }))
  return doc.context.obj({ FunctionType: 3, Domain: [0, 1], Functions: parts, Bounds: points.slice(1, -1).map((stop) => stop.at), Encode: parts.flatMap(() => [0, 1]) })
}

export function drawGradient(doc: PDFDocument, page: PDFPage, shape: Shape, gradient: Gradient, height: number): void {
  const { width: w, height: h } = shape.op === 'path' ? (shape.box ?? { width: 0, height: 0 }) : shape
  if (w <= 0 || h <= 0) return
  const angle = (gradient.angle * Math.PI) / 180
  // Comprimento da reta que cobre a caixa inteira na direção pedida.
  const half = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2
  const [dx, dy] = [Math.cos(angle) * half, Math.sin(angle) * half]
  const [cx, cy] = [w / 2, h / 2]
  const { from } = gradient
  const [px, py] = [w * (from?.x ?? 0.5), h * (from?.y ?? 0.5)]
  const coords = from ? [px, py, 0, px, py, Math.hypot(Math.max(px, w - px), Math.max(py, h - py))] : [cx - dx, cy - dy, cx + dx, cy + dy]
  const shading = doc.context.register(doc.context.obj({ ShadingType: from ? 3 : 2, ColorSpace: 'DeviceRGB', Coords: coords, Function: ramp(doc, gradient.stops), Extend: [true, true] }))

  const { Resources } = page.node.normalizedEntries()
  const key = PDFName.of('Shading')
  const known = Resources.lookupMaybe(key, PDFDict)
  const list = known ?? doc.context.obj({})
  if (!known) Resources.set(key, list)
  const name = PDFName.of(`Sh${list.keys().length + 1}`)
  list.set(name, shading)

  const outline = shape.op === 'rect' ? [rectangle(0, 0, w, h)] : outlineOf(shape.op === 'path' ? shape.d : ellipsePath(w, h))
  // Origem no canto de cima da forma, com o eixo para baixo, como no desenho.
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, 0, -1, shape.x, height - shape.y), ...outline, clip(), endPath(), PDFOperator.of(PDFOperatorNames.ShadingFill, [name]), popGraphicsState())
}
