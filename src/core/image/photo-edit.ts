/**
 * Editar imagem: tudo o que muda numa foto, guardado como uma receita que se aplica de uma vez ao exportar, sempre
 * nesta ordem: giro e recorte, tamanho, cor, efeitos, privacidade, elementos e bordas.
 *
 * Elementos e áreas escondidas ficam em frações da foto inteira, já girada: recortar ou mudar o tamanho depois não
 * tira nada do lugar (o rosto escondido continua escondido). Funções puras: sem React nem DOM.
 */
import type { TextFontId } from '../video/text'
import { fullCrop, isFullCrop, type CropRect } from './crop'
import type { HideMode } from './filters'
import { NEUTRAL_LOOK, lookMatrix, type PhotoLook } from './look'
import { UPRIGHT, isUpright, orientedDimensions, type Orientation, type OrientationStep } from './orientation'
import type { Dimensions } from './resize'
import { ORIGINAL_SIZE, placeInSize, type SizeEdit } from './size-edit'
import { TEXT_LOOK, measuredText } from './text-shape'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface HideRegion extends Rect {
  id: string
  mode: HideMode
  color: string
  ellipse: boolean
}

export interface TextElement {
  id: string
  kind: 'text'
  text: string
  /** Centro. */
  x: number
  y: number
  /** Letra, em fração do lado menor da foto. */
  size: number
  color: string
  font: TextFontId
  bold: boolean
  align: 'left' | 'center' | 'right'
  outline: string | null
  background: string | null
  /* Aparência de 28/12/2026: sem o campo, vale o comum (`TEXT_LOOK`), como nos textos de antes. */
  italic?: boolean
  underline?: boolean
  strike?: boolean
  /** Tudo em maiúsculas, sem mudar o que foi escrito. */
  upper?: boolean
  /** Espaço a mais entre as letras e altura da linha, em vezes o tamanho da letra. */
  spacing?: number
  leading?: number
  /** De −1 (arco para baixo) a 1 (para cima). */
  curve?: number
  /** A segunda cor: as letras vão de `color` até ela, da esquerda para a direita. */
  gradient?: string | null
  /** Só o contorno (na cor dele ou, sem ele, na do texto). */
  hollow?: boolean
  outlineWidth?: number
  /** Desfoque e distância em vezes o tamanho da letra; sem distância, um brilho em volta. */
  shadow?: { color: string; blur: number; distance: number } | null
  backgroundOpacity?: number
  backgroundRadius?: number
  rotation: number
  opacity: number
  /** Travado no lugar: na prévia, só se escolhe (não se arrasta). */
  locked?: boolean
}

export interface ShapeElement {
  id: string
  kind: 'rect' | 'ellipse'
  /** Centro. */
  x: number
  y: number
  width: number
  height: number
  color: string
  /** Pintada por dentro; sem isso, só o contorno. */
  filled: boolean
  /** Espessura do traço, em fração do lado menor da foto. */
  thickness: number
  rotation: number
  opacity: number
  /** Travado no lugar: na prévia, só se escolhe (não se arrasta). */
  locked?: boolean
}

export interface LineElement {
  id: string
  kind: 'line' | 'arrow'
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  thickness: number
  opacity: number
  /** Travado no lugar: na prévia, só se escolhe (não se arrasta). */
  locked?: boolean
}

export interface DrawElement {
  id: string
  kind: 'draw'
  /** x e y alternados. */
  points: readonly number[]
  color: string
  thickness: number
  opacity: number
  /** Travado no lugar: na prévia, só se escolhe (não se arrasta). */
  locked?: boolean
}

export type PhotoElement = TextElement | ShapeElement | LineElement | DrawElement

export interface BorderEdit {
  shape: 'rect' | 'rounded' | 'circle'
  /** Arredondamento, de 1 a 50 (% do lado menor). */
  radius: number
  /** Espessura, de 0 a 25 (% do lado menor). */
  width: number
  color: string
}

/** A foto dentro da moldura: quanto é ampliada e onde fica no espaço que sobra (ou falta) em volta dela. */
export interface Framing {
  /** 1 é a foto como o recorte e o tamanho a deixam; menor que 1, sobra moldura em volta. */
  zoom: number
  /** De 0 (a borda esquerda ou de cima da foto encosta na da moldura) a 1 (a direita ou a de baixo). */
  x: number
  y: number
}

