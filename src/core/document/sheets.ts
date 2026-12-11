/** Do layout das páginas às planilhas: tabelas em células (com mescladas) e texto em linhas. */
import { parseCell, type CellValue } from '../office/cell-value'
import type { Block, TableBlock } from './blocks'
import { clusterValues } from './geometry'
import type { PageLayout } from './layout'
import { lineSpans, segmentText } from './lines'
import { pageAlign, type ParagraphBlock } from './paragraphs'
import { blocksText, paragraphPlainText } from './plain-text'

export interface SheetCell extends CellValue {
  bold?: boolean
  /** "RRGGBB". */
  shade?: string
  border?: boolean
  align?: 'left' | 'center' | 'right'
  wrap?: boolean
}

export interface Merge {
  row: number
  column: number
  rowSpan: number
  columnSpan: number
}

export interface Sheet {
  name: string
  rows: Array<Array<SheetCell | undefined>>
  merges: Merge[]
  /** Largura de cada coluna, em caracteres. */
  widths: number[]
}

/** Pontos por caractere da coluna do Excel (Calibri 11). */
const POINTS_PER_CHAR = 5.6
const MAX_WIDTH = 80

const isBold = (blocks: readonly Block[]): boolean => {
  const spans = blocks.flatMap((block) => (block.kind === 'paragraph' ? block.lines.flatMap(lineSpans) : []))
  return spans.length > 0 && spans.every((span) => span.style.bold)
}

function cellAlign(blocks: readonly Block[]): SheetCell['align'] {
  const first = blocks.find((block): block is ParagraphBlock => block.kind === 'paragraph')
  const align = first ? pageAlign(first) : undefined
  return align === 'center' || align === 'right' ? align : undefined
}

class SheetBuilder {
  readonly rows: Sheet['rows'] = []
  readonly merges: Merge[] = []
  readonly widths: number[] = []

  gap(): void {
    if (this.rows.length > 0 && (this.rows.at(-1)?.length ?? 0) > 0) this.rows.push([])
  }

  private widen(column: number, chars: number): void {
    this.widths[column] = Math.min(MAX_WIDTH, Math.max(this.widths[column] ?? 8, chars))
  }

  table(table: TableBlock): void {
    const start = this.rows.length
    const count = Math.max(1, table.ys.length - 1)
    for (let row = 0; row < count; row += 1) this.rows.push([])
    for (const cell of table.cells) {
      const row = this.rows[start + cell.row]
      if (!row) continue
      const text = blocksText(cell.blocks)
      const align = cellAlign(cell.blocks)
      row[cell.column] = {
        ...parseCell(text),
        text,
        ...(isBold(cell.blocks) && { bold: true }),
        ...(cell.shade !== undefined && { shade: cell.shade }),
        ...((cell.borders.top ?? cell.borders.bottom ?? cell.borders.left ?? cell.borders.right) && { border: true }),
        ...(align && { align }),
        ...(text.includes('\n') && { wrap: true }),
      }
      if (cell.rowSpan > 1 || cell.columnSpan > 1) this.merges.push({ row: start + cell.row, column: cell.column, rowSpan: cell.rowSpan, columnSpan: cell.columnSpan })
    }
    for (let column = 0; column < table.xs.length - 1; column += 1) this.widen(column, Math.max(6, ((table.xs[column + 1] ?? 0) - (table.xs[column] ?? 0)) / POINTS_PER_CHAR))
  }

  /** Parágrafo comum numa célula; linhas com trechos alinhados (tabuladas) em colunas. */
  paragraph(block: ParagraphBlock): void {
    const bold = isBold([block])
    if (block.lines.some((line) => line.segments.length > 1)) {
      const starts = clusterValues(block.lines.flatMap((line) => line.segments.map((segment) => segment.x0)), 12)
      for (const line of block.lines) {
        const row: Array<SheetCell | undefined> = []
        for (const segment of line.segments) {
          let column = starts.findIndex((start) => Math.abs(start - segment.x0) <= 12)
          if (column < 0) column = row.length
          while (row[column]) column += 1
          row[column] = { ...parseCell(segmentText(segment)), ...(bold && { bold: true }) }
        }
        this.rows.push(row)
      }
      return
    }
    this.rows.push([{ ...parseCell(paragraphPlainText(block)), ...(bold && { bold: true }) }])
  }

