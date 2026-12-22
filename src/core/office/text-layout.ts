/** Quebra de linhas com trechos de aparências diferentes, imagens e tabulações: comum a Word, Excel e PowerPoint. */
import { familyOf, type FontKey, type Measure, type Op } from './ops'

export interface RunStyle {
  family: string
  size: number
  bold: boolean
  italic: boolean
  /** "#rrggbb". */
  color: string
  underline?: boolean
  strike?: boolean
  highlight?: string
  vertical?: 'super' | 'sub'
  caps?: boolean
  link?: string
  /** Chamada de nota de rodapé: a nota (pelo número de ordem) fica na página em que esta letra cair. */
  note?: number
}

export type InlineItem =
  | { kind: 'text'; text: string; style: RunStyle }
  | { kind: 'image'; image: string; width: number; height: number; crop?: { left: number; top: number; right: number; bottom: number } }
  /** Desenho pronto (gráfico), com a origem no canto de cima dele. */
  | { kind: 'drawing'; ops: readonly Op[]; width: number; height: number }
  | { kind: 'tab'; style: RunStyle }
  | { kind: 'break' }

export interface TabStop {
  position: number
  align: 'left' | 'center' | 'right'
  leader?: 'dot' | 'line'
}

export type LineRule = { rule: 'auto'; factor: number } | { rule: 'exact' | 'atLeast'; points: number }

export interface ParagraphFormat {
  /** Largura disponível, já sem os recuos. */
  width: number
  /** Recuo só da primeira linha (negativo sai para a esquerda). */
  firstLine: number
  align: 'left' | 'center' | 'right' | 'justify'
  tabs: readonly TabStop[]
  spacing: LineRule
  defaultTab: number
  /** Sem quebra: uma linha só, do tamanho que for. */
  noWrap?: boolean
}

interface Piece {
  x: number
  width: number
  item: Exclude<InlineItem, { kind: 'break' | 'tab' }> | { kind: 'leader'; style: RunStyle; leader: 'dot' | 'line' }
  /** Espaço que estica ao justificar. */
  space: boolean
}

export interface TextLine {
  pieces: Piece[]
  width: number
  height: number
  /** Do alto da linha à linha de base. */
  ascent: number
  /** Deslocamento horizontal pelo alinhamento. */
  offset: number
}

/** Sobrescrito e subscrito: tamanho e altura em frações da letra. */
const SCRIPT_SIZE = 0.65
const SUPER_RISE = 0.35
const SUB_RISE = -0.14

export const fontOf = (style: RunStyle): FontKey => ({ name: familyOf(style.family).font, bold: style.bold, italic: style.italic })
const sizeOf = (style: RunStyle) => (style.vertical ? style.size * SCRIPT_SIZE : style.size)

interface Token {
  text: string
  space: boolean
}

/** Palavras, espaços e as partes em que a palavra pode quebrar (depois de hífen e travessão). */
function tokenize(text: string): Token[] {
  return (text.match(/[ 　]+|[^ 　]+?(?:[-‐–—/](?=[^\s\d])|(?=[ 　])|$)/gu) ?? []).map((part) => ({ text: part, space: /^[ 　]+$/.test(part) }))
}

/** Depois de hífen, travessão ou barra a linha pode quebrar, menos antes de número (como em `tokenize`). */
const breaksBetween = (before: string, after: string) => /[-‐–—/]$/u.test(before) && !/^[\s\d]/.test(after)

class LineBuilder {
  pieces: Piece[] = []
  x = 0
  /** Início da linha (recuo da primeira). */
  readonly start: number
  /** Até onde a linha vai: uma parada de tabulação além da margem leva o fim dela junto, como no Word. */
  limit: number
  constructor(start: number, limit: number) {
    this.start = start
    this.x = start
    this.limit = limit
  }

  /**
   * O fim da linha que é o começo da palavra seguinte, para descer com ela: o Word parte a palavra em trechos (metade
   * em negrito, a vírgula fora dele, ou só pelo jeito de gravar). Vazio quando a linha inteira é essa palavra.
   */
  takeWordStart(text: string): Piece[] {
    let [index, after, edge] = [this.pieces.length, text, this.x]
    while (index > 0) {
      const piece = this.pieces[index - 1]
      if (!piece || piece.space || piece.item.kind !== 'text' || edge - piece.x - piece.width > 0.01 || breaksBetween(piece.item.text, after)) break
      after = piece.item.text
      edge = piece.x
      index -= 1
    }
    return index === 0 ? [] : this.pieces.splice(index)
  }