export interface WatermarkEdit {
  on: boolean
  mark: 'text' | 'image'
  text: string
  image: File | null
  font: TextFontId
  color: string
  /** De 5 a 100. */
  opacity: number
  /** Largura, em % da foto. */
  scale: number
  /** Manter a proporção do texto ou do logo; desligado, a altura é `stretch`% da natural. */
  keepRatio: boolean
  stretch: number
  /** Inclinação em graus, de −180 a 180; positiva sobe para a direita. */
  rotation: number
  layout: 'single' | 'tile'
  /**
   * Onde fica, uma vez só: de 0 a 100 no espaço que sobra em volta dela, dentro da margem (0 encosta na esquerda ou
   * no alto, 100 na direita ou embaixo). Assim, mudar o tamanho ou a inclinação não a tira da foto nem do canto.
   */
  x: number
  y: number
}

/** O que pode valer para uma foto ou para todas. */
export interface SharedEdit {
  orientation: Orientation
  size: SizeEdit
  look: PhotoLook
  /** Desfoque da foto inteira, de 0 a 100. */
  blur: number
  watermark: WatermarkEdit
  border: BorderEdit
}

/** O que depende do que aparece em cada foto. */
export interface PhotoContent {
  /** Em pixels da foto já girada; `null` = inteira. */
  crop: CropRect | null
  regions: readonly HideRegion[]
  /** Intensidade do mosaico e do desfoque das áreas, de 0 a 100. */
  strength: number
  elements: readonly PhotoElement[]
  /** Só vale com moldura ou cantos. */
  framing: Framing
}

export interface PhotoEdit extends SharedEdit, PhotoContent {}

export const NO_BORDER: BorderEdit = { shape: 'rect', radius: 12, width: 0, color: '#ffffff' }

export const NO_WATERMARK: WatermarkEdit = { on: false, mark: 'text', text: '© Seu nome', image: null, font: 'inter', color: '#ffffff', opacity: 60, scale: 30, keepRatio: true, stretch: 100, rotation: 0, layout: 'single', x: 100, y: 100 }

export const NEUTRAL_SHARED: SharedEdit = { orientation: UPRIGHT, size: ORIGINAL_SIZE, look: NEUTRAL_LOOK, blur: 0, watermark: NO_WATERMARK, border: NO_BORDER }

export const CENTERED: Framing = { zoom: 1, x: 0.5, y: 0.5 }

export const FRAMING_ZOOM = { min: 0.2, max: 4 } as const

export const NEUTRAL_CONTENT: PhotoContent = { crop: null, regions: [], strength: 50, elements: [], framing: CENTERED }

export const NEUTRAL_EDIT: PhotoEdit = { ...NEUTRAL_SHARED, ...NEUTRAL_CONTENT }

/* Plano: onde cada coisa cai no arquivo */

export interface FramePlan {
  /** A foto inteira, já girada. */
  oriented: Dimensions
  /** A parte dela que aparece, em pixels. */
  crop: CropRect
  /** O quadro (sem a moldura) e onde a parte da foto entra nele. */
  content: Dimensions
  picture: Rect
  /**
   * Moldura: espessura, raio dos cantos de dentro, a parte do quadro que fica e onde ele começa no arquivo. `room`: o
   * espaço livre em volta da foto dentro dela (negativo quando a foto passa da moldura).
   */
  border: { line: number; radius: number; inner: Dimensions; x: number; y: number; room: { x: number; y: number } } | null
  output: Dimensions
}

export const borderApplies = ({ shape, width }: BorderEdit) => shape !== 'rect' || width > 0

/** De um lado: que parte da foto aparece na moldura e onde ela entra. */
function framedSide(start: number, length: number, picture: number, inner: number, zoom: number, place: number) {
  const scaled = picture * zoom
  const offset = (inner - scaled) * place
  const from = Math.round(Math.max(0, offset))
  const size = Math.max(1, Math.round(Math.min(inner, offset + scaled)) - from)
  const first = Math.round((Math.max(0, -offset) / scaled) * length)
  const count = Math.min(length - first, Math.max(1, Math.round((size / scaled) * length)))
  return { crop: { start: start + first, length: count }, picture: { start: from, length: size } }
}

/** Ampliada ou fora do meio, o quadro passa a ser o de dentro da moldura, e a foto entra nele já na parte que aparece. */
function moveInFrame({ crop, picture }: Pick<FramePlan, 'crop' | 'picture'>, inner: Dimensions, { zoom, x, y }: Framing): Pick<FramePlan, 'crop' | 'content' | 'picture'> {
  const across = framedSide(crop.x, crop.width, picture.width, inner.width, zoom, x)
  const down = framedSide(crop.y, crop.height, picture.height, inner.height, zoom, y)
  return {
    crop: { x: across.crop.start, y: down.crop.start, width: across.crop.length, height: down.crop.length },
    content: inner,
    picture: { x: across.picture.start, y: down.picture.start, width: across.picture.length, height: down.picture.length },
  }
}

