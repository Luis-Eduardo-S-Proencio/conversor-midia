/** Da página do PDF ao slide: caixas de texto, tabelas, figuras, fundos e linhas, cada um no lugar dele. */
import type { Block, TableBlock } from './blocks'
import type { Rect } from './geometry'
import type { PageLayout } from './layout'
import { needsSpace, type Line, type Span } from './lines'
import type { PageContent } from './page-content'
import { readableSymbols } from './plain-text'
import { pageAlign, type Align, type ParagraphBlock } from './paragraphs'

export interface SlideRun {
  text: string
  font: string
  size: number
  bold: boolean
  italic: boolean
  underline: boolean
  color: string
  link?: string
}

export interface SlideParagraph {
  /** Como se vê na página (no da direita para a esquerda também). */
  align: Align
  runs: SlideRun[]
  rtl?: boolean
}

export interface SlideCell {
  row: number
  column: number
  rowSpan: number
  columnSpan: number
  paragraphs: SlideParagraph[]
  shade?: string
  bordered: boolean
}

export type SlideItem =
  | (Rect & { kind: 'text'; paragraphs: SlideParagraph[]; lines: number; rotation?: number })
  | (Rect & { kind: 'table'; widths: number[]; heights: number[]; cells: SlideCell[] })
  | (Rect & { kind: 'image'; media: string })
  | (Rect & { kind: 'rect'; color: string })
  | (Rect & { kind: 'line'; color: string; thickness: number })

export interface Slide {
  width: number
  height: number
  items: SlideItem[]
}

const toRun = (span: Span, text = span.text): SlideRun => ({
  text,
  font: span.style.font,
  size: span.style.size,
  bold: span.style.bold,
  italic: span.style.italic,
  underline: Boolean(span.underline),
  color: span.style.color,
  ...(span.link !== undefined && { link: span.link }),
})

const sameLook = (a: SlideRun, b: SlideRun) => a.font === b.font && a.size === b.size && a.bold === b.bold && a.italic === b.italic && a.underline === b.underline && a.color === b.color && a.link === b.link

/** Letra de fonte de símbolos (área privada do Unicode) vira a bolinha comum, na letra do texto. */
function readableRun(span: Span): SlideRun {
  const text = readableSymbols(span.text)
  return text === span.text ? toRun(span) : { ...toRun(span, text), font: 'Calibri' }
}

function push(runs: SlideRun[], run: SlideRun): void {
  const last = runs.at(-1)
  if (last && sameLook(last, run)) last.text += run.text
  else runs.push(run)
}

function lineRuns(line: Line, runs: SlideRun[]): void {
  let previous: Span | undefined
  for (const [index, segment] of line.segments.entries()) {
    for (const span of segment.spans) {
      const gap = previous === undefined ? '' : segment.spans[0] === span && index > 0 ? '    ' : needsSpace(previous, span) ? ' ' : ''
      if (gap !== '' && runs.length > 0) (runs.at(-1) as SlideRun).text += gap
      push(runs, readableRun(span))
      previous = span
    }
  }
}

/** Um parágrafo do slide: as linhas emendadas, para o texto continuar editável. */
function toParagraph(block: ParagraphBlock): SlideParagraph {
  const runs: SlideRun[] = []
  // O marcador já está na primeira linha; o de fonte de símbolos (que o slide não teria) vira a bolinha comum.
  for (const line of block.lines) {
    const last = runs.at(-1)
    if (last && !last.text.endsWith(' ')) last.text += ' '
    lineRuns(line, runs)
  }
  return { align: pageAlign(block), runs, ...(block.rtl && { rtl: true }) }
}

const paragraphsOf = (blocks: readonly Block[]): SlideParagraph[] =>
  blocks.flatMap((block) => (block.kind === 'paragraph' ? [toParagraph(block)] : block.kind === 'columns' ? block.columns.flatMap((column) => paragraphsOf(column.blocks)) : []))

const trackSizes = (edges: readonly number[]) => edges.slice(1).map((edge, index) => Math.max(1, edge - (edges[index] ?? 0)))

/** Tabela de uma célula só é uma caixa: no slide, texto sobre o fundo já desenhado. */
const isBox = (table: TableBlock) => table.cells.length === 1

