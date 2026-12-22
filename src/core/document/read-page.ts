/**
 * Lê a lista de desenho de uma página do PDF (a que o pdf.js entrega) e devolve o que há nela: pedaços de
 * texto com posição e aparência, linhas retas, fundos, imagens e áreas com desenho. Não desenha nada.
 */
import { SYMBOL_FALLBACK, isMathFont, isSymbolFont, resolveFont, symbolKind, type ResolvedFont } from './fonts'
import { cleanGlyph, composeAccent, inPageOrder, isAccent, isSpace } from './glyphs'
import { IDENTITY, applyMatrix, centerInside, multiply, transformRect, unionOf, type Matrix, type Rect } from './geometry'
import type { Fill, ImageSource, LinkArea, Outline, PageContent, PlacedImage, RotatedText, Rule, TextRun, TextStyle } from './page-content'
import { MIN_RULE_LENGTH, isDot, isRule, readRing, readShapes, type Shape } from './shapes'

/** Operadores usados aqui; os números são os do pdf.js, entregues por quem chama. */
const OPERATOR_NAMES = [
  'save',
  'restore',
  'transform',
  'setLineWidth',
  'setGState',
  'beginText',
  'setCharSpacing',
  'setWordSpacing',
  'setHScale',
  'setLeading',
  'setFont',
  'setTextRenderingMode',
  'setTextRise',
  'moveText',
  'setLeadingMoveText',
  'setTextMatrix',
  'nextLine',
  'showText',
  'showSpacedText',
  'nextLineShowText',
  'nextLineSetSpacingShowText',
  'setStrokeColorN',
  'setFillColorN',
  'setStrokeRGBColor',
  'setFillRGBColor',
  'setStrokeTransparent',
  'setFillTransparent',
  'beginMarkedContent',
  'beginMarkedContentProps',
  'endMarkedContent',
  'paintFormXObjectBegin',
  'paintFormXObjectEnd',
  'beginGroup',
  'endGroup',
  'beginAnnotation',
  'endAnnotation',
  'paintImageMaskXObject',
  'paintImageMaskXObjectGroup',
  'paintImageMaskXObjectRepeat',
  'paintImageXObject',
  'paintInlineImageXObject',
  'paintInlineImageXObjectGroup',
  'paintImageXObjectRepeat',
  'paintSolidColorImageMask',
  'shadingFill',
  'clip',
  'eoClip',
  'constructPath',
  'stroke',
  'closeStroke',
  'fill',
  'eoFill',
  'fillStroke',
  'eoFillStroke',
  'closeFillStroke',
  'closeEOFillStroke',
] as const

type OperatorName = (typeof OPERATOR_NAMES)[number]
export type OperatorTable = Readonly<Record<OperatorName, number>>

/** O que a leitura precisa saber de cada fonte do PDF. */
export interface PdfFont {
  name: string
  bold: boolean
  italic: boolean
  serif: boolean
  monospace: boolean
  /** Largura dos caracteres → fração do tamanho da letra (0,001 na maioria). */
  widthScale: number
  vertical: boolean
}

export interface PageSource {
  operators: OperatorTable
  fnArray: ArrayLike<number>
  argsArray: ReadonlyArray<unknown>
  /** Do espaço do PDF para pontos na página, com a origem no canto superior esquerdo. */
  viewport: Matrix
  width: number
  height: number
  font: (id: string) => PdfFont | undefined
  /** Cor média de um degradê ("RRGGBB"), pelo nome dele no PDF. */
  gradient?: (id: string) => string | undefined
  /** Camadas opcionais: o conteúdo está visível? */
  isVisible: (properties: unknown) => boolean
  links: LinkArea[]
}

export interface ReadPage {
  content: PageContent
  /** Quantas letras há em cada direção (0°, 90°, 180° e 270° no sentido horário), para endireitar a página. */
  directions: [number, number, number, number]
}

interface Glyph {
  unicode: string
  width: number
}

interface State {
  ctm: Matrix
  fill: string | null
  stroke: string | null
  /** Preenchimento com degradê ou estampa: a cor média, ou `null` quando não se sabe. */
  gradient: { color: string | null } | null
  /** Área visível: o que fica fora dela não aparece. */
  clip: Rect | null
  fillAlpha: number
  strokeAlpha: number
  lineWidth: number
  font: PdfFont | undefined
  resolved: ResolvedFont
  fontSize: number
  fontDirection: 1 | -1
  charSpacing: number
  wordSpacing: number
  hScale: number
  leading: number
  rise: number
  renderMode: number
  textMatrix: Matrix
  x: number
  y: number
  lineX: number
  lineY: number
}

interface Mark {
  visible: boolean
  artifact: boolean
  id?: string
}

const DEFAULT_FONT: ResolvedFont = { family: 'Arial', bold: false, italic: false }

