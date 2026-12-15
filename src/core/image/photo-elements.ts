/**
 * Elementos e áreas do Editar imagem na tela: criar, onde estão (em pixels do arquivo, com a moldura), mover e mudar
 * de tamanho. Funções puras: sem React nem DOM.
 */
import { contentInOutput, lengthForContent, lengthInContent, pointFromOutput, pointInContent, sizeFromContent, sizeInContent, textBox, type FramePlan, type HideRegion, type LineElement, type PhotoElement, type ShapeElement, type TextElement } from './photo-edit'

export interface Point {
  x: number
  y: number
}

/** Uma caixa em pixels do arquivo: centro, medidas e giro em graus. */
export interface Box extends Point {
  width: number
  height: number
  rotation: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const toOutput = (plan: FramePlan, x: number, y: number): Point => {
  const point = pointInContent(plan, x, y)
  return contentInOutput(plan, point.x, point.y)
}

/** Meio do quadro à mostra, em frações da foto: onde um elemento novo entra. */
export const frameCenter = (plan: FramePlan): Point => pointFromOutput(plan, plan.output.width / 2, plan.output.height / 2)

/* Novos: do tamanho do quadro à mostra, mesmo numa foto muito recortada */

export function newText(plan: FramePlan, id: string, offset = 0): TextElement {
  const { x, y } = pointFromOutput(plan, plan.output.width / 2, plan.output.height * Math.min(0.9, 0.5 + offset * 0.12))
  return { id, kind: 'text', text: 'Seu texto', x, y, size: lengthForContent(plan, 0.1), color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: '#000000', background: null, rotation: 0, opacity: 1 }
}

/** Traço novo, em parte do lado menor do quadro. */
export const PEN_SHARE = 0.012

export function newShape(plan: FramePlan, id: string, kind: ShapeElement['kind'], color: string): ShapeElement {
  const side = Math.min(plan.content.width, plan.content.height) * 0.4
  return { id, kind, ...frameCenter(plan), ...sizeFromContent(plan, side, side * 0.7), color, filled: false, thickness: lengthForContent(plan, PEN_SHARE), rotation: 0, opacity: 1 }
}

export function newLine(plan: FramePlan, id: string, kind: LineElement['kind'], color: string): LineElement {
  const { width, height } = plan.output
  const from = pointFromOutput(plan, width * 0.3, height * 0.6)
  const to = pointFromOutput(plan, width * 0.7, height * 0.4)
  return { id, kind, x1: from.x, y1: from.y, x2: to.x, y2: to.y, color, thickness: lengthForContent(plan, PEN_SHARE), opacity: 1 }
}

/** Área de esconder no meio do quadro. */
export function newRegionArea(plan: FramePlan): Pick<HideRegion, 'x' | 'y' | 'width' | 'height'> {
  const start = pointFromOutput(plan, plan.output.width * 0.35, plan.output.height * 0.35)
  const end = pointFromOutput(plan, plan.output.width * 0.65, plan.output.height * 0.65)
  return { x: start.x, y: start.y, width: end.x - start.x, height: end.y - start.y }
}

/* Onde estão */

function pointsBox(plan: FramePlan, points: readonly number[], padding: number): Box {
  const xs = points.filter((_, index) => index % 2 === 0)
  const ys = points.filter((_, index) => index % 2 === 1)
  const start = toOutput(plan, Math.min(...xs), Math.min(...ys))
  const end = toOutput(plan, Math.max(...xs), Math.max(...ys))
  return { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, width: end.x - start.x + padding, height: end.y - start.y + padding, rotation: 0 }
}

export function elementBox(plan: FramePlan, element: PhotoElement): Box {
  switch (element.kind) {
    case 'text':
      return { ...toOutput(plan, element.x, element.y), ...textBox(plan, element), rotation: element.rotation }
    case 'rect':
    case 'ellipse':
      return { ...toOutput(plan, element.x, element.y), ...sizeInContent(plan, element.width, element.height), rotation: element.rotation }
    case 'line':
    case 'arrow': {
      const from = toOutput(plan, element.x1, element.y1)
      const to = toOutput(plan, element.x2, element.y2)
      const height = lengthInContent(plan, element.thickness) * (element.kind === 'arrow' ? 4 : 1)
      return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, width: Math.hypot(to.x - from.x, to.y - from.y), height, rotation: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI }
    }
    case 'draw':
      return pointsBox(plan, element.points, lengthInContent(plan, element.thickness))
  }
}

export function regionBox(plan: FramePlan, { x, y, width, height }: Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>): Box {
  return { ...toOutput(plan, x + width / 2, y + height / 2), ...sizeInContent(plan, width, height), rotation: 0 }
}

