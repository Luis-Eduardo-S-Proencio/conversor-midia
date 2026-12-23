/** Um arquivo do Excel aberto pelas partes dele, com as linhas e células lidas direto do texto: planilhas grandes não viram árvore. */
import { UserError } from '../../user-error'
import { BUILTIN_FORMATS, formatValue } from '../number-format'
import { resolvePath } from '../package'
import { attribute, element, elements, parseMarkup, type Markup, type MarkupDocument } from './markup'
import { columnNumber } from './refs'
import { decodeXml, formulaText, plainText } from './text'

export type Parts = Record<string, Uint8Array>

export const DAMAGED = 'Não foi possível abrir a planilha: ela está danificada ou não é um arquivo do Excel.'

interface Relation {
  id: string
  /** O fim do tipo ("worksheet", "hyperlink"), igual nas duas versões do padrão. */
  type: string
  /** Caminho dentro do pacote ou, para fora dele, o endereço como está. */
  target: string
  external: boolean
}

export interface SheetRef {
  index: number
  name: string
  path: string
  hidden: boolean
}

export interface SheetRow {
  number: number
  /** Os atributos como estão escritos. */
  attrs: string
  inner: string
}

export interface SheetCell {
  column: number
  attrs: string
  style: number
  type: string
  formula: { attrs: string; text: string } | null
  /** O `<v>`, como está escrito; `null` sem ele. */
  value: string | null
  inner: string
}

export type CellContent =
  | { kind: 'empty' }
  | { kind: 'number'; number: number }
  | { kind: 'text'; text: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'error'; text: string }
  /** Fórmula sem o resultado gravado: só o Excel sabe quanto dá. */
  | { kind: 'pending' }

const EMPTY: CellContent = { kind: 'empty' }

/** O valor de um atributo num texto de atributos (de `<row>` e `<c>`, lidos aos milhões). */
export function rawAttribute(attrs: string, name: string): string | undefined {
  let at = attrs.indexOf(name)
  while (at >= 0) {
    const before = at === 0 ? ' ' : attrs[at - 1]
    let next = at + name.length
    while (attrs[next] === ' ') next += 1
    if (/\s/.test(before ?? '') && attrs[next] === '=') {
      next += 1
      while (attrs[next] === ' ') next += 1
      const quote = attrs[next] ?? '"'
      const end = attrs.indexOf(quote, next + 1)
      return end < 0 ? undefined : attrs.slice(next + 1, end)
    }
    at = attrs.indexOf(name, at + 1)
  }
  return undefined
}

const PATTERNS = new Map<string, RegExp>()

/** Troca, põe ou (com `null`) tira um atributo de um texto de atributos. */
export function withAttribute(attrs: string, name: string, value: string | number | null): string {
  let pattern = PATTERNS.get(name)
  if (!pattern) {
    pattern = new RegExp(String.raw`(^|\s)${name}\s*=\s*(?:"[^"]*"|'[^']*')`)
    PATTERNS.set(name, pattern)
  }
  if (value === null) return attrs.replace(pattern, '')
  const written = `${name}="${value}"`
  return pattern.test(attrs) ? attrs.replace(pattern, (_, space: string) => `${space}${written}`) : `${attrs.trimEnd()} ${written}`
}

interface Piece {
  attrs: string
  inner: string
}

/** Os elementos `<nome>` seguidos num texto, sem entrar neles. */
function* pieces(source: string, tag: string): Generator<Piece> {
  const open = `<${tag}`
  const close = `</${tag}>`
  let at = source.indexOf(open)
  while (at >= 0) {
    const after = at + open.length
    const next = source.charCodeAt(after)
    // "<c" também começa "<cols": o nome precisa acabar ali.
    if (next !== 32 && next !== 62 && next !== 47 && next !== 10 && next !== 13 && next !== 9) {
      at = source.indexOf(open, after)
      continue
    }
    const end = source.indexOf('>', after)
    if (end < 0) throw new UserError(DAMAGED)
    if (source.charCodeAt(end - 1) === 47) {
      yield { attrs: source.slice(after, end - 1), inner: '' }
      at = source.indexOf(open, end)
      continue
    }
    const last = source.indexOf(close, end)
    if (last < 0) throw new UserError(DAMAGED)
    yield { attrs: source.slice(after, end), inner: source.slice(end + 1, last) }
    at = source.indexOf(open, last)
  }
}

/** Uma aba: as linhas à parte e o resto (medidas, mesclas, regras) numa árvore que pode ser mudada. */
export class Worksheet {
  readonly document: MarkupDocument
  /** O `<sheetData>` da árvore, vazio: as linhas voltam para dentro dele ao escrever. */
  readonly data: Markup
  /** Prefixo dos elementos ("" ou "x:"). */
  readonly prefix: string
  readonly rows: SheetRow[]

