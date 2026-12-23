/**
 * Várias abas em uma planilha só, uma embaixo da outra, coluna com coluna. Os valores, os textos com partes coloridas, os
 * formatos e as fórmulas da própria linha vão inteiros; o que não cabe na planilha unida é contado e dito, nunca some calado.
 */
import { UserError } from '../../user-error'
import { moveFormula, referenceText, sheetPrefix, tokens, type Point, type Reference } from './formula'
import { attribute, contentOf, element, elements, markupText, parseMarkup, type Markup } from './markup'
import { columnKey, planMerge, rowsOf, type MergePlan, type PlanSource } from './merge-plan'
import { MergedStyles } from './merge-styles'
import { MAX_COLUMN, MAX_ROW, areaText, cellAddress, parseArea, parseAreas, type Area } from './refs'
import { encodeXml } from './text'
import { openShared, rawAttribute, type CellContent, type Parts, type SheetCell, type SheetRef, type SheetRow, type Workbook } from './workbook'

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE_RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const CONTENT = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
/** Dias entre os dois calendários do Excel (o de 1900 e o de 1904, dos Macs antigos). */
const CALENDAR_DAYS = 1462
/** Uma lista de opções escrita dentro da regra vai até aqui. */
const MAX_LIST = 255

export interface MergeSource extends PlanSource {
  workbook: Workbook
  sheet: SheetRef
  /** O que escrever na coluna de origem. */
  origin: string
}

export interface MergeChoice {
  /** Colunas de nomes diferentes que a pessoa mandou juntar. */
  joins?: Readonly<Record<string, string>>
  /** Uma coluna a mais, com o nome do arquivo de cada linha. */
  origin?: boolean
}

export interface MergeReport {
  rows: number
  columns: number
  /** Fórmulas que continuam fórmulas. */
  formulas: number
  /** Fórmulas que citavam o que não veio junto e ficaram com o valor. */
  frozen: number
  /** Dessas, as que não tinham o valor gravado: a célula ficou vazia. */
  lost: string[]
  hiddenRows: number
  hiddenColumns: number
  /** Linhas acima do cabeçalho e células fora da tabela. */
  above: number
  outside: number
  /** Linhas que somam as de cima, no meio dos dados. */
  sums: number
  /** Linhas de totais das tabelas do Excel, que não vieram. */
  totals: number
  comments: number
  drawings: number
  unmerged: number
  links: number
  rules: number
  validations: number
}

const ORIGIN_NAME = 'Arquivo de origem'
export const SHEET_NAME = 'Planilha unida'

/** Funções que dependem do lugar da célula ou de um endereço escrito em texto. */
const BY_PLACE = new Set(['ROW', 'ROWS', 'COLUMN', 'COLUMNS', 'OFFSET', 'INDIRECT', 'CELL', 'SHEET', 'SHEETS', 'FORMULATEXT', 'GETPIVOTDATA'])
/** Regras que valem célula por célula; as outras comparam a área inteira. */
const PER_CELL = new Set(['expression', 'cellIs', 'containsText', 'notContainsText', 'beginsWith', 'endsWith', 'containsBlanks', 'notContainsBlanks', 'containsErrors', 'notContainsErrors', 'timePeriod'])

const isTrue = (value: string | undefined) => value === '1' || value === 'true'

/** Um dia, e não só uma hora ou uma duração. */
const isDay = (format: string) => /[yd]/i.test(format.replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*./g, ''))

/** Quanto somar a um dia de um arquivo para ele continuar sendo o mesmo dia na planilha unida. */
export const dayShift = (workbook: Workbook, style: number, epoch1904: boolean): number =>
  workbook.epoch1904 === epoch1904 || !isDay(workbook.format(style)) ? 0 : workbook.epoch1904 ? CALENDAR_DAYS : -CALENDAR_DAYS

/** Regras iguais em arquivos diferentes viram uma só, com as áreas das duas. As fórmulas estão contadas a partir da célula A1. */
interface SharedRule {
  areas: Area[]
  texts: readonly string[]
  write: (texts: readonly string[], place: string) => string
}

/** Onde ficou cada coisa de uma fonte na planilha unida. */
interface Placed {
  source: MergeSource
  /** O que somar à linha de dados da fonte para achar a nova. */
  step: number
  columns: Map<number, number>
  /** O número do arquivo na lista de estilos. */
  book: number
}

class Merger {
  private readonly sources: Placed[]
  private readonly plan: MergePlan
  private readonly origin: boolean
  private readonly styles: MergedStyles
  private readonly strings: string[] = []
  private readonly stringAt = new Map<string, number>()
  private readonly stringOf: Array<Map<number, number>>
  private readonly epoch1904: boolean
  private readonly top: number
  private readonly links: string[] = []
  private readonly targets = new Map<string, string>()
  readonly report: MergeReport

