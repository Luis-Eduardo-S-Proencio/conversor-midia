/** Dos blocos de uma página aos do documento: parágrafos com recuos e espaços, títulos, listas, tabelas e figuras. */
import type { Block, ImageBlock, RuleBlock, ShapeBlock, TableBlock, TableCell } from './blocks'
import { naturalLineHeight } from './fonts'
import { heaviest, unionOf, weightedMode, type Rect } from './geometry'
import { collectWords, inlineText, propsOf, writeInlines } from './inlines'
import type { PageLayout } from './layout'
import { lineSpans, type Line, type Span } from './lines'
import { continueSequence, plainBullet } from './markers'
import type { Cell, DocBlock, Inline, ListDef, Paragraph, Row, Table, TextProps } from './model'
import { paragraphText, type ParagraphBlock } from './paragraphs'
import type { PageTags } from './structure'
import { joinBoxes } from './tables'

const lineBox = (size: number, font: string) => size * naturalLineHeight(font)

const dominantProps = (lines: readonly Line[], fallback: TextProps): TextProps => {
  const spans = lines.flatMap(lineSpans).filter((span) => !span.vertical)
  const font = heaviest(spans.map((span) => [span.style.font, span.text.length] as const), fallback.font)
  const size = heaviest(spans.map((span) => [span.style.size, span.text.length] as const), fallback.size)
  const match = spans.find((span) => span.style.font === font && span.style.size === size) ?? spans[0]
  return match ? propsOf(match) : fallback
}

/** Parte da altura natural da linha que fica acima da linha de base. */
const ASCENT_SHARE = 0.79

const roundTo = (value: number, step: number) => Math.round(value / step) * step

export interface FlowState {
  /** Onde terminou o bloco anterior, na página (y). */
  bottom: number
}

export interface BlockContext {
  tags: PageTags | undefined
  /** Cabeçalho, rodapé ou nota: sem títulos nem listas. */
  furniture: boolean
  /** Entrelinha dos parágrafos de uma linha só, quando não é a do texto. */
  singleLine?: number
}

export class DocBuilder {
  readonly lists: ListDef[] = []
  readonly images: string[] = []
  private readonly imageIds = new Map<string, number>()
  private readonly base: TextProps
  private readonly words: ReadonlySet<string>
  private readonly headingSizes: number[]
  /** Entrelinha mais comum (múltiplo da altura natural), para linhas sozinhas. */
  private readonly commonLine: number
  /** Parágrafos com marcador já lançados, para decidir depois o que vira lista do Word. */
  private readonly sequences: Array<{ key: string; last: number; list: ListDef; left: number }> = []

  constructor(layouts: readonly PageLayout[]) {
    const paragraphs = layouts.flatMap((layout) => collectParagraphs(layout.blocks))
    const spans = paragraphs.flatMap((block) => block.lines.flatMap(lineSpans))
    const font = heaviest(spans.map((span) => [span.style.font, span.text.length] as const), 'Arial')
    const size = heaviest(spans.filter((span) => !span.vertical).map((span) => [span.style.size, span.text.length] as const), 11)
    this.base = { font, size, bold: false, italic: false, color: '000000' }
    this.words = collectWords(paragraphs.flatMap((block) => block.lines))
    this.headingSizes = findHeadingSizes(layouts, size)
    const ratios = paragraphs.flatMap((block): Array<readonly [number, number]> => (block.leading === null ? [] : [[block.leading / lineBox(block.size, font), block.lines.length]]))
    this.commonLine = Math.min(2.5, Math.max(0.85, weightedMode(ratios, 0.05, 1)))
  }

  get baseProps(): TextProps {
    return this.base
  }

  imageIndex(media: string): number {
    const known = this.imageIds.get(media)
    if (known !== undefined) return known
    const index = this.images.length
    this.images.push(media)
    this.imageIds.set(media, index)
    return index
  }

  /* Blocos */