const initialState = (ctm: Matrix): State => ({
  ctm,
  fill: '000000',
  stroke: '000000',
  gradient: null,
  clip: null,
  fillAlpha: 1,
  strokeAlpha: 1,
  lineWidth: 1,
  font: undefined,
  resolved: DEFAULT_FONT,
  fontSize: 0,
  fontDirection: 1,
  charSpacing: 0,
  wordSpacing: 0,
  hScale: 1,
  leading: 0,
  rise: 0,
  renderMode: 0,
  textMatrix: IDENTITY,
  x: 0,
  y: 0,
  lineX: 0,
  lineY: 0,
})

/** Vão sem caractere de espaço que já separa palavras, em frações do tamanho da letra. */
export const WORD_GAP = 0.17
/** Vão (sem caractere de espaço) a partir do qual o texto é outro pedaço: coluna, tabulação. */
const BREAK_GAP = 1.2
/** Com um espaço escrito, o vão pode ser maior: texto justificado estica os espaços. */
const JUSTIFIED_GAP = 2.4

/** Forma menor que isto, em pontos, é enfeite. */
const MIN_POLYGON = 8

const parseColor = (value: unknown): string | null => {
  const match = typeof value === 'string' ? /^#([0-9a-f]{6})$/i.exec(value) : null
  return match?.[1]?.toUpperCase() ?? null
}

/** A cor como aparece sobre o papel branco. */
function overWhite(color: string, alpha: number): string {
  if (alpha >= 0.99) return color
  return [0, 2, 4]
    .map((at) => Math.round(Number.parseInt(color.slice(at, at + 2), 16) * alpha + 255 * (1 - alpha)))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

const asNumber = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

function asMatrix(value: unknown): Matrix | null {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return null
  const list = Array.from(value as ArrayLike<number>)
  if (list.length < 6 || !list.slice(0, 6).every((item) => Number.isFinite(item))) return null
  return list.slice(0, 6) as unknown as Matrix
}

const nameOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  return typeof value === 'object' && value !== null && 'name' in value ? String(value.name) : ''
}

/** Onde um comando pinta, e o que é. */
export interface Painted {
  box: Rect
  kind: 'text' | 'gradient' | 'other'
}

const PAINTS_TEXT: ReadonlySet<string> = new Set(['showText', 'showSpacedText', 'nextLineShowText', 'nextLineSetSpacingShowText'])
const PAINTS_IMAGE = /^paint(?!Form)/

const intersect = (a: Rect, b: Rect | null): Rect => (b ? { x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) } : a)

interface OpenRun {
  text: string
  xs: number[]
  x0: number
  x1: number
  y: number
  style: TextStyle
  key: string
  hidden: boolean
  mark: Mark | undefined
  /** Espaços escritos desde a última letra. */
  spaces: number
  math: boolean
}

class PageReader {
  private readonly source: PageSource
  private readonly names: Map<number, OperatorName>
  private readonly content: PageContent
  private readonly directions: [number, number, number, number] = [0, 0, 0, 0]
  private readonly fonts = new Map<string, ResolvedFont>()
  private state: State
  private readonly stack: State[] = []
  private readonly marks: Mark[] = []
  /** Dentro de uma máscara de transparência: o desenho não aparece na página. */
  private readonly groups: boolean[] = []
  private open: OpenRun | null = null
  private order = 0
  /** O comando de recorte vale a partir do fim do próximo caminho. */
  private clipping = false
  /** Onde o comando atual pintou. */
  private painted: Rect | null = null

  constructor(source: PageSource) {
    this.source = source
    this.names = new Map(OPERATOR_NAMES.map((name) => [source.operators[name], name]))
    this.state = initialState(source.viewport)
    this.content = {
      width: source.width,
      height: source.height,
      runs: [],
      hiddenRuns: [],
      rotated: [],
      rules: [],
      fills: [],
      images: [],
      links: source.links,
      dots: [],
      drawings: [],
      gradients: [],
    }
  }

  /** Executa um comando e diz onde ele pinta; `null` quando ele só muda o estado (posição, cor, recorte). */
  step(operator: number, args: unknown): Painted | null {
    const name = this.names.get(operator)
    if (!name) return null
    this.painted = null
    const gradients = this.content.gradients.length
    this.execute(name, Array.isArray(args) ? args : [])
    const kind = PAINTS_TEXT.has(name) ? 'text' : this.content.gradients.length > gradients ? 'gradient' : 'other'
    const paints = kind === 'text' || name === 'shadingFill' || PAINTS_IMAGE.test(name) || (name === 'constructPath' && this.painted !== null)
    // Sem lugar conhecido (textura repetida, fora da folha): um ponto fora de qualquer área.
    return paints ? { box: this.painted ?? { x0: -1, y0: -1, x1: -1, y1: -1 }, kind } : null
  }

  private mark(box: Rect): void {
    this.painted = this.painted ? { x0: Math.min(this.painted.x0, box.x0), y0: Math.min(this.painted.y0, box.y0), x1: Math.max(this.painted.x1, box.x1), y1: Math.max(this.painted.y1, box.y1) } : box
  }

