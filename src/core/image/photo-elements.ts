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

/* Nomes, para a lista e o leitor de tela */

const KIND_NAMES: Record<Exclude<PhotoElement['kind'], 'text'>, string> = { rect: 'Retângulo', ellipse: 'Elipse', line: 'Linha', arrow: 'Seta', draw: 'Desenho' }

export function elementName(element: PhotoElement, all: readonly PhotoElement[]): string {
  if (element.kind === 'text') return `Texto: ${element.text.replaceAll('\n', ' ').slice(0, 40) || 'vazio'}`
  const same = all.filter((item) => item.kind === element.kind)
  return same.length > 1 ? `${KIND_NAMES[element.kind]} ${same.indexOf(element) + 1}` : KIND_NAMES[element.kind]
}
