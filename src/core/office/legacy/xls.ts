/** Planilha do Excel 97 a 2003 ([MS-XLS], BIFF8; também o BIFF5 do Excel 95) nas partes XML do XLSX. */
import { UserError } from '../../user-error'
import { BUILTIN_FORMATS } from '../number-format'
import { attribute, Bytes, hexOf, latin, OFFICE_NS, Relations, xmlPart, type Parts, type Unpackers } from './bytes'
import type { CompoundFile } from './compound'
import { bodyXml, boolProp, cropRect, customGeometry, defaultProps, fillXml, fixed, inheritProps, lineXml, NO_FILL, presetName, PROP, readBlipStore, readDrawing, recordIn, roundness, STRAIGHT, type DrawShape, type LegacyImage } from './drawing'
import { DAMAGED_LEGACY, LOCKED } from './messages'
import { legacyChart, type BiffRecord, type CellList } from './xls-chart'

const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'

const RECORD = {
  formula: 0x06, eof: 0x0a, externalSheets: 0x17, date1904: 0x22, object: 0x5d, password: 0x2f, font: 0x31, continue: 0x3c, codePage: 0x42, columnChars: 0x55, column: 0x7d, sheet: 0x85, palette: 0x92,
  columnStandard: 0x99, setup: 0xa1, numbers: 0xbd, blanks: 0xbe, richText: 0xd6, xf: 0xe0, merges: 0xe5, drawingGroup: 0xeb, drawing: 0xec, strings: 0xfc, shared: 0xfd,
  book: 0x1ae, textObject: 0x1b6,
  blank: 0x201, number: 0x203, label: 0x204, boolean: 0x205, text: 0x207, row: 0x208, rowDefault: 0x225, rk: 0x27e, bof: 0x809, extended: 0x87d, theme: 0x896, themeMore: 0x87f,
} as const
/** O registro do formato de número mudou de lugar entre versões. */
const FORMATS: ReadonlySet<number> = new Set([0x1e, 0x41e])

/** Cores que o arquivo cita pelo número, quando ele não traz a própria paleta (a partir da 8). */
const PALETTE = '000000 ffffff ff0000 00ff00 0000ff ffff00 ff00ff 00ffff 800000 008000 000080 808000 800080 008080 c0c0c0 808080 9999ff 993366 ffffcc ccffff 660066 ff8080 0066cc ccccff 000080 ff00ff ffff00 00ffff 800080 800000 008080 0000ff 00ccff ccffff ccffcc ffff99 99ccff ff99cc cc99ff ffcc99 3366ff 33cccc 99cc00 ffcc00 ff9900 ff6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')
const FIRST_COLORS = ['000000', 'ffffff', 'ff0000', '00ff00', '0000ff', 'ffff00', 'ff00ff', '00ffff']

/** O tamanho da planilha antiga e quantos pontos de um gráfico são lidos dela. */
const MAX_COLUMNS = 256
const MAX_CHART_POINTS = 20_000

const THEME_2007 = [['dk1', '000000'], ['lt1', 'ffffff'], ['dk2', '1f497d'], ['lt2', 'eeece1'], ['accent1', '4f81bd'], ['accent2', 'c0504d'], ['accent3', '9bbb59'], ['accent4', '8064a2'], ['accent5', '4bacc6'], ['accent6', 'f79646'], ['hlink', '0000ff'], ['folHlink', '800080']] as const

const HORIZONTAL = ['general', 'left', 'center', 'right', 'fill', 'justify', 'centerContinuous', 'distributed']
const VERTICAL = ['top', 'center', 'bottom', 'justify', 'distributed']
const LINES = ['none', 'thin', 'medium', 'dashed', 'dotted', 'thick', 'double', 'hair', 'mediumDashed', 'dashDot', 'mediumDashDot', 'dashDotDot', 'mediumDashDotDot', 'slantDashDot']
const PATTERNS = ['none', 'solid', 'mediumGray', 'darkGray', 'lightGray', 'darkHorizontal', 'darkVertical', 'darkDown', 'darkUp', 'darkGrid', 'darkTrellis', 'lightHorizontal', 'lightVertical', 'lightDown', 'lightUp', 'lightGrid', 'lightTrellis', 'gray125', 'gray0625']
const ERRORS: Record<number, string> = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A' }

function* biffRecords(stream: Bytes, from: number): Generator<BiffRecord> {
  let at = from
  while (at + 4 <= stream.length) {
    const size = stream.u16(at + 2)
    if (at + 4 + size > stream.length) return
    yield { type: stream.u16(at), data: new Bytes(stream.slice(at + 4, size)) }
    at += 4 + size
  }
}

/** Letras de um byte: a metade de baixo do Unicode, e não a página de código do Windows. */
function low(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return text
}

/** Textos divididos entre registros: ao passar para o seguinte no meio das letras, um byte novo diz se são largas. */
class Continued {
  private readonly parts: Bytes[]
  private part = 0
  private at = 0

  constructor(parts: Bytes[]) {
    this.parts = parts
  }

  get done(): boolean {
    this.settle()
    return this.part >= this.parts.length
  }

  private settle(): Bytes | undefined {
    while (this.part < this.parts.length && this.at >= (this.parts[this.part]?.length ?? 0)) {
      this.part += 1
      this.at = 0
    }
    return this.parts[this.part]
  }

  byte(): number {
    const part = this.settle()
    if (!part) throw new Error('Lista de textos incompleta')
    return part.u8(this.at++)
  }