const clampTo = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** A foto arrastada (px do arquivo) e ampliada dentro da moldura; sem espaço numa direção, ela não anda nela. */
export function dragInFrame(plan: FramePlan, from: Framing, dx: number, dy: number, factor = 1): Framing {
  const room = plan.border?.room
  const place = (value: number, moved: number, space: number) => (Math.abs(space) < 1 ? value : clampTo(value + moved / space, 0, 1))
  return { zoom: clampTo(from.zoom * factor, FRAMING_ZOOM.min, FRAMING_ZOOM.max), x: room ? place(from.x, dx, room.x) : from.x, y: room ? place(from.y, dy, room.y) : from.y }
}

/** `source`: medidas da foto decodificada, antes do giro. */
export function framePlan(source: Dimensions, edit: Pick<PhotoEdit, 'orientation' | 'crop' | 'size' | 'border'> & Partial<Pick<PhotoEdit, 'framing'>>): FramePlan {
  const oriented = orientedDimensions(source, edit.orientation)
  const { crop, content, picture } = placeInSize(edit.crop ?? fullCrop(oriented), edit.size)
  if (!borderApplies(edit.border)) return { oriented, crop, content, picture, border: null, output: content }
  const { shape, width, radius } = edit.border
  const side = Math.min(content.width, content.height)
  const line = Math.round((side * width) / 100)
  const inner = shape === 'circle' ? { width: side, height: side } : content
  const corner = { rect: 0, rounded: (side * radius) / 100, circle: side / 2 }[shape]
  const framing = edit.framing ?? CENTERED
  const centered = framing.zoom === 1 && framing.x === 0.5 && framing.y === 0.5
  const placed = centered ? { crop, content, picture } : moveInFrame({ crop, picture }, inner, framing)
  const room = { x: inner.width - picture.width * framing.zoom, y: inner.height - picture.height * framing.zoom }
  return {
    oriented,
    ...placed,
    border: { line, radius: corner, inner, x: line - Math.floor((placed.content.width - inner.width) / 2), y: line - Math.floor((placed.content.height - inner.height) / 2), room },
    output: { width: inner.width + line * 2, height: inner.height + line * 2 },
  }
}

/**
 * Maior área (em pixels) de uma prévia do Editar imagem e da cópia da foto que fica aberta para ela: o Safari do
 * iPhone não desenha canvas maiores que isto, e uma foto de 12 MP cabe inteira.
 */
export const PREVIEW_MAX_PIXELS = 16_777_216

/** Escala da prévia: o maior lado até `side`, nunca maior que o arquivo nem acima da área máxima. */
export function previewScale({ output }: FramePlan, side: number): number {
  return Math.min(1, side / Math.max(output.width, output.height), Math.sqrt(PREVIEW_MAX_PIXELS / (output.width * output.height)))
}

/**
 * Quanto da resolução da foto original (de 0 a 1) a prévia nesta escala usa: abaixo disso, a cópia aberta seria
 * ampliada e a prévia borraria (no zoom, ou num recorte pequeno).
 */
export function previewSourceShare(plan: FramePlan, scale: number): number {
  return Math.min(1, scale * Math.max(plan.picture.width / plan.crop.width, plan.picture.height / plan.crop.height))
}

/** O mesmo plano numa prévia menor: as contas não mudam, só a escala. */
export function scalePlan(plan: FramePlan, scale: number): FramePlan {
  if (scale === 1) return plan
  const side = (value: number) => Math.max(1, Math.round(value * scale))
  const size = ({ width, height }: Dimensions): Dimensions => ({ width: side(width), height: side(height) })
  const place = ({ x, y }: { x: number; y: number }) => ({ x: Math.round(x * scale), y: Math.round(y * scale) })
  const inner = plan.border && size(plan.border.inner)
  const line = plan.border ? Math.round(plan.border.line * scale) : 0
  return {
    ...plan,
    content: size(plan.content),
    picture: { ...place(plan.picture), ...size(plan.picture) },
    border: plan.border && inner && { line, radius: plan.border.radius * scale, inner, ...place(plan.border), room: { x: plan.border.room.x * scale, y: plan.border.room.y * scale } },
    output: inner ? { width: inner.width + line * 2, height: inner.height + line * 2 } : size(plan.output),
  }
}

