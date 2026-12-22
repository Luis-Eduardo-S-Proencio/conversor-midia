/** Da página do PDF ao slide: caixas de texto, tabelas, figuras, formas e linhas, cada um no lugar dele. */
import type { Block, TableBlock } from './blocks'
import { centerInside, heaviest, intersectionArea, type Rect } from './geometry'
import type { Border, CellBorders } from './grid'
import { collectWords, writeInlines } from './inlines'
import type { PageLayout } from './layout'
import { lineSpans, type Line } from './lines'
import { plainBullet } from './markers'
import type { Inline, TabStop, TextProps } from './model'
import type { Dot, Fill, Outline, PageContent, PlacedImage, Rule } from './page-content'
import { readableSymbols } from './plain-text'
import { pageAlign, type Align, type ParagraphBlock } from './paragraphs'

export interface SlideRun {
  text: string
  font: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  strike?: boolean
  vertical?: 'super' | 'sub'
  color: string
  link?: string
}

/** Marcador de verdade: quem aperta Enter no PowerPoint ganha o próximo. */
export interface SlideBullet {
  char: string
  color: string
  /** Tamanho em relação à letra do texto (1 = igual). */
  scale: number
}

export interface SlideParagraph {
  /** Como se vê na página (no da direita para a esquerda também). */
  align: Align
  runs: SlideRun[]
  rtl?: boolean
  bullet?: SlideBullet
  /** Onde o texto começa depois do marcador, contado do começo do parágrafo. */
  hanging?: number
  tabs?: TabStop[]
  /** Espaço antes, só entre os parágrafos de uma célula. */
  before?: number
  /** Entrelinha, em múltiplos da altura natural da letra. */
  lineHeight?: number
}

export interface SlideCell {
  row: number
  column: number
  rowSpan: number
  columnSpan: number
  paragraphs: SlideParagraph[]
  shade?: string
  borders: CellBorders
  valign: 'top' | 'center' | 'bottom'
  /** Distância do texto às bordas da célula. */
  padding: { left: number; right: number; top: number }
}

export type SlideItem =
  | (Rect & { kind: 'text'; paragraphs: SlideParagraph[]; lines: number; rotation?: number })
  | (Rect & { kind: 'table'; widths: number[]; heights: number[]; cells: SlideCell[] })
  | (Rect & { kind: 'image'; media: string })
  | (Rect & { kind: 'shape'; geometry: 'rect' | 'ellipse' | 'triangle'; radius: number; color?: string; line?: Border })
  | (Rect & { kind: 'line'; color: string; thickness: number; arrows?: { start?: boolean; end?: boolean } })

/** Fundo do slide inteiro: uma cor ou uma figura (o degradê). */
export type SlideBackground = { color: string } | { media: string }

export interface Slide {
  width: number
  height: number
  background?: SlideBackground
  items: SlideItem[]
}

/* Texto */

/** No PowerPoint, a linha simples tem 1,2 vez o tamanho da letra, qualquer que seja a fonte (medido nele). */
const LINE = 1.2
/** Da borda de cima da caixa à primeira linha de base, na entrelinha simples, em partes do tamanho da letra (idem). */
const ASCENTS: Readonly<Record<string, number>> = { Calibri: 0.94, 'Calibri Light': 0.94, 'Courier New': 0.885, Verdana: 0.99, Tahoma: 0.99 }
const DEFAULT_ASCENT = 0.97

const sizeOf = (line: Line) => Math.max(...lineSpans(line).map((span) => span.style.size))

/** Entrelinha menor que a simples encolhe a primeira linha por cima; maior, a empurra para baixo. */
function firstBaseline(line: Line, lineHeight: number): number {
  const ascents = lineSpans(line).map((span) => span.style.size * (ASCENTS[span.style.font] ?? DEFAULT_ASCENT))
  const size = sizeOf(line)
  const spread = size * lineHeight * 0.9
  return lineHeight > 1 ? spread : Math.max(Math.max(...ascents) - (1 - lineHeight) * LINE * size, spread)
}