  blocks(found: readonly Block[], rect: Rect, state: FlowState, context: BlockContext, inCell: boolean): DocBlock[] {
    const blocks = joinBoxes(found)
    const result: DocBlock[] = []
    let floating: Inline[] = []
    const attach = (paragraph: Paragraph) => {
      paragraph.children.unshift(...floating)
      floating = []
      return paragraph
    }
    for (const [index, block] of blocks.entries()) {
      switch (block.kind) {
        case 'paragraph':
          result.push(attach(this.paragraph(block, blocks.find((other, at) => at > index && other.kind !== 'shape'), rect, state, context, inCell)))
          break
        case 'table': {
          const gap = block.y0 - state.bottom
          // Forma na altura da tabela: presa ao parágrafo de cima, e não ao de baixo, que pode já ser de outra página.
          if (floating.some((inline) => inline.kind === 'shape')) {
            const above = result.at(-1)
            if (above?.kind === 'paragraph') above.children.unshift(...floating.splice(0))
            else result.push(attach(emptyParagraph('left', 1)))
          }
          const previous = result.at(-1)
          // O Word cola tabelas vizinhas numa só, e a tabela não tem espaço antes: um parágrafo mínimo separa.
          if (previous?.kind === 'table' || (previous === undefined && gap > 4 && !inCell)) result.push(spacer(Math.max(1, gap)))
          else if (previous?.kind === 'paragraph') previous.after = Math.max(0, gap)
          result.push(this.table(block, rect, context))
          state.bottom = block.y1
          break
        }
        case 'image': {
          const inline = this.image(block, rect, inCell)
          if (!inline) break
          if (inline.kind === 'image' && inline.float) {
            floating.push(inline)
            break
          }
          const paragraph = emptyParagraph(block.align, Math.max(0, block.y0 - state.bottom))
          paragraph.children.push(inline)
          if (block.align === 'left') paragraph.left = Math.max(0, block.x0 - rect.x0)
          result.push(attach(paragraph))
          state.bottom = block.y1
          break
        }
        case 'shape':
          floating.push(shapeInline(block))
          break
        case 'rule':
          this.rule(block, rect, state, result)
          break
        case 'columns':
          // Colunas dentro de coluna ou célula: na ordem de leitura.
          for (const column of block.columns) result.push(...this.blocks(column.blocks, column, { bottom: column.y0 }, context, inCell))
          state.bottom = block.y1
          break
      }
    }
    if (floating.length > 0) {
      const last = result.findLast((block) => block.kind === 'paragraph')
      if (last?.kind === 'paragraph') last.children.unshift(...floating)
      else result.push(attach(emptyParagraph('left', 0)))
    }
    return result
  }

  private paragraph(block: ParagraphBlock, next: Block | undefined, rect: Rect, state: FlowState, context: BlockContext, inCell: boolean): Paragraph {
    const props = dominantProps(block.lines, this.base)
    const natural = lineBox(props.size, props.font)
    const ratio = block.leading === null ? (context.singleLine ?? this.commonLine) : block.leading / natural
    const lineHeight = Math.min(4, Math.max(0.7, roundTo(ratio, 0.01)))
    const first = block.lines[0]
    const last = block.lines.at(-1) ?? first
    // O Word põe a sobra da entrelinha abaixo do texto: a última linha também a ocupa. A que falta, ele corta em cima.
    const top = (first?.y ?? block.y0) - natural * (ASCENT_SHARE - Math.max(0, 1 - lineHeight))
    const before = Math.max(0, top - state.bottom)
    state.bottom = (last?.y ?? block.y1) + natural * (Math.max(1, lineHeight) - ASCENT_SHARE)

    const heading = inCell || context.furniture ? 0 : this.headingLevel(block, next, context)
    const list = heading === 0 && !context.furniture ? this.listFor(block, inCell) : null
    const { children, tabs } = writeInlines(block, rect.x0, rect.x1, { skipMarker: list !== null, words: this.words })
    const shade = paragraphShade(block, rect)
    if (shade !== undefined) for (const child of children) if ('props' in child) child.props = { ...child.props, shade: undefined }
    const hanging = list !== null && block.firstLine >= 0
    return {
      kind: 'paragraph',
      heading,
      align: block.align,
      left: block.left,
      right: block.right,
      firstLine: hanging ? 0 : block.firstLine,
      before: before < 0.6 ? 0 : before,
      after: 0,
      lineHeight,
      ...(list && block.marker && { list: { id: list.id, props: list.kind === 'bullet' ? bulletProps(block.marker.span, props) : propsOf(block.marker.span) } }),
      tabs,
      children,
      ...(shade !== undefined && { shade }),
      ...(block.rtl && { rtl: true }),
    }
  }

  private headingLevel(block: ParagraphBlock, next: Block | undefined, context: BlockContext): 0 | 1 | 2 | 3 {
    const tagged = block.tag === undefined ? 0 : (context.tags?.headingOf(block.tag) ?? 0)
    if (tagged > 0) return Math.min(3, tagged) as 1 | 2 | 3
    const index = isLargeTitle(block, this.base.size) ? this.headingSizes.indexOf(block.size) : -1
    if (index >= 0) return (index + 1) as 1 | 2 | 3
    // Do tamanho do texto, mas em negrito, curto e com texto comum embaixo: subtítulo.
    const follows = next?.kind === 'paragraph' && !isAllBold(next)
    return follows && isBoldTitle(block) ? (Math.min(3, this.headingSizes.length + 1) as 1 | 2 | 3) : 0
  }