/** Quantos pixels do quadro vale cada pixel da foto, em cada direção. */
const pictureScale = ({ crop, picture }: Pick<FramePlan, 'crop' | 'picture'>) => ({ x: picture.width / crop.width, y: picture.height / crop.height })

/** Medida em fração do lado menor da foto → pixels do quadro (na média das duas direções: a letra não deforma). */
export function lengthInContent(plan: FramePlan, fraction: number): number {
  const scale = pictureScale(plan)
  return fraction * Math.min(plan.oriented.width, plan.oriented.height) * Math.sqrt(scale.x * scale.y)
}

/** Ponto da foto (frações) → pixels do quadro. */
export function pointInContent(plan: FramePlan, x: number, y: number): { x: number; y: number } {
  const scale = pictureScale(plan)
  return { x: plan.picture.x + (x * plan.oriented.width - plan.crop.x) * scale.x, y: plan.picture.y + (y * plan.oriented.height - plan.crop.y) * scale.y }
}

/** Largura e altura em frações da foto → pixels do quadro. */
export function sizeInContent(plan: FramePlan, width: number, height: number): Dimensions {
  const scale = pictureScale(plan)
  return { width: width * plan.oriented.width * scale.x, height: height * plan.oriented.height * scale.y }
}

/** Pixels do quadro → pixels do arquivo, com a moldura. */
export const contentInOutput = (plan: FramePlan, x: number, y: number): { x: number; y: number } => ({ x: x + (plan.border?.x ?? 0), y: y + (plan.border?.y ?? 0) })

/** Ponto em pixels do arquivo (onde a pessoa tocou) → frações da foto. */
export function pointFromOutput(plan: FramePlan, x: number, y: number): { x: number; y: number } {
  const scale = pictureScale(plan)
  return {
    x: ((x - (plan.border?.x ?? 0) - plan.picture.x) / scale.x + plan.crop.x) / plan.oriented.width,
    y: ((y - (plan.border?.y ?? 0) - plan.picture.y) / scale.y + plan.crop.y) / plan.oriented.height,
  }
}

/** Pixels do quadro → frações da foto (largura e altura). */
export function sizeFromContent(plan: FramePlan, width: number, height: number): Dimensions {
  const scale = pictureScale(plan)
  return { width: width / scale.x / plan.oriented.width, height: height / scale.y / plan.oriented.height }
}

/** Medida que, no quadro de agora, ocupa a parte pedida do lado menor dele (letra ou traço novos). */
export const lengthForContent = (plan: FramePlan, share: number): number => (share * Math.min(plan.content.width, plan.content.height)) / lengthInContent(plan, 1)

/** O inverso: quanto do lado menor do quadro esta medida ocupa. */
export const shareOfContent = (plan: FramePlan, fraction: number): number => lengthInContent(plan, fraction) / Math.min(plan.content.width, plan.content.height)

/** Entre as letras e o quadro, somando os dois lados, em vezes o tamanho da letra. */
const INK_GAP = 0.08

/**
 * Área de pegar o texto, em pixels do quadro: medida na fonte, com uma folga; onde não dá para medir, estimada. Cresce
 * quando o desenho passa dela (a letra Praia, um acento em maiúscula, o contorno), sem sair do centro do texto.
 */
export function textBox(plan: FramePlan, shape: Pick<TextElement, 'text' | 'size'> & Partial<TextElement>): Dimensions {
  const letter = lengthInContent(plan, shape.size)
  const measured = shape.font === undefined ? null : measuredText({ ...shape, font: shape.font, bold: shape.bold ?? false, align: shape.align ?? 'center' }, letter)
  if (measured) {
    const pad = letter * (shape.background ? 0.7 : 0.3)
    const around = letter * (INK_GAP + (shape.outline || shape.hollow ? (shape.outlineWidth ?? TEXT_LOOK.outlineWidth) : 0))
    return {
      width: Math.max(measured.width + pad, measured.ink.width + around),
      height: Math.max(measured.height + (shape.background ? letter * 0.28 : 0), measured.ink.height + around),
    }
  }
  const lines = shape.text.split('\n')
  return { width: Math.max(1, ...lines.map((line) => line.length)) * letter * 0.58, height: lines.length * letter * 1.2 }
}

/* Girar e espelhar: o que está sobre a foto acompanha */