const sameLook = (a: SlideRun, b: SlideRun) =>
  a.font === b.font && a.size === b.size && a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.strike === b.strike && a.vertical === b.vertical && a.color === b.color && a.link === b.link

function toRun(text: string, props: TextProps, link?: string): SlideRun {
  // Letra de fonte de símbolos (área privada do Unicode) vira a bolinha comum, na letra do texto.
  const readable = readableSymbols(text)
  return {
    text: readable,
    font: readable === text ? props.font : 'Calibri',
    size: props.size,
    bold: props.bold,
    italic: props.italic,
    underline: Boolean(props.underline),
    color: props.color,
    ...(props.strike && { strike: true }),
    ...(props.vertical && { vertical: props.vertical }),
    ...(link !== undefined && { link }),
  }
}

function toRuns(children: readonly Inline[], tab: string): SlideRun[] {
  const runs: SlideRun[] = []
  for (const child of children) {
    const run = child.kind === 'text' ? toRun(child.text, child.props, child.link) : child.kind === 'tab' ? toRun(tab, child.props) : null
    if (!run) continue
    const last = runs.at(-1)
    if (last && sameLook(last, run)) last.text += run.text
    else runs.push(run)
  }
  return runs
}

/** Distância do marcador ao texto. Com mais linhas, vale o começo das de baixo: se elas voltam ao marcador, não há recuo. */
function hangingOf({ marker, lines, firstLine }: ParagraphBlock, left: number): number {
  const [first, second] = lines
  if (!marker || !first) return 0
  if (second) return firstLine < 0 ? second.x0 - left : 0
  const [span, next] = lineSpans(first)
  const rest = span?.text.slice(marker.text.length) ?? ''
  const start = rest.trim() === '' ? next?.x0 : span?.xs[marker.text.length + rest.length - rest.trimStart().length]
  return (start ?? left) - left
}

/** Um parágrafo do slide, contado de `left`: as linhas emendadas, para o texto continuar editável. */
function toParagraph(block: ParagraphBlock, left: number, words: ReadonlySet<string>): SlideParagraph {
  const align = pageAlign(block)
  if (block.rtl) return { align, rtl: true, runs: toRuns(writeInlines(block, block.x0, Number.POSITIVE_INFINITY, { skipMarker: false, words, leaders: false }).children, '    ') }
  const { marker } = block
  const [first] = block.lines
  const hanging = hangingOf(block, left)
  const isBullet = marker?.kind === 'bullet' && hanging > 0
  const { children, tabs } = writeInlines(block, left, Number.POSITIVE_INFINITY, { skipMarker: isBullet, words, leaders: false })
  const size = heaviest(block.lines.flatMap((line) => lineSpans(line).map((span) => [span.style.size, span.text.length] as const)), block.size)
  const lineHeight = block.leading === null || !first ? 1 : Math.min(4, Math.max(0.7, block.leading / (sizeOf(first) * LINE)))
  return {
    align,
    runs: toRuns(children, '\t'),
    ...(isBullet && { bullet: { char: plainBullet(marker.text, marker.span.style.font), color: marker.span.style.color, scale: Math.min(4, Math.max(0.25, marker.span.style.size / size)) } }),
    ...(hanging > 0 && { hanging }),
    ...(tabs.length > 0 && { tabs }),
    ...(Math.abs(lineHeight - 1) > 0.01 && { lineHeight }),
  }
}

/** Alto da caixa de texto que deixa a primeira linha de base onde ela estava. */
function textTop(block: ParagraphBlock, lineHeight = 1): number {
  const [first] = block.lines
  return first ? first.y - firstBaseline(first, lineHeight) : block.y0
}

const textBottom = (block: ParagraphBlock, top: number, lineHeight = 1) => top + block.lines.reduce((sum, line) => sum + sizeOf(line) * LINE * lineHeight, 0)