  u16 = (): number => this.byte() | (this.byte() << 8)
  u32 = (): number => (this.u16() | (this.u16() << 16)) >>> 0

  skip(count: number): void {
    for (let left = count; left > 0; ) {
      const part = this.settle()
      if (!part) return
      const step = Math.min(left, part.length - this.at)
      this.at += step
      left -= step
    }
  }

  letters(count: number, wideFirst: boolean): string {
    let text = ''
    let wide = wideFirst
    while (text.length < count) {
      let part = this.parts[this.part]
      if (part && this.at >= part.length) {
        part = this.settle()
        if (part) wide = (this.byte() & 1) !== 0
      }
      if (!part) throw new Error('Lista de textos incompleta')
      const room = part.length - this.at
      const take = Math.min(count - text.length, wide ? Math.floor(room / 2) : room)
      if (take <= 0) {
        // Meia letra no fim do registro: arquivo estragado, segue no próximo.
        this.at = part.length
        continue
      }
      text += wide ? part.utf16(this.at, take) : low(part.slice(this.at, take))
      this.at += wide ? take * 2 : take
    }
    return text
  }

  /** Texto com formatação e fonética (que não são levadas). */
  text(): string {
    const count = this.u16()
    const flags = this.byte()
    const runs = (flags & 8) !== 0 ? this.u16() : 0
    const extra = (flags & 4) !== 0 ? this.u32() : 0
    const text = this.letters(count, (flags & 1) !== 0)
    this.skip(runs * 4 + extra)
    return text
  }
}

interface Font {
  name: string
  size: number
  bold: boolean
  italic: boolean
  strike: boolean
  underline: boolean
  color: number
}

interface CellFormat {
  font: number
  format: number
  horizontal: number
  vertical: number
  wrap: boolean
  indent: number
  lines: Record<'left' | 'right' | 'top' | 'bottom', { style: number; color: number }>
  pattern: number
  fore: number
  back: number
}

const EMU_PER_PIXEL = 9525

/** O que o Excel guarda de cada forma, na mesma ordem em que elas aparecem no desenho. */
interface SheetObject {
  /** 5: gráfico; 8: figura; 20: lista de filtro; 25: comentário... */
  kind: number
  prints: boolean
  /** Texto da forma: as medidas e, nos registros seguintes, as letras e as aparências. */
  text?: Bytes[]
  chart?: BiffRecord[]
}

/** Controles, listas de filtro e comentários: o Excel não os imprime. */
const CONTROLS: ReadonlySet<number> = new Set([7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25])

/** Gráfico à espera das células de todas as planilhas, com o caminho em que será gravado. */
interface PendingChart {
  path: string
  records: BiffRecord[]
}

class XlsReader {
  private readonly stream: Bytes
  private readonly unpack: Unpackers
  private readonly parts: Parts = {}
  /** BIFF8 (Excel 97 em diante); antes dele, textos de um byte por letra. */
  private modern = true
  private decoder = (bytes: Uint8Array): string => latin(bytes)
  private readonly fonts: Font[] = []
  private readonly formats = new Map<number, string>()
  private readonly cellFormats: CellFormat[] = []
  /** Cores exatas que o Excel 2007 em diante grava além da paleta: por formato de célula, o que cada uma pinta. */
  private readonly exact = new Map<number, Map<number, string>>()
  private palette = PALETTE
  private images: Array<() => LegacyImage | null> = []
  private readonly media = new Map<number, string | null>()
  /** Aparência das formas que não dizem outra coisa. */
  private defaults: ReadonlyMap<number, number> = new Map()
  /** Planilha que cada citação de fora da planilha aponta, na ordem do arquivo; -1 é outro arquivo. */
  private readonly outside: number[] = []
  /** Valores das células, por planilha, guardados só quando há gráfico: é deles que o gráfico tira os números. */
  private readonly values = new Map<number, Map<number, { value: number | string; format: number }>>()
  private readonly charts: PendingChart[] = []
  private hasCharts = false

  constructor(stream: Uint8Array, unpack: Unpackers) {
    this.stream = new Bytes(stream)
    this.unpack = unpack
  }