  read(): ReadPage {
    const { fnArray, argsArray } = this.source
    for (let index = 0; index < fnArray.length; index += 1) {
      const name = this.names.get(fnArray[index] ?? -1)
      if (!name) continue
      this.order = index
      const args = argsArray[index]
      this.execute(name, Array.isArray(args) ? args : [])
    }
    this.closeRun()
    return { content: this.content, directions: this.directions }
  }

  private execute(name: OperatorName, args: unknown[]): void {
    const { state } = this
    switch (name) {
      case 'save':
        this.save()
        return
      case 'restore':
      case 'paintFormXObjectEnd':
      case 'endAnnotation':
        this.restore()
        return
      case 'transform':
        this.transform(args)
        return
      case 'setLineWidth':
        state.lineWidth = asNumber(args[0], 1)
        return
      case 'setGState':
        this.setGState(args[0])
        return
      case 'beginText':
        state.textMatrix = IDENTITY
        state.x = state.y = state.lineX = state.lineY = 0
        return
      case 'setCharSpacing':
        state.charSpacing = asNumber(args[0])
        return
      case 'setWordSpacing':
        state.wordSpacing = asNumber(args[0])
        return
      case 'setHScale':
        state.hScale = asNumber(args[0], 100) / 100
        return
      case 'setLeading':
        state.leading = -asNumber(args[0])
        return
      case 'setFont':
        this.setFont(String(args[0]), asNumber(args[1]))
        return
      case 'setTextRenderingMode':
        state.renderMode = asNumber(args[0])
        return
      case 'setTextRise':
        state.rise = asNumber(args[0])
        return
      case 'moveText':
        this.moveText(asNumber(args[0]), asNumber(args[1]))
        return
      case 'setLeadingMoveText':
        state.leading = asNumber(args[1])
        this.moveText(asNumber(args[0]), asNumber(args[1]))
        return
      case 'setTextMatrix':
        state.textMatrix = asMatrix(args.length === 1 ? args[0] : args) ?? IDENTITY
        state.x = state.y = state.lineX = state.lineY = 0
        return
      case 'nextLine':
        this.moveText(0, state.leading)
        return
      case 'showText':
      case 'showSpacedText':
        this.showText(args[0])
        return
      case 'nextLineShowText':
        this.moveText(0, state.leading)
        this.showText(args[0])
        return
      case 'nextLineSetSpacingShowText':
        state.wordSpacing = asNumber(args[0])
        state.charSpacing = asNumber(args[1])
        this.moveText(0, state.leading)
        this.showText(args[2])
        return
      case 'setFillRGBColor':
        state.fill = parseColor(args[0])
        state.gradient = null
        return
      case 'setStrokeRGBColor':
        state.stroke = parseColor(args[0])
        return
      case 'setFillColorN':
        state.fill = null
        state.gradient = { color: this.source.gradient?.(String(args[1])) ?? null }
        return
      case 'setFillTransparent':
        state.fill = null
        state.gradient = null
        return
      case 'setStrokeColorN':
      case 'setStrokeTransparent':
        state.stroke = null
        return
      case 'beginMarkedContent':
        this.beginMark(nameOf(args[0]), null)
        return
      case 'beginMarkedContentProps':
        this.beginMark(nameOf(args[0]), args[1])
        return
      case 'endMarkedContent':
        this.marks.pop()
        return
      case 'paintFormXObjectBegin':
        this.save()
        this.transform(args[0] ? [args[0]] : [])
        return
      case 'beginGroup':
        this.groups.push(typeof args[0] === 'object' && args[0] !== null && 'smask' in args[0] && Boolean(args[0].smask))
        this.save()
        return
      case 'endGroup':
        this.groups.pop()
        this.restore()
        return
      case 'beginAnnotation':
        this.save()
        this.state = { ...initialState(this.source.viewport) }
        this.transform([args[2]])
        this.transform([args[3]])
        return
      case 'shadingFill': {
        // Pinta tudo o que o recorte deixa ver.
        const { width, height } = this.content
        if (this.isDrawn()) this.addGradient(intersect({ x0: 0, y0: 0, x1: width, y1: height }, state.clip), this.source.gradient?.(String(args[0])) ?? null)
        return
      }
      case 'clip':
      case 'eoClip':
        this.clipping = true
        return
      case 'constructPath':
        if (this.isDrawn()) this.paintPath(args)
        if (this.clipping) this.clipTo(args)
        this.clipping = false
        return
      case 'paintImageXObject':
        if (this.isDrawn()) this.placeImage({ kind: 'object', id: String(args[0]) }, state.ctm)
        return
      case 'paintInlineImageXObject':
        if (this.isDrawn()) this.placeImage({ kind: 'inline', data: args[0] }, state.ctm)
        return
      case 'paintInlineImageXObjectGroup':
        if (this.isDrawn()) this.placeInlineGroup(args)
        return
      case 'paintImageXObjectRepeat':
        if (this.isDrawn()) this.placeRepeated(args)
        return
      case 'paintImageMaskXObject':
        if (this.isDrawn()) this.placeMask(args[0], state.ctm)
        return
      case 'paintImageMaskXObjectGroup':
        if (this.isDrawn() && Array.isArray(args[0])) {
          for (const image of args[0] as Array<{ transform?: unknown }>) {
            this.placeMask(image, multiply(state.ctm, asMatrix(image.transform) ?? IDENTITY))
          }
        }
        return
      case 'paintImageMaskXObjectRepeat':
        // Máscara repetida em muitos pontos: é textura de fundo, não figura.
        return
      case 'paintSolidColorImageMask':
        if (this.isDrawn()) this.addBox(transformRect(state.ctm, { x0: 0, y0: 0, x1: 1, y1: 1 }), this.fillColor())
        return
      default:
        // Os de pintar caminho chegam dentro de constructPath.
        return
    }
  }