const TURN: Record<OrientationStep, (x: number, y: number) => readonly [number, number]> = {
  'rotate-right': (x, y) => [1 - y, x],
  'rotate-left': (x, y) => [y, 1 - x],
  'flip-horizontal': (x, y) => [1 - x, y],
  'flip-vertical': (x, y) => [x, 1 - y],
}

const swapsSides = (step: OrientationStep) => step === 'rotate-left' || step === 'rotate-right'

function turnRect<R extends Rect>(rect: R, step: OrientationStep): R {
  const [ax, ay] = TURN[step](rect.x, rect.y)
  const [bx, by] = TURN[step](rect.x + rect.width, rect.y + rect.height)
  return { ...rect, x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) }
}

function turnElement(element: PhotoElement, step: OrientationStep): PhotoElement {
  const turn = TURN[step]
  switch (element.kind) {
    case 'text': {
      // O texto acompanha o lugar, mas continua legível: nem deitado nem espelhado.
      const [x, y] = turn(element.x, element.y)
      return { ...element, x, y }
    }
    case 'rect':
    case 'ellipse': {
      const [x, y] = turn(element.x, element.y)
      if (!swapsSides(step)) return { ...element, x, y, rotation: -element.rotation }
      return { ...element, x, y, width: element.height, height: element.width }
    }
    case 'line':
    case 'arrow': {
      const [x1, y1] = turn(element.x1, element.y1)
      const [x2, y2] = turn(element.x2, element.y2)
      return { ...element, x1, y1, x2, y2 }
    }
    case 'draw': {
      const points: number[] = []
      for (let index = 0; index + 1 < element.points.length; index += 2) points.push(...turn(element.points[index] ?? 0, element.points[index + 1] ?? 0))
      return { ...element, points }
    }
  }
}

/** Em pixels inteiros, sem passar pelas frações: o recorte não anda nem um pixel. */
function turnCrop(crop: CropRect, size: Dimensions, step: OrientationStep): CropRect {
  const right = size.width - crop.x - crop.width
  const bottom = size.height - crop.y - crop.height
  switch (step) {
    case 'rotate-right':
      return { x: bottom, y: crop.x, width: crop.height, height: crop.width }
    case 'rotate-left':
      return { x: crop.y, y: right, width: crop.height, height: crop.width }
    case 'flip-horizontal':
      return { ...crop, x: right }
    case 'flip-vertical':
      return { ...crop, y: bottom }
  }
}

function turnFraming({ zoom, x, y }: Framing, step: OrientationStep): Framing {
  const [turnedX, turnedY] = TURN[step](x, y)
  return { zoom, x: turnedX, y: turnedY }
}

/** `oriented`: medidas da foto antes deste giro. */
export function turnContent<C extends PhotoContent>(content: C, oriented: Dimensions, step: OrientationStep): C {
  return {
    ...content,
    crop: content.crop && turnCrop(content.crop, oriented, step),
    regions: content.regions.map((region) => turnRect(region, step)),
    elements: content.elements.map((element) => turnElement(element, step)),
    framing: turnFraming(content.framing, step),
  }
}

/* O que de fato muda */

const isVisible = (element: PhotoElement) => element.kind !== 'text' || element.text.trim() !== ''

export const watermarkApplies = ({ on, mark, text, image }: WatermarkEdit) => on && (mark === 'text' ? text.trim() !== '' : image !== null)

/** Por que a marca não serve para exportar; `null` quando serve. */
export function watermarkProblem({ on, mark, text, image }: WatermarkEdit): string | null {
  if (!on) return null
  if (mark === 'text') return text.trim() === '' ? 'Digite o texto da marca d’água.' : null
  return image ? null : 'Escolha o logotipo da marca d’água.'
}

/** A foto sairia igual: nada foi editado (ou o tamanho pedido já é o dela). */
export function isUntouched(source: Dimensions, edit: PhotoEdit): boolean {
  if (!isUpright(edit.orientation) || lookMatrix(edit.look) || edit.blur > 0 || edit.regions.length > 0) return false
  if (edit.elements.some(isVisible) || watermarkApplies(edit.watermark) || borderApplies(edit.border)) return false
  const { content, crop } = framePlan(source, edit)
  return content.width === source.width && content.height === source.height && isFullCrop(crop, source)
}

/** A foto inteira, sem o recorte nem o que vem depois dele: o que a tela mostra enquanto se recorta. */
export const uncropped = (edit: PhotoEdit): PhotoEdit => ({ ...edit, crop: null, size: ORIGINAL_SIZE, border: NO_BORDER, watermark: NO_WATERMARK })
