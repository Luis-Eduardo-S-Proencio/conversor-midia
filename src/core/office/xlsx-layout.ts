/** Da planilha do Excel às páginas: células com a aparência delas, em quantas páginas precisar. */
import type { PartReader } from './docx-read'
import { BUILTIN_FORMATS, formatValue } from './number-format'
import type { Measure, Op, OpsPage } from './ops'
import { openPart, type Part } from './package'
import { drawSheetShape } from './pptx-layout'
import { Theme } from './pptx-theme'
import { drawLine, fontOf, layoutText, linesHeight, type RunStyle } from './text-layout'
import { at, child, childrenOf, find, flag, num, parseXml, type XmlNode } from './xml'

export interface XlsxOptions {
  orientation: 'auto' | 'portrait' | 'landscape'
  /** Encolhe as colunas para caberem na largura da página. */
  fitWidth: boolean
  gridLines: boolean
  /** Nome da planilha no alto de cada página. */
  titles: boolean
}

interface CellStyle {
  run: RunStyle
  fill?: string
  format: string
  horizontal: string
  vertical: string
  wrap: boolean
  indent: number
  borders: Partial<Record<'top' | 'right' | 'bottom' | 'left', { color: string; width: number; dash?: readonly number[] }>>
}

interface Cell {
  text: string
  style: CellStyle
  numeric: boolean
  color?: string
  /** Número sem formato: numa coluna estreita, ele perde casas em vez de virar "###". */
  plain?: number
}

/** Uma ponta do lugar de um desenho: a célula e quanto anda dentro dela, em pontos. */
interface Corner {
  row: number
  column: number
  dx: number
  dy: number
}

interface SheetDrawing {
  shape: XmlNode
  part: Part
  from: Corner
  /** Até onde vai: outra célula ou as medidas. */
  to: Corner | { width: number; height: number }
}

interface SheetData {
  name: string
  cells: Map<string, Cell>
  /** Colunas com célula em cada linha: a planilha é percorrida pelo que tem, nunca célula por célula do retângulo. */
  columnsByRow: Map<number, number[]>
  widths: number[]
  heights: Map<number, number>
  hiddenRows: Set<number>
  merges: Array<{ row: number; column: number; rows: number; columns: number }>
  rows: number
  columns: number
  landscape: boolean
  defaultHeight: number
  drawings: SheetDrawing[]
}

export interface XlsxResult {
  pages: OpsPage[]
  sheets: number
  /** Gráficos e objetos que não sabemos desenhar. */
  skipped: number
}

const key = (row: number, column: number) => `${row}:${column}`

function reference(text: string): { row: number; column: number } {
  const match = /^([A-Z]+)(\d+)$/.exec(text)
  if (!match) return { row: 0, column: 0 }
  let column = 0
  for (const letter of match[1] ?? '') column = column * 26 + letter.charCodeAt(0) - 64
  return { row: Number(match[2]) - 1, column: column - 1 }
}

/** Cores que o arquivo cita pelo número. */
const INDEXED = ['000000', 'ffffff', 'ff0000', '00ff00', '0000ff', 'ffff00', 'ff00ff', '00ffff', '000000', 'ffffff', 'ff0000', '00ff00', '0000ff', 'ffff00', 'ff00ff', '00ffff', '800000', '008000', '000080', '808000', '800080', '008080', 'c0c0c0', '808080', '9999ff', '993366', 'ffffcc', 'ccffff', '660066', 'ff8080', '0066cc', 'ccccff', '000080', 'ff00ff', 'ffff00', '00ffff', '800080', '800000', '008080', '0000ff', '00ccff', 'ccffff', 'ccffcc', 'ffff99', '99ccff', 'ff99cc', 'cc99ff', 'ffcc99', '3366ff', '33cccc', '99cc00', 'ffcc00', 'ff9900', 'ff6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333']

/** Clareia (tinta positiva) ou escurece a cor do tema. */
function tinted(hex: string, tint: number): string {
  if (tint === 0) return `#${hex}`
  const channels = [0, 2, 4].map((from) => Number.parseInt(hex.slice(from, from + 2), 16))
  return `#${channels.map((value) => Math.round(tint > 0 ? value + (255 - value) * tint : value * (1 + tint)).toString(16).padStart(2, '0')).join('')}`
}

class Workbook {
  private readonly read: PartReader
  private readonly strings: string[] = []
  private readonly styles: CellStyle[] = []
  private theme: string[] = []
  private epoch1904 = false
  private readonly opened = new Map<string, Part | null>()
  private readonly base: RunStyle = { family: 'Calibri', size: 11, bold: false, italic: false, color: '#000000' }