  private isDrawn(): boolean {
    return this.marks.every((mark) => mark.visible) && !this.groups.some(Boolean)
  }

  private fillColor(): string | null {
    const { fill, fillAlpha } = this.state
    return fill === null || fillAlpha < 0.05 ? null : overWhite(fill, fillAlpha)
  }

  private strokeColor(): string | null {
    const { stroke, strokeAlpha } = this.state
    return stroke === null || strokeAlpha < 0.05 ? null : overWhite(stroke, strokeAlpha)
  }

  private save(): void {
    this.stack.push({ ...this.state })
  }

  private restore(): void {
    const previous = this.stack.pop()
    if (previous) this.state = previous
  }

  private transform(args: unknown[]): void {
    const matrix = asMatrix(args.length === 1 ? args[0] : args)
    if (matrix) this.state.ctm = multiply(this.state.ctm, matrix)
  }

  private setGState(value: unknown): void {
    if (!Array.isArray(value)) return
    for (const entry of value as Array<[string, unknown]>) {
      const [key, setting] = entry
      if (key === 'ca') this.state.fillAlpha = asNumber(setting, 1)
      else if (key === 'CA') this.state.strokeAlpha = asNumber(setting, 1)
      else if (key === 'LW') this.state.lineWidth = asNumber(setting, 1)
      else if (key === 'Font' && Array.isArray(setting)) this.setFont(String(setting[0]), asNumber(setting[1]))
    }
  }

  private setFont(id: string, size: number): void {
    const { state } = this
    const font = this.source.font(id)
    state.font = font
    state.fontSize = Math.abs(size)
    state.fontDirection = size < 0 ? -1 : 1
    let resolved = this.fonts.get(id)
    if (!resolved) {
      resolved = font ? resolveFont(font.name, font) : DEFAULT_FONT
      if (font && isMathFont(font.name)) resolved = { ...resolved, math: true }
      if (font?.bold) resolved = { ...resolved, bold: true }
      if (font?.italic) resolved = { ...resolved, italic: true }
      this.fonts.set(id, resolved)
    }
    state.resolved = resolved
  }

  private moveText(x: number, y: number): void {
    const { state } = this
    state.lineX += x
    state.lineY += y
    state.x = state.lineX
    state.y = state.lineY
  }

  private beginMark(tag: string, properties: unknown): void {
    const parent = this.marks.at(-1)
    const mark: Mark = { visible: true, artifact: Boolean(parent?.artifact), ...(parent?.id !== undefined && { id: parent.id }) }
    if (tag === 'OC') mark.visible = this.source.isVisible(properties)
    else if (tag === 'Artifact') mark.artifact = true
    else if (typeof properties === 'number') mark.id = `mc${properties}`
    this.marks.push(mark)
  }

  /* Texto */