const flatParagraphs = (blocks: readonly Block[]): ParagraphBlock[] =>
  blocks.flatMap((block) => (block.kind === 'paragraph' ? [block] : block.kind === 'columns' ? block.columns.flatMap((column) => flatParagraphs(column.blocks)) : []))

const allLines = (blocks: readonly Block[]): Line[] =>
  blocks.flatMap((block) =>
    block.kind === 'paragraph' ? block.lines : block.kind === 'columns' ? block.columns.flatMap((column) => allLines(column.blocks)) : block.kind === 'table' ? block.cells.flatMap((cell) => allLines(cell.blocks)) : [],
  )

/** As linhas da direita para a esquerda estão espelhadas (ver bidi.ts): só o retângulo do parágrafo vale. */
const leftOf = (block: ParagraphBlock) => (block.rtl ? block.x0 : Math.min(block.x0, ...block.lines.map((line) => line.x0), block.marker?.span.x0 ?? block.x0))

/* Tabelas */

const trackSizes = (edges: readonly number[]) => edges.slice(1).map((edge, index) => Math.max(1, edge - (edges[index] ?? 0)))

/** Tabela de uma célula só é uma caixa: no slide, texto sobre a forma já desenhada. */
const isBox = (table: TableBlock) => table.cells.length === 1

function tableCell(cell: TableBlock['cells'][number], table: TableBlock, words: ReadonlySet<string>): SlideCell {
  const blocks = flatParagraphs(cell.blocks)
  const left = cell.x0 + table.padding
  let bottom = cell.y0
  let first = 0
  const paragraphs = blocks.map((block, index) => {
    const paragraph = toParagraph(block, block.align === 'left' ? Math.min(left, leftOf(block)) : left, words)
    const top = textTop(block, paragraph.lineHeight)
    const gap = Math.max(0, top - bottom)
    if (index === 0) first = gap
    bottom = textBottom(block, top, paragraph.lineHeight)
    return index > 0 && gap > 0.5 ? { ...paragraph, before: gap } : paragraph
  })
  return {
    row: cell.row,
    column: cell.column,
    rowSpan: cell.rowSpan,
    columnSpan: cell.columnSpan,
    paragraphs,
    borders: cell.borders,
    valign: cell.valign,
    padding: { left: table.padding, right: table.paddingRight, top: cell.valign === 'top' ? first : 0 },
    ...(cell.shade !== undefined && { shade: cell.shade }),
  }
}

const tableItem = (table: TableBlock, words: ReadonlySet<string>): SlideItem => ({
  kind: 'table',
  x0: table.x0,
  y0: table.y0,
  x1: table.x1,
  y1: table.y1,
  widths: trackSizes(table.xs),
  heights: trackSizes(table.ys),
  cells: table.cells.map((cell) => tableCell(cell, table, words)),
})

/* Blocos */

interface Collected {
  /** Textos e tabelas, por cima de tudo. */
  texts: SlideItem[]
  images: PlacedImage[]
  tables: Rect[]
}

function collect(blocks: readonly Block[], words: ReadonlySet<string>, result: Collected): void {
  for (const block of blocks) {
    if (block.kind === 'paragraph') {
      const x0 = leftOf(block)
      const paragraph = toParagraph(block, x0, words)
      const y0 = textTop(block, paragraph.lineHeight)
      result.texts.push({ kind: 'text', x0, y0, x1: block.x1, y1: textBottom(block, y0, paragraph.lineHeight), paragraphs: [paragraph], lines: block.lines.length })
    } else if (block.kind === 'table') {
      if (isBox(block)) collect(block.cells.flatMap((cell) => cell.blocks), words, result)
      else {
        result.tables.push(block)
        result.texts.push(tableItem(block, words))
        for (const cell of block.cells) collect(cell.blocks.filter((inner) => inner.kind === 'image'), words, result)
      }
    } else if (block.kind === 'image') result.images.push(block.image)
    else if (block.kind === 'columns') for (const column of block.columns) collect(column.blocks, words, result)
  }
}