  constructor(sources: readonly MergeSource[], choice: MergeChoice) {
    this.plan = planMerge(sources, choice.joins)
    this.origin = choice.origin ?? false
    this.top = this.plan.header ? 2 : 1
    const width = this.plan.columns.length + (this.origin ? 1 : 0)
    if (this.plan.rows + this.top - 1 > MAX_ROW) throw new UserError(`Juntas, estas planilhas têm ${this.plan.rows.toLocaleString('pt-BR')} linhas, mais do que cabe em uma planilha do Excel (${MAX_ROW.toLocaleString('pt-BR')}). Junte menos arquivos de cada vez.`)
    if (width > MAX_COLUMN) throw new UserError('Juntas, estas planilhas têm mais colunas do que cabe em uma planilha do Excel. Junte menos arquivos de cada vez.')
    const books = [...new Set(sources.map((source) => source.workbook))]
    let next = this.top
    this.sources = sources.map((source, index) => {
      const step = next - source.region.first
      next += rowsOf(source.region)
      const columns = new Map(this.plan.columns.flatMap((column, at) => (column.sources[index] == null ? [] : [[column.sources[index], at + 1] as const])))
      return { source, step, columns, book: books.indexOf(source.workbook) }
    })
    this.styles = new MergedStyles(books)
    this.stringOf = books.map(() => new Map())
    this.epoch1904 = books[0]?.epoch1904 ?? false
    this.report = { rows: this.plan.rows, columns: width, formulas: 0, frozen: 0, lost: [], hiddenRows: 0, hiddenColumns: 0, above: 0, outside: 0, sums: 0, totals: 0, comments: 0, drawings: 0, unmerged: 0, links: 0, rules: 0, validations: 0 }
  }