/** O inverso: a caixa na tela vira a área na foto. */
export function regionFromBox(plan: FramePlan, box: Pick<Box, 'x' | 'y' | 'width' | 'height'>): Pick<HideRegion, 'x' | 'y' | 'width' | 'height'> {
  const start = pointFromOutput(plan, box.x - box.width / 2, box.y - box.height / 2)
  const size = sizeFromContent(plan, box.width, box.height)
  return { x: start.x, y: start.y, width: size.width, height: size.height }
}

/* Mover */

function shifted(element: PhotoElement, dx: number, dy: number): PhotoElement {
  if (element.kind === 'draw') return { ...element, points: element.points.map((value, index) => value + (index % 2 === 0 ? dx : dy)) }
  if ('x1' in element) return { ...element, x1: element.x1 + dx, y1: element.y1 + dy, x2: element.x2 + dx, y2: element.y2 + dy }
  return { ...element, x: element.x + dx, y: element.y + dy }
}

/** Leva o centro da caixa a um ponto do arquivo; ele nunca sai do quadro (senão não daria mais para pegar). */
function shiftTo(plan: FramePlan, box: Box, to: Point): Point {
  const from = pointFromOutput(plan, box.x, box.y)
  const target = pointFromOutput(plan, clamp(to.x, 0, plan.output.width), clamp(to.y, 0, plan.output.height))
  return { x: target.x - from.x, y: target.y - from.y }
}

export function moveElementTo(plan: FramePlan, element: PhotoElement, to: Point): PhotoElement {
  const { x, y } = shiftTo(plan, elementBox(plan, element), to)
  return shifted(element, x, y)
}

export function moveRegionTo<R extends Pick<HideRegion, 'x' | 'y' | 'width' | 'height'>>(plan: FramePlan, region: R, to: Point): R {
  const { x, y } = shiftTo(plan, regionBox(plan, region), to)
  return { ...region, x: region.x + x, y: region.y + y }
}

/* Mudar de tamanho */

export type Corner = 'nw' | 'ne' | 'sw' | 'se'

export const CORNERS: readonly Corner[] = ['nw', 'ne', 'se', 'sw']

/** Menor lado de uma forma ou área, em pixels do arquivo. */
const MIN_SIDE = 2

/**
 * O canto da caixa (girada ou não), em pixels do arquivo: onde a alça fica. Quem arrasta guarda a distância entre ele
 * e o ponto que o ponteiro pegou e a soma ao ponteiro: a alça tem 44 px de área de toque, e o canto não pula para
 * baixo do dedo no primeiro movimento.
 */
export function boxCorner({ x, y, width, height, rotation }: Box, corner: Corner): Point {
  const angle = (rotation * Math.PI) / 180
  const [dx, dy] = [((corner.endsWith('e') ? 1 : -1) * width) / 2, ((corner.startsWith('s') ? 1 : -1) * height) / 2]
  return { x: x + dx * Math.cos(angle) - dy * Math.sin(angle), y: y + dx * Math.sin(angle) + dy * Math.cos(angle) }
}

