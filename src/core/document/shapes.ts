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
  /** Raio dos cantos arredondados (0 nas outras formas). */
  radius: number
  /** Triângulo pequeno: a ponta de uma seta. */
  triangle: boolean
  /** Contorno fechado: os quatro lados do retângulo foram desenhados. */
  closed: boolean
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

/** Pontos da curva entre as pontas dela: a barriga passa das pontas, e a forma sairia cortada sem eles. */
const CURVE_STEPS = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]

/** Ponto da curva (cúbica, com quatro pontos, ou quadrática, com três) em `t`, de 0 a 1. */
function pointOnCurve(points: ReadonlyArray<readonly [number, number]>, t: number): [number, number] {
  let level = points
  while (level.length > 1) level = level.slice(1).map((point, index) => [(level[index]?.[0] ?? 0) * (1 - t) + point[0] * t, (level[index]?.[1] ?? 0) * (1 - t) + point[1] * t] as const)
  return [level[0]?.[0] ?? 0, level[0]?.[1] ?? 0]
}

/** Separa o caminho em formas (uma por "moveTo") e reconhece retângulos. */
export function readShapes(data: ArrayLike<number>, matrix: Matrix): Shape[] {
  const shapes: Shape[] = []
  let points: Array<[number, number]> = []
  /** O contorno das curvas, só para medir a área ocupada. */
  let bulges: Array<[number, number]> = []
  let curves = 0
  let curveExtent = 0
  let closed = false

  const finish = () => {
    if (points.length > 1) shapes.push(describeShape(points, bulges, curves, curveExtent, closed))
    points = []
    bulges = []
    curves = 0
    curveExtent = 0
    closed = false
  }
  const add = (x: number, y: number) => points.push(applyMatrix(matrix, x, y))
  /** `controls`: os pontos de controle e, por último, o fim da curva. */
  const addCurve = (...controls: Array<readonly [number, number]>) => {
    const from = points.at(-1)
    const drawn = controls.map(([x, y]) => applyMatrix(matrix, x, y))
    const to = drawn.at(-1)
    if (!to) return
    points.push(to)
    curves += 1
    if (!from) return
    curveExtent = Math.max(curveExtent, Math.hypot(to[0] - from[0], to[1] - from[1]))
    for (const step of CURVE_STEPS) bulges.push(pointOnCurve([from, ...drawn], step))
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
        addCurve([at(1), at(2)], [at(3), at(4)], [at(5), at(6)])
        index += 7
        break
      case QUADRATIC:
        addCurve([at(1), at(2)], [at(3), at(4)])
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

/** Retângulo que cobre os pontos, sem espalhar a lista nos argumentos: um caminho pode ter centenas de milhares. */
function boundsOf(...lists: ReadonlyArray<ReadonlyArray<readonly [number, number]>>): Rect {
  const bounds = { x0: Number.POSITIVE_INFINITY, y0: Number.POSITIVE_INFINITY, x1: Number.NEGATIVE_INFINITY, y1: Number.NEGATIVE_INFINITY }
  for (const list of lists) {
    for (const [x, y] of list) {
      bounds.x0 = Math.min(bounds.x0, x)
      bounds.y0 = Math.min(bounds.y0, y)
      bounds.x1 = Math.max(bounds.x1, x)
      bounds.y1 = Math.max(bounds.y1, y)
    }
  }
  return bounds
}

/** Área do polígono (fórmula do cadarço), sem o sentido em que ele foi desenhado. */
function polygonArea(points: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0
  points.forEach(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length] ?? [x, y]
    sum += x * nextY - nextX * y
  })
  return Math.abs(sum) / 2
}

/** Distância do canto até onde a curva começa, ao longo da borda de cima ou da de baixo. */
function cornerRadius(points: ReadonlyArray<readonly [number, number]>, bounds: Rect): number {
  const onEdge = points.filter(([, y]) => y - bounds.y0 < 0.3 || bounds.y1 - y < 0.3)
  return Math.max(0, Math.min(...onEdge.map(([x]) => Math.min(x - bounds.x0, bounds.x1 - x))))
}

function describeShape(points: Array<[number, number]>, bulges: Array<[number, number]>, curves: number, curveExtent: number, closed: boolean): Shape {
  const bounds = boundsOf(points, bulges)
  const pairs = points.slice(1).map((point, index) => [points[index] ?? point, point] as const)
  const straight = curves === 0 && pairs.every(([from, to]) => isAxisAligned(from, to))
  const width = bounds.x1 - bounds.x0
  const height = bounds.y1 - bounds.y0
  // Todo ponto fica num dos cantos do contorno: é um retângulo. O PowerPoint põe mais pontos no meio dos lados:
  // aí quem diz é a área, igual à do contorno (um "L" também só tem lados retos).
  const cornered = points.every(([x, y]) => (x - bounds.x0 < 0.5 || bounds.x1 - x < 0.5) && (y - bounds.y0 < 0.5 || bounds.y1 - y < 0.5))
  const box = width * height
  const filled = box > 0 && Math.abs(polygonArea(points) - box) <= box * 0.02
  const rect = straight && (cornered || filled) && points.length >= 4 ? bounds : null
  // Cantos arredondados: curvas pequenas e, no resto do contorno, trechos retos.
  const straightLength = pairs.reduce((sum, [from, to]) => (isAxisAligned(from, to) ? sum + Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) : sum), 0)
  const rounded = curves >= 4 && curves <= 32 && width > 20 && height > 8 && curveExtent < Math.min(width, height) * 0.75 && straightLength > width + height
  const corners = new Set(points.map(([x, y]) => `${Math.round(x * 4)}:${Math.round(y * 4)}`))
  return { points, straight, rect, rounded, radius: rounded ? cornerRadius(points, bounds) : 0, triangle: curves === 0 && !straight && corners.size === 3, closed, bounds }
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