  blocks(blocks: readonly Block[]): number {
    let tables = 0
    for (const block of blocks) {
      if (block.kind === 'paragraph') this.paragraph(block)
      else if (block.kind === 'table') {
        tables += 1
        this.gap()
        this.table(block)
        this.rows.push([])
      } else if (block.kind === 'columns') for (const column of block.columns) tables += this.blocks(column.blocks)
    }
    return tables
  }

  build(name: string): Sheet {
    return { name, rows: this.rows, merges: this.merges, widths: this.widths.map((width) => Math.round((width ?? 10) * 10) / 10) }
  }
}

export interface SheetsResult {
  sheets: Sheet[]
  tables: number
}

/** O documento todo: uma planilha por página, ou todas as páginas numa só. */
export function assembleSheets(layouts: readonly PageLayout[], single: boolean): SheetsResult {
  const sheets: Sheet[] = []
  let tables = 0
  const all = new SheetBuilder()
  for (const [index, layout] of layouts.entries()) {
    const builder = single ? all : new SheetBuilder()
    if (single) builder.gap()
    tables += builder.blocks(layout.blocks)
    if (!single && builder.rows.length > 0) sheets.push(builder.build(`Página ${index + 1}`))
  }
  if (single && all.rows.length > 0) sheets.push(all.build('Documento'))
  return { sheets, tables }
}

/** Célula sozinha é uma caixa de texto, não uma tabela. */
const isRealTable = (block: TableBlock) => block.cells.length >= 4 && block.xs.length > 2 && block.ys.length > 2

function tablesOf(blocks: readonly Block[]): TableBlock[] {
  return blocks.flatMap((block) => {
    if (block.kind === 'columns') return block.columns.flatMap((column) => tablesOf(column.blocks))
    if (block.kind !== 'table') return []
    return isRealTable(block) ? [block] : block.cells.flatMap((cell) => tablesOf(cell.blocks))
  })
}

/** Só as tabelas, uma por planilha; a que continua na página seguinte com as mesmas colunas é emendada. */
export function assembleTables(layouts: readonly PageLayout[]): SheetsResult {
  const builders: Array<{ builder: SheetBuilder; page: number; columns: number; last: boolean }> = []
  for (const [page, layout] of layouts.entries()) {
    const tables = tablesOf(layout.blocks)
    for (const [index, table] of tables.entries()) {
      const previous = builders.at(-1)
      const columns = table.xs.length - 1
      const continued = index === 0 && previous !== undefined && previous.last && previous.page === page - 1 && previous.columns === columns && table.y0 < layout.height * 0.2
      const entry = continued ? previous : { builder: new SheetBuilder(), page, columns, last: false }
      if (!continued) builders.push(entry)
      entry.builder.table(table)
      entry.page = page
      entry.last = index === tables.length - 1 && table.y1 > layout.height * 0.75
    }
  }
  return { sheets: builders.map(({ builder }, index) => builder.build(`Tabela ${index + 1}`)), tables: builders.length }
}

/** Planilha em CSV, com aspas onde precisa. Célula que começaria como fórmula ganha um apóstrofo. */
export function toCsv(sheet: Sheet, separator: string): string {
  const columns = Math.max(0, ...sheet.rows.map((row) => row.length))
  const quote = (value: string) => {
    const safe = /^[=+@]/.test(value) ? `'${value}` : value
    return /["\r\n]/.test(safe) || safe.includes(separator) ? `"${safe.replaceAll('"', '""')}"` : safe
  }
  return sheet.rows.map((row) => Array.from({ length: columns }, (_, column) => quote(row[column]?.text ?? '')).join(separator)).join('\r\n')
}