  read(): Parts {
    const sheets: Array<{ name: string; at: number; state: number; kind: number }> = []
    let strings: string[] = []
    let epoch1904 = false
    const group: Uint8Array[] = []
    const theme: Uint8Array[] = []
    let shared: Bytes[] | null = null
    let last = 0
    const ownBooks: boolean[] = []
    for (const { type, data } of biffRecords(this.stream, 0)) {
      if (type !== RECORD.continue) last = type
      if (type === RECORD.eof) break
      if (FORMATS.has(type)) {
        if (this.modern) this.formats.set(data.u16(0), this.string16(data, 2))
        else this.formats.set(data.u16(0), this.decoder(data.slice(3, data.u8(2))))
        continue
      }
      switch (type) {
        case RECORD.bof:
          this.modern = data.u16(0) >= 0x600
          if (data.u16(0) < 0x500) throw new UserError('Esta planilha é de uma versão muito antiga do Excel (anterior a 1995). Salve uma cópia em XLSX e escolha a cópia.')
          break
        case RECORD.password:
          throw new UserError(LOCKED)
        case RECORD.codePage:
          this.decoder = decoderFor(data.u16(0))
          break
        case RECORD.date1904:
          epoch1904 = data.u16(0) === 1
          break
        case RECORD.sheet:
          sheets.push({
            at: data.u32(0),
            state: data.u8(4) & 3,
            kind: data.u8(5),
            name: this.modern ? this.string8(data, 6) : this.decoder(data.slice(7, data.u8(6))),
          })
          break
        case RECORD.font:
          this.fonts.push({
            size: data.u16(0) / 20,
            italic: (data.u16(2) & 2) !== 0,
            strike: (data.u16(2) & 8) !== 0,
            color: data.u16(4),
            bold: data.u16(6) >= 600,
            underline: data.u8(10) !== 0,
            name: this.modern ? this.string8(data, 14) : this.decoder(data.slice(15, data.u8(14))),
          })
          break
        case RECORD.xf:
          this.cellFormats.push(this.modern ? readFormat(data) : readOldFormat(data))
          break
        case RECORD.extended:
          this.readExact(data)
          break
        case RECORD.palette:
          this.palette = Array.from({ length: Math.min(data.u16(0), Math.floor((data.length - 2) / 4)) }, (_, index) => hexOf(data.u32(2 + index * 4)))
          break
        case RECORD.strings:
          shared = [new Bytes(data.bytes.subarray(8))]
          break
        case RECORD.drawingGroup:
          group.push(data.bytes)
          break
        case RECORD.book:
          ownBooks.push(data.u16(2) === 0x0401)
          break
        case RECORD.externalSheets:
          if (this.modern) for (let index = 0; index < data.u16(0) && 2 + index * 6 + 6 <= data.length; index += 1) this.outside.push(ownBooks[data.u16(2 + index * 6)] ? data.i16(4 + index * 6) : -1)
          break
        case RECORD.theme:
          theme.push(data.bytes.subarray(16))
          break
        case RECORD.themeMore:
          if (theme.length > 0) theme.push(data.bytes.subarray(12))
          break
        case RECORD.continue:
          if (last === RECORD.strings) shared?.push(data)
          else if (last === RECORD.drawingGroup) group.push(data.bytes)
          break
        default:
          break
      }
    }
    if (shared) strings = readStrings(shared)
    if (sheets.length === 0) throw new UserError(DAMAGED_LEGACY)
    if (group.length > 0) {
      const drawings = recordIn(new Bytes(concat(group)), 0xf000)?.data
      this.images = readBlipStore(drawings, null, this.unpack)
      this.defaults = defaultProps(drawings)
    }
    this.hasCharts = this.modern && [...biffRecords(this.stream, 0)].some((record) => record.type === 0x1002)
    this.writeTheme(theme)
    this.writeStyles()
    this.parts['xl/sharedStrings.xml'] = xmlPart(`<sst ${SHEET_NS}>${strings.map((text) => `<si><t xml:space="preserve">${attribute(text)}</t></si>`).join('')}</sst>`)
    const relations = new Relations()
    // Folhas de macro não têm o que mostrar.
    const cells = sheets.map((sheet, position) => ({ ...sheet, position })).filter((sheet) => sheet.kind === 0 || (sheet.kind === 2 && this.hasCharts))
    const list = cells.map((sheet, index) => {
      this.parts[`xl/worksheets/sheet${index + 1}.xml`] = sheet.kind === 2 ? this.chartSheet(sheet.at, index + 1) : this.sheet(sheet.at, index + 1, sheet.position, strings)
      const state = sheet.state === 0 ? '' : ' state="hidden"'
      return `<sheet name="${attribute(sheet.name)}" sheetId="${index + 1}"${state} r:id="${relations.add('worksheet', `worksheets/sheet${index + 1}.xml`)}"/>`
    })
    this.writeCharts()
    this.parts['xl/workbook.xml'] = xmlPart(`<workbook ${SHEET_NS} ${OFFICE_NS}><workbookPr${epoch1904 ? ' date1904="1"' : ''}/><sheets>${list.join('')}</sheets></workbook>`)
    this.parts['xl/_rels/workbook.xml.rels'] = relations.part()
    return this.parts
  }

  /** Texto com o tamanho em um byte. */
  private string8(data: Bytes, at: number): string {
    return this.letters(data, at + 1, data.u8(at))
  }

  private string16(data: Bytes, at: number): string {
    return this.modern ? this.letters(data, at + 2, data.u16(at)) : this.decoder(data.slice(at + 2, data.u16(at)))
  }

  private letters(data: Bytes, at: number, count: number): string {
    if (at >= data.length) return ''
    const flags = data.u8(at)
    const start = at + 1 + ((flags & 8) !== 0 ? 2 : 0) + ((flags & 4) !== 0 ? 4 : 0)
    return (flags & 1) !== 0 ? data.utf16(start, count) : low(data.slice(start, count))
  }

  /* Aparência */

  private readExact(data: Bytes): void {
    const colors = new Map<number, string>()
    const count = data.u16(18)
    let at = 20
    for (let index = 0; index < count && at + 4 <= data.length; index += 1) {
      const kind = data.u16(at)
      const size = data.u16(at + 2)
      // Cor inteira: escrita em RGB (2) ou do tema (3), com o quanto clarear ou escurecer.
      if (size >= 20 && kind >= 4 && kind <= 13 && kind !== 6) {
        const type = data.u16(at + 4)
        const tint = data.i16(at + 6) / 32_767
        if (type === 2) colors.set(kind, `rgb="FF${hexOf(data.u32(at + 8))}"${tint === 0 ? '' : ` tint="${tint}"`}`)
        else if (type === 3) colors.set(kind, `theme="${data.u32(at + 8)}"${tint === 0 ? '' : ` tint="${tint}"`}`)
      }
      if (size < 4) break
      at += size
    }
    if (colors.size > 0) this.exact.set(data.u16(14), colors)
  }