  add(piece: Omit<Piece, 'x'>): void {
    this.pieces.push({ ...piece, x: this.x })
    this.x += piece.width
  }
}

/** Altura e linha de base de uma linha, pelos trechos dela (ou pela aparência do parágrafo, quando vazia). */
function metrics(pieces: readonly Piece[], fallback: RunStyle, spacing: LineRule): { height: number; ascent: number } {
  let ascent = 0
  let descent = 0
  const grow = (style: RunStyle) => {
    const family = familyOf(style.family)
    ascent = Math.max(ascent, family.ascent * style.size)
    descent = Math.max(descent, family.descent * style.size)
  }
  for (const { item } of pieces) {
    if (item.kind === 'image' || item.kind === 'drawing') ascent = Math.max(ascent, item.height)
    else grow(item.style)
  }
  if (ascent === 0) grow(fallback)
  const natural = ascent + descent
  if (spacing.rule === 'auto') return { height: natural * spacing.factor, ascent }
  if (spacing.rule === 'atLeast') return { height: Math.max(natural, spacing.points), ascent: Math.max(ascent, spacing.points - descent) }
  // Altura exata: a sobra (ou a falta) fica em cima, como no Word.
  return { height: spacing.points, ascent: spacing.points - descent }
}

export function layoutText(items: readonly InlineItem[], format: ParagraphFormat, fallback: RunStyle, measure: Measure): TextLine[] {
  const lines: TextLine[] = []
  const limit = format.noWrap ? Number.POSITIVE_INFINITY : Math.max(1, format.width)
  let line = new LineBuilder(format.firstLine, limit)

  function finish(last: boolean): void {
    // Espaços do fim não contam na largura nem no alinhamento.
    while (line.pieces.at(-1)?.space) line.pieces.pop()
    const end = line.pieces.at(-1)
    const width = end ? end.x + end.width : line.start
    const { height, ascent } = metrics(line.pieces, fallback, format.spacing)
    const room = Number.isFinite(limit) ? limit - width : 0
    let offset = 0
    if (room > 0 && format.align === 'center') offset = room / 2
    else if (room > 0 && format.align === 'right') offset = room
    else if (room > 0 && format.align === 'justify' && !last) {
      const spaces = line.pieces.filter((piece) => piece.space).length
      const extra = spaces > 0 ? room / spaces : 0
      let shift = 0
      for (const piece of line.pieces) {
        piece.x += shift
        if (piece.space) {
          piece.width += extra
          shift += extra
        }
      }
    }
    lines.push({ pieces: line.pieces, width, height, ascent, offset })
    line = new LineBuilder(0, limit)
  }

  const widthOf = (text: string, style: RunStyle) => measure(style.caps ? text.toLocaleUpperCase('pt-BR') : text, fontOf(style), sizeOf(style))

  /** Largura do que vem até a próxima tabulação ou quebra (para tabulação à direita ou ao centro). */
  function upcoming(from: number): number {
    let total = 0
    for (const next of items.slice(from)) {
      if (next.kind === 'tab' || next.kind === 'break') break
      total += next.kind === 'text' ? widthOf(next.text, next.style) : next.width
    }
    return total
  }

  function addTab(style: RunStyle, index: number): void {
    const stop = format.tabs.find((tab) => tab.position > line.x + 0.5)
    const position = stop?.position ?? (Math.floor((line.x + 0.5) / format.defaultTab) + 1) * format.defaultTab
    let target = position
    if (stop && stop.align !== 'left') {
      const follow = upcoming(index + 1)
      target = stop.align === 'right' ? position - follow : position - follow / 2
    }
    if (stop) line.limit = Math.max(line.limit, stop.position)
    if (target > limit && !stop && line.pieces.length > 0) {
      finish(false)
      target = format.defaultTab
    }
    const gap = Math.max(widthOf(' ', style), target - line.x)
    if (stop?.leader) line.add({ width: gap, item: { kind: 'leader', style, leader: stop.leader }, space: false })
    else line.x += gap
  }

  function addWord(text: string, style: RunStyle): void {
    const width = widthOf(text, style)
    if (line.x + width <= line.limit + 0.01 || line.pieces.length === 0) {
      if (width <= line.limit - line.x + 0.01 || width <= limit) {
        line.add({ width, item: { kind: 'text', text, style }, space: false })
        return
      }
      // Palavra maior que a linha: quebra onde couber.
      let rest = text
      while (rest !== '') {
        let count = rest.length
        while (count > 1 && widthOf(rest.slice(0, count), style) > line.limit - line.x) count -= 1
        line.add({ width: widthOf(rest.slice(0, count), style), item: { kind: 'text', text: rest.slice(0, count), style }, space: false })
        rest = rest.slice(count)
        if (rest !== '') finish(false)
      }
      return
    }
    const start = line.takeWordStart(text)
    finish(false)
    for (const { width: own, item } of start) line.add({ width: own, item, space: false })
    addWord(text, style)
  }

  for (const [index, item] of items.entries()) {
    if (item.kind === 'break') finish(true)
    else if (item.kind === 'tab') addTab(item.style, index)
    else if (item.kind === 'image' || item.kind === 'drawing') {
      if (line.x + item.width > line.limit + 0.01 && line.pieces.length > 0) finish(false)
      line.add({ width: item.width, item, space: false })
    } else {
      for (const token of tokenize(item.text)) {
        if (token.space) line.add({ width: widthOf(token.text, item.style), item: { kind: 'text', text: token.text, style: item.style }, space: true })
        else addWord(token.text, item.style)
      }
    }
  }
  finish(true)
  return lines
}