  constructor(read: PartReader) {
    this.read = read
  }

  open(path: string): Part | null {
    const known = this.opened.get(path)
    if (known !== undefined) return known
    const part = openPart(this.read, path)
    this.opened.set(path, part)
    return part
  }

  /** O tema, para as formas e os gráficos. */
  look(): Theme {
    return new Theme(this.part('xl/theme/theme1.xml'), undefined)
  }

  private part(path: string): XmlNode | null {
    const source = this.read(path)
    return source === null ? null : parseXml(source)
  }

  sheets(): SheetData[] {
    const book = this.part('xl/workbook.xml')
    if (!book) throw new Error('Sem xl/workbook.xml')
    this.epoch1904 = flag(child(book, 'workbookPr')) !== undefined && child(book, 'workbookPr')?.attrs.date1904 === '1'
    this.loadTheme()
    this.loadStrings()
    this.loadStyles()
    const relations = new Map((this.part('xl/_rels/workbook.xml.rels')?.children ?? []).map((node) => [node.attrs.Id ?? '', node.attrs.Target ?? '']))
    return childrenOf(child(book, 'sheets'), 'sheet').flatMap((node) => {
      if (node.attrs.state === 'hidden' || node.attrs.state === 'veryHidden') return []
      const target = relations.get(node.attrs['r:id'] ?? '') ?? ''
      const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`
      const root = this.part(path)
      return root && (root.name === 'worksheet' || root.name === 'chartsheet') ? [this.sheet(root, node.attrs.name ?? '', path)] : []
    })
  }

  private loadTheme(): void {
    const scheme = find(this.part('xl/theme/theme1.xml') ?? undefined, 'clrScheme')
    const colors = (scheme?.children ?? []).map((node) => {
      const [value] = node.children
      return (value?.attrs.lastClr ?? value?.attrs.val ?? '000000').toLowerCase()
    })
    // O Excel conta claro/escuro trocados em relação ao arquivo.
    this.theme = [colors[1], colors[0], colors[3], colors[2], ...colors.slice(4)].map((color) => color ?? '000000')
  }

  private loadStrings(): void {
    for (const item of this.part('xl/sharedStrings.xml')?.children ?? []) {
      this.strings.push(item.name === 'si' ? [child(item, 't')?.text ?? '', ...childrenOf(item, 'r').map((run) => child(run, 't')?.text ?? '')].join('') : '')
    }
  }

  private color(node: XmlNode | undefined): string | undefined {
    if (!node) return undefined
    const { rgb, theme, indexed, tint } = node.attrs
    if (rgb) return `#${rgb.slice(-6).toLowerCase()}`
    if (theme !== undefined) return tinted(this.theme[Number(theme)] ?? '000000', num(tint) ?? 0)
    if (indexed !== undefined) return Number(indexed) >= 64 ? undefined : `#${INDEXED[Number(indexed)] ?? '000000'}`
    return undefined
  }

  private loadStyles(): void {
    const root = this.part('xl/styles.xml') ?? undefined
    const formats = new Map(childrenOf(child(root, 'numFmts'), 'numFmt').map((node) => [Number(node.attrs.numFmtId), node.attrs.formatCode ?? '']))
    const fonts = childrenOf(child(root, 'fonts'), 'font').map((node): RunStyle => ({
      family: child(node, 'name')?.attrs.val ?? 'Calibri',
      size: num(child(node, 'sz')?.attrs.val) ?? 11,
      bold: flag(child(node, 'b')) ?? false,
      italic: flag(child(node, 'i')) ?? false,
      underline: child(node, 'u') !== undefined,
      strike: flag(child(node, 'strike')) ?? false,
      color: this.color(child(node, 'color')) ?? '#000000',
    }))
    const fills = childrenOf(child(root, 'fills'), 'fill').map((node) => {
      const pattern = child(node, 'patternFill')
      return pattern && pattern.attrs.patternType !== 'none' && pattern.attrs.patternType !== 'gray125' ? (this.color(child(pattern, 'fgColor')) ?? this.color(child(pattern, 'bgColor'))) : undefined
    })
    const borders = childrenOf(child(root, 'borders'), 'border').map((node) => {
      const result: CellStyle['borders'] = {}
      for (const side of ['top', 'right', 'bottom', 'left'] as const) {
        const line = child(node, side)
        const style = line?.attrs.style
        if (!style || style === 'none') continue
        result[side] = {
          color: this.color(child(line, 'color')) ?? '#000000',
          width: /thick/i.test(style) ? 1.75 : /medium|double/i.test(style) ? 1.2 : style === 'hair' ? 0.25 : 0.6,
          ...(/dash/i.test(style) && { dash: [3, 2] }),
          ...(/dotted|hair/.test(style) && { dash: [1, 1] }),
        }
      }
      return result
    })
    for (const xf of childrenOf(child(root, 'cellXfs'), 'xf')) {
      const formatId = Number(xf.attrs.numFmtId ?? 0)
      const alignment = child(xf, 'alignment')?.attrs ?? {}
      const fill = fills[Number(xf.attrs.fillId ?? 0)]
      this.styles.push({
        run: fonts[Number(xf.attrs.fontId ?? 0)] ?? this.base,
        ...(fill && { fill }),
        format: formats.get(formatId) ?? BUILTIN_FORMATS[formatId] ?? 'General',
        horizontal: alignment.horizontal ?? 'general',
        vertical: alignment.vertical ?? 'bottom',
        wrap: alignment.wrapText === '1' || alignment.wrapText === 'true',
        indent: num(alignment.indent) ?? 0,
        borders: borders[Number(xf.attrs.borderId ?? 0)] ?? {},
      })
    }
    if (this.styles.length === 0) this.styles.push({ run: this.base, format: 'General', horizontal: 'general', vertical: 'bottom', wrap: false, indent: 0, borders: {} })
  }

  private cell(node: XmlNode): Cell {
    const style = this.styles[Number(node.attrs.s ?? 0)] ?? (this.styles[0] as CellStyle)
    const raw = child(node, 'v')?.text ?? ''
    switch (node.attrs.t) {
      case 's':
        return { text: formatValue(this.strings[Number(raw)] ?? '', style.format).text, style, numeric: false }
      case 'inlineStr':
        return { text: [at(node, 'is', 't')?.text ?? '', ...childrenOf(child(node, 'is'), 'r').map((run) => child(run, 't')?.text ?? '')].join(''), style, numeric: false }
      case 'str':
      case 'e':
        return { text: raw, style, numeric: false }
      case 'b':
        return { text: formatValue(raw === '1', style.format).text, style, numeric: false }
      default: {
        if (raw === '') return { text: '', style, numeric: false }
        const { text, color } = formatValue(Number(raw), style.format, this.epoch1904)
        return { text, style, numeric: true, ...(color && { color }), ...(style.format === 'General' && { plain: Number(raw) }) }
      }
    }
  }

  /** Figuras, formas e gráficos da planilha, com as células em que cada um está preso. */
  private sheetDrawings(root: XmlNode, path: string): SheetDrawing[] {
    const id = child(root, 'drawing')?.attrs['r:id']
    const target = id === undefined ? undefined : this.open(path)?.relations.get(id)
    const part = target === undefined ? null : this.open(target)
    if (!part) return []
    const corner = (node: XmlNode | undefined): Corner => {
      const value = (name: string, most: number) => Math.min(most, Math.max(0, num(child(node, name)?.text) ?? 0))
      return { row: value('row', MAX_ROWS - 1), column: value('col', MAX_COLUMNS - 1), dx: value('colOff', Number.MAX_SAFE_INTEGER) / EMU, dy: value('rowOff', Number.MAX_SAFE_INTEGER) / EMU }
    }
    return part.root.children.flatMap((anchor): SheetDrawing[] => {
      if (!/Anchor$/.test(anchor.name) || child(anchor, 'clientData')?.attrs.fPrintsWithSheet === '0') return []
      const shape = anchor.children.find((item) => /^(sp|cxnSp|pic|grpSp|graphicFrame|AlternateContent)$/.test(item.name))
      if (!shape) return []
      const ext = child(anchor, 'ext')?.attrs
      const size = { width: (num(ext?.cx) ?? 0) / EMU, height: (num(ext?.cy) ?? 0) / EMU }
      const pos = child(anchor, 'pos')?.attrs
      const from = pos ? { row: 0, column: 0, dx: (num(pos.x) ?? 0) / EMU, dy: (num(pos.y) ?? 0) / EMU } : corner(child(anchor, 'from'))
      const to = child(anchor, 'to')
      return [{ shape, part, from, to: to ? corner(to) : size }]
    })
  }

  private sheet(root: XmlNode, name: string, path: string): SheetData {
    const cells = new Map<string, Cell>()
    const columnsByRow = new Map<number, number[]>()
    const heights = new Map<number, number>()
    const hiddenRows = new Set<number>()
    const format = child(root, 'sheetFormatPr')?.attrs ?? {}
    let rows = 0
    let columns = 0
    let nextRow = 0
    for (const row of childrenOf(child(root, 'sheetData'), 'row')) {
      const index = row.attrs.r === undefined ? nextRow : Number(row.attrs.r) - 1
      nextRow = index + 1
      const height = num(row.attrs.ht)
      if (height !== undefined) heights.set(index, height)
      if (row.attrs.hidden === '1' || row.attrs.hidden === 'true') hiddenRows.add(index)
      let nextColumn = 0
      for (const node of childrenOf(row, 'c')) {
        const column = node.attrs.r === undefined ? nextColumn : reference(node.attrs.r).column
        nextColumn = column + 1
        const cell = this.cell(node)
        const visible = cell.text !== '' || cell.style.fill !== undefined || Object.keys(cell.style.borders).length > 0
        if (!visible) continue
        if (!cells.has(key(index, column))) {
          const columns = columnsByRow.get(index)
          if (columns) columns.push(column)
          else columnsByRow.set(index, [column])
        }
        cells.set(key(index, column), cell)
        rows = Math.max(rows, index + 1)
        columns = Math.max(columns, column + 1)
      }
    }
    const merges = childrenOf(child(root, 'mergeCells'), 'mergeCell').map((node) => {
      const [from = '', to = ''] = (node.attrs.ref ?? '').split(':')
      const start = reference(from)
      const end = reference(to || from)
      return { row: start.row, column: start.column, rows: end.row - start.row + 1, columns: end.column - start.column + 1 }
    })
    for (const merge of merges) if (cells.has(key(merge.row, merge.column))) columns = Math.max(columns, merge.column + merge.columns)
    const drawings = this.sheetDrawings(root, path)
    // O que está desenhado fora das células também precisa de linhas e colunas.
    for (const { from, to } of drawings) {
      const end = 'row' in to ? to : from
      rows = Math.max(rows, end.row + 1)
      columns = Math.max(columns, end.column + 1)
    }
    // Largura em caracteres → pontos (Calibri 11: 7 px por caractere, mais 5 px de folga).
    const toPoints = (chars: number) => (Math.trunc(chars * 7 + 5) * 72) / 96
    const own = num(format.defaultColWidth)
    const standard = toPoints(own === undefined ? (num(format.baseColWidth) ?? 8) + 0.43 : own - 0.71)
    const widths = Array.from({ length: columns }, () => standard)
    for (const node of childrenOf(child(root, 'cols'), 'col')) {
      const hidden = node.attrs.hidden === '1' || node.attrs.hidden === 'true'
      for (let index = Number(node.attrs.min) - 1; index < Math.min(columns, Number(node.attrs.max)); index += 1) widths[index] = hidden ? 0 : toPoints((num(node.attrs.width) ?? 9) - 0.71)
    }
    // Desenho com medidas próprias (uma folha que é só um gráfico): as linhas e colunas de que ele precisa.
    for (const { from, to } of drawings) {
      if ('row' in to) continue
      let room = widths.slice(from.column).reduce((sum, width) => sum + width, 0) - from.dx
      for (; room < to.width - 0.5 && widths.length < MAX_COLUMNS; room += standard) widths.push(standard)
      columns = Math.max(columns, widths.length)
      rows = Math.min(MAX_ROWS, Math.max(rows, from.row + Math.ceil((from.dy + to.height) / (num(format.defaultRowHeight) ?? 15)) + 1))
    }
    return { name, drawings, cells, columnsByRow, widths, heights, hiddenRows, merges, rows, columns, landscape: child(root, 'pageSetup')?.attrs.orientation === 'landscape', defaultHeight: num(format.defaultRowHeight) ?? 15 }
  }
}

const A4 = [595.28, 841.89] as const
/** Medidas dos desenhos do Office, por ponto. */
const EMU = 12_700
/** O tamanho da planilha do Excel. */
const MAX_ROWS = 1_048_576
const MAX_COLUMNS = 16_384
const MARGIN = 36
const PAD = 2.5
/** Abaixo desta escala as letras ficam ilegíveis: as colunas vão para outra página. */
const MIN_SCALE = 0.45

type Merge = SheetData['merges'][number]

/**
 * As mesclagens que passam por cada uma das linhas pedidas (em ordem de coluna), numa passada só pelas linhas em
 * ordem. Uma mesclagem do tamanho da planilha inteira (A1:XFD1048576) custa o mesmo que uma pequena: nada é feito
 * célula por célula. A lista só é refeita quando uma mesclagem começa ou acaba; as linhas iguais dividem a mesma.
 */
function mergesOnRows(merges: readonly Merge[], rows: Iterable<number>): Map<number, readonly Merge[]> {
  const sorted = merges.toSorted((a, b) => a.row - b.row)
  const result = new Map<number, readonly Merge[]>()
  let active: readonly Merge[] = []
  let ends = Number.POSITIVE_INFINITY
  let next = 0
  for (const row of [...new Set(rows)].toSorted((a, b) => a - b)) {
    const added: Merge[] = []
    for (let merge = sorted[next]; merge && merge.row <= row; merge = sorted[++next]) added.push(merge)
    if (added.length > 0 || row >= ends) {
      active = [...active, ...added].filter((merge) => merge.row + merge.rows > row).toSorted((a, b) => a.column - b.column)
      ends = active.reduce((soonest, merge) => Math.min(soonest, merge.row + merge.rows), Number.POSITIVE_INFINITY)
    }
    if (active.length > 0) result.set(row, active)
  }
  return result
}

/** Se a célula está escondida por uma mesclagem que não começa nela. As mesclagens da linha não se cruzam. */
function coveredIn(stabbing: ReadonlyMap<number, readonly Merge[]>, row: number, column: number): boolean {
  const list = stabbing.get(row)
  if (!list) return false
  const merge = list[lastStartingAt(list, column, (item) => item.column)]
  return merge !== undefined && column >= merge.column && column < merge.column + merge.columns && (row > merge.row || column > merge.column)
}

/** Índice do último item (em ordem de início) que começa até a posição; o primeiro, se nenhum começa. */
function lastStartingAt<T>(items: readonly T[], position: number, startOf: (item: T) => number): number {
  let low = 0
  let high = items.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    const item = items[middle]
    if (item !== undefined && startOf(item) <= position) low = middle
    else high = middle - 1
  }
  return low
}

/** Sem quebra de linha, a altura do texto não depende das larguras: medir as letras seria trabalho à toa. */
const NO_WIDTHS: Measure = () => 0

/** Desenha uma forma no lugar pedido, em pontos da planilha. */
type ShapeDrawer = (drawing: SheetDrawing, rect: { x: number; y: number; width: number; height: number }) => Op[]

function layoutSheet(sheet: SheetData, options: XlsxOptions, measure: Measure, draw: ShapeDrawer, out: OpsPage[]): void {
  const { widths, cells, merges, columnsByRow } = sheet
  const mergeAt = new Map<string, { rows: number; columns: number }>()
  for (const merge of merges) mergeAt.set(key(merge.row, merge.column), merge)
  /** Última coluna com texto em cada linha: depois dela, o texto que não cabe vaza até o fim. */
  const lastText = new Map<number, number>()
  for (const [row, columns] of columnsByRow) for (const column of columns) if (cells.get(key(row, column))?.text && column > (lastText.get(row) ?? -1)) lastText.set(row, column)
  const spanWidth = (column: number, count: number) => widths.slice(column, column + count).reduce((sum, value) => sum + value, 0)

  const textOf = (cell: Cell, width: number, widthOf: Measure = measure) => {
    const { style } = cell
    const horizontal = style.horizontal === 'general' ? (cell.numeric ? 'right' : 'left') : style.horizontal
    const run: RunStyle = cell.color ? { ...style.run, color: cell.color } : style.run
    const breaks = cell.text.split(/\r?\n/)
    const items = breaks.flatMap((text, index) => [...(index > 0 ? [{ kind: 'break' as const }] : []), { kind: 'text' as const, text, style: run }])
    return {
      lines: layoutText(
        items,
        { width: Math.max(4, width - 2 * PAD - style.indent * 8), firstLine: 0, align: horizontal === 'center' || horizontal === 'centerContinuous' ? 'center' : horizontal === 'right' ? 'right' : 'left', tabs: [], spacing: { rule: 'auto', factor: 1 }, defaultTab: 36, noWrap: !style.wrap },
        run,
        widthOf,
      ),
      horizontal,
    }
  }

  const heights = Array.from({ length: sheet.rows }, (_, row) => (sheet.hiddenRows.has(row) ? 0 : (sheet.heights.get(row) ?? sheet.defaultHeight)))
  // A altura que o texto pede só conta nas linhas sem altura própria, e só onde há células (não o retângulo todo).
  const cellRows = mergesOnRows(merges, columnsByRow.keys())
  for (const [row, columns] of columnsByRow) {
    if (sheet.hiddenRows.has(row) || sheet.heights.has(row)) continue
    for (const column of columns) {
      const cell = cells.get(key(row, column))
      const merge = mergeAt.get(key(row, column))
      if (!cell || cell.text === '' || coveredIn(cellRows, row, column) || (merge && merge.rows > 1)) continue
      const lines = textOf(cell, spanWidth(column, merge?.columns ?? 1), cell.style.wrap ? measure : NO_WIDTHS).lines
      heights[row] = Math.max(heights[row] ?? 0, linesHeight(lines) + 1)
    }
  }

  const total = widths.reduce((sum, value) => sum + value, 0)
  const landscape = options.orientation === 'landscape' || (options.orientation === 'auto' && (sheet.landscape || total > A4[0] - 2 * MARGIN + 20))
  const [pageWidth, pageHeight] = landscape ? [A4[1], A4[0]] : A4
  const areaWidth = pageWidth - 2 * MARGIN
  const titleHeight = options.titles ? 22 : 0
  const areaHeight = pageHeight - 2 * MARGIN - titleHeight
  const scale = options.fitWidth && total > areaWidth ? Math.max(MIN_SCALE, areaWidth / total) : 1

  /** Faixas de linhas ou colunas que cabem numa página. */
  const slices = (sizes: readonly number[], room: number): Array<[number, number]> => {
    const list: Array<[number, number]> = []
    let start = 0
    let used = 0
    for (const [index, size] of sizes.entries()) {
      if (used + size > room + 0.5 && index > start) {
        list.push([start, index])
        start = index
        used = 0
      }
      used += size
    }
    list.push([start, sizes.length])
    return list
  }

  const columnSlices = slices(widths, areaWidth / scale)
  const rowSlices = slices(heights, areaHeight / scale)
  const startOf = (slice: readonly [number, number]) => slice[0]
  // Só as páginas com alguma célula entram, como no Excel, que não imprime página em branco. Assim o número de
  // páginas acompanha as células do arquivo: A1 e XFD1048576 dão duas páginas, não os milhões do retângulo entre elas.
  const occupied = new Set<number>()
  for (const [row, columns] of columnsByRow) {
    if (!heights[row]) continue
    const band = lastStartingAt(rowSlices, row, startOf)
    for (const column of columns) if (widths[column]) occupied.add(lastStartingAt(columnSlices, column, startOf) * rowSlices.length + band)
  }
  /** Onde cada linha e cada coluna começa, em pontos da planilha inteira. */
  const starts = (sizes: readonly number[]) => {
    let sum = 0
    return [0, ...sizes.map((size) => (sum += size))]
  }
  const [columnStarts, rowStarts] = [starts(widths), starts(heights)]
  const drawings = sheet.drawings.map((drawing) => {
    const spot = (corner: Corner) => ({ x: (columnStarts[corner.column] ?? 0) + Math.min(corner.dx, widths[corner.column] ?? 0), y: (rowStarts[corner.row] ?? 0) + Math.min(corner.dy, heights[corner.row] ?? 0) })
    const start = spot(drawing.from)
    const end = 'row' in drawing.to ? spot(drawing.to) : { x: start.x + drawing.to.width, y: start.y + drawing.to.height }
    const rect = { ...start, width: Math.max(0, end.x - start.x), height: Math.max(0, end.y - start.y) }
    return { rect, ops: draw(drawing, rect) }
  })
  for (const { rect, ops } of drawings) {
    if (ops.length === 0) continue
    const over = (slicesOf: ReadonlyArray<readonly [number, number]>, begins: readonly number[], from: number, to: number) => slicesOf.flatMap(([first, last], index) => ((begins[first] ?? 0) < to - 0.5 && (begins[last] ?? 0) > from + 0.5 ? [index] : []))
    for (const column of over(columnSlices, columnStarts, rect.x, rect.x + rect.width)) for (const band of over(rowSlices, rowStarts, rect.y, rect.y + rect.height)) occupied.add(column * rowSlices.length + band)
  }
  // Ordem do Excel: para baixo, depois para o lado.
  const pages = [...occupied].toSorted((a, b) => a - b).map((id) => ({ columns: columnSlices[Math.floor(id / rowSlices.length)] ?? [0, 0], rows: rowSlices[id % rowSlices.length] ?? [0, 0] }))
  const pageRows = mergesOnRows(
    merges,
    (function* () {
      for (const band of new Set(pages.map((page) => page.rows))) for (let row = band[0]; row < band[1]; row += 1) if (heights[row]) yield row
    })(),
  )

  for (const { columns: [firstColumn, lastColumn], rows: [firstRow, lastRow] } of pages) {
    const ops: Op[] = []
    const texts: Op[] = []
    const borders: Op[] = []
    if (options.titles) ops.push({ op: 'text', x: MARGIN, y: MARGIN + 12, text: sheet.name, font: { name: 'carlito', bold: true, italic: false }, size: 12, color: '#333333' })
    const left = (column: number) => MARGIN + spanWidth(firstColumn, column - firstColumn) * scale
    const top = (row: number) => MARGIN + titleHeight + heights.slice(firstRow, row).reduce((sum, value) => sum + value, 0) * scale
    let y = MARGIN + titleHeight
    for (let row = firstRow; row < lastRow; row += 1) {
      const rowHeight = (heights[row] ?? 0) * scale
      if (rowHeight === 0) continue
      let x = MARGIN
      for (let column = firstColumn; column < lastColumn; column += 1) {
        const width = (widths[column] ?? 0) * scale
        const cell = cells.get(key(row, column))
        const merge = mergeAt.get(key(row, column))
        const hidden = coveredIn(pageRows, row, column)
        const boxWidth = merge ? Math.min(left(Math.min(lastColumn, column + merge.columns)) - x, pageWidth - MARGIN - x) : width
        const boxHeight = merge ? top(Math.min(lastRow, row + merge.rows)) - y : rowHeight
        if (cell && width > 0) {
          if (cell.style.fill && !hidden) ops.push({ op: 'rect', x, y, width: boxWidth, height: boxHeight, fill: cell.style.fill })
          const sides = cell.style.borders
          const edge = (border: (typeof sides)['top'], x1: number, y1: number, x2: number, y2: number) => {
            if (border) borders.push({ op: 'line', x1, y1, x2, y2, color: border.color, width: Math.max(0.2, border.width * scale), ...(border.dash && { dash: border.dash }) })
          }
          edge(sides.top, x, y, x + width, y)
          edge(sides.bottom, x, y + rowHeight, x + width, y + rowHeight)
          edge(sides.left, x, y, x, y + rowHeight)
          edge(sides.right, x + width, y, x + width, y + rowHeight)
          if (!hidden && cell.text !== '') drawCell(cell, x, y, boxWidth, boxHeight, row, column, merge?.columns ?? 1, texts)
        }
        if (options.gridLines && width > 0 && !hidden) borders.unshift({ op: 'rect', x, y, width: boxWidth, height: boxHeight, stroke: '#d4d4d4', line: 0.3 })
        x += width
      }
      y += rowHeight
    }
    const views: Op[] = []
    if (drawings.length > 0) {
      const [x1, y1] = [columnStarts[firstColumn] ?? 0, rowStarts[firstRow] ?? 0]
      const [width, height] = [(columnStarts[lastColumn] ?? 0) - x1, (rowStarts[lastRow] ?? 0) - y1]
      const window = { x: MARGIN, y: MARGIN + titleHeight, width: width * scale, height: height * scale, left: x1, top: y1, scale }
      // Meio ponto a mais: o contorno do desenho fica metade para fora da última célula.
      for (const { rect, ops } of drawings) if (ops.length > 0 && rect.x < x1 + width && rect.x + rect.width > x1 && rect.y < y1 + height && rect.y + rect.height > y1) views.push({ op: 'view', ...window, x: window.x - 0.5, y: window.y - 0.5, width: window.width + 1, height: window.height + 1, left: x1 - 0.5 / scale, top: y1 - 0.5 / scale, ops })
    }
    out.push({ width: pageWidth, height: pageHeight, ops: [...ops, ...borders, ...texts, ...views] })
  }

  function drawCell(cell: Cell, x: number, y: number, width: number, height: number, row: number, column: number, span: number, texts: Op[]): void {
    const { style } = cell
    const natural = spanWidth(column, span)
    const { lines, horizontal } = textOf(cell, natural)
    const widest = Math.max(0, ...lines.map((line) => line.width))
    const room = natural - 2 * PAD
    // Número que não cabe vira "###", como no Excel; texto vaza para as células vazias ao lado.
    // Um número pode encostar nas bordas da célula; o texto, não.
    if (cell.numeric && widest > natural - 1) {
      const short = cell.plain === undefined ? null : shorter(cell.plain, (text) => measure(text, fontOf(style.run), style.run.size) <= natural - 1)
      if (short !== null) {
        drawLines(textOf({ ...cell, text: short }, natural).lines, horizontal)
        return
      }
      const marks = '#'.repeat(Math.max(1, Math.floor(room / measure('#', { name: 'carlito', bold: style.run.bold, italic: false }, style.run.size))))
      drawLines(layoutText([{ kind: 'text', text: marks, style: style.run }], { width: room, firstLine: 0, align: 'right', tabs: [], spacing: { rule: 'auto', factor: 1 }, defaultTab: 36, noWrap: true }, style.run, measure), 'right')
      return
    }
    let shown = lines
    if (!cell.numeric && !style.wrap && widest > room) {
      let free = room
      for (let next = column + span; next < sheet.columns && free < widest && !cells.get(key(row, next))?.text && horizontal !== 'right'; next += 1) free += widths[next] ?? 0
      // Depois da última coluna usada não há nada: o texto vaza até o fim.
      const isLast = (lastText.get(row) ?? -1) < column + span
      if (isLast && horizontal !== 'right') free = Number.POSITIVE_INFINITY
      if (widest > free + 1) shown = clip(lines, free)
    }
    drawLines(shown, horizontal)

    function drawLines(list: typeof lines, align: string): void {
      const block = linesHeight(list) * scale
      let top = style.vertical === 'top' ? y + 1 : style.vertical === 'center' ? y + (height - block) / 2 : y + height - block - 0.5 * scale
      for (const line of list) {
        const widthUsed = line.width * scale
        const [usual, spare] = [PAD + style.indent * 8, natural - line.width]
        // O número justo na coluna fica no meio dela: com o recuo inteiro, passaria para a célula ao lado.
        const indent = (cell.numeric && usual > spare ? spare / 2 : usual) * scale
        const start = align === 'center' || align === 'centerContinuous' ? x + (width - widthUsed) / 2 : align === 'right' ? x + width - widthUsed - indent : x + indent
        const ops: Op[] = []
        drawLine({ ...line, offset: 0 }, 0, 0, ops)
        for (const op of ops) texts.push(scaled(op, scale, start, top))
        top += line.height * scale
      }
    }
  }

  /** Corta o texto no que cabe. */
  function clip(lines: ReturnType<typeof layoutText>, room: number): ReturnType<typeof layoutText> {
    return lines.map((line) => {
      const pieces: typeof line.pieces = []
      for (const piece of line.pieces) {
        if (piece.x + piece.width <= room) {
          pieces.push(piece)
          continue
        }
        if (piece.item.kind === 'text') {
          const { text, style } = piece.item
          let count = text.length
          while (count > 0 && piece.x + measure(text.slice(0, count), { name: 'carlito', bold: style.bold, italic: style.italic }, style.size) > room) count -= 1
          if (count > 0) pieces.push({ ...piece, item: { kind: 'text', text: text.slice(0, count), style } })
        }
        break
      }
      return { ...line, pieces, width: Math.min(line.width, room) }
    })
  }
}

/** Número sem formato com menos casas, até caber; sem nenhuma, em notação científica, como no Excel. */
function shorter(value: number, fits: (text: string) => boolean): string | null {
  for (let digits = 9; digits >= 0; digits -= 1) {
    const text = formatValue(Number(value.toFixed(digits)), 'General').text
    if (fits(text)) return text
  }
  if (Math.abs(value) < 1e5) return null
  for (const format of ['0.00E+00', '0.0E+00', '0E+00']) {
    const { text } = formatValue(value, format)
    if (fits(text)) return text
  }
  return null
}

function scaled(op: Op, scale: number, dx: number, dy: number): Op {
  switch (op.op) {
    case 'text':
      return { ...op, x: dx + op.x * scale, y: dy + op.y * scale, size: op.size * scale }
    case 'line':
      return { ...op, x1: dx + op.x1 * scale, x2: dx + op.x2 * scale, y1: dy + op.y1 * scale, y2: dy + op.y2 * scale, width: op.width * scale }
    case 'rect':
      return { ...op, x: dx + op.x * scale, y: dy + op.y * scale, width: op.width * scale, height: op.height * scale }
    default:
      return op
  }
}

export function layoutXlsx(read: PartReader, options: XlsxOptions, measure: Measure): XlsxResult {
  const book = new Workbook(read)
  const sheets = book.sheets().filter((sheet) => sheet.rows > 0 && sheet.columns > 0)
  const pages: OpsPage[] = []
  let skipped = 0
  const theme = book.look()
  const draw: ShapeDrawer = ({ shape, part }, rect) => {
    // Os tipos novos de gráfico (cascata, funil) trazem no lugar só um aviso para Excel antigo: melhor deixar de fora.
    if (shape.name === 'AlternateContent' && find(child(shape, 'Choice'), 'graphicFrame')) {
      skipped += 1
      return []
    }
    const inner = shape.name === 'AlternateContent' ? child(shape, 'Fallback')?.children[0] : shape
    return inner ? drawSheetShape(inner, rect, part, theme, measure, (path) => book.open(path), () => (skipped += 1)) : []
  }
  for (const sheet of sheets) layoutSheet(sheet, options, measure, draw, pages)
  return { pages, sheets: sheets.length, skipped }
}