  private color(tag: string, index: number, exact?: string): string {
    if (exact) return `<${tag} ${exact}/>`
    if (index >= 64) return ''
    const hex = index < 8 ? FIRST_COLORS[index] : this.palette[index - 8]
    return `<${tag} rgb="FF${hex ?? '000000'}"/>`
  }

  /** O tema vem inteiro, num pacote dentro do registro; sem ele, as cores do tema seriam pretas. */
  private writeTheme(pieces: readonly Uint8Array[]): void {
    if (pieces.length === 0) return
    // O tema padrão do Office 2007 não vai no arquivo: o registro só diz que é ele.
    if (pieces.every((piece) => piece.length === 0)) {
      this.parts['xl/theme/theme1.xml'] = xmlPart(`<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:clrScheme name="Office">${THEME_2007.map(([name, color]) => `<a:${name}><a:srgbClr val="${color}"/></a:${name}>`).join('')}</a:clrScheme></a:themeElements></a:theme>`)
      return
    }
    try {
      const found = Object.entries(this.unpack.unzip(concat(pieces))).find(([path]) => /theme\/theme\d*\.xml$/.test(path))
      if (found) this.parts['xl/theme/theme1.xml'] = found[1]
    } catch {
      // Pacote do tema estragado: valem as cores da paleta.
      for (const colors of this.exact.values()) for (const [kind, value] of colors) if (value.startsWith('theme=')) colors.delete(kind)
    }
  }

  private writeStyles(): void {
    const fonts: string[] = []
    const fills: string[] = []
    const borders: string[] = []
    const formats = this.cellFormats.map((item, index) => {
      const exact = this.exact.get(index)
      // A fonte de número 4 não existe: as seguintes contam uma a mais.
      const font = this.fonts[item.font >= 4 ? item.font - 1 : item.font] ?? this.fonts[0]
      fonts.push(
        font
          ? `<font>${font.bold ? '<b/>' : ''}${font.italic ? '<i/>' : ''}${font.strike ? '<strike/>' : ''}${font.underline ? '<u/>' : ''}<sz val="${font.size}"/>${this.color('color', font.color, exact?.get(13))}<name val="${attribute(font.name)}"/></font>`
          : '<font><sz val="11"/><name val="Calibri"/></font>',
      )
      const fore = this.color('fgColor', item.fore, exact?.get(4))
      const back = this.color('bgColor', item.back, exact?.get(5))
      fills.push(`<fill><patternFill patternType="${PATTERNS[item.pattern] ?? 'none'}">${fore}${back}</patternFill></fill>`)
      const side = (name: keyof CellFormat['lines'], kind: number) => {
        const { style, color } = item.lines[name]
        return style === 0 ? '' : `<${name} style="${LINES[style] ?? 'thin'}">${this.color('color', color, exact?.get(kind))}</${name}>`
      }
      borders.push(`<border>${side('left', 9)}${side('right', 10)}${side('top', 7)}${side('bottom', 8)}</border>`)
      return `<xf numFmtId="${item.format}" fontId="${index}" fillId="${index}" borderId="${index}"><alignment horizontal="${HORIZONTAL[item.horizontal] ?? 'general'}" vertical="${VERTICAL[item.vertical] ?? 'bottom'}"${item.wrap ? ' wrapText="1"' : ''}${item.indent > 0 ? ` indent="${item.indent}"` : ''}/></xf>`
    })
    const numbers = [...this.formats].map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${attribute(code)}"/>`)
    this.parts['xl/styles.xml'] = xmlPart(
      `<styleSheet ${SHEET_NS}><numFmts>${numbers.join('')}</numFmts><fonts>${fonts.join('')}</fonts><fills>${fills.join('')}</fills><borders>${borders.join('')}</borders><cellXfs>${formats.join('')}</cellXfs></styleSheet>`,
    )
  }

  /* Uma planilha */