  private showText(glyphs: unknown): void {
    const { state } = this
    const { font } = state
    if (!font || state.fontSize === 0 || !Array.isArray(glyphs)) return
    if (font.vertical) {
      this.showVertical(glyphs as Array<Glyph | number | null>)
      return
    }
    const base = multiply(state.ctm, state.textMatrix)
    const scale = state.hScale * state.fontDirection
    const directionX = base[0] * scale
    const directionY = base[1] * scale
    const advanceScale = Math.hypot(directionX, directionY)
    const size = state.fontSize * Math.hypot(base[2], base[3])
    const quarter = Math.round(Math.atan2(directionY, directionX) / (Math.PI / 2))
    const slant = Math.abs(Math.atan2(directionY, directionX) - quarter * (Math.PI / 2))
    const upright = quarter === 0 && slant < 0.035
    const drawn = this.isDrawn() && size >= 1 && advanceScale > 0
    const style = this.textStyle(size, base)
    const hidden = state.renderMode === 3 || state.renderMode === 7 || (state.fill !== null && state.fillAlpha < 0.02)
    const rotatedText: string[] = []
    let rotatedBox: Rect | null = null
    // Letra comum (•, ≤, ✓) escrita com fonte de símbolos: fora do PDF, essa fonte a mostraria como um quadrado.
    const plain = isSymbolFont(style.font) ? { mark: { ...style, font: SYMBOL_FALLBACK.mark }, letter: { ...style, font: SYMBOL_FALLBACK.letter }, sign: { ...style, font: SYMBOL_FALLBACK.sign }, own: style } : null

    let x = 0
    for (const glyph of glyphs as Array<Glyph | number | null>) {
      if (glyph === null) continue
      if (typeof glyph === 'number') {
        x -= (glyph * state.fontSize) / 1000
        continue
      }
      const width = glyph.width * state.fontSize * font.widthScale
      const raw = glyph.unicode ?? ''
      const space = isSpace(raw)
      const text = space ? ' ' : inPageOrder(cleanGlyph(raw))
      if (drawn && text !== '') {
        const [startX, startY] = applyMatrix(base, state.x + x * scale, state.y + state.rise)
        const [endX, endY] = applyMatrix(base, state.x + (x + width) * scale, state.y + state.rise)
        if (!space) this.directions[(quarter + 4) % 4] = (this.directions[(quarter + 4) % 4] ?? 0) + 1
        if (!space && !hidden) this.mark(growAcross({ x0: Math.min(startX, endX), y0: Math.min(startY, endY), x1: Math.max(startX, endX), y1: Math.max(startY, endY) }, size))
        if (upright) this.addGlyph(text, space, startX, endX, startY, plain ? plain[symbolKind(text)] : style, hidden)
        else if (!hidden) {
          rotatedText.push(text)
          const box = { x0: Math.min(startX, endX), y0: Math.min(startY, endY), x1: Math.max(startX, endX), y1: Math.max(startY, endY) }
          rotatedBox = rotatedBox ? { x0: Math.min(rotatedBox.x0, box.x0), y0: Math.min(rotatedBox.y0, box.y0), x1: Math.max(rotatedBox.x1, box.x1), y1: Math.max(rotatedBox.y1, box.y1) } : box
        }
      }
      const spacing = (space && raw === ' ' ? state.wordSpacing : 0) + state.charSpacing
      x += width + spacing * state.fontDirection
    }
    state.x += x * scale
    if (rotatedBox) this.addRotated(rotatedText.join(''), growAcross(rotatedBox, style.size), plain?.letter ?? style, slant < 0.035 ? (((quarter + 4) % 4) as 0 | 1 | 2 | 3) : null)
  }

  /** Escrita vertical (japonês, chinês): entra como texto comum, na ordem em que foi escrita. */
  private showVertical(glyphs: Array<Glyph | number | null>): void {
    const text = glyphs.map((glyph) => (glyph && typeof glyph !== 'number' ? cleanGlyph(glyph.unicode) : '')).join('')
    const base = multiply(this.state.ctm, this.state.textMatrix)
    const [x, y] = applyMatrix(base, this.state.x, this.state.y)
    const size = this.state.fontSize * Math.hypot(base[2], base[3])
    if (text.trim() !== '' && this.isDrawn()) this.addRotated(text, { x0: x, y0: y, x1: x + size, y1: y + size * text.length }, this.textStyle(size, base), 0)
    this.state.y -= text.length * this.state.fontSize
  }

  private textStyle(size: number, base: Matrix): TextStyle {
    const { state } = this
    // Inclinação na própria matriz: itálico "falso", de quem não tem a fonte itálica.
    const skew = base[3] === 0 ? 0 : base[2] / Math.abs(base[3])
    return {
      font: state.resolved.family,
      size: Math.max(1, Math.round(size * 2) / 2),
      // Contorno por cima do preenchimento: negrito "falso".
      bold: state.resolved.bold || state.renderMode === 2,
      italic: state.resolved.italic || (base[1] === 0 && Math.abs(skew) > 0.15 && Math.abs(skew) < 0.5),
      color: state.fill === null ? '000000' : overWhite(state.fill, Math.max(0.05, state.fillAlpha)),
    }
  }

  private addGlyph(text: string, space: boolean, x0: number, x1: number, y: number, style: TextStyle, hidden: boolean): void {
    const { open } = this
    if (space) {
      if (open) open.spaces += 1
      return
    }
    if (open && this.composeWith(open, text, x0, x1, y)) return
    const mark = this.marks.at(-1)
    const key = `${style.font}|${style.size}|${style.bold}|${style.italic}|${style.color}|${hidden}|${mark?.id ?? ''}|${mark?.artifact ?? ''}|${this.state.resolved.math === true}`
    if (open && open.key === key && Math.abs(open.y - y) < style.size * 0.05) {
      const gap = (x0 - open.x1) / style.size
      const limit = open.spaces === 1 || open.spaces === 2 ? JUSTIFIED_GAP : BREAK_GAP
      if (gap > -0.5 && gap < limit) {
        // Negrito "falso" de quem escreve a mesma letra duas vezes, um pouco deslocada.
        if (open.text.endsWith(text) && Math.abs(x0 - (open.xs.at(-1) ?? 0)) < style.size * 0.08) {
          open.style.bold = true
          return
        }
        if (open.spaces > 0 || gap > WORD_GAP) {
          open.xs.push(open.x1)
          open.text += ' '
        }
        for (let index = 0; index < text.length; index += 1) open.xs.push(x0 + ((x1 - x0) * index) / text.length)
        open.text += text
        open.x1 = Math.max(open.x1, x1)
        open.spaces = 0
        return
      }
    }
    this.closeRun()
    const xs: number[] = []
    for (let index = 0; index < text.length; index += 1) xs.push(x0 + ((x1 - x0) * index) / text.length)
    this.open = { text, xs, x0, x1, y, style: { ...style }, key, hidden, mark, spaces: 0, math: this.state.resolved.math === true }
  }