  constructor(source: string) {
    const start = /<(?:([\w.-]+):)?sheetData(?=[\s/>])[^>]*>/.exec(source)
    if (!start) throw new UserError(DAMAGED)
    this.prefix = start[1] === undefined ? '' : `${start[1]}:`
    const from = start.index + start[0].length
    const closed = start[0].endsWith('/>')
    const to = closed ? from : source.indexOf(`</${this.prefix}sheetData>`, from)
    if (to < 0) throw new UserError(DAMAGED)
    this.document = parseMarkup(source.slice(0, from) + source.slice(to))
    const data = element(this.document.root, 'sheetData')
    if (!data) throw new UserError(DAMAGED)
    this.data = data
    this.rows = closed ? [] : this.readRows(source.slice(from, to))
  }

  private readRows(body: string): SheetRow[] {
    const rows: SheetRow[] = []
    let last = 0
    let sorted = true
    for (const { attrs, inner } of pieces(body, `${this.prefix}row`)) {
      const written = rawAttribute(attrs, 'r')
      const number = written === undefined ? last + 1 : Number(written)
      if (number <= last) sorted = false
      last = number
      rows.push({ number, attrs, inner })
    }
    return sorted ? rows : rows.toSorted((a, b) => a.number - b.number)
  }

  /** As células de uma linha, na ordem. */
  cells(row: SheetRow): SheetCell[] {
    const cells: SheetCell[] = []
    let last = 0
    const { prefix } = this
    for (const { attrs, inner } of pieces(row.inner, `${prefix}c`)) {
      const written = rawAttribute(attrs, 'r')
      const column = written === undefined ? last + 1 : columnNumber(/^[A-Z]+/i.exec(written)?.[0] ?? '')
      last = column
      const [formula] = inner.includes(`<${prefix}f`) ? pieces(inner, `${prefix}f`) : []
      const [value] = inner.includes(`<${prefix}v`) ? pieces(inner, `${prefix}v`) : []
      cells.push({
        column,
        attrs,
        style: Number(rawAttribute(attrs, 's') ?? 0),
        type: rawAttribute(attrs, 't') ?? 'n',
        formula: formula ? { attrs: formula.attrs, text: decodeXml(formula.inner) } : null,
        value: value ? value.inner : null,
        inner,
      })
    }
    return cells
  }
}