  private sheet(from: number, number: number, position: number, strings: readonly string[]): Uint8Array {
    const rows = new Map<number, { attributes: string; cells: Array<[number, string]> }>()
    const columns: string[] = []
    const widths = new Map<number, number>()
    const heights = new Map<number, number>()
    const merges: string[] = []
    const drawing: Uint8Array[] = []
    const objects: SheetObject[] = []
    const values = new Map<number, { value: number | string; format: number }>()
    if (this.hasCharts) this.values.set(position, values)
    let landscape = false
    let chars: number | undefined
    let standard: number | undefined
    let rowHeight: number | undefined
    let depth = 0
    let last = 0
    let pending: { row: number; column: number; format: number } | null = null

    const add = (row: number, column: number, format: number, type: string, value: string) => {
      let line = rows.get(row)
      if (!line) {
        line = { attributes: '', cells: [] }
        rows.set(row, line)
      }
      if (this.hasCharts && value !== '') values.set(row * MAX_COLUMNS + column, { value: type === '' || type === 'b' ? Number(value) : type === 's' ? (strings[Number(value)] ?? '') : type === 'str' ? unescaped(value) : value, format: this.cellFormats[format]?.format ?? 0 })
      line.cells.push([column, `<c r="${cellName(row, column)}" s="${format}"${type && ` t="${type}"`}>${value && `<v>${value}</v>`}</c>`])
    }
    const fail = (code: number) => ERRORS[code] ?? '#N/A'

    for (const { type, data } of biffRecords(this.stream, from)) {
      const previous = last
      if (type !== RECORD.continue) last = type
      // Gráficos vêm dentro da planilha, com começo e fim próprios, logo depois da forma deles.
      if (type === RECORD.bof) depth += 1
      else if (depth === 2 && this.hasCharts) (objects.at(-1) ?? { chart: undefined }).chart?.push({ type, data })
      if (type === RECORD.eof) {
        depth -= 1
        if (depth <= 0) break
      }
      if (depth !== 1) continue
      switch (type) {
        case RECORD.row: {
          const row = data.u16(0)
          const height = (data.u16(6) & 0x7fff) / 20
          const flags = data.u16(12)
          const hidden = (flags & 0x20) !== 0
          const own = (data.u16(6) & 0x8000) === 0 && height > 0
          if (own) heights.set(row, height)
          const line = rows.get(row)
          const attributes = `${own ? ` ht="${height}"` : ''}${hidden ? ' hidden="1"' : ''}`
          if (line) line.attributes = attributes
          else rows.set(row, { attributes, cells: [] })
          break
        }
        case RECORD.column: {
          const width = data.u16(4) / 256
          const [first, end] = [data.u16(0), Math.min(255, data.u16(2))]
          const hidden = (data.u16(8) & 1) !== 0
          columns.push(`<col min="${first + 1}" max="${end + 1}" width="${width}"${hidden ? ' hidden="1"' : ''}/>`)
          for (let column = first; column <= end; column += 1) widths.set(column, hidden ? 0 : width)
          break
        }
        case RECORD.columnChars:
          chars = data.u16(0)
          break
        case RECORD.columnStandard:
          standard = data.u16(0) / 256
          break
        case RECORD.rowDefault:
          if (data.length >= 4) rowHeight = data.u16(2) / 20
          break
        case RECORD.setup:
          // Sem impressora configurada, a posição gravada não vale.
          if ((data.u16(10) & 4) === 0) landscape = (data.u16(10) & 2) === 0
          break
        case RECORD.shared:
          add(data.u16(0), data.u16(2), data.u16(4), 's', String(data.u32(6)))
          break
        case RECORD.label:
        case RECORD.richText:
          add(data.u16(0), data.u16(2), data.u16(4), 'str', attribute(this.string16(data, 6)))
          break
        case RECORD.number:
          add(data.u16(0), data.u16(2), data.u16(4), '', String(data.f64(6)))
          break
        case RECORD.rk:
          add(data.u16(0), data.u16(2), data.u16(4), '', String(packed(data, 6)))
          break
        case RECORD.numbers:
          for (let at = 4, column = data.u16(2); at + 6 <= data.length - 2; at += 6, column += 1) add(data.u16(0), column, data.u16(at), '', String(packed(data, at + 2)))
          break
        case RECORD.blank:
          add(data.u16(0), data.u16(2), data.u16(4), '', '')
          break
        case RECORD.blanks:
          for (let at = 4, column = data.u16(2); at + 2 <= data.length - 2; at += 2, column += 1) add(data.u16(0), column, data.u16(at), '', '')
          break
        case RECORD.boolean:
          if (data.u8(7) !== 0) add(data.u16(0), data.u16(2), data.u16(4), 'e', fail(data.u8(6)))
          else add(data.u16(0), data.u16(2), data.u16(4), 'b', String(data.u8(6)))
          break
        case RECORD.formula: {
          const place = { row: data.u16(0), column: data.u16(2), format: data.u16(4) }
          pending = null
          if (data.u16(12) !== 0xffff) add(place.row, place.column, place.format, '', String(data.f64(6)))
          else if (data.u8(6) === 1) add(place.row, place.column, place.format, 'b', String(data.u8(8)))
          else if (data.u8(6) === 2) add(place.row, place.column, place.format, 'e', fail(data.u8(8)))
          else if (data.u8(6) === 0) pending = place // o texto vem no registro seguinte
          else add(place.row, place.column, place.format, '', '')
          break
        }
        case RECORD.text:
          if (pending) add(pending.row, pending.column, pending.format, 'str', attribute(this.string16(data, 0)))
          pending = null
          break
        case RECORD.merges:
          for (let index = 0; index < data.u16(0) && 2 + index * 8 + 8 <= data.length; index += 1) {
            const at = 2 + index * 8
            merges.push(`<mergeCell ref="${cellName(data.u16(at), data.u16(at + 4))}:${cellName(data.u16(at + 2), data.u16(at + 6))}"/>`)
          }
          break
        case RECORD.drawing:
          drawing.push(data.bytes)
          break
        case RECORD.object:
          if (this.modern) objects.push({ kind: data.u16(4), prints: (data.u16(8) & 0x10) !== 0, ...(data.u16(4) === 5 && { chart: [] }) })
          break
        case RECORD.textObject: {
          const object = objects.at(-1)
          if (object) object.text = [data]
          break
        }
        case RECORD.continue:
          if (previous === RECORD.drawing) drawing.push(data.bytes)
          else if (previous === RECORD.textObject) objects.at(-1)?.text?.push(data)
          break
        default:
          break
      }
    }

    // A largura padrão é dada em letras: o Excel a leva a um múltiplo de 8 pixels.
    const width = standard ?? ((Math.ceil(((chars ?? 8) * 7 + 5) / 8) * 8) / 7)
    const defaults = `<sheetFormatPr defaultColWidth="${width}" defaultRowHeight="${rowHeight ?? 15}"/>`
    const figures = drawing.length > 0 ? this.drawing(concat(drawing), number, objects, { widths, heights, width, height: rowHeight ?? 15 }) : false
    const body = [...rows].toSorted(([a], [b]) => a - b).map(([row, { attributes, cells }]) => `<row r="${row + 1}"${attributes}>${cells.toSorted(([a], [b]) => a - b).map(([, cell]) => cell).join('')}</row>`)
    return xmlPart(
      `<worksheet ${SHEET_NS} ${OFFICE_NS}>${defaults}<cols>${columns.join('')}</cols><sheetData>${body.join('')}</sheetData><mergeCells>${merges.join('')}</mergeCells><pageSetup orientation="${landscape ? 'landscape' : 'portrait'}"/>${figures ? '<drawing r:id="rId1"/>' : ''}</worksheet>`,
    )
  }