/** Puxa um canto até o ponto: o canto oposto fica parado, mesmo com a caixa girada. */
export function resizeBox(box: Box, corner: Corner, to: Point): Box {
  const angle = (box.rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const turn = (x: number, y: number): Point => ({ x: x * cos - y * sin, y: x * sin + y * cos })
  const signX = corner.endsWith('e') ? 1 : -1
  const signY = corner.startsWith('s') ? 1 : -1
  const opposite = turn((-signX * box.width) / 2, (-signY * box.height) / 2)
  const [dx, dy] = [to.x - (box.x + opposite.x), to.y - (box.y + opposite.y)]
  const width = Math.max(MIN_SIDE, signX * (dx * cos + dy * sin))
  const height = Math.max(MIN_SIDE, signY * (dy * cos - dx * sin))
  const center = turn((signX * width) / 2, (signY * height) / 2)
  return { ...box, x: box.x + opposite.x + center.x, y: box.y + opposite.y + center.y, width, height }
}

export function shapeFromBox(plan: FramePlan, element: ShapeElement, box: Box): ShapeElement {
  return { ...element, ...pointFromOutput(plan, box.x, box.y), ...sizeFromContent(plan, box.width, box.height) }
}

/** A letra cresce na mesma proporção em que o ponto se afasta do centro. */
export function scaleText(plan: FramePlan, element: TextElement, from: Point, to: Point): TextElement {
  const center = toOutput(plan, element.x, element.y)
  const before = Math.hypot(from.x - center.x, from.y - center.y)
  if (before < 1) return element
  const factor = Math.hypot(to.x - center.x, to.y - center.y) / before
  return { ...element, size: clamp(element.size * factor, lengthForContent(plan, TEXT_SHARE.min), lengthForContent(plan, TEXT_SHARE.max)) }
}

/** Letra, em parte do lado menor do quadro. */
export const TEXT_SHARE = { min: 0.02, max: 0.5 } as const

/** Onde está uma ponta da linha ou seta, em pixels do arquivo (com a moldura). */
export const lineEnd = (plan: FramePlan, element: LineElement, end: 1 | 2): Point => (end === 1 ? toOutput(plan, element.x1, element.y1) : toOutput(plan, element.x2, element.y2))

export const moveEnd = (plan: FramePlan, element: LineElement, end: 1 | 2, to: Point): LineElement => {
  const { x, y } = pointFromOutput(plan, clamp(to.x, 0, plan.output.width), clamp(to.y, 0, plan.output.height))
  return end === 1 ? { ...element, x1: x, y1: y } : { ...element, x2: x, y2: y }
}

/** Linha com outro comprimento ou direção, girando em torno do meio. */
export function lineFromBox(plan: FramePlan, element: LineElement, { x, y, width, rotation }: Box): LineElement {
  const angle = (rotation * Math.PI) / 180
  const [dx, dy] = [(Math.cos(angle) * width) / 2, (Math.sin(angle) * width) / 2]
  const from = pointFromOutput(plan, x - dx, y - dy)
  const to = pointFromOutput(plan, x + dx, y + dy)
  return { ...element, x1: from.x, y1: from.y, x2: to.x, y2: to.y }
}

/* Girar pela alça */

/** Ângulos em que o giro gruda sozinho (graus), e a distância até eles. */
const ANGLE_STOPS = [-180, -90, 0, 90, 180]
const ANGLE_PULL = 4
/** Com Shift, de quanto em quanto. */
export const ANGLE_STEP = 15

/** A direção do ponto visto do centro, em graus: 0 em cima, positiva no sentido do relógio. */
const directionOf = (center: Point, to: Point) => (Math.atan2(to.y - center.y, to.x - center.x) * 180) / Math.PI + 90

/** Gruda nos ângulos retos (ou, com Shift, de 15 em 15) e fica de −180 a 180. */
function snapAngle(raw: number, stepped: boolean): number {
  const angle = ((((raw + 180) % 360) + 360) % 360) - 180
  if (stepped) return normalizeAngle(Math.round(angle / ANGLE_STEP) * ANGLE_STEP)
  const stop = ANGLE_STOPS.find((value) => Math.abs(angle - value) <= ANGLE_PULL)
  return normalizeAngle(stop ?? Math.round(angle))
}

/** O giro (graus, positivo no sentido do relógio) da alça que fica acima do centro e foi levada até `to`. */
export const angleTo = (center: Point, to: Point, stepped = false): number => snapAngle(directionOf(center, to), stepped)

/**
 * O giro pela alça a partir do de antes (`start`): soma só o quanto o ponteiro girou em volta do centro desde `from`,
 * onde pegou a alça. Pegar fora do meio dela (a área de toque é maior que o círculo) não gira nada.
 */
export const turnBy = (center: Point, from: Point, to: Point, start: number, stepped = false): number => snapAngle(start + directionOf(center, to) - directionOf(center, from), stepped)

/** De −180 a 180, sem −0 (180 e −180 são o mesmo giro: fica 180). */
export function normalizeAngle(angle: number): number {
  const value = ((((angle + 180) % 360) + 360) % 360) - 180
  return value === -180 ? 180 : value === 0 ? 0 : value
}

/* Guias: ao arrastar, o centro gruda no meio do quadro e no centro dos outros */

export interface Guides {
  /** Posições (pixels do arquivo) das linhas verticais e horizontais que atraem o centro. */
  x: readonly number[]
  y: readonly number[]
}

export interface Snapped {
  point: Point
  /** As guias em que o ponto grudou, para mostrar na tela. */
  x: number | null
  y: number | null
}

function nearest(value: number, lines: readonly number[], tolerance: number): number | null {
  let best: number | null = null
  for (const line of lines) if (Math.abs(line - value) <= tolerance && (best === null || Math.abs(line - value) < Math.abs(best - value))) best = line
  return best
}

/** `tolerance` em pixels do arquivo (quem chama converte a distância da tela pelo zoom). */
export function snapToGuides(point: Point, guides: Guides, tolerance: number): Snapped {
  const x = nearest(point.x, guides.x, tolerance)
  const y = nearest(point.y, guides.y, tolerance)
  return { point: { x: x ?? point.x, y: y ?? point.y }, x, y }
}

/** O meio do quadro e o centro de cada outro elemento. */
export function guidesFor(plan: FramePlan, elements: readonly PhotoElement[], except: string | null): Guides {
  const centers = elements.filter((element) => element.id !== except).map((element) => elementBox(plan, element))
  return { x: [plan.output.width / 2, ...centers.map(({ x }) => x)], y: [plan.output.height / 2, ...centers.map(({ y }) => y)] }
}

/* Duplicar e ordem das camadas */

/** Cópia um pouco abaixo e à direita, para se ver que são dois; nunca travada. */
export function duplicateElement(plan: FramePlan, element: PhotoElement, id: string): PhotoElement {
  const box = elementBox(plan, element)
  const step = Math.min(plan.output.width, plan.output.height) * 0.04
  return moveElementTo(plan, { ...element, id, locked: false }, { x: box.x + step, y: box.y + step })
}

export type LayerMove = 'forward' | 'backward' | 'front' | 'back'

/** O último da lista fica por cima: "para a frente" anda um lugar para o fim; "para o topo", até o fim. */
export function moveLayer<E extends { id: string }>(items: readonly E[], id: string, move: LayerMove): E[] {
  const index = items.findIndex((item) => item.id === id)
  const item = items[index]
  if (!item) return [...items]
  const rest = items.filter((other) => other.id !== id)
  const target = { forward: index + 1, backward: index - 1, front: rest.length, back: 0 }[move]
  rest.splice(Math.min(rest.length, Math.max(0, target)), 0, item)
  return rest
}

/* Vários de uma vez */

/** Move todos juntos o mesmo tanto (pixels do arquivo); cada centro continua dentro do quadro. */
export function moveElementsBy(plan: FramePlan, elements: readonly PhotoElement[], dx: number, dy: number): PhotoElement[] {
  return elements.map((element) => {
    const box = elementBox(plan, element)
    return moveElementTo(plan, element, { x: box.x + dx, y: box.y + dy })
  })
}

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
}