  /** Acento por cima da letra vizinha (antes ou depois dela): os dois viram uma letra só. */
  private composeWith(open: OpenRun, text: string, x0: number, x1: number, y: number): boolean {
    const { size } = open.style
    const last = open.text.at(-1) ?? ''
    if (open.spaces > 0 || (!isAccent(last) && !isAccent(text)) || Math.abs(open.y - y) > size * 0.45) return false
    // Precisam estar um por cima do outro: "~" e "^" soltos ficam como estão.
    if (x0 > open.x1 - Math.min(x1 - x0, size * 0.3) * 0.5) return false
    const composed = isAccent(last) ? composeAccent(last, text) : composeAccent(text, last)
    if (composed === null) return false
    if (isAccent(last)) {
      if (open.text.length === 1) open.y = y
      open.x1 = Math.max(x1, open.text.length === 1 ? x1 : open.x1)
      open.x0 = Math.min(open.x0, x0)
      open.xs[open.xs.length - 1] = Math.min(open.xs.at(-1) ?? x0, x0)
    }
    open.text = open.text.slice(0, -1) + composed
    return true
  }

  private closeRun(): void {
    const { open, content } = this
    if (!open) return
    this.open = null
    // Fora da folha (marcas de corte, sobras de edição): não aparece ao abrir o PDF.
    if (open.x1 < 0 || open.x0 > content.width || open.y < 0 || open.y > content.height + open.style.size) return
    const run: TextRun = {
      text: open.text,
      x0: open.x0,
      x1: open.x1,
      y: open.y,
      style: open.style,
      xs: open.xs,
      artifact: open.mark?.artifact ?? false,
      ...(open.mark?.id !== undefined && { markId: open.mark.id }),
      ...(open.math && { math: true }),
    }
    if (open.hidden) content.hiddenRuns.push(run)
    else content.runs.push(run)
  }

  private addRotated(text: string, box: Rect, style: TextStyle, quarterTurns: RotatedText['quarterTurns']): void {
    const clean = text.trim()
    if (clean === '') return
    const previous: RotatedText | undefined = this.content.rotated.at(-1)
    // Palavras seguidas do mesmo texto girado: a folga entre elas é de um espaço ou pouco mais.
    if (previous && previous.style.size === style.size && previous.quarterTurns === quarterTurns && isNear(previous, box, style.size)) {
      // Afastado de través, na largura de uma letra: é a linha seguinte do mesmo texto em pé.
      const across = quarterTurns === 1 || quarterTurns === 3 ? Math.min(Math.abs(previous.x0 - box.x0), Math.abs(previous.x1 - box.x1)) : 0
      if (across > style.size * 0.6) previous.lines = (previous.lines ?? 1) + 1
      previous.text += ` ${clean}`
      previous.x0 = Math.min(previous.x0, box.x0)
      previous.x1 = Math.max(previous.x1, box.x1)
      previous.y0 = Math.min(previous.y0, box.y0)
      previous.y1 = Math.max(previous.y1, box.y1)
      return
    }
    this.content.rotated.push({ ...box, text: clean, style, quarterTurns })
  }

  /* Linhas, fundos e desenhos */

  private paintPath(args: unknown[]): void {
    const { operators } = this.source
    const op = args[0]
    const strokes = [operators.stroke, operators.closeStroke, operators.fillStroke, operators.eoFillStroke, operators.closeFillStroke, operators.closeEOFillStroke]
    const fills = [operators.fill, operators.eoFill, operators.fillStroke, operators.eoFillStroke, operators.closeFillStroke, operators.closeEOFillStroke]
    const stroke = strokes.includes(op as number) ? this.strokeColor() : null
    const fill = fills.includes(op as number) ? this.fillColor() : null
    const gradient = fills.includes(op as number) ? this.state.gradient : null
    if (stroke === null && fill === null && gradient === null) return
    const shapes = this.pathShapes(args)
    if (gradient !== null) for (const { bounds } of shapes) this.addGradient(intersect(bounds, this.state.clip), gradient.color)
    if (stroke === null && fill === null) return
    const ring = fill === null ? null : readRing(shapes)
    if (ring && fill !== null) {
      this.addFrame(ring.box, ring.thickness, fill)
      return
    }
    for (const shape of shapes) {
      const box = shape.bounds
      if (isDot(box)) {
        if (!this.onPage(box) || (this.state.clip && !centerInside(box, this.state.clip))) continue
        this.mark(box)
        this.content.dots.push({ ...box, color: fill ?? stroke ?? '000000', shape: shape.triangle ? 'arrow' : shape.straight ? 'square' : 'round' })
        continue
      }
      if (shape.straight) {
        if (fill !== null && shape.rect) this.addBox(shape.rect, fill)
        // Lados retos sem ser um retângulo ("L", cruz, escada): fundo nenhum o representa, é desenho.
        else if (fill !== null && Math.min(box.x1 - box.x0, box.y1 - box.y0) > MIN_POLYGON) this.addDrawing(box)
        if (stroke !== null && shape.rect && shape.closed) this.addFrame(shape.rect, this.strokeThickness(), stroke)
        else if (stroke !== null) this.addStrokes(shape, stroke)
        continue
      }
      // Cantos arredondados continuam sendo um fundo; o resto é desenho.
      if (shape.rounded) {
        if (fill !== null) this.addBox(box, fill, shape.radius)
        if (stroke !== null) this.addFrame(box, this.strokeThickness(), stroke, shape.radius)
      } else this.addDrawing(box)
    }
  }