/* Formas e linhas */

const inside = (inner: Rect, outer: Rect) => inner.x0 >= outer.x0 - 3 && inner.x1 <= outer.x1 + 3 && inner.y0 >= outer.y0 - 3 && inner.y1 <= outer.y1 + 3

const sameRect = (a: Rect, b: Rect) => Math.abs(a.x0 - b.x0) < 2 && Math.abs(a.x1 - b.x1) < 2 && Math.abs(a.y0 - b.y0) < 2 && Math.abs(a.y1 - b.y1) < 2

/** Menor que isto é sublinhado ou enfeite de texto, não forma. */
const MIN_SHAPE = 3

type Shape = Extract<SlideItem, { kind: 'shape' }>

const shapeOf = ({ x0, x1, y0, y1 }: Rect, radius: number, color: string | undefined, line: Outline | undefined): Shape => ({
  kind: 'shape',
  geometry: 'rect',
  x0,
  x1,
  y0,
  y1,
  radius,
  ...(color !== undefined && { color }),
  ...(line && { line: { color: line.color, thickness: line.thickness } }),
})

/**
 * O que é pintado atrás do texto, na ordem do PDF: retângulos (com o contorno deles) e figuras. O branco só
 * conta por cima de outra cor; sozinho, é o próprio papel.
 */
function painted(fills: readonly Fill[], images: readonly PlacedImage[], outlines: readonly Outline[]): SlideItem[] {
  const used = new Set<Outline>()
  const ordered = [...fills.map((fill) => ({ fill, order: fill.order })), ...images.map((image) => ({ image, order: image.order ?? Number.MAX_SAFE_INTEGER }))].toSorted((a, b) => a.order - b.order)
  const items: SlideItem[] = []
  for (const entry of ordered) {
    if ('image' in entry) {
      const { x0, y0, x1, y1, media } = entry.image
      if (media !== undefined) items.push({ kind: 'image', x0, y0, x1, y1, media })
      continue
    }
    const { fill } = entry
    if (fill.color === 'FFFFFF' && !items.some((item) => intersectionArea(item, fill) > 1)) continue
    const outline = outlines.find((line) => !used.has(line) && sameRect(line, fill))
    if (outline) used.add(outline)
    items.push(shapeOf(outline ?? fill, outline?.radius || fill.radius || 0, fill.color, outline))
  }
  return [...items, ...outlines.filter((line) => !used.has(line)).map((line) => shapeOf(line, line.radius, undefined, line))]
}

const centerOf = (rect: Rect) => ({ x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 })

/** Triângulo na ponta da linha é a seta dela, e a linha vai até o bico. */
function withArrows(rule: Rule, arrows: Set<Dot>): SlideItem {
  const { x0, y0, x1, y1, color, thickness, horizontal } = rule
  const middle = centerOf(rule)
  const line = { x0, y0, x1, y1 }
  const ends = { start: false, end: false }
  for (const arrow of arrows) {
    const center = centerOf(arrow)
    const side = Math.max(arrow.x1 - arrow.x0, arrow.y1 - arrow.y0)
    const [across, along, from, to] = horizontal ? [center.y - middle.y, center.x, x0, x1] : [center.x - middle.x, center.y, y0, y1]
    if (Math.abs(across) > 1.5 || side > thickness * 8 + 4) continue
    const end = Math.abs(along - to) <= side ? 'end' : Math.abs(along - from) <= side ? 'start' : null
    if (!end) continue
    ends[end] = true
    arrows.delete(arrow)
    if (horizontal && end === 'end') line.x1 = Math.max(x1, arrow.x1)
    else if (horizontal) line.x0 = Math.min(x0, arrow.x0)
    else if (end === 'end') line.y1 = Math.max(y1, arrow.y1)
    else line.y0 = Math.min(y0, arrow.y0)
  }
  return { kind: 'line', ...line, color, thickness, ...((ends.start || ends.end) && { arrows: ends }) }
}