  /* Figuras e gráficos */

  /** O arquivo da figura no pacote, gravado na primeira vez em que ela aparece. */
  private image(index: number): string | null {
    let path = this.media.get(index)
    if (path === undefined) {
      const image = this.images[index - 1]?.() ?? null
      path = image ? `media/image${index}.${image.extension}` : null
      if (image && path) this.parts[`xl/${path}`] = image.bytes
      this.media.set(index, path)
    }
    return path
  }

  /** Os gráficos, depois de todas as planilhas: um gráfico pode tirar os números de qualquer uma delas. */
  private writeCharts(): void {
    for (const { path, records } of this.charts) {
      const chart = legacyChart(records, {
        cells: (formula) => this.cited(formula),
        color: (index) => (index < 8 ? FIRST_COLORS[index] : this.palette[index - 8]),
        font: (index) => this.fontAt(index),
        format: (index) => this.formats.get(index) ?? BUILTIN_FORMATS[index] ?? 'General',
        text: (data, at) => this.string8(data, at),
      })
      if (chart) this.parts[path] = chart
    }
  }

  /** As células de uma fórmula feita só de áreas ("Plan1!$B$2:$B$7"). */
  private cited(formula: Bytes): CellList {
    const list: CellList = { values: [], format: 'General' }
    let at = 0
    while (at < formula.length && list.values.length < MAX_CHART_POINTS) {
      const token = formula.u8(at)
      const kind = token & 0x1f
      if (token < 0x20) {
        // União e parênteses entre as áreas não mudam a ordem delas.
        at += 1
        continue
      }
      if (kind === 0x09 || kind === 0x06) {
        at += kind === 0x09 ? 3 : 7
        continue
      }
      const area = kind === 0x1b
      if ((!area && kind !== 0x1a) || at + (area ? 11 : 7) > formula.length) break
      const cells = this.values.get(this.outside[formula.u16(at + 1)] ?? -1)
      const [row, lastRow] = [formula.u16(at + 3), formula.u16(at + (area ? 5 : 3))]
      const [column, lastColumn] = [formula.u16(at + (area ? 7 : 5)) & 0xff, formula.u16(at + (area ? 9 : 5)) & 0xff]
      for (let r = row; r <= lastRow && list.values.length < MAX_CHART_POINTS; r += 1)
        for (let c = column; c <= lastColumn; c += 1) {
          const cell = cells?.get(r * MAX_COLUMNS + c)
          list.values.push(cell?.value)
          if (cell && list.format === 'General') list.format = this.formats.get(cell.format) ?? BUILTIN_FORMATS[cell.format] ?? 'General'
        }
      at += area ? 11 : 7
    }
    return list
  }

  /** A fonte de número 4 não existe: as seguintes contam uma a mais. */
  private fontAt(index: number): Font | undefined {
    return this.fonts[index >= 4 ? index - 1 : index]
  }

  private shapeXml(shape: DrawShape, objects: ReadonlyMap<DrawShape, SheetObject>, relations: Relations, sheet: number, depth: number): string {
    const object = objects.get(shape)
    const props = inheritProps(shape.props, this.defaults)
    if (object && (CONTROLS.has(object.kind) || !object.prints)) return ''
    if (boolProp(props, PROP.shapeBits, 1) === true) return ''
    const turn = `rot="${Math.round(fixed(props.get(PROP.rotation)) * 60_000)}" flipH="${shape.flipH ? 1 : 0}" flipV="${shape.flipV !== (shape.preset === 8) ? 1 : 0}"`
    const { child } = shape
    const place = child ? `<a:off x="${child.left}" y="${child.top}"/><a:ext cx="${child.right - child.left}" cy="${child.bottom - child.top}"/>` : ''
    if (shape.group) {
      if (depth > 40) return ''
      const { space, shapes } = shape.group
      const inner = `<a:chOff x="${space.left}" y="${space.top}"/><a:chExt cx="${space.right - space.left}" cy="${space.bottom - space.top}"/>`
      return `<xdr:grpSp><xdr:grpSpPr><a:xfrm ${turn}>${place}${inner}</a:xfrm></xdr:grpSpPr>${shapes.map((item) => this.shapeXml(item, objects, relations, sheet, depth + 1)).join('')}</xdr:grpSp>`
    }
    const index = shape.props.get(PROP.picture)
    const xfrm = `<a:xfrm ${turn}>${place}</a:xfrm>`
    if (index !== undefined && index !== 0) {
      const path = this.image(index)
      const line = boolProp(shape.props, PROP.lineBits, 3) === true ? lineXml(props, this.shapeColors()) : ''
      return path ? `<xdr:pic><xdr:blipFill><a:blip r:embed="${relations.add('image', `../${path}`)}"/>${cropRect(shape.props)}</xdr:blipFill><xdr:spPr>${xfrm}${line}</xdr:spPr></xdr:pic>` : ''
    }
    if (object?.kind === 5 || shape.preset === 201) {
      const file = `charts/chart${sheet}-${this.charts.length + 1}.xml`
      this.charts.push({ path: `xl/${file}`, records: object?.chart ?? [] })
      return `<xdr:graphicFrame><xdr:xfrm>${place}</xdr:xfrm><a:graphic><a:graphicData><c:chart r:id="${relations.add('chart', `../${file}`)}"/></a:graphicData></a:graphic></xdr:graphicFrame>`
    }
    const colors = this.shapeColors()
    const geometry = customGeometry(shape) ?? `<a:prstGeom prst="${presetName(shape)}">${roundness(shape, props)}</a:prstGeom>`
    const fill = STRAIGHT.has(shape.preset) ? NO_FILL : fillXml(shape, props, colors)
    return `<xdr:sp><xdr:spPr>${xfrm}${geometry}${fill}${lineXml(props, colors)}</xdr:spPr>${object?.text ? this.shapeText(object.text, props) : ''}</xdr:sp>`
  }