/** "2024-03-05T10:30:00" → dias, como o Excel conta. */
function isoSerial(text: string, epoch1904: boolean): number | null {
  const time = Date.parse(/T/.test(text) ? (/(?:Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`) : `${text}T00:00:00Z`)
  return Number.isNaN(time) ? null : (time - Date.UTC(epoch1904 ? 1904 : 1899, epoch1904 ? 0 : 11, epoch1904 ? 1 : 30)) / 86_400_000
}

const DATE_CODE = /[ymdhs]/i

export class Workbook {
  readonly parts: Parts
  /** Caminho da parte principal ("xl/workbook.xml"). */
  readonly path: string
  readonly document: MarkupDocument
  readonly sheets: SheetRef[]
  readonly epoch1904: boolean
  /** Cada texto compartilhado como está escrito (com as cores e os negritos dentro dele). */
  readonly strings: string[]
  private readonly plain: Array<string | undefined>
  private readonly formats: string[]
  private readonly opened = new Map<string, Worksheet>()

  constructor(parts: Parts) {
    this.parts = parts
    const main = this.relations('').find((relation) => relation.type === 'officeDocument')?.target
    this.path = main !== undefined && parts[main] ? main : 'xl/workbook.xml'
    const source = this.text(this.path)
    if (source === null) throw new UserError(DAMAGED)
    this.document = parseMarkup(source)
    const { root } = this.document
    this.epoch1904 = /^(?:1|true)$/.test(attribute(element(root, 'workbookPr'), 'date1904') ?? '')
    const targets = new Map(this.relations(this.path).map((relation) => [relation.id, relation]))
    this.sheets = elements(element(root, 'sheets'), 'sheet').flatMap((node, index) => {
      const relation = targets.get(attribute(node, 'r:id') ?? '')
      // Folhas de gráfico e de macro não têm linhas.
      if (relation?.type !== 'worksheet' || !parts[relation.target]) return []
      return [{ index, name: attribute(node, 'name') ?? '', path: relation.target, hidden: /hidden/i.test(attribute(node, 'state') ?? '') }]
    })
    this.strings = this.readStrings()
    this.plain = Array.from({ length: this.strings.length })
    this.formats = this.readFormats()
  }

  text(path: string): string | null {
    const bytes = this.parts[path]
    if (!bytes) return null
    // UTF-16, com a marca do começo; o normal é UTF-8.
    const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
    return new TextDecoder(wide).decode(bytes)
  }

  relations(path: string): Relation[] {
    const slash = path.lastIndexOf('/')
    const source = this.text(`${path.slice(0, slash + 1)}_rels/${path.slice(slash + 1)}.rels`)
    if (source === null) return []
    return elements(parseMarkup(source).root, 'Relationship').map((node) => {
      const external = attribute(node, 'TargetMode') === 'External'
      const target = attribute(node, 'Target') ?? ''
      return { id: attribute(node, 'Id') ?? '', type: (attribute(node, 'Type') ?? '').split('/').at(-1) ?? '', target: external ? target : resolvePath(path, target.replace(/^\.\//, '')), external }
    })
  }

  /** A parte ligada ao arquivo principal por este tipo ("styles", "theme", "sharedStrings"). */
  related(type: 'styles' | 'theme' | 'sharedStrings'): string | null {
    const found = this.relations(this.path).find((relation) => relation.type === type && !relation.external && this.parts[relation.target])?.target
    if (found) return found
    // O arquivo de 97 a 2003, reescrito nestas partes, não tem as ligações: valem os lugares de sempre.
    const usual = { styles: 'xl/styles.xml', theme: 'xl/theme/theme1.xml', sharedStrings: 'xl/sharedStrings.xml' }[type]
    return this.parts[usual] ? usual : null
  }

  sheet(ref: SheetRef): Worksheet {
    const known = this.opened.get(ref.path)
    if (known) return known
    const source = this.text(ref.path)
    if (source === null) throw new UserError(DAMAGED)
    const sheet = new Worksheet(source)
    this.opened.set(ref.path, sheet)
    return sheet
  }

  private readStrings(): string[] {
    const path = this.related('sharedStrings')
    const source = path === null ? null : this.text(path)
    if (!source) return []
    const prefix = /<(?:([\w.-]+):)?sst(?=[\s/>])/.exec(source)?.[1]
    return Array.from(pieces(source, `${prefix === undefined ? '' : `${prefix}:`}si`), ({ inner }) => inner)
  }

  private readFormats(): string[] {
    const path = this.related('styles')
    const source = path === null ? null : this.text(path)
    if (!source) return []
    const { root } = parseMarkup(source)
    const own = new Map(elements(element(root, 'numFmts'), 'numFmt').map((node) => [Number(attribute(node, 'numFmtId')), attribute(node, 'formatCode') ?? '']))
    return elements(element(root, 'cellXfs'), 'xf').map((node) => {
      const id = Number(attribute(node, 'numFmtId') ?? 0)
      return own.get(id) ?? BUILTIN_FORMATS[id] ?? 'General'
    })
  }

  format(style: number): string {
    return this.formats[style] ?? 'General'
  }

  /** O número da célula é um dia ou uma hora. */
  isDate(style: number): boolean {
    const format = this.format(style)
    if (format === 'General' || format === '@') return false
    return DATE_CODE.test(format.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|_.|\*./gi, ''))
  }

  string(index: number): string {
    let text = this.plain[index]
    if (text === undefined) {
      text = plainText(this.strings[index] ?? '')
      this.plain[index] = text
    }
    return text
  }

  content(cell: SheetCell): CellContent {
    const { type, value } = cell
    if (type === 'inlineStr') {
      const text = plainText(cell.inner)
      return text === '' ? EMPTY : { kind: 'text', text }
    }
    if (value === null || value === '') {
      if (cell.formula === null) return EMPTY
      // `t="str"` com `<v></v>` é uma fórmula que deu texto vazio.
      return type === 'str' && value !== null ? EMPTY : { kind: 'pending' }
    }
    switch (type) {
      case 's': {
        const text = this.string(Number(value))
        return text === '' ? EMPTY : { kind: 'text', text }
      }
      case 'str': {
        const text = formulaText(value)
        return text === '' ? EMPTY : { kind: 'text', text }
      }
      case 'b':
        return { kind: 'boolean', value: value.trim() === '1' || value.trim() === 'true' }
      case 'e':
        return { kind: 'error', text: decodeXml(value) }
      case 'd': {
        const serial = isoSerial(value.trim(), this.epoch1904)
        return serial === null ? { kind: 'text', text: decodeXml(value) } : { kind: 'number', number: serial }
      }
      default: {
        const number = Number(value)
        return Number.isFinite(number) ? { kind: 'number', number } : { kind: 'text', text: decodeXml(value) }
      }
    }
  }

  /** Como a célula aparece no Excel. */
  shown(cell: SheetCell, content: CellContent = this.content(cell)): string {
    const format = this.format(cell.style)
    switch (content.kind) {
      case 'number':
        return formatValue(content.number, format, this.epoch1904).text
      case 'text':
        return formatValue(content.text, format).text
      case 'boolean':
        return content.value ? 'VERDADEIRO' : 'FALSO'
      case 'error':
        return content.text
      default:
        return ''
    }
  }
}

/** As fórmulas compartilhadas abertas, uma por célula, na ordem: a primeira guarda o texto, as outras só o número dela. */
export function openShared(sheet: Worksheet, move: (text: string, rows: number, columns: number) => string): Map<string, string> {
  const masters = new Map<string, { row: number; column: number; text: string }>()
  const opened = new Map<string, string>()
  for (const row of sheet.rows) {
    if (!row.inner.includes('"shared"')) continue
    for (const cell of sheet.cells(row)) {
      const { formula } = cell
      if (!formula || rawAttribute(formula.attrs, 't') !== 'shared') continue
      const id = rawAttribute(formula.attrs, 'si') ?? ''
      if (formula.text !== '') masters.set(id, { row: row.number, column: cell.column, text: formula.text })
      const master = masters.get(id)
      if (master) opened.set(`${row.number}:${cell.column}`, move(master.text, row.number - master.row, cell.column - master.column))
    }
  }
  return opened
}