const GEOMETRY = { round: 'ellipse', square: 'rect', arrow: 'triangle' } as const

/** Fundo da página inteira, embaixo de tudo: vai para o fundo do slide, e não atrapalha na hora de editar. */
function takeBackground(items: SlideItem[], page: PageContent): SlideBackground | undefined {
  const [first] = items
  if (!first || first.x0 > 1 || first.y0 > 1 || first.x1 < page.width - 1 || first.y1 < page.height - 1) return undefined
  const background = first.kind === 'shape' && first.color !== undefined && !first.line && first.radius === 0 ? { color: first.color } : first.kind === 'image' ? { media: first.media } : undefined
  if (background) items.shift()
  return background
}

/** `layout`: a montagem de `forLayout(content)`. */
export function slideFromPage(content: PageContent, layout: PageLayout): Slide {
  const words = collectWords(allLines(layout.blocks))
  const { texts, images, tables }: Collected = { texts: [], images: [], tables: [] }
  collect(layout.blocks, words, { texts, images, tables })
  const free = (rect: Rect) => !tables.some((table) => inside(rect, table))
  const outlines = [...new Set(content.rules.flatMap((rule) => (rule.outline ? [rule.outline] : [])))].filter(free)
  const fills = content.fills.filter((fill) => fill.x1 - fill.x0 >= MIN_SHAPE && fill.y1 - fill.y0 >= MIN_SHAPE && free(fill))
  const items = painted(fills, [...content.images.filter((image) => image.backdrop), ...images], outlines)
  const background = takeBackground(items, content)

  const bullets = flatParagraphs(layout.blocks).flatMap((block) => (block.marker ? [block.marker.span] : []))
  const dots = content.dots.filter((dot) => free(dot) && !bullets.some((span) => Math.abs(span.x0 - dot.x0) < 1 && span.y > dot.y0 && span.y - span.style.size < dot.y1))
  const arrows = new Set(dots.filter((dot) => dot.shape === 'arrow'))
  const drawn = new Set(outlines)
  /** O sublinhado já está no texto: a linha dele sairia por cima, e ficaria no lugar quando o texto mudasse. */
  const isUnderline = (rule: Rule) => rule.horizontal && layout.textRules.some((line) => Math.abs(line.y0 - rule.y0) < 1 && rule.x0 > line.x0 - 1 && rule.x1 < line.x1 + 1)
  for (const rule of content.rules) {
    if ((rule.outline && drawn.has(rule.outline)) || !free(rule) || isUnderline(rule) || Math.max(rule.x1 - rule.x0, rule.y1 - rule.y0) < MIN_SHAPE) continue
    items.push(withArrows(rule, arrows))
  }
  for (const dot of dots) {
    if (dot.color === undefined || (dot.shape === 'arrow' && !arrows.has(dot)) || images.some((image) => centerInside(dot, image))) continue
    items.push({ ...shapeOf(dot, 0, dot.color, undefined), geometry: GEOMETRY[dot.shape ?? 'round'] })
  }

  for (const text of content.rotated) {
    if (text.quarterTurns === null) continue
    const { font, size, bold, italic, color } = text.style
    texts.push({ kind: 'text', x0: text.x0, y0: text.y0, x1: text.x1, y1: text.y1, paragraphs: [{ align: 'left', runs: [{ text: text.text, font, size, bold, italic, underline: false, color }] }], lines: text.lines ?? 1, rotation: text.quarterTurns * 90 })
  }
  return { width: content.width, height: content.height, ...(background && { background }), items: [...items, ...texts] }
}

/** A página como a montagem do texto deve vê-la: os fundos em figura não contam como figuras no meio dele. */
export const forLayout = (content: PageContent): PageContent => ({ ...content, images: content.images.filter((image) => !image.backdrop) })