  /** As cores pelo número que as formas usam: as oito primeiras fixas e, depois, a paleta. */
  private shapeColors(): string[] {
    return [...FIRST_COLORS, ...this.palette]
  }

  private shapeText([head, ...rest]: readonly Bytes[], props: ReadonlyMap<number, number>): string {
    const count = head && head.length >= 14 ? head.u16(10) : 0
    if (!head || count === 0 || rest.length === 0) return ''
    const reader = new Continued([...rest])
    const text = reader.letters(count, (reader.byte() & 1) !== 0)
    const runs: Array<{ at: number; font: Font | undefined }> = []
    for (let index = 0; index < head.u16(12) / 8 && !reader.done; index += 1) {
      runs.push({ at: reader.u16(), font: this.fontAt(reader.u16()) })
      reader.skip(4)
    }
    const letters = (font: Font | undefined) => {
      const color = font && (font.color < 8 ? FIRST_COLORS[font.color] : this.palette[font.color - 8])
      return font ? `<a:rPr sz="${Math.round(font.size * 100)}" b="${font.bold ? 1 : 0}" i="${font.italic ? 1 : 0}" u="${font.underline ? 'sng' : 'none'}"><a:solidFill><a:srgbClr val="${color ?? '000000'}"/></a:solidFill><a:latin typeface="${attribute(font.name)}"/></a:rPr>` : '<a:rPr/>'
    }
    const flags = head.u16(0)
    const align = ['l', 'l', 'ctr', 'r', 'just'][(flags >> 1) & 7] ?? 'l'
    let start = 0
    const paragraphs = text.split(/\r\n|\r|\n/).map((line) => {
      const end = start + line.length
      const cuts = [start, ...runs.map((run) => run.at).filter((at) => at > start && at < end), end]
      const from = start
      const pieces = cuts.slice(1).map((to, index) => {
        const begin = cuts[index] ?? from
        return `<a:r>${letters(runs.findLast((run) => run.at <= begin)?.font)}<a:t>${attribute(text.slice(begin, to))}</a:t></a:r>`
      })
      start = end + 1
      return `<a:p><a:pPr algn="${align}"/>${pieces.join('')}</a:p>`
    })
    const anchor = ['t', 't', 'ctr', 'b'][(flags >> 4) & 7] ?? 't'
    return `<xdr:txBody>${bodyXml(props).replace(/anchor="\w+"/, `anchor="${anchor}"`)}${paragraphs.join('')}</xdr:txBody>`
  }

  /** Folha que é só um gráfico: ocupa uma página deitada. */
  private chartSheet(from: number, number: number): Uint8Array {
    const records: BiffRecord[] = []
    let depth = 0
    for (const record of biffRecords(this.stream, from)) {
      if (record.type === RECORD.bof) depth += 1
      if (record.type === RECORD.eof) depth -= 1
      if (depth <= 0) break
      records.push(record)
    }
    const file = `charts/chart${number}-${this.charts.length + 1}.xml`
    this.charts.push({ path: `xl/${file}`, records })
    const relations = new Relations()
    const frame = `<xdr:graphicFrame><a:graphic><a:graphicData><c:chart r:id="${relations.add('chart', `../${file}`)}"/></a:graphicData></a:graphic></xdr:graphicFrame>`
    this.writeDrawing(number, `<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="9296400" cy="6067425"/>${frame}</xdr:absoluteAnchor>`, relations)
    return xmlPart(`<chartsheet ${SHEET_NS} ${OFFICE_NS}><pageSetup orientation="landscape"/><drawing r:id="rId1"/></chartsheet>`)
  }

  private writeDrawing(number: number, anchors: string, relations: Relations): void {
    this.parts[`xl/drawings/drawing${number}.xml`] = xmlPart(`<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" ${OFFICE_NS}>${anchors}</xdr:wsDr>`)
    this.parts[`xl/drawings/_rels/drawing${number}.xml.rels`] = relations.part()
    const own = new Relations()
    own.add('drawing', `../drawings/drawing${number}.xml`)
    this.parts[`xl/worksheets/_rels/sheet${number}.xml.rels`] = own.part()
  }