/** O retângulo em pé que cobre a caixa, girada ou não (pixels do arquivo). */
export function boxBounds({ x, y, width, height, rotation }: Box): Bounds {
  const angle = (rotation * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
  const halfWidth = (width * cos + height * sin) / 2
  const halfHeight = (width * sin + height * cos) / 2
  return { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight }
}

/**
 * Alinhar: um elemento vai à ponta ou ao meio do quadro; vários, às pontas ou ao meio do conjunto (como nos programas
 * de desenho). Os travados ficam onde estão, mas contam no conjunto.
 */
export function alignElements(plan: FramePlan, elements: readonly PhotoElement[], edge: AlignEdge): PhotoElement[] {
  const all = elements.map((element) => ({ element, box: elementBox(plan, element) }))
  const sides = all.map(({ box }) => boxBounds(box))
  const frame: Bounds =
    all.length === 1
      ? { left: 0, right: plan.output.width, top: 0, bottom: plan.output.height }
      : { left: Math.min(...sides.map(({ left }) => left)), right: Math.max(...sides.map(({ right }) => right)), top: Math.min(...sides.map(({ top }) => top)), bottom: Math.max(...sides.map(({ bottom }) => bottom)) }
  return all.map(({ element, box }, index) => {
    const own = sides[index]
    if (element.locked || !own) return element
    const dx = edge === 'left' ? frame.left - own.left : edge === 'right' ? frame.right - own.right : edge === 'center' ? (frame.left + frame.right - own.left - own.right) / 2 : 0
    const dy = edge === 'top' ? frame.top - own.top : edge === 'bottom' ? frame.bottom - own.bottom : edge === 'middle' ? (frame.top + frame.bottom - own.top - own.bottom) / 2 : 0
    return moveElementTo(plan, element, { x: box.x + dx, y: box.y + dy })
  })
}

/* Nomes, para a lista e o leitor de tela */

const KIND_NAMES: Record<Exclude<PhotoElement['kind'], 'text'>, string> = { rect: 'Retângulo', ellipse: 'Elipse', line: 'Linha', arrow: 'Seta', draw: 'Desenho' }

export function elementName(element: PhotoElement, all: readonly PhotoElement[]): string {
  if (element.kind === 'text') return `Texto: ${element.text.replaceAll('\n', ' ').slice(0, 40) || 'vazio'}`
  // Pela ordem de criação (os nomes de id crescem), não pela das camadas: mudar a ordem não troca o nome de ninguém.
  const same = all.filter((item) => item.kind === element.kind).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
  return same.length > 1 ? `${KIND_NAMES[element.kind]} ${same.findIndex((item) => item.id === element.id) + 1}` : KIND_NAMES[element.kind]
}