  /** Lista do Word para o marcador, ou `null` quando ele deve ficar como texto. */
  private listFor(block: ParagraphBlock, inCell: boolean): ListDef | null {
    const { marker } = block
    if (!marker || marker.kind === 'outline') return null
    const suffix = block.firstLine < 0 ? 'tab' : 'space'
    if (marker.kind === 'bullet') {
      const text = plainBullet(marker.text, marker.span.style.font)
      const known = this.lists.find((list) => list.kind === 'bullet' && list.text === text && list.suffix === suffix)
      return known ?? this.addList({ kind: 'bullet', text, start: 1, suffix })
    }
    // Dentro de célula, a numeração costuma ser da própria tabela (coluna "Item"): fica como texto.
    if (inCell || marker.value === undefined || marker.pattern === undefined) return null
    const left = Math.round((block.marker?.span.x0 ?? 0) / 4)
    for (const sequence of this.sequences.toReversed()) {
      const adjusted = continueSequence({ kind: sequence.list.kind, text: '', value: sequence.last }, marker)
      const key = `${adjusted.kind}|${marker.pattern}|${suffix}`
      if (sequence.key === key && Math.abs(sequence.left - left) <= 2 && adjusted.value === sequence.last + 1) {
        sequence.last = adjusted.value
        return sequence.list
      }
    }
    const list = this.addList({ kind: marker.kind, text: marker.pattern, start: marker.value, suffix })
    this.sequences.push({ key: `${marker.kind}|${marker.pattern}|${suffix}`, last: marker.value, list, left })
    return list
  }

  private addList(list: Omit<ListDef, 'id'>): ListDef {
    const added = { ...list, id: this.lists.length + 1 }
    this.lists.push(added)
    return added
  }

  private image(block: ImageBlock, rect: Rect, inCell: boolean): Inline | null {
    const { media } = block.image
    if (media === undefined) return null
    const width = block.x1 - block.x0
    const height = block.y1 - block.y0
    const image = this.imageIndex(media)
    if (block.placement !== 'inline' && !inCell) {
      return { kind: 'image', image, width, height, float: { x: block.x0, y: block.y0, behind: block.placement === 'behind', ...(block.placement === 'fixed' && { wraps: false }) } }
    }
    // Maior que a célula ou a coluna: cabe nela sem deformar.
    const room = rect.x1 - rect.x0
    const scale = inCell && width > room && room > 0 ? room / width : 1
    return { kind: 'image', image, width: width * scale, height: height * scale }
  }

  private rule(block: RuleBlock, rect: Rect, state: FlowState, result: DocBlock[]): void {
    const previous = result.at(-1)
    const gap = block.y0 - state.bottom
    const spansRegion = block.x0 - rect.x0 < 6 && rect.x1 - block.x1 < 6
    // Filete de margem a margem logo abaixo do texto: borda do próprio parágrafo.
    if (previous?.kind === 'paragraph' && !previous.rule && spansRegion && gap < 14 && previous.children.length > 0) {
      previous.rule = { ...block.border, space: Math.max(0, Math.min(31, gap)) }
      state.bottom = block.y0
      return
    }
    const paragraph = emptyParagraph('left', Math.max(0, gap - 2))
    paragraph.left = Math.max(0, block.x0 - rect.x0)
    paragraph.right = Math.max(0, rect.x1 - block.x1)
    paragraph.rule = { ...block.border, space: 1 }
    result.push(paragraph)
    state.bottom = block.y0
  }

  /* Tabelas */

  private table(block: TableBlock, rect: Rect, context: BlockContext): Table {
    const widths = block.xs.slice(1).map((x, index) => x - (block.xs[index] ?? 0))
    const rows: Row[] = []
    const rowCount = block.ys.length - 1
    for (let row = 0; row < rowCount; row += 1) {
      const height = (block.ys[row + 1] ?? 0) - (block.ys[row] ?? 0)
      const cells: Cell[] = []
      let column = 0
      while (column < widths.length) {
        const cell = block.cells.find((item) => column >= item.column && column < item.column + item.columnSpan && row >= item.row && row < item.row + item.rowSpan)
        if (!cell) {
          cells.push({ columnSpan: 1, borders: {}, valign: 'top', content: [emptyParagraph('left', 0)] })
          column += 1
          continue
        }
        cells.push(this.cell(cell, row, block, context))
        column = cell.column + cell.columnSpan
      }
      rows.push({ height, cells })
    }
    return { kind: 'table', indent: block.x0 - rect.x0, widths, padding: { left: block.padding, right: block.paddingRight }, rows }
  }

