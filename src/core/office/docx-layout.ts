/**
 * Do documento do Word às páginas: cada bloco vira uma lista de pedaços com altura (linhas, linhas de tabela,
 * espaços), que são postos em colunas e páginas. Tudo em pontos.
 */
import { PAGES_MARK, PAGE_MARK, type AnchoredItem, type DocBorder, type DocxBlock, type DocxCell, type DocxDocument, type DocxParagraph, type DocxSection, type DocxTable } from './docx-read'
import type { Measure, Op, OpsPage } from './ops'
import { drawLine, layoutText, type InlineItem } from './text-layout'

interface Chunk {
  height: number
  draw: (x: number, y: number, out: Op[], page: PageContext) => void
  /** Não fica sozinho no pé da página. */
  keep?: boolean
  /** Espaço: some no alto da página. */
  space?: boolean
  /** Divide em duas partes quando não cabe (linha de tabela alta). */
  split?: (available: number) => [Chunk, Chunk] | null
  /** 'before': quebra de página antes do parágrafo, que no alto de uma página não cria página em branco (como no Word). */
  break?: 'page' | 'column' | 'before'
}

interface PageContext {
  width: number
  height: number
  section: DocxSection
  columnX: number
  columnWidth: number
  /** Desenhado antes do texto. */
  behind: Op[]
}

const DEFAULT_TAB = 35.4
const EMPTY: Chunk['draw'] = () => {}

function borderLine(border: DocBorder, x1: number, y1: number, x2: number, y2: number): Op {
  return { op: 'line', x1, y1, x2, y2, color: border.color, width: border.width, ...(border.dash && { dash: border.dash }) }
}

class Layout {
  private readonly measure: Measure
  constructor(measure: Measure) {
    this.measure = measure
  }

  /* Blocos → pedaços */

  blocks(blocks: readonly DocxBlock[], width: number): Chunk[] {
    const chunks: Chunk[] = []
    let previous: DocxParagraph | null = null
    for (const block of blocks) {
      if (block.kind === 'break') {
        chunks.push({ height: 0, draw: EMPTY, break: block.type })
        previous = null
      } else if (block.kind === 'table') {
        chunks.push(...this.table(block, width))
        previous = null
      } else {
        chunks.push(...this.paragraph(block, width, previous))
        previous = block
      }
    }
    return chunks
  }

  private paragraph(paragraph: DocxParagraph, width: number, previous: DocxParagraph | null): Chunk[] {
    const inner = Math.max(10, width - paragraph.left - paragraph.right)
    const items: InlineItem[] = []
    const tabs = [...paragraph.tabs].map((tab) => ({ ...tab, position: tab.position - paragraph.left }))
    if (paragraph.label) {
      const { text, style, width: suffix } = paragraph.label
      items.push({ kind: 'text', text, style })
      if (suffix !== 0) {
        items.push({ kind: 'tab', style })
        // A tabulação do marcador para no recuo do texto.
        if (paragraph.firstLine < 0) tabs.unshift({ position: 0, align: 'left' })
      }
    }
    items.push(...paragraph.items)
    const lines = layoutText(
      items,
      { width: inner, firstLine: paragraph.firstLine, align: paragraph.align, tabs: tabs.filter((tab) => tab.position > paragraph.firstLine), spacing: paragraph.spacing, defaultTab: DEFAULT_TAB },
      paragraph.base,
      this.measure,
    )
    const chunks: Chunk[] = []
    if (paragraph.pageBreakBefore) chunks.push({ height: 0, draw: EMPTY, break: 'before' })
    const same = previous?.contextual && paragraph.contextual && previous.styleId === paragraph.styleId
    if (paragraph.before > 0 && !same) chunks.push({ height: paragraph.before, draw: EMPTY, space: true, keep: true })
    if (same && chunks.length === 0 && previous && previous.after > 0) chunks.push({ height: -previous.after, draw: EMPTY })
    for (const [index, line] of lines.entries()) {
      const first = index === 0
      const last = index === lines.length - 1
      // Viúvas e órfãs: as duas primeiras linhas ficam juntas, e as duas últimas também.
      const keep = (paragraph.keepNext && lines.length <= 3) || (lines.length > 2 && (first || index === lines.length - 2)) || (lines.length === 2 && first)
      chunks.push({
        height: line.height,
        keep,
        draw: (x, y, out, page) => {
          if (first) for (const item of paragraph.anchored) this.anchored(item, x, y, out, page)
          const left = x + paragraph.left
          if (paragraph.shade) out.push({ op: 'rect', x: left, y, width: inner, height: line.height, fill: paragraph.shade })
          if (first && paragraph.borderTop) out.push(borderLine(paragraph.borderTop, left, y, left + inner, y))
          drawLine(line, left, y, out)
          if (last && paragraph.borderBottom) out.push(borderLine(paragraph.borderBottom, left, y + line.height, left + inner, y + line.height))
        },
      })
    }
    if (paragraph.after > 0) chunks.push({ height: paragraph.after, draw: EMPTY, space: true })
    return chunks
  }