  private drawing(bytes: Uint8Array, number: number, objects: readonly SheetObject[], sizes: { widths: Map<number, number>; heights: Map<number, number>; width: number; height: number }): boolean {
    const container = recordIn(new Bytes(bytes), 0xf002)
    if (!container) return false
    const relations = new Relations()
    const columnSize = (column: number) => Math.trunc((sizes.widths.get(column) ?? sizes.width) * 7) * EMU_PER_PIXEL
    const rowSize = (row: number) => (sizes.heights.get(row) ?? sizes.height) * 12_700
    const place = (tag: string, data: Bytes, at: number) => {
      const [column, dx, row, dy] = [data.u16(at), data.u16(at + 2), data.u16(at + 4), data.u16(at + 6)]
      return `<xdr:${tag}><xdr:col>${column}</xdr:col><xdr:colOff>${Math.round((columnSize(column) * Math.min(1024, dx)) / 1024)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round((rowSize(row) * Math.min(256, dy)) / 256)}</xdr:rowOff></xdr:${tag}>`
    }
    const { shapes } = readDrawing(container.data)
    // Cada forma com dados do programa tem um objeto, na mesma ordem: o grupo primeiro e, depois, o que está nele.
    const flat = (list: readonly DrawShape[]): DrawShape[] => list.flatMap((shape) => [shape, ...(shape.group ? flat(shape.group.shapes) : [])])
    const owners = new Map(flat(shapes).filter((shape) => shape.client).flatMap((shape, index) => (objects[index] ? [[shape, objects[index]] as const] : [])))
    const anchors = shapes.flatMap((shape) => {
      if (!shape.anchor || shape.anchor.length < 18) return []
      const content = this.shapeXml(shape, owners, relations, number, 0)
      return content ? [`<xdr:twoCellAnchor>${place('from', shape.anchor, 2)}${place('to', shape.anchor, 10)}${content}</xdr:twoCellAnchor>`] : []
    })
    if (anchors.length === 0) return false
    this.writeDrawing(number, anchors.join(''), relations)
    return true
  }
}

/** O contrário de `attribute`, para o gráfico, que o escapa de novo. */
const unescaped = (text: string) => text.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')

function cellName(row: number, column: number): string {
  let letters = ''
  for (let rest = column + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters
  return `${letters}${row + 1}`
}

/** Número em 4 bytes: os 30 bits altos de um real, ou um inteiro; o último bit divide por 100. */
function packed(data: Bytes, at: number): number {
  const raw = data.u32(at)
  let value: number
  if ((raw & 2) !== 0) value = (raw | 0) >> 2
  else {
    const view = new DataView(new ArrayBuffer(8))
    view.setUint32(4, raw & 0xfffffffc, true)
    value = view.getFloat64(0, true)
  }
  return (raw & 1) !== 0 ? value / 100 : value
}

function readFormat(data: Bytes): CellFormat {
  const [lines, more] = [data.u32(10), data.u32(14)]
  return {
    font: data.u16(0),
    format: data.u16(2),
    horizontal: data.u8(6) & 7,
    wrap: (data.u8(6) & 8) !== 0,
    vertical: (data.u8(6) >> 4) & 7,
    indent: data.u8(8) & 0xf,
    lines: {
      left: { style: lines & 0xf, color: (lines >> 16) & 0x7f },
      right: { style: (lines >> 4) & 0xf, color: (lines >> 23) & 0x7f },
      top: { style: (lines >> 8) & 0xf, color: more & 0x7f },
      bottom: { style: (lines >> 12) & 0xf, color: (more >> 7) & 0x7f },
    },
    pattern: more >>> 26,
    fore: data.u16(18) & 0x7f,
    back: (data.u16(18) >> 7) & 0x7f,
  }
}

/** O mesmo no Excel 95, em 16 bytes. */
function readOldFormat(data: Bytes): CellFormat {
  const [fill, lines] = [data.u32(8), data.u32(12)]
  return {
    font: data.u16(0),
    format: data.u16(2),
    horizontal: data.u8(6) & 7,
    wrap: (data.u8(6) & 8) !== 0,
    vertical: (data.u8(6) >> 4) & 7,
    indent: 0,
    lines: {
      left: { style: (lines >> 3) & 7, color: (lines >> 16) & 0x7f },
      right: { style: (lines >> 6) & 7, color: (lines >> 23) & 0x7f },
      top: { style: lines & 7, color: (lines >> 9) & 0x7f },
      bottom: { style: (fill >> 22) & 7, color: fill >>> 25 },
    },
    pattern: (fill >> 16) & 0x3f,
    fore: fill & 0x7f,
    back: (fill >> 7) & 0x7f,
  }
}

function readStrings(parts: Bytes[]): string[] {
  const reader = new Continued(parts)
  const strings: string[] = []
  while (!reader.done) strings.push(reader.text())
  return strings
}

function concat(pieces: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let at = 0
  for (const piece of pieces) {
    joined.set(piece, at)
    at += piece.length
  }
  return joined
}

function decoderFor(codePage: number): (bytes: Uint8Array) => string {
  try {
    const decoder = new TextDecoder(codePage === 1200 ? 'utf-16le' : codePage === 10_000 ? 'macintosh' : `windows-${codePage}`)
    return (bytes) => decoder.decode(bytes)
  } catch {
    return latin
  }
}

export function readXls(file: CompoundFile, unpack: Unpackers): Parts {
  const stream = file.stream('Workbook') ?? file.stream('Book')
  if (!stream) throw new UserError(DAMAGED_LEGACY)
  return new XlsReader(stream, unpack).read()
}