  private cell(cell: TableCell, row: number, block: TableBlock, context: BlockContext): Cell {
    const merged = cell.rowSpan > 1
    const shared = { columnSpan: cell.columnSpan, borders: cell.borders, valign: cell.valign, ...(cell.shade !== undefined && { shade: cell.shade }) }
    if (merged && row > cell.row) return { ...shared, merge: 'continue', content: [emptyParagraph('left', 0)] }
    const inner = { x0: cell.x0 + block.padding, x1: cell.x1 - block.paddingRight, y0: cell.y0, y1: cell.y1 }
    const state: FlowState = { bottom: cell.valign === 'top' ? cell.y0 : (unionOf(cell.blocks)?.y0 ?? cell.y0) }
    const content = this.blocks(cell.blocks, inner, state, context, true)
    const [first] = content
    if (first?.kind === 'paragraph' && cell.valign !== 'top') first.before = 0
    for (const item of content) if (item.kind === 'paragraph' && item.lineHeight > 1 && item.children.length > 0 && isSingleLine(item, cell)) item.lineHeight = 1
    // A célula precisa terminar num parágrafo.
    if (content.length === 0 || content.at(-1)?.kind === 'table') content.push(emptyParagraph('left', 0))
    return { ...shared, ...(merged && { merge: 'start' as const }), content }
  }
}

/** Faixa pintada de margem a margem atrás de todas as linhas: o fundo é do parágrafo, e não só das letras. */
function paragraphShade(block: ParagraphBlock, rect: Rect): string | undefined {
  const spans = block.lines.flatMap(lineSpans)
  const shade = spans[0]?.shade
  const reaches = (span: Span) => span.shade === shade && span.band !== undefined && span.band.x0 <= rect.x0 + 6 && span.band.x1 >= rect.x1 - 6
  return shade !== undefined && spans.every(reaches) ? shade : undefined
}

const shapeInline = ({ x0, x1, y0, y1, fill, line, radius }: ShapeBlock): Inline => ({
  kind: 'shape',
  width: x1 - x0,
  height: y1 - y0,
  float: { x: x0, y: y0, behind: true },
  radius,
  ...(fill !== undefined && { fill }),
  ...(line && { line }),
})

const isAllBold = (block: ParagraphBlock) => block.lines.flatMap(lineSpans).every((span) => span.style.bold)

/** Linha curta, toda em negrito, sem ponto final: "CLÁUSULA PRIMEIRA – DO OBJETO". */
function isBoldTitle(block: ParagraphBlock): boolean {
  if (block.lines.length > 2 || block.align === 'right' || block.marker?.kind === 'bullet' || !isAllBold(block)) return false
  const text = paragraphText(block).trim()
  return text.length >= 3 && text.length <= 120 && !/[.;,:]$/.test(text)
}

/** Parágrafo de uma linha numa célula: a entrelinha do texto corrido não vale ali. */
const isSingleLine = (paragraph: Paragraph, cell: TableCell) => inlineText(paragraph.children).length * 3 < (cell.x1 - cell.x0) * 1.2

/** O símbolo fica com a fonte do texto: as de símbolos podem não existir no aparelho de quem abre. */
const bulletProps = (marker: Span, text: TextProps): TextProps => ({ ...propsOf(marker), font: text.font, underline: undefined })

export const emptyParagraph = (align: Paragraph['align'], before: number): Paragraph => ({
  kind: 'paragraph',
  heading: 0,
  align,
  left: 0,
  right: 0,
  firstLine: 0,
  before,
  after: 0,
  lineHeight: 1,
  tabs: [],
  children: [],
})

/** Parágrafo vazio de altura mínima, só para dar espaço. */
function spacer(height: number): Paragraph {
  return { ...emptyParagraph('left', Math.max(0, height - 2)) }
}

function collectParagraphs(blocks: readonly Block[]): ParagraphBlock[] {
  return blocks.flatMap((block): ParagraphBlock[] => {
    if (block.kind === 'paragraph') return [block]
    if (block.kind === 'columns') return block.columns.flatMap((column) => collectParagraphs(column.blocks))
    if (block.kind === 'table') return block.cells.flatMap((cell) => collectParagraphs(cell.blocks))
    return []
  })
}

/** Tamanhos de letra dos títulos: maiores que o texto, em poucas linhas. No máximo três. */
function findHeadingSizes(layouts: readonly PageLayout[], base: number): number[] {
  const letters = new Map<number, number>()
  let total = 0
  for (const block of layouts.flatMap((layout) => collectParagraphs(layout.blocks.filter((item) => item.kind !== 'table')))) {
    const length = paragraphText(block).length
    total += length
    if (isLargeTitle(block, base)) letters.set(block.size, (letters.get(block.size) ?? 0) + length)
  }
  return [...letters]
    .filter(([, count]) => count < total * 0.3)
    .map(([size]) => size)
    .toSorted((a, b) => b - a)
    .slice(0, 3)
}

/** Letra bem maior que a do texto, ou um pouco maior e em negrito. */
const isLargeTitle = (block: ParagraphBlock, base: number) =>
  block.lines.length <= 3 && block.lines.every((line) => line.segments.length === 1) && (block.size >= base * 1.3 || (block.size >= base * 1.08 && isAllBold(block)))