  private pathShapes(args: unknown[]): Shape[] {
    const data = Array.isArray(args[1]) ? (args[1][0] as unknown) : null
    return ArrayBuffer.isView(data) || Array.isArray(data) ? readShapes(data as ArrayLike<number>, this.state.ctm) : []
  }

  /** Daqui em diante, só aparece o que estiver dentro do caminho. */
  private clipTo(args: unknown[]): void {
    const area = unionOf(this.pathShapes(args).map((shape) => shape.bounds))
    if (area) this.state.clip = intersect(area, this.state.clip)
  }

  private addDrawing(box: Rect): void {
    if (!this.onPage(box)) return
    this.mark(box)
    this.content.drawings.push(box)
  }

  private addGradient(box: Rect, color: string | null): void {
    if (this.state.fillAlpha < 0.05 || box.x1 - box.x0 < MIN_POLYGON || box.y1 - box.y0 < MIN_POLYGON || !this.onPage(box)) return
    this.mark(box)
    this.content.gradients.push({ ...box, color: color === null ? null : overWhite(color, this.state.fillAlpha), order: this.order })
  }

  private onPage(box: Rect): boolean {
    const { width, height } = this.content
    return box.x1 > 0 && box.y1 > 0 && box.x0 < width && box.y0 < height
  }

  private addBox(whole: Rect, color: string | null, radius = 0): void {
    // Muitos geradores pintam um retângulo enorme dentro de um recorte: só o que aparece conta.
    const box = intersect(whole, this.state.clip)
    if (color === null || box.x1 <= box.x0 || box.y1 <= box.y0 || !this.onPage(box)) return
    this.mark(box)
    const width = box.x1 - box.x0
    const height = box.y1 - box.y0
    if (isRule(width, height)) {
      this.addRule(box, height <= width, Math.min(width, height), color)
      return
    }
    this.content.fills.push({ ...box, color, order: this.order, ...(radius > 0 && { radius }) } satisfies Fill)
  }

  /** Até onde um traço aparece: na beira do recorte, metade da espessura dele fica de fora. */
  private strokeClip(thickness: number): Rect | null {
    const { clip } = this.state
    const edge = thickness / 2 + 0.5
    return clip && { x0: clip.x0 - edge, y0: clip.y0 - edge, x1: clip.x1 + edge, y1: clip.y1 + edge }
  }

  private addRule(whole: Rect, horizontal: boolean, thickness: number, color: string, outline?: Outline): void {
    const box = intersect(whole, this.strokeClip(thickness))
    if (box.x1 < box.x0 || box.y1 < box.y0) return
    if (Math.max(box.x1 - box.x0, box.y1 - box.y0) < MIN_RULE_LENGTH || !this.onPage(box)) return
    this.mark(box)
    const x = (box.x0 + box.x1) / 2
    const y = (box.y0 + box.y1) / 2
    const line = horizontal ? { x0: box.x0, x1: box.x1, y0: y, y1: y } : { x0: x, x1: x, y0: box.y0, y1: box.y1 }
    this.content.rules.push({ ...line, horizontal, thickness: Math.max(0.25, thickness), color, ...(outline && { outline }) } satisfies Rule)
  }