  private anchored(item: AnchoredItem, x: number, y: number, out: Op[], page: PageContext): void {
    const { section } = page
    const areaX = item.x.from === 'page' ? 0 : item.x.from === 'margin' ? section.margins.left : x
    const areaWidth = item.x.from === 'page' ? page.width : item.x.from === 'margin' ? page.width - section.margins.left - section.margins.right : page.columnWidth
    const left = item.x.align === 'center' ? areaX + (areaWidth - item.width) / 2 : item.x.align === 'right' ? areaX + areaWidth - item.width : areaX + item.x.offset
    const top = (item.y.from === 'page' ? 0 : item.y.from === 'margin' ? section.margins.top : y) + item.y.offset
    const target = item.behind ? page.behind : out
    const { content } = item
    if (content.kind === 'image') {
      target.push({ op: 'image', x: left, y: top, width: item.width, height: item.height, image: content.image, ...(content.crop && { crop: content.crop }) })
      return
    }
    if (content.fill || content.stroke) target.push({ op: 'rect', x: left, y: top, width: item.width, height: item.height, ...(content.fill && { fill: content.fill }), ...(content.stroke && { stroke: content.stroke.color, line: content.stroke.width }) })
    this.stack(this.blocks(content.blocks, item.width - 2 * content.inset), left + content.inset, top + content.inset, target, page)
  }

  /** Desenha os pedaços um embaixo do outro, sem quebra de página. */
  stack(chunks: readonly Chunk[], x: number, y: number, out: Op[], page: PageContext): number {
    let top = y
    for (const chunk of chunks) {
      chunk.draw(x, top, out, page)
      top += chunk.height
    }
    return top
  }

  /* Tabelas */

  private columnWidths(table: DocxTable, width: number): number[] {
    const known = table.widths.filter((value) => value > 0)
    const average = known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : width / Math.max(1, table.widths.length)
    const widths = table.widths.map((value) => (value > 0 ? value : average))
    const total = widths.reduce((sum, value) => sum + value, 0)
    // Tabela mais larga que a página encolhe até caber.
    const room = width - Math.max(0, table.indent) + 12
    return total > room ? widths.map((value) => (value * room) / total) : widths
  }