  run(progress: (value: number) => void): { parts: Parts; plan: MergePlan; placed: Placed[] } {
    const rows: string[] = []
    if (this.plan.header) rows.push(this.headerRow())
    this.sources.forEach((placed, index) => {
      this.dataRows(placed, rows)
      this.count(placed)
      progress((index + 1) / this.sources.length)
    })
    const body = `<sheetData>${rows.join('')}</sheetData>`
    const extras = this.extras()
    const encoder = new TextEncoder()
    const parts: Parts = {}
    const put = (path: string, xml: string) => {
      parts[path] = encoder.encode(DECLARATION + xml.replace(DECLARATION, ''))
    }
    const theme = this.styles.theme
    put(
      '[Content_Types].xml',
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CONTENT}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CONTENT}.sharedStrings+xml"/>${theme ? '<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' : ''}</Types>`,
    )
    put('_rels/.rels', `<Relationships xmlns="${PACKAGE_RELATIONS}"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
    put('xl/workbook.xml', `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}">${this.epoch1904 ? '<workbookPr date1904="1"/>' : ''}<sheets><sheet name="${SHEET_NAME}" sheetId="1" r:id="rId1"/></sheets>${this.report.formulas > 0 ? '<calcPr fullCalcOnLoad="1"/>' : ''}</workbook>`)
    const relation = (id: number, type: string, target: string) => `<Relationship Id="rId${id}" Type="${RELATIONS}/${type}" Target="${target}"/>`
    put('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${PACKAGE_RELATIONS}">${relation(1, 'worksheet', 'worksheets/sheet1.xml')}${relation(2, 'styles', 'styles.xml')}${relation(3, 'sharedStrings', 'sharedStrings.xml')}${theme ? relation(4, 'theme', 'theme/theme1.xml') : ''}</Relationships>`)
    const last = cellAddress(Math.max(1, this.plan.rows + this.top - 1), Math.max(1, this.report.columns))
    put('xl/worksheets/sheet1.xml', `<worksheet xmlns="${MAIN}" xmlns:r="${RELATIONS}"><dimension ref="A1:${last}"/>${this.view()}${this.format()}${this.widths()}${body}${this.filter(last)}${extras}${this.page()}</worksheet>`)
    if (this.targets.size > 0) put('xl/worksheets/_rels/sheet1.xml.rels', `<Relationships xmlns="${PACKAGE_RELATIONS}">${[...this.targets].map(([target, id]) => `<Relationship Id="${id}" Type="${RELATIONS}/hyperlink" Target="${encodeXml(target)}" TargetMode="External"/>`).join('')}</Relationships>`)
    put('xl/sharedStrings.xml', `<sst xmlns="${MAIN}" uniqueCount="${this.strings.length}">${this.strings.map((inner) => `<si>${inner}</si>`).join('')}</sst>`)
    put('xl/styles.xml', this.styles.xml())
    if (theme) parts['xl/theme/theme1.xml'] = theme
    return { parts, plan: this.plan, placed: this.sources }
  }

  /* Textos */

  private shared(inner: string): number {
    const known = this.stringAt.get(inner)
    if (known !== undefined) return known
    this.strings.push(inner)
    this.stringAt.set(inner, this.strings.length - 1)
    return this.strings.length - 1
  }

  private textOf(text: string): number {
    return this.shared(`<t xml:space="preserve">${encodeXml(text)}</t>`)
  }

  /** Um texto compartilhado do arquivo, com os trechos coloridos dele. */
  private stringFrom({ source, book }: Placed, index: number): number {
    const known = this.stringOf[book]?.get(index)
    if (known !== undefined) return known
    const at = this.richOrPlain(book, source.workbook.strings[index] ?? '')
    this.stringOf[book]?.set(index, at)
    return at
  }

  private richOrPlain(book: number, inner: string): number {
    return this.shared(/<(?:\w+:)(?:t|r)\b|<rPr\b/.test(inner) ? this.styles.richText(book, inner) : inner)
  }

  /* Linhas */

  private headerRow(): string {
    const cells = this.plan.columns.map((column, at) => {
      const address = cellAddress(1, at + 1)
      for (const [index, placed] of this.sources.entries()) {
        const own = column.sources[index]
        const { workbook, sheet, region } = placed.source
        if (own == null || region.header === 0) continue
        const data = workbook.sheet(sheet)
        const row = data.rows.find(({ number }) => number === region.header)
        const cell = row && data.cells(row).find((item) => item.column === own)
        if (!cell) continue
        const style = this.styles.of(placed.book, cell.style)
        const content = workbook.content(cell)
        // O cabeçalho escrito igual ao do arquivo; o de número ou data vira o texto que se lia nele.
        if (cell.type === 's' && content.kind === 'text') return `<c r="${address}" s="${style}" t="s"><v>${this.stringFrom(placed, Number(cell.value))}</v></c>`
        const text = content.kind === 'empty' ? this.bareName(column.unnamed, column.name) : workbook.shown(cell, content)
        return text === '' ? `<c r="${address}" s="${style}"/>` : `<c r="${address}" s="${style}" t="s"><v>${this.textOf(text)}</v></c>`
      }
      const text = this.bareName(column.unnamed, column.name)
      return text === '' ? '' : `<c r="${address}" t="s"><v>${this.textOf(text)}</v></c>`
    })
    if (this.origin) {
      const last = this.sources[0]
      const style = last ? this.headerStyle(last) : 0
      cells.push(`<c r="${cellAddress(1, this.plan.columns.length + 1)}" s="${style}" t="s"><v>${this.textOf(ORIGIN_NAME)}</v></c>`)
    }
    const [first] = this.sources
    const row = first && first.source.region.header > 0 ? first.source.workbook.sheet(first.source.sheet).rows.find(({ number }) => number === first.source.region.header) : undefined
    return `<row r="1"${row ? this.rowLook(row.attrs, first?.book ?? 0) : ''}>${cells.join('')}</row>`
  }

  /** Se todos os arquivos têm o mesmo cabeçalho, a coluna sem nome continua sem; senão, ganha um para não se confundir. */
  private bareName(unnamed: boolean, name: string): string {
    if (!unnamed) return name
    const headers = new Set(this.sources.map(({ source }) => JSON.stringify(source.region.columns.map((column) => [column.column, columnKey(column.name)]))))
    return headers.size === 1 ? '' : name
  }

  private headerStyle({ source, book }: Placed): number {
    const { workbook, sheet, region } = source
    const data = workbook.sheet(sheet)
    const row = data.rows.find(({ number }) => number === region.header)
    const cell = row && data.cells(row).findLast((item) => workbook.content(item).kind !== 'empty')
    return cell ? this.styles.of(book, cell.style) : 0
  }

  /** Altura e estilo da linha. A que estava oculta aparece: o que está na planilha unida se vê. */
  private rowLook(attrs: string, book: number): string {
    let look = ''
    const height = rawAttribute(attrs, 'ht')
    if (Number(height ?? 0) > 0 && isTrue(rawAttribute(attrs, 'customHeight'))) look += ` ht="${height}" customHeight="1"`
    const style = rawAttribute(attrs, 's')
    if (style !== undefined && isTrue(rawAttribute(attrs, 'customFormat'))) look += ` s="${this.styles.of(book, Number(style))}" customFormat="1"`
    return look
  }

  private dataRows(placed: Placed, out: string[]): void {
    const { workbook, sheet, region, origin } = placed.source
    const data = workbook.sheet(sheet)
    const shared = openShared(data, moveFormula)
    const originCell = this.origin ? this.textOf(origin) : 0
    const byNumber = new Map(data.rows.map((row) => [row.number, row]))
    for (let number = region.first; number <= region.last; number += 1) {
      const row = byNumber.get(number)
      const next = number + placed.step
      const cells: Array<[number, string]> = []
      if (row?.inner.includes('SUM(') || row?.inner.includes('SUBTOTAL(')) this.sums(placed, row, shared)
      if (row) {
        if (isTrue(rawAttribute(row.attrs, 'hidden'))) this.report.hiddenRows += 1
        for (const cell of data.cells(row)) {
          const column = placed.columns.get(cell.column)
          if (column !== undefined) cells.push([column, this.cell(placed, cell, number, next, column, shared.get(`${number}:${cell.column}`))])
        }
      }
      if (this.origin && row && data.cells(row).some((cell) => placed.columns.has(cell.column) && workbook.content(cell).kind !== 'empty')) cells.push([this.plan.columns.length + 1, `<c r="${cellAddress(next, this.plan.columns.length + 1)}" t="s"><v>${originCell}</v></c>`])
      const look = row ? this.rowLook(row.attrs, placed.book) : ''
      if (cells.length === 0 && look === '') continue
      out.push(`<row r="${next}"${look}>${cells.toSorted(([a], [b]) => a - b).map(([, text]) => text).join('')}</row>`)
    }
  }

  /** Uma linha que soma as de cima parece dado, mas dobraria qualquer conta feita na planilha unida. */
  private sums({ source }: Placed, row: SheetRow, shared: ReadonlyMap<string, string>): void {
    const found = source.workbook.sheet(source.sheet).cells(row).some((cell) => {
      const text = shared.get(`${row.number}:${cell.column}`) ?? cell.formula?.text ?? ''
      if (!/^\+?(?:SUM|SUBTOTAL)\(/i.test(text)) return false
      return tokens(text).some((token) => {
        if (token.type !== 'reference' || token.reference.sheet !== null) return false
        const { start, end } = token.reference
        return start.row !== null && end?.row != null && end.row > start.row && end.row < row.number && start.column === cell.column
      })
    })
    if (found) this.report.sums += 1
  }

  /** O valor na planilha unida: o mesmo, salvo o dia contado de outro começo. */
  private day(number: number, cell: SheetCell, workbook: Workbook): number {
    return number + dayShift(workbook, cell.style, this.epoch1904)
  }

  private cell(placed: Placed, cell: SheetCell, row: number, nextRow: number, nextColumn: number, opened: string | undefined): string {
    const { workbook } = placed.source
    const style = this.styles.of(placed.book, cell.style)
    const attrs = `r="${cellAddress(nextRow, nextColumn)}"${style > 0 ? ` s="${style}"` : ''}`
    const content = workbook.content(cell)
    if (cell.formula) {
      const kind = rawAttribute(cell.formula.attrs, 't')
      const range = parseArea(rawAttribute(cell.formula.attrs, 'ref') ?? '')
      const alone = kind !== 'array' || (range !== null && range.top === range.bottom && range.left === range.right)
      const source = opened ?? cell.formula.text
      const formula = kind === 'dataTable' || !alone || source === '' ? null : this.formula(source, placed, row)
      if (formula !== null) {
        this.report.formulas += 1
        const element = `<f${kind === 'array' ? ` t="array" ref="${cellAddress(nextRow, nextColumn)}"` : ''}>${encodeXml(formula)}</f>`
        if (content.kind === 'number') return `<c ${attrs}>${element}<v>${this.day(content.number, cell, workbook)}</v></c>`
        const type = cell.type === 'n' ? '' : ` t="${cell.type}"`
        return `<c ${attrs}${type}>${element}${cell.value === null ? '' : `<v>${cell.value}</v>`}</c>`
      }
      this.report.frozen += 1
      if (content.kind === 'pending') this.report.lost.push(`${placed.source.label}: ${cellAddress(row, cell.column)}`)
    }
    const value = this.value(placed, cell, content)
    return value === '' ? `<c ${attrs}/>` : `<c ${attrs}${value}</c>`
  }

  /** O tipo e o valor de uma célula, do fim da etiqueta em diante; nada numa célula vazia. */
  private value(placed: Placed, cell: SheetCell, content: CellContent): string {
    switch (content.kind) {
      case 'number': {
        const number = this.day(content.number, cell, placed.source.workbook)
        // Sem conta nenhuma no caminho, o número vai como está escrito, com todas as casas.
        return `><v>${number === content.number && cell.type === 'n' ? cell.value : number}</v>`
      }
      case 'text':
        if (cell.type === 's') return ` t="s"><v>${this.stringFrom(placed, Number(cell.value))}</v>`
        if (cell.type === 'inlineStr') {
          const inner = /<(?:\w+:)?is\b[^>]*>([\s\S]*)<\/(?:\w+:)?is>/.exec(cell.inner)?.[1] ?? ''
          return ` t="s"><v>${this.richOrPlain(placed.book, inner)}</v>`
        }
        return ` t="s"><v>${this.textOf(content.text)}</v>`
      case 'boolean':
        return ` t="b"><v>${content.value ? 1 : 0}</v>`
      case 'error':
        return ` t="e"><v>${encodeXml(content.text)}</v>`
      default:
        return ''
    }
  }

  /* Fórmulas */

  /** A fonte de que uma citação fala: a própria aba ou outra que também veio. */
  private sourceOf({ sheet, external, lastSheet }: Reference, from: Placed): Placed | null {
    if (external || lastSheet !== null) return null
    if (sheet === null) return from
    return this.sources.find((item) => item.source.workbook === from.source.workbook && item.source.sheet.name.toLowerCase() === sheet.toLowerCase()) ?? null
  }

  private point(point: Point, { source, step, columns }: Placed): Point | null {
    if (point.row === null || point.column === null) return null
    const { region } = source
    const column = columns.get(point.column)
    if (column === undefined) return null
    if (point.row >= region.first && point.row <= region.last) return { ...point, row: point.row + step, column }
    return point.row === region.header && region.header > 0 && this.plan.header ? { ...point, row: 1, column } : null
  }

  /** O endereço novo; \`null\` quando o que ele cita não veio inteiro ou se espalhou. */
  private reference(reference: Reference, from: Placed): string | null {
    const placed = this.sourceOf(reference, from)
    if (!placed) return null
    const { region } = placed.source
    const start = this.point(reference.start, placed)
    if (!start) return null
    if (!reference.end) return referenceText({ prefix: '', start, end: null })
    const end = this.point(reference.end, placed)
    if (!end || reference.start.column === null || reference.end.column === null || reference.start.row === null || reference.end.row === null) return null
    // Um intervalo com o cabeçalho só continua inteiro no primeiro arquivo, em que ele fica logo acima dos dados.
    const headed = reference.start.row < region.first || reference.end.row < region.first
    if (headed && reference.start.row !== reference.end.row && placed.step + region.first !== this.top) return null
    const [left, right] = [Math.min(reference.start.column, reference.end.column), Math.max(reference.start.column, reference.end.column)]
    let previous: number | null = null
    for (let column = left; column <= right; column += 1) {
      const next = placed.columns.get(column)
      if (next === undefined || (previous !== null && next !== previous + 1)) return null
      previous = next
    }
    return referenceText({ prefix: '', start, end })
  }

  /** "Vendas[[#This Row],[Valor]]" é a célula da coluna Valor na mesma linha. */
  private tableCell(text: string, placed: Placed, row: number): string | null {
    const name = /^[^[]*\[\[#This Row\],\[((?:[^\][]|'[\][])+)\]\]$/i.exec(text)?.[1] ?? /^[^[]*\[@\[?((?:[^\][]|'[\][])+)\]?\]$/.exec(text)?.[1]
    if (name === undefined) return null
    const wanted = name.replace(/'(.)/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase()
    const own = placed.source.region.columns.find((column) => column.name.toLowerCase() === wanted)
    const column = own && placed.columns.get(own.column)
    return column === undefined ? null : cellAddress(row + placed.step, column)
  }

  /** A fórmula da linha \`row\` da fonte na planilha unida; \`null\` quando ela depende do que não veio. */
  private formula(source: string, placed: Placed, row: number): string | null {
    let text = ''
    for (const token of tokens(source)) {
      let next: string | null = token.text
      if (token.type === 'reference') next = this.reference(token.reference, placed)
      else if (token.type === 'table') next = this.tableCell(token.text, placed, row)
      else if (token.type === 'broken' || (token.type === 'name' && !/^_xlpm\./i.test(token.text)) || (token.type === 'function' && BY_PLACE.has(token.text.toUpperCase()))) next = null
      if (next === null) return null
      text += next
    }
    return text
  }

  /* Aparência da planilha */

  private first(): Markup | undefined {
    const [placed] = this.sources
    return placed && placed.source.workbook.sheet(placed.source.sheet).document.root
  }

  /** O cabeçalho fica preso no alto quando já ficava no primeiro arquivo. */
  private view(): string {
    const [placed] = this.sources
    const pane = element(element(element(this.first(), 'sheetViews'), 'sheetView'), 'pane')
    const frozen = this.plan.header && placed && placed.source.region.header > 0 && /^frozen/.test(attribute(pane, 'state') ?? '') && Number(attribute(pane, 'ySplit') ?? 0) >= 1
    return `<sheetViews><sheetView tabSelected="1" workbookViewId="0">${frozen ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : ''}</sheetView></sheetViews>`
  }

  private format(): string {
    const node = element(this.first(), 'sheetFormatPr')
    const attrs = ['baseColWidth', 'defaultColWidth', 'defaultRowHeight', 'customHeight'].flatMap((name) => {
      const value = attribute(node, name)
      return value === undefined ? [] : [` ${name}="${value}"`]
    })
    return `<sheetFormatPr${attrs.join('')}${attribute(node, 'defaultRowHeight') === undefined ? ' defaultRowHeight="15"' : ''}/>`
  }

  /** Cada coluna com a maior largura que ela tinha. */
  private widths(): string {
    const widths = new Map<number, number>()
    for (const placed of this.sources) {
      for (const node of elements(element(placed.source.workbook.sheet(placed.source.sheet).document.root, 'cols'), 'col')) {
        const width = Number(attribute(node, 'width') ?? 0)
        const hidden = isTrue(attribute(node, 'hidden'))
        for (const [own, column] of placed.columns) {
          if (own < Number(attribute(node, 'min')) || own > Number(attribute(node, 'max'))) continue
          if (hidden) this.report.hiddenColumns += 1
          else widths.set(column, Math.max(widths.get(column) ?? 0, width))
        }
      }
    }
    if (this.origin) widths.set(this.plan.columns.length + 1, 28)
    const cols = [...widths].filter(([, width]) => width > 0).toSorted(([a], [b]) => a - b)
    return cols.length === 0 ? '' : `<cols>${cols.map(([column, width]) => `<col min="${column}" max="${column}" width="${width}" customWidth="1"/>`).join('')}</cols>`
  }

  private filter(last: string): string {
    const [placed] = this.sources
    if (!this.plan.header || !placed) return ''
    const { workbook, sheet } = placed.source
    const filtered = element(this.first(), 'autoFilter') !== undefined || workbook.relations(sheet.path).some(({ type }) => type === 'table')
    return filtered ? `<autoFilter ref="A1:${last}"/>` : ''
  }

  private page(): string {
    const names = ['printOptions', 'pageMargins', 'pageSetup']
    return names
      .map((name) => {
        const node = element(this.first(), name)
        if (!node) return ''
        const attrs = node.attrs.filter(([own]) => !own.includes(':')).map(([own, raw]) => ` ${own}="${raw}"`)
        return attrs.length === 0 ? '' : `<${name}${attrs.join('')}/>`
      })
      .join('')
  }

  /* Mesclas, regras, validações e links */

  /** Uma área dos dados na planilha unida, em pedaços de colunas seguidas. */
  private areas(area: Area, { source, step, columns }: Placed): Area[] {
    const top = Math.max(area.top, source.region.first)
    const bottom = Math.min(area.bottom, source.region.last)
    if (bottom < top) return []
    const found = [...columns].flatMap(([own, next]) => (own >= area.left && own <= area.right ? [next] : [])).toSorted((a, b) => a - b)
    const pieces: Area[] = []
    for (const column of found) {
      const last = pieces.at(-1)
      if (last && last.right === column - 1) last.right = column
      else pieces.push({ top: top + step, bottom: bottom + step, left: column, right: column })
    }
    return pieces
  }

  private extras(): string {
    const merges: string[] = []
    const rules = new Map<string, SharedRule>()
    const checks = new Map<string, SharedRule>()
    const whole: string[] = []
    let priority = 0
    for (const placed of this.sources) {
      const { root } = placed.source.workbook.sheet(placed.source.sheet).document
      for (const node of elements(element(root, 'mergeCells'), 'mergeCell')) {
        const area = parseArea(attribute(node, 'ref') ?? '')
        if (!area || area.bottom < placed.source.region.first || area.top > placed.source.region.last) continue
        const [only, ...others] = this.areas(area, placed)
        const intact = only && others.length === 0 && only.right - only.left === area.right - area.left && only.bottom - only.top === area.bottom - area.top && placed.columns.get(area.left) === only.left
        if (intact) merges.push(`<mergeCell ref="${areaText(only)}"/>`)
        else this.report.unmerged += 1
      }
      const conditional = elements(root, 'conditionalFormatting').flatMap((node) => elements(node, 'cfRule').map((rule) => ({ place: attribute(node, 'sqref') ?? '', rule })))
      for (const { place, rule } of conditional.toSorted((a, b) => Number(attribute(a.rule, 'priority') ?? 0) - Number(attribute(b.rule, 'priority') ?? 0))) {
        priority += 1
        if (!this.conditional(placed, place, rule, priority, rules, whole)) this.report.rules += 1
      }
      for (const node of elements(element(root, 'dataValidations'), 'dataValidation')) if (!this.validation(placed, node, checks)) this.report.validations += 1
      for (const node of elements(element(root, 'hyperlinks'), 'hyperlink')) this.link(placed, node)
      for (const extension of elements(element(root, 'extLst'))) {
        // Regras do formato novo que citam outra aba, minigráficos e segmentações não têm como ir.
        this.report.rules += elements(element(extension, 'conditionalFormattings')).flatMap((item) => elements(item, 'cfRule')).filter((rule) => elements(rule, 'f').length > 0).length
        this.report.validations += elements(element(extension, 'dataValidations')).length
        this.report.drawings += elements(element(extension, 'sparklineGroups')).flatMap((group) => elements(element(group, 'sparklines'))).length
      }
    }
    const written = (list: typeof rules) => [...list.values()].map(({ areas, texts, write }) => {
      // As fórmulas de uma regra contam a partir da primeira célula dela.
      const [down, across] = [Math.min(...areas.map((area) => area.top)) - 1, Math.min(...areas.map((area) => area.left)) - 1]
      return write(texts.map((text) => moveFormula(text, down, across)), this.joined(areas))
    })
    const validations = written(checks)
    return [
      merges.length > 0 ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '',
      ...written(rules),
      ...whole,
      validations.length > 0 ? `<dataValidations count="${validations.length}">${validations.join('')}</dataValidations>` : '',
      this.links.length > 0 ? `<hyperlinks>${this.links.join('')}</hyperlinks>` : '',
    ].join('')
  }

  /** Blocos um embaixo do outro, ou lado a lado, em uma área só. */
  private joined(areas: readonly Area[]): string {
    const down: Area[] = []
    for (const area of areas.toSorted((a, b) => a.left - b.left || a.top - b.top)) {
      const last = down.at(-1)
      if (last && last.left === area.left && last.right === area.right && last.bottom + 1 === area.top) last.bottom = area.bottom
      else down.push({ ...area })
    }
    const across: Area[] = []
    for (const area of down.toSorted((a, b) => a.top - b.top || a.left - b.left)) {
      const last = across.at(-1)
      if (last && last.top === area.top && last.bottom === area.bottom && last.right + 1 === area.left) last.right = area.right
      else across.push({ ...area })
    }
    return across.map(areaText).join(' ')
  }

  /** As fórmulas de uma regra para uma coluna, contadas a partir da célula A1, para comparar e juntar as iguais. */
  private ruleFormulas(formulas: readonly string[], base: { row: number; column: number }, column: number, placed: Placed): string[] | null {
    const next = placed.columns.get(column)
    if (next === undefined) return null
    // A segunda linha: uma regra que olha para a linha de cima ainda olha para dados.
    const row = Math.min(placed.source.region.first + 1, placed.source.region.last)
    const moved = formulas.map((text) => this.formula(moveFormula(text, row - base.row, column - base.column), placed, row))
    return moved.every((text) => text !== null) ? moved.map((text) => moveFormula(text ?? '', 1 - (row + placed.step), 1 - next)) : null
  }

  /** Reparte uma regra que vale célula por célula pelas colunas; devolve se ela foi inteira. */
  private spread(placed: Placed, place: string, formulas: readonly string[], list: Map<string, SharedRule>, attrs: string, write: SharedRule['write']): boolean {
    const areas = parseAreas(place)
    if (areas.length === 0) return true
    const base = { row: Math.min(...areas.map((area) => area.top)), column: Math.min(...areas.map((area) => area.left)) }
    let whole = true
    for (const area of areas) {
      for (const own of placed.columns.keys()) {
        if (own < area.left || own > area.right) continue
        for (const piece of this.areas({ ...area, left: own, right: own }, placed)) {
          const texts = this.ruleFormulas(formulas, base, own, placed)
          if (!texts) {
            whole = false
            continue
          }
          const key = JSON.stringify([attrs, texts])
          const known = list.get(key)
          if (known) known.areas.push(piece)
          else list.set(key, { areas: [piece], texts, write })
        }
      }
    }
    return whole
  }

  private conditional(placed: Placed, place: string, rule: Markup, priority: number, rules: Map<string, SharedRule>, whole: string[]): boolean {
    const type = attribute(rule, 'type') ?? ''
    const id = attribute(rule, 'dxfId')
    const look = id === undefined ? null : this.styles.rule(placed.book, Number(id))
    const kept = rule.attrs.filter(([name]) => !name.includes(':') && name !== 'dxfId' && name !== 'priority').map(([name, raw]) => ` ${name}="${raw}"`)
    const attrs = `${kept.join('')}${look === null ? '' : ` dxfId="${look}"`}`
    if (PER_CELL.has(type)) {
      const formulas = elements(rule, 'formula').map(contentOf)
      return this.spread(placed, place, formulas, rules, attrs, (texts, area) => `<conditionalFormatting sqref="${area}"><cfRule${attrs} priority="${priority}">${texts.map((text) => `<formula>${encodeXml(text)}</formula>`).join('')}</cfRule></conditionalFormatting>`)
    }
    // Escala de cores, barras e ícones comparam a área toda: cada arquivo continua com a sua.
    const areas = parseAreas(place).flatMap((area) => this.areas(area, placed))
    if (areas.length === 0) return true
    const inner = elements(rule).filter((item) => item.local !== 'extLst')
    if (inner.some((item) => elements(item, 'cfvo').some((value) => attribute(value, 'type') === 'formula' || /[A-Z]/i.test(attribute(value, 'val') ?? '')) || item.local === 'formula')) return false
    whole.push(`<conditionalFormatting sqref="${areas.map(areaText).join(' ')}"><cfRule${attrs} priority="${priority}">${inner.map((item) => markupText(this.bare(item))).join('')}</cfRule></conditionalFormatting>`)
    return true
  }

  /** Sem prefixos, como a planilha unida escreve. */
  private bare(node: Markup): Markup {
    return { name: node.local, local: node.local, attrs: node.attrs.filter(([name]) => !name.includes(':')), children: node.children.map((item) => (typeof item === 'string' ? item : this.bare(item))) }
  }

  private validation(placed: Placed, node: Markup, checks: Map<string, SharedRule>): boolean {
    const place = attribute(node, 'sqref') ?? ''
    const attrs = node.attrs.filter(([name]) => !name.includes(':') && name !== 'sqref').map(([name, raw]) => ` ${name}="${raw}"`).join('')
    const formulas = elements(node).filter((item) => /^formula\d$/.test(item.local)).map(contentOf)
    const [first] = formulas
    if (first !== undefined && attribute(node, 'type') === 'list') formulas[0] = this.listed(first, placed) ?? first
    return this.spread(placed, place, formulas, checks, attrs, (texts, area) => `<dataValidation${attrs} sqref="${area}">${texts.map((text, at) => `<formula${at + 1}>${encodeXml(text)}</formula${at + 1}>`).join('')}</dataValidation>`)
  }

  /** Opções que estavam em outras células, escritas dentro da própria lista quando cabem. */
  private listed(formula: string, placed: Placed): string | null {
    const [only, ...others] = tokens(formula)
    if (only?.type !== 'reference' || others.length > 0) return null
    const { reference } = only
    if (reference.external || reference.lastSheet !== null || reference.start.row === null || reference.start.column === null) return null
    const { workbook } = placed.source
    const ref = reference.sheet === null ? placed.source.sheet : workbook.sheets.find(({ name }) => name.toLowerCase() === reference.sheet?.toLowerCase())
    if (!ref) return null
    const end = reference.end ?? reference.start
    if (end.row === null || end.column === null) return null
    const area = { top: Math.min(reference.start.row, end.row), bottom: Math.max(reference.start.row, end.row), left: Math.min(reference.start.column, end.column), right: Math.max(reference.start.column, end.column) }
    const data = workbook.sheet(ref)
    const items = data.rows
      .filter(({ number }) => number >= area.top && number <= area.bottom)
      .flatMap((row) => data.cells(row).filter((cell) => cell.column >= area.left && cell.column <= area.right).map((cell) => workbook.shown(cell)))
      .filter((text) => text !== '')
    const text = items.join(',')
    return items.length === 0 || text.length > MAX_LIST || items.some((item) => /[,"]/.test(item)) ? null : `"${text}"`
  }

  private link(placed: Placed, node: Markup): void {
    const area = parseArea(attribute(node, 'ref') ?? '')
    if (!area || area.bottom < placed.source.region.first || area.top > placed.source.region.last) return
    const { workbook, sheet } = placed.source
    const areas = this.areas(area, placed)
    if (areas.length === 0) return
    const id = attribute(node, 'r:id')
    const location = attribute(node, 'location')
    const extra = ['tooltip', 'display'].flatMap((name) => {
      const value = attribute(node, name)
      return value === undefined ? [] : [` ${name}="${encodeXml(value)}"`]
    })
    let target = ''
    if (id !== undefined) {
      const relation = workbook.relations(sheet.path).find((item) => item.id === id)
      if (relation?.external) {
        const known = this.targets.get(relation.target) ?? `rId${this.targets.size + 1}`
        this.targets.set(relation.target, known)
        target = ` r:id="${known}"${location === undefined ? '' : ` location="${encodeXml(location)}"`}`
      }
    } else if (location !== undefined) {
      const [only, ...others] = tokens(location)
      const moved = only?.type === 'reference' && others.length === 0 ? this.reference(only.reference, placed) : null
      if (moved !== null) target = ` location="${encodeXml(`${sheetPrefix(SHEET_NAME)}!${moved}`)}"`
    }
    if (target === '') this.report.links += 1
    else for (const piece of areas) this.links.push(`<hyperlink ref="${areaText(piece)}"${target}${extra.join('')}/>`)
  }

  /** O que fica para trás neste arquivo. */
  private count({ source }: Placed): void {
    const { workbook, sheet, region } = source
    this.report.above += region.above
    this.report.outside += region.outside
    if (region.totals) this.report.totals += 1
    for (const { type, target } of workbook.relations(sheet.path)) {
      const text = type === 'comments' || type === 'drawing' ? workbook.text(target) : null
      if (text === null) continue
      const { root } = parseMarkup(text)
      if (type === 'comments') this.report.comments += elements(element(root, 'commentList'), 'comment').length
      else this.report.drawings += elements(root).filter((item) => /Anchor$/.test(item.local)).length
    }
  }
}

export function mergeSheets(sources: readonly MergeSource[], choice: MergeChoice, progress: (value: number) => void = () => undefined): { parts: Parts; report: MergeReport; plan: MergePlan; placed: Placed[] } {
  const merger = new Merger(sources, choice)
  const result = merger.run(progress)
  return { ...result, report: merger.report }
}

export type { Placed }