/** Trechos seguidos de mesma aparência viram um texto só: arquivo menor e seleção contínua. */
function mergeable(a: Piece | undefined, b: Piece): boolean {
  if (!a || a.item.kind !== 'text' || b.item.kind !== 'text') return false
  return a.item.style === b.item.style && Math.abs(a.x + a.width - b.x) < 0.05 && !a.space && !b.space
}

/** O desenho pronto no lugar dele na página, com meio ponto de folga em volta para o contorno. */
export const drawingAt = ({ ops, width, height }: { ops: readonly Op[]; width: number; height: number }, x: number, y: number): Op => ({ op: 'view', x: x - 0.5, y: y - 0.5, width: width + 1, height: height + 1, left: -0.5, top: -0.5, scale: 1, ops })

/** Desenha uma linha com o alto em `y` e o começo em `x`. */
export function drawLine(line: TextLine, x: number, y: number, out: Op[], shadeHeight = line.height): void {
  const baseline = y + line.ascent
  const merged: Piece[] = []
  for (const piece of line.pieces) {
    const last = merged.at(-1)
    if (last && last.item.kind === 'text' && piece.item.kind === 'text' && mergeable(last, piece)) {
      last.item = { ...last.item, text: last.item.text + piece.item.text }
      last.width += piece.width
    } else merged.push({ ...piece })
  }
  for (const piece of merged) {
    const left = x + line.offset + piece.x
    const { item } = piece
    if (item.kind === 'image') {
      out.push({ op: 'image', x: left, y: baseline - item.height, width: item.width, height: item.height, image: item.image, ...(item.crop && { crop: item.crop }) })
      continue
    }
    if (item.kind === 'drawing') {
      out.push(drawingAt(item, left, baseline - item.height))
      continue
    }
    const { style } = item
    const size = sizeOf(style)
    if (item.kind === 'leader') {
      if (item.leader === 'dot') out.push({ op: 'line', x1: left + 2, y1: baseline - 0.5, x2: left + piece.width - 2, y2: baseline - 0.5, color: style.color, width: 0.8, dash: [0.8, 2.4] })
      else out.push({ op: 'line', x1: left, y1: baseline + 0.5, x2: left + piece.width, y2: baseline + 0.5, color: style.color, width: 0.6 })
      continue
    }
    const rise = style.vertical === 'super' ? style.size * SUPER_RISE : style.vertical === 'sub' ? style.size * SUB_RISE : 0
    if (style.highlight) out.push({ op: 'rect', x: left, y, width: piece.width, height: shadeHeight, fill: style.highlight })
    const text = style.caps ? item.text.toLocaleUpperCase('pt-BR') : item.text
    if (text.trim() !== '') out.push({ op: 'text', x: left, y: baseline - rise, text, font: fontOf(style), size, color: style.color, ...(style.link !== undefined && { link: style.link }) })
    if (style.underline) out.push({ op: 'line', x1: left, y1: baseline + size * 0.12, x2: left + piece.width, y2: baseline + size * 0.12, color: style.color, width: Math.max(0.4, size * 0.05) })
    if (style.strike) out.push({ op: 'line', x1: left, y1: baseline - size * 0.28, x2: left + piece.width, y2: baseline - size * 0.28, color: style.color, width: Math.max(0.4, size * 0.05) })
  }
}

export const linesHeight = (lines: readonly TextLine[]): number => lines.reduce((sum, line) => sum + line.height, 0)