  private table(table: DocxTable, width: number): Chunk[] {
    const widths = this.columnWidths(table, width)
    const total = widths.reduce((sum, value) => sum + value, 0)
    const offset = table.align === 'center' ? (width - total) / 2 : table.align === 'right' ? width - total : table.indent
    interface Placed {
      cell: DocxCell
      x: number
      width: number
      column: number
      chunks: Chunk[]
      height: number
    }
    const rows: Placed[][] = table.rows.map((row) => {
      let column = 0
      return row.cells.map((cell) => {
        const x = widths.slice(0, column).reduce((sum, value) => sum + value, 0)
        const cellWidth = widths.slice(column, column + cell.span).reduce((sum, value) => sum + value, 0)
        const chunks = cell.merge === 'continue' ? [] : this.blocks(cell.blocks, Math.max(8, cellWidth - cell.padding.left - cell.padding.right))
        const placed: Placed = { cell, x, width: cellWidth, column, chunks, height: chunks.reduce((sum, chunk) => sum + chunk.height, 0) + cell.padding.top + cell.padding.bottom }
        column += cell.span
        return placed
      })
    })
    const heights = rows.map((cells, index) => {
      const row = table.rows[index]
      const natural = Math.max(4, ...cells.filter((item) => item.cell.merge === undefined).map((item) => item.height))
      return row?.exact && row.height > 0 ? row.height : Math.max(natural, row?.height ?? 0)
    })
    /** Linhas cobertas por uma célula mesclada na vertical. */
    const spanOf = (row: number, column: number): number => {
      let count = 1
      while (rows[row + count]?.some((item) => item.column === column && item.cell.merge === 'continue')) count += 1
      return count
    }
    for (const [index, cells] of rows.entries()) {
      for (const item of cells) {
        if (item.cell.merge !== 'start') continue
        const span = spanOf(index, item.column)
        const room = heights.slice(index, index + span).reduce((sum, value) => sum + value, 0)
        const last = index + span - 1
        if (item.height > room) heights[last] = (heights[last] ?? 0) + item.height - room
      }
    }

    const drawRow = (index: number, x: number, y: number, out: Op[], page: PageContext) => {
      const cells = rows[index] ?? []
      const height = heights[index] ?? 0
      for (const item of cells) {
        const left = x + offset + item.x
        const span = item.cell.merge === 'start' ? spanOf(index, item.column) : 1
        const boxHeight = heights.slice(index, index + span).reduce((sum, value) => sum + value, 0)
        if (item.cell.shade) out.push({ op: 'rect', x: left, y, width: item.width, height: item.cell.merge === 'continue' ? height : boxHeight, fill: item.cell.shade })
        if (item.cell.merge === 'continue') continue
        const slack = Math.max(0, boxHeight - item.height)
        const top = y + item.cell.padding.top + (item.cell.valign === 'center' ? slack / 2 : item.cell.valign === 'bottom' ? slack : 0)
        this.stack(item.chunks, left + item.cell.padding.left, top, out, { ...page, columnX: left, columnWidth: item.width })
      }
      for (const item of cells) {
        const { borders, merge } = item.cell
        const left = x + offset + item.x
        const right = left + item.width
        if (borders.top && merge !== 'continue') out.push(borderLine(borders.top, left, y, right, y))
        const continues = merge !== undefined && (rows[index + 1]?.some((next) => next.column === item.column && next.cell.merge === 'continue') ?? false)
        if (borders.bottom && !continues) out.push(borderLine(borders.bottom, left, y + height, right, y + height))
        if (borders.left) out.push(borderLine(borders.left, left, y, left, y + height))
        if (borders.right) out.push(borderLine(borders.right, right, y, right, y + height))
      }
    }

    /** Linha maior que a página: as células continuam na seguinte, cada uma a partir de onde parou (`starts`). */
    const slice = (index: number, starts: readonly number[]): Chunk => {
      const cells = rows[index] ?? []
      const piece = (ends: readonly number[] | null, height: number): Chunk['draw'] => (x, y, out, page) => {
        for (const [at, item] of cells.entries()) {
          const left = x + offset + item.x
          const right = left + item.width
          if (item.cell.shade) out.push({ op: 'rect', x: left, y, width: item.width, height, fill: item.cell.shade })
          this.stack(item.chunks.slice(starts[at], ends?.[at]), left + item.cell.padding.left, y + item.cell.padding.top, out, page)
          const { borders } = item.cell
          if (borders.top) out.push(borderLine(borders.top, left, y, right, y))
          if (borders.bottom) out.push(borderLine(borders.bottom, left, y + height, right, y + height))
          if (borders.left) out.push(borderLine(borders.left, left, y, left, y + height))
          if (borders.right) out.push(borderLine(borders.right, right, y, right, y + height))
        }
      }
      const height = Math.max(4, ...cells.map((item, at) => item.chunks.slice(starts[at]).reduce((sum, chunk) => sum + chunk.height, 0) + item.cell.padding.top + item.cell.padding.bottom))
      return {
        height,
        draw: piece(null, height),
        split: (available) => {
          const ends = cells.map((item, at) => {
            let used = item.cell.padding.top + item.cell.padding.bottom
            let end = starts[at] ?? 0
            while (end < item.chunks.length && used + (item.chunks[end]?.height ?? 0) <= available) {
              used += item.chunks[end]?.height ?? 0
              end += 1
            }
            return end
          })
          if (ends.every((end, at) => end === (starts[at] ?? 0))) return null
          return [{ height: available, draw: piece(ends, available) }, slice(index, ends)]
        },
      }
    }

    const headerCount = table.rows.findIndex((row) => !row.header)
    const headers = headerCount > 0 ? headerCount : 0
    return rows.map((_, index): Chunk => ({
      height: heights[index] ?? 0,
      draw: (x, y, out, page) => drawRow(index, x, y, out, page),
      ...(index < headers && { keep: true }),
      split: (available) => slice(index, (rows[index] ?? []).map(() => 0)).split?.(available) ?? null,
      ...(headers > 0 && index >= headers && { header: { height: heights.slice(0, headers).reduce((sum, value) => sum + value, 0), draw: (x: number, y: number, out: Op[], page: PageContext) => {
        let top = y
        for (let row = 0; row < headers; row += 1) {
          drawRow(row, x, top, out, page)
          top += heights[row] ?? 0
        }
      } } }),
    }))
  }
}