function tableItem(table: TableBlock): SlideItem {
  return {
    kind: 'table',
    x0: table.x0,
    y0: table.y0,
    x1: table.x1,
    y1: table.y1,
    widths: trackSizes(table.xs),
    heights: trackSizes(table.ys),
    cells: table.cells.map((cell) => ({
      row: cell.row,
      column: cell.column,
      rowSpan: cell.rowSpan,
      columnSpan: cell.columnSpan,
      paragraphs: paragraphsOf(cell.blocks),
      bordered: Boolean(cell.borders.top ?? cell.borders.bottom ?? cell.borders.left ?? cell.borders.right),
      ...(cell.shade !== undefined && { shade: cell.shade }),
    })),
  }
}

function blockItems(blocks: readonly Block[], items: SlideItem[], tables: Rect[]): void {
  for (const block of blocks) {
    if (block.kind === 'paragraph') {
      // As linhas da direita para a esquerda estão espelhadas (ver bidi.ts): só o retângulo do parágrafo vale.
      const x0 = block.rtl ? block.x0 : Math.min(block.x0, ...block.lines.map((line) => line.x0), block.marker?.span.x0 ?? block.x0)
      items.push({ kind: 'text', x0, y0: block.y0, x1: block.x1, y1: block.y1, paragraphs: [toParagraph(block)], lines: block.lines.length })
    } else if (block.kind === 'table') {
      if (isBox(block)) blockItems(block.cells.flatMap((cell) => cell.blocks), items, tables)
      else {
        tables.push(block)
        items.push(tableItem(block))
        // Figuras dentro das células vão por cima da tabela: a célula do PowerPoint só tem texto.
        for (const cell of block.cells) blockItems(cell.blocks.filter((inner) => inner.kind === 'image'), items, tables)
      }
    } else if (block.kind === 'image') {
      if (block.image.media !== undefined && block.placement !== 'behind') items.push({ kind: 'image', x0: block.x0, y0: block.y0, x1: block.x1, y1: block.y1, media: block.image.media })
    } else if (block.kind === 'columns') for (const column of block.columns) blockItems(column.blocks, items, tables)
  }
}

const inside = (inner: Rect, outer: Rect) => inner.x0 >= outer.x0 - 3 && inner.x1 <= outer.x1 + 3 && inner.y0 >= outer.y0 - 3 && inner.y1 <= outer.y1 + 3

/** Menor que isto é sublinhado ou enfeite de texto, não forma. */
const MIN_SHAPE = 3

export function slideFromPage(content: PageContent, layout: PageLayout): Slide {
  const front: SlideItem[] = []
  const tables: Rect[] = []
  blockItems(layout.blocks, front, tables)
  const back: SlideItem[] = []
  const free = (rect: Rect) => !tables.some((table) => inside(rect, table))
  for (const block of layout.blocks) {
    if (block.kind === 'image' && block.placement === 'behind' && block.image.media !== undefined) back.push({ kind: 'image', x0: block.image.x0, y0: block.image.y0, x1: block.image.x1, y1: block.image.y1, media: block.image.media })
  }
  for (const fill of content.fills.toSorted((a, b) => a.order - b.order)) {
    if (fill.x1 - fill.x0 < MIN_SHAPE || fill.y1 - fill.y0 < MIN_SHAPE || fill.color.toUpperCase() === 'FFFFFF' || !free(fill)) continue
    back.push({ kind: 'rect', x0: fill.x0, y0: fill.y0, x1: fill.x1, y1: fill.y1, color: fill.color })
  }
  for (const rule of content.rules) {
    if (!free(rule) || Math.max(rule.x1 - rule.x0, rule.y1 - rule.y0) < MIN_SHAPE) continue
    back.push({ kind: 'line', x0: rule.x0, y0: rule.y0, x1: rule.x1, y1: rule.y1, color: rule.color, thickness: rule.thickness })
  }
  for (const text of content.rotated) {
    if (text.quarterTurns === null) continue
    const run: SlideRun = { text: text.text, font: text.style.font, size: text.style.size, bold: text.style.bold, italic: text.style.italic, underline: false, color: text.style.color }
    front.push({ kind: 'text', x0: text.x0, y0: text.y0, x1: text.x1, y1: text.y1, paragraphs: [{ align: 'left', runs: [run] }], lines: 1, rotation: text.quarterTurns * 90 })
  }
  const images = front.filter((item) => item.kind === 'image')
  const rest = front.filter((item) => item.kind !== 'image')
  return { width: content.width, height: content.height, items: [...back, ...images, ...rest] }
}