  private strokeThickness(): number {
    const { ctm, lineWidth } = this.state
    return lineWidth * Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]))
  }

  /** Contorno de uma caixa: os quatro lados, que podem ser a borda de uma célula ou a de uma forma. */
  private addFrame({ x0, y0, x1, y1 }: Rect, thickness: number, color: string, radius = 0): void {
    const clip = this.strokeClip(thickness)
    // Cortada pelo recorte (um gráfico dividido entre duas páginas), não é mais uma moldura: valem só os lados que aparecem.
    const isWhole = !clip || (x0 >= clip.x0 && y0 >= clip.y0 && x1 <= clip.x1 && y1 <= clip.y1)
    const outline: Outline | undefined = isWhole ? { x0, y0, x1, y1, thickness: Math.max(0.25, thickness), color, radius } : undefined
    this.addRule({ x0, x1, y0, y1: y0 }, true, thickness, color, outline)
    this.addRule({ x0, x1, y0: y1, y1 }, true, thickness, color, outline)
    this.addRule({ x0, x1: x0, y0, y1 }, false, thickness, color, outline)
    this.addRule({ x0: x1, x1, y0, y1 }, false, thickness, color, outline)
  }

  private addStrokes(shape: Shape, color: string): void {
    const thickness = this.strokeThickness()
    for (let index = 1; index < shape.points.length; index += 1) {
      const from = shape.points[index - 1]
      const to = shape.points[index]
      if (!from || !to) continue
      const box = { x0: Math.min(from[0], to[0]), y0: Math.min(from[1], to[1]), x1: Math.max(from[0], to[0]), y1: Math.max(from[1], to[1]) }
      this.addRule(box, box.x1 - box.x0 >= box.y1 - box.y0, thickness, color)
    }
  }

  /* Imagens */

  private placeImage(source: ImageSource, matrix: Matrix, maskColor?: string): void {
    const box = transformRect(matrix, { x0: 0, y0: 0, x1: 1, y1: 1 })
    if (!this.onPage(box)) return
    this.mark(box)
    const width = box.x1 - box.x0
    const height = box.y1 - box.y0
    if (isRule(width, height)) {
      // Imagem fininha esticada: é um filete.
      if (Math.max(width, height) > 20) this.addRule(box, height <= width, Math.min(width, height), maskColor ?? '808080')
      return
    }
    this.content.images.push({ ...box, source, ...imageOrientation(matrix), order: this.order, ...(maskColor !== undefined && { maskColor }) } satisfies PlacedImage)
  }

  private placeMask(image: unknown, matrix: Matrix): void {
    const color = this.fillColor() ?? '000000'
    if (typeof image !== 'object' || image === null) return
    const id = 'data' in image && typeof image.data === 'string' ? image.data : null
    this.placeImage(id === null ? { kind: 'inline', data: image } : { kind: 'object', id }, matrix, color)
  }

  private placeInlineGroup(args: unknown[]): void {
    const map = Array.isArray(args[1]) ? (args[1] as Array<{ transform?: unknown }>) : []
    for (const item of map) {
      const matrix = asMatrix(item.transform)
      if (matrix) this.placeImage({ kind: 'inline', data: args[0] }, multiply(this.state.ctm, matrix))
    }
  }

  private placeRepeated(args: unknown[]): void {
    const positions = args[3]
    if (!ArrayBuffer.isView(positions) && !Array.isArray(positions)) return
    const list = Array.from(positions as ArrayLike<number>)
    // Muitas cópias da mesma imagem: textura de fundo, não figura.
    if (list.length > 40) return
    for (let index = 0; index + 1 < list.length; index += 2) {
      const matrix: Matrix = [asNumber(args[1]), 0, 0, asNumber(args[2]), list[index] ?? 0, list[index + 1] ?? 0]
      this.placeImage({ kind: 'object', id: String(args[0]) }, multiply(this.state.ctm, matrix))
    }
  }
}

const isNear = (a: Rect, b: Rect, size: number) => a.x0 - size < b.x1 && b.x0 - size < a.x1 && a.y0 - size < b.y1 && b.y0 - size < a.y1

/** A linha de base tem só o comprimento: dá a ela a altura das letras. */
const growAcross = ({ x0, y0, x1, y1 }: Rect, size: number): Rect => (x1 - x0 < y1 - y0 ? { x0: x0 - size * 0.8, x1: x1 + size * 0.3, y0, y1 } : { x0, x1, y0: y0 - size * 0.8, y1: y1 + size * 0.3 })

/** Como virar os pixels (primeira linha em cima) para ficarem como a matriz os mostra na página. */
export function imageOrientation([a, b, c, d]: Matrix): Pick<PlacedImage, 'quarterTurns' | 'mirrored'> {
  // Vetor "para a direita" e vetor "para baixo" da imagem, na página (y para baixo).
  const right: [number, number] = [a, b]
  const down: [number, number] = [-c, -d]
  const turned = Math.abs(right[0]) < Math.abs(right[1])
  const mirrored = right[0] * down[1] - right[1] * down[0] < 0
  let quarterTurns: 0 | 1 | 2 | 3
  if (turned) quarterTurns = down[0] < 0 !== mirrored ? 1 : 3
  else quarterTurns = down[1] < 0 ? 2 : 0
  return { quarterTurns, mirrored }
}

/** Lê uma página. Ver `PageSource`. */
export function readPage(source: PageSource): ReadPage {
  return new PageReader(source).read()
}

/**
 * Acompanha a lista de desenho comando a comando e diz onde cada um pinta: serve para desenhar só parte da
 * página (o fundo sem o texto, uma forma sem o que está embaixo dela). Os comandos têm de vir todos, na ordem.
 */
export function trackPainting(source: Omit<PageSource, 'fnArray' | 'argsArray'>): (operator: number, args: unknown) => Painted | null {
  const reader = new PageReader({ ...source, fnArray: [], argsArray: [] })
  return (operator, args) => reader.step(operator, args)
}