interface RepeatedHeader {
  header?: { height: number; draw: Chunk['draw'] }
}

/** Troca as marcas de número de página, já sabendo o total. */
function fillMarks(ops: Op[], number: number, total: number): void {
  for (const op of ops) {
    if (op.op === 'group') fillMarks(op.ops, number, total)
    else if (op.op === 'text' && (op.text.includes(PAGE_MARK) || op.text.includes(PAGES_MARK))) op.text = op.text.replaceAll(PAGE_MARK, String(number)).replaceAll(PAGES_MARK, String(total))
  }
}

/** Mede as marcas de página como algarismos. */
const measureMarks =
  (measure: Measure): Measure =>
  (text, font, size) =>
    measure(text.replaceAll(PAGE_MARK, '0').replaceAll(PAGES_MARK, '00'), font, size)

/**
 * Sem limite de páginas: cada página nova vem de uma quebra ou de um pedaço que não coube, e cada pedaço é desenhado
 * (ou dividido, gastando ao menos uma linha) uma vez só. O número de páginas acompanha o conteúdo do arquivo.
 */
export function layoutDocx(doc: DocxDocument, measure: Measure): OpsPage[] {
  const layout = new Layout(measureMarks(measure))
  const pages: OpsPage[] = []
  /** O que cada página desenha atrás do texto. */
  const behinds: Op[][] = []

  interface Cursor {
    page: OpsPage
    context: PageContext
    top: number
    bottom: number
    column: number
    y: number
    /** Início da área de colunas (seção contínua no meio da página). */
    columnTop: number
    /** Mais baixo já desenhado na página. */
    reach: number
  }
  let cursor: Cursor | null = null
  let sectionPage = 0

  const columnWidth = (section: DocxSection) => (section.width - section.margins.left - section.margins.right - section.columns.gap * (section.columns.count - 1)) / section.columns.count

  function newPage(section: DocxSection): Cursor {
    const { margins } = section
    const first = sectionPage === 0 && section.titlePage
    sectionPage += 1
    const page: OpsPage = { width: section.width, height: section.height, ops: [] }
    const width = section.width - margins.left - margins.right
    const context: PageContext = { width: section.width, height: section.height, section, columnX: margins.left, columnWidth: columnWidth(section), behind: [] }
    const header = layout.blocks(first ? section.firstHeader : section.header, width)
    const footer = layout.blocks(first ? section.firstFooter : section.footer, width)
    const headerHeight = header.reduce((sum, chunk) => sum + chunk.height, 0)
    const footerHeight = footer.reduce((sum, chunk) => sum + chunk.height, 0)
    const furniture: Op[] = []
    layout.stack(header, margins.left, margins.header, furniture, context)
    layout.stack(footer, margins.left, section.height - margins.footer - footerHeight, furniture, context)
    page.ops.push(...furniture)
    pages.push(page)
    behinds.push(context.behind)
    // Cabeçalho alto empurra o texto, como no Word.
    const top = header.length > 0 ? Math.max(margins.top, margins.header + headerHeight) : margins.top
    const bottom = section.height - (footer.length > 0 ? Math.max(margins.bottom, margins.footer + footerHeight) : margins.bottom)
    return { page, context, top, bottom, column: 0, y: top, columnTop: top, reach: top }
  }

  function advance(section: DocxSection, current: Cursor): Cursor {
    if (current.column + 1 < section.columns.count) {
      current.column += 1
      current.y = current.columnTop
      return current
    }
    return newPage(section)
  }

  for (const section of doc.sections) {
    const flowing: Cursor | null = cursor
    if (flowing && section.continuous && Math.abs(flowing.page.width - section.width) < 1 && flowing.reach < flowing.bottom - 20) {
      flowing.columnTop = flowing.reach
      flowing.y = flowing.reach
      flowing.column = 0
      flowing.context = { ...flowing.context, section, columnWidth: columnWidth(section) }
      cursor = flowing
    } else {
      sectionPage = 0
      cursor = newPage(section)
    }
    let at: Cursor = cursor
    const width = columnWidth(section)
    const queue: Array<Chunk & RepeatedHeader> = layout.blocks(section.blocks, width)
    for (let index = 0; index < queue.length; index += 1) {
      const chunk = queue[index]
      if (!chunk) continue
      if (chunk.break) {
        if (chunk.break === 'before' && at.column === 0 && at.y <= at.top + 0.01) continue
        at = chunk.break === 'column' ? advance(section, at) : newPage(section)
        continue
      }
      const fresh = at.y <= at.columnTop + 0.01
      if (chunk.space && fresh && at.columnTop === at.top && pages.length > 1) continue
      // O que fica junto: o pedaço e os seguintes, até o primeiro que pode ficar no pé.
      let needed = chunk.height
      for (let next = index; queue[next]?.keep && next - index < 8; next += 1) needed += queue[next + 1]?.height ?? 0
      const available = at.bottom - at.y
      const overflow = needed > available + 0.01
      if (overflow && !(chunk.space && chunk.height <= available)) {
        if (chunk.space && !chunk.keep) {
          at.y = at.bottom
          continue
        }
        const fitsAlone = chunk.height <= available + 0.01
        let parts: [Chunk, Chunk] | null = null
        if (!fresh) {
          // Mais alto que uma página inteira: começa aqui, no que sobra. Se nem uma linha dele cabe no que sobra
          // (o resto de uma linha de tabela já dividida, por exemplo), vai para a página seguinte, como os outros:
          // antes, ele era desenhado do pé da página para baixo, fora da folha.
          const tooTall = chunk.height > at.bottom - at.top && chunk.split !== undefined
          if (tooTall) parts = chunk.split?.(at.bottom - at.y) ?? null
          if (!parts && !(fitsAlone && needed > at.bottom - at.top)) {
            at = advance(section, at)
            if (chunk.header) {
              chunk.header.draw(section.margins.left + at.column * (width + section.columns.gap), at.y, at.page.ops, at.context)
              at.y += chunk.header.height
            }
            if (chunk.space) continue
          }
        }
        if (!parts && chunk.height > at.bottom - at.y + 0.01) parts = chunk.split?.(at.bottom - at.y) ?? null
        if (parts) {
          queue.splice(index, 1, ...parts)
          index -= 1
          continue
        }
      }
      const x = section.margins.left + at.column * (width + section.columns.gap)
      chunk.draw(x, at.y, at.page.ops, { ...at.context, columnX: x })
      at.y += chunk.height
      at.reach = Math.max(at.reach, at.y)
    }
    cursor = at
  }

  for (const [index, page] of pages.entries()) {
    page.ops.unshift(...(behinds[index] ?? []))
    fillMarks(page.ops, index + 1, pages.length)
  }
  return pages
}
