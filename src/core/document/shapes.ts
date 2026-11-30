/** Caminhos desenhados no PDF: retângulos, caixas arredondadas, molduras, bolinhas e linhas. */
import { applyMatrix, type Matrix, type Rect } from './geometry'

/** Retângulo mais fino que isto é uma linha (borda, sublinhado), não um fundo. */
const MAX_RULE_THICKNESS = 3
/** Faixa até esta grossura ainda é uma linha, se for bem comprida. */
const MAX_BAR_THICKNESS = 6

export function isRule(width: number, height: number): boolean {
  const thickness = Math.min(width, height)
  return thickness <= MAX_RULE_THICKNESS || (thickness <= MAX_BAR_THICKNESS && Math.max(width, height) > thickness * 40)
}

/** Linha mais curta que isto é enfeite. */
export const MIN_RULE_LENGTH = 4

export interface Shape {
  points: Array<[number, number]>
  /** Só segmentos na horizontal ou na vertical. */
  straight: boolean
  /** Retângulo fechado alinhado à página. */
  rect: Rect | null
  /** Retângulo de cantos arredondados. */
  rounded: boolean
  bounds: Rect
}

const MOVE = 0
const LINE = 1
const CURVE = 2
const QUADRATIC = 3
const CLOSE = 4

const isAxisAligned = (from: readonly [number, number], to: readonly [number, number]) => {
  const dx = Math.abs(from[0] - to[0])
  const dy = Math.abs(from[1] - to[1])
  return dx < 0.3 || dy < 0.3 || Math.min(dx, dy) / Math.max(dx, dy) < 0.005
}

/** Separa o caminho em formas (uma por "moveTo") e reconhece retângulos. */
export function readShapes(data: ArrayLike<number>, matrix: Matrix): Shape[] {
  const shapes: Shape[] = []
  let points: Array<[number, number]> = []
  let curves = 0
  let curveExtent = 0
  let closed = false

  const finish = () => {
    if (points.length > 1) shapes.push(describeShape(points, curves, curveExtent, closed))
    points = []
    curves = 0
    curveExtent = 0
    closed = false
  }
  const add = (x: number, y: number) => points.push(applyMatrix(matrix, x, y))
  const addCurve = (x: number, y: number) => {
    const from = points.at(-1)
    add(x, y)
    const to = points.at(-1)
    curves += 1
    if (from && to) curveExtent = Math.max(curveExtent, Math.hypot(to[0] - from[0], to[1] - from[1]))
  }

  let index = 0
  while (index < data.length) {
    const operator = data[index]
    const at = (offset: number) => data[index + offset] ?? 0
    switch (operator) {
      case MOVE:
        finish()
        add(at(1), at(2))
        index += 3
        break
      case LINE:
        add(at(1), at(2))
        index += 3
        break
      case CURVE:
        addCurve(at(5), at(6))
        index += 7
        break
      case QUADRATIC:
        addCurve(at(3), at(4))
        index += 5
        break
      case CLOSE: {
        closed = true
        const [first] = points
        if (first) points.push([...first])
        index += 1
        break
      }
      default:
        // Operador desconhecido: o resto do caminho não dá para ler.
        finish()
        return shapes
    }
  }
  finish()
  return shapes
}

function describeShape(points: Array<[number, number]>, curves: number, curveExtent: number, closed: boolean): Shape {
  const xs = points.map((point) => point[0])
  const ys = points.map((point) => point[1])
  const bounds = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
  const pairs = points.slice(1).map((point, index) => [points[index] ?? point, point] as const)
  const straight = curves === 0 && pairs.every(([from, to]) => isAxisAligned(from, to))
  const width = bounds.x1 - bounds.x0
  const height = bounds.y1 - bounds.y0
  // Todo ponto fica num dos cantos do contorno: é um retângulo.
  const cornered = points.every(([x, y]) => (x - bounds.x0 < 0.5 || bounds.x1 - x < 0.5) && (y - bounds.y0 < 0.5 || bounds.y1 - y < 0.5))
  const rect = straight && cornered && points.length >= 4 && (closed || points.length >= 4) ? bounds : null
  // Cantos arredondados: curvas pequenas e, no resto do contorno, trechos retos.
  const straightLength = pairs.reduce((sum, [from, to]) => (isAxisAligned(from, to) ? sum + Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) : sum), 0)
  const rounded = curves >= 4 && curves <= 32 && width > 20 && height > 8 && curveExtent < Math.min(width, height) * 0.75 && straightLength > width + height
  return { points, straight, rect, rounded, bounds }
}

/** Duas caixas, uma dentro da outra, pintadas juntas: é uma moldura (só a borda aparece). */
export function readRing(shapes: readonly Shape[]): { box: Rect; thickness: number } | null {
  const [a, b] = shapes
  if (shapes.length !== 2 || !a || !b || !(a.rect ?? a.rounded) || !(b.rect ?? b.rounded)) return null
  const [outer, inner] = a.bounds.x1 - a.bounds.x0 >= b.bounds.x1 - b.bounds.x0 ? [a.bounds, b.bounds] : [b.bounds, a.bounds]
  const offsets = [inner.x0 - outer.x0, inner.y0 - outer.y0, outer.x1 - inner.x1, outer.y1 - inner.y1]
  if (offsets.some((offset) => offset < -0.01 || offset > 6) || offsets.every((offset) => offset < 0.05)) return null
  const thickness = Math.max(...offsets)
  const half = thickness / 2
  return { box: { x0: outer.x0 + half, y0: outer.y0 + half, x1: outer.x1 - half, y1: outer.y1 - half }, thickness }
}

/** Pequeno e quase tão largo quanto alto: marcador de lista. */
export function isDot({ x0, y0, x1, y1 }: Rect): boolean {
  const width = x1 - x0
  const height = y1 - y0
  return width >= 1.8 && width <= 8 && height >= 1.8 && height <= 8 && Math.abs(width - height) <= Math.max(width, height) * 0.2
}
