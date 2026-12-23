/** A aparência das células de vários arquivos reunida em uma folha de estilos só, cada combinação uma vez. */
import { attribute, element, elements, parseMarkup, type Markup } from './markup'
import { encodeXml } from './text'
import type { Workbook } from './workbook'

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

/** Cores que o arquivo cita pelo número, sem paleta própria. */
const SYSTEM_COLORS = 64

const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16) / 255

/** A cor do tema clareada ou escurecida como o Excel faz: na luz, sem mudar o tom. */
export function tintedColor(hex: string, tint: number): string {
  if (tint === 0) return hex.toUpperCase()
  const [red, green, blue] = [channel(hex, 0), channel(hex, 2), channel(hex, 4)]
  const [high, low] = [Math.max(red, green, blue), Math.min(red, green, blue)]
  const light = (high + low) / 2
  const range = high - low
  const saturation = range === 0 ? 0 : range / (1 - Math.abs(2 * light - 1))
  const hue = range === 0 ? 0 : high === red ? ((green - blue) / range + 6) % 6 : high === green ? (blue - red) / range + 2 : (red - green) / range + 4
  const next = tint < 0 ? light * (1 + tint) : light * (1 - tint) + tint
  const chroma = (1 - Math.abs(2 * next - 1)) * saturation
  const second = chroma * (1 - Math.abs((hue % 2) - 1))
  const [r, g, b] = hue < 1 ? [chroma, second, 0] : hue < 2 ? [second, chroma, 0] : hue < 3 ? [0, chroma, second] : hue < 4 ? [0, second, chroma] : hue < 5 ? [second, 0, chroma] : [chroma, 0, second]
  return [r, g, b]
    .map((value) => Math.round(Math.min(1, Math.max(0, value + next - chroma / 2)) * 255).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
}

/** As cores e as fontes do tema de um arquivo. */
interface ThemeInfo {
  colors: string[]
  fonts: string
  /** O tema inteiro serve para outro arquivo: os de 97 a 2003 só têm as cores. */
  complete: boolean
}

function readTheme(workbook: Workbook): ThemeInfo {
  const path = workbook.related('theme')
  const source = path === null ? null : workbook.text(path)
  if (!source) return { colors: [], fonts: '', complete: false }
  const parts = element(parseMarkup(source).root, 'themeElements')
  const colors = elements(element(parts, 'clrScheme')).map((node) => {
    const [value] = elements(node)
    return (attribute(value, 'lastClr') ?? attribute(value, 'val') ?? '000000').toUpperCase()
  })
  const fonts = ['majorFont', 'minorFont'].map((name) => attribute(element(element(element(parts, 'fontScheme'), name), 'latin'), 'typeface') ?? '').join('|')
  // O Excel conta claro e escuro trocados em relação ao arquivo.
  const [dark1 = '000000', light1 = 'FFFFFF', dark2 = '000000', light2 = 'FFFFFF', ...rest] = colors
  return { colors: [light1, dark1, light2, dark2, ...rest], fonts, complete: element(parts, 'fmtScheme') !== undefined && element(parts, 'fontScheme') !== undefined }
}

const isColor = (local: string) => local === 'color' || local === 'fgColor' || local === 'bgColor'

/** O que um arquivo tem de aparência, pronto para entrar no conjunto. */
class SourceStyles {
  private readonly theme: ThemeInfo
  private readonly palette: string[]
  /** As cores do tema continuam citadas pelo número: o tema da planilha unida é igual. */
  private readonly sameColors: boolean
  private readonly sameFonts: boolean
  readonly formats: Map<number, string>
  readonly fonts: string[]
  readonly fills: string[]
  readonly borders: string[]
  readonly cells: Markup[]
  readonly rules: string[]

  constructor(workbook: Workbook, base: ThemeInfo | null) {
    this.theme = readTheme(workbook)
    this.sameColors = base !== null && base.colors.join() === this.theme.colors.join()
    this.sameFonts = base !== null && base.fonts === this.theme.fonts
    const path = workbook.related('styles')
    const root = path === null ? undefined : parseMarkup(workbook.text(path) ?? '').root
    this.palette = elements(element(element(root, 'colors'), 'indexedColors'), 'rgbColor').map((node) => (attribute(node, 'rgb') ?? '').slice(-6).toUpperCase())
    this.formats = new Map(elements(element(root, 'numFmts'), 'numFmt').map((node) => [Number(attribute(node, 'numFmtId')), attribute(node, 'formatCode') ?? 'General']))
    const all = (list: string, name: string) => elements(element(root, list), name).map((node) => this.plain(node))
    this.fonts = all('fonts', 'font')
    this.fills = all('fills', 'fill')
    this.borders = all('borders', 'border')
    this.cells = elements(element(root, 'cellXfs'), 'xf')
    this.rules = all('dxfs', 'dxf')
  }

  /** O elemento sem prefixo e com as cores resolvidas, para dois iguais serem iguais também no texto. */
  plain(node: Markup): string {
    const prefix = node.name.slice(0, node.name.length - node.local.length)
    if (node.local === 'scheme' && !this.sameFonts) return ''
    const attrs = isColor(node.local) ? this.color(node) : node.attrs.filter(([name]) => !name.includes(':')).map(([name, raw]) => ` ${name}="${raw}"`).join('')
    const inner = node.children
      .map((item) => (typeof item === 'string' ? (item.startsWith('<') || item.trim() === '' ? (node.local === 't' ? item : '') : item) : item.name === `${prefix}${item.local}` && item.local !== 'extLst' ? this.plain(item) : ''))
      .join('')
    const space = node.local === 't' && node.attrs.some(([name]) => name === 'xml:space') ? ' xml:space="preserve"' : ''
    return inner === '' ? `<${node.local}${attrs}${space}/>` : `<${node.local}${attrs}${space}>${inner}</${node.local}>`
  }

  private color(node: Markup): string {
    const theme = attribute(node, 'theme')
    const indexed = attribute(node, 'indexed')
    const known = theme !== undefined && !this.sameColors ? this.theme.colors[Number(theme)] : indexed !== undefined && Number(indexed) < SYSTEM_COLORS ? this.palette[Number(indexed)] : undefined
    if (known) return ` rgb="FF${tintedColor(known, Number(attribute(node, 'tint') ?? 0))}"`
    return node.attrs.filter(([name]) => !name.includes(':')).map(([name, raw]) => ` ${name}="${raw}"`).join('')
  }
}

/** Uma lista sem repetidos, que diz o lugar de cada item. */
class Unique {
  readonly items: string[]
  private readonly places: Map<string, number>

  constructor(first: readonly string[] = []) {
    this.items = [...first]
    this.places = new Map(first.map((item, index) => [item, index]))
  }

  add(item: string): number {
    const known = this.places.get(item)
    if (known !== undefined) return known
    this.items.push(item)
    this.places.set(item, this.items.length - 1)
    return this.items.length - 1
  }
}

const FIRST_CUSTOM_FORMAT = 164
const DEFAULT_FONT = '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'
const NO_BORDER = '<border><left/><right/><top/><bottom/><diagonal/></border>'

export class MergedStyles {
  private readonly sources: SourceStyles[]
  private readonly formats = new Unique()
  private readonly fonts: Unique
  private readonly fills = new Unique(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'])
  private readonly borders: Unique
  private readonly cells = new Unique()
  private readonly rules = new Unique()
  private readonly known: Array<Map<number, number>>
  /** O tema do primeiro arquivo, que vai junto; `null` quando ele não tem um inteiro. */
  readonly theme: Uint8Array | null

  constructor(workbooks: readonly Workbook[]) {
    const [first] = workbooks
    const theme = first ? readTheme(first) : null
    const base = theme?.complete ? theme : null
    const path = base && first ? first.related('theme') : null
    this.theme = path !== null && first ? (first.parts[path] ?? null) : null
    this.sources = workbooks.map((workbook) => new SourceStyles(workbook, base))
    this.known = workbooks.map(() => new Map())
    // A primeira fonte dá a largura das colunas e a altura das linhas.
    this.fonts = new Unique([this.sources[0]?.fonts[0] ?? DEFAULT_FONT])
    this.borders = new Unique([this.sources[0]?.borders[0] ?? NO_BORDER])
    this.of(0, 0)
  }

  private formatId(source: SourceStyles, id: number): number {
    const own = source.formats.get(id)
    return own === undefined ? id : FIRST_CUSTOM_FORMAT + this.formats.add(own)
  }

  /** O estilo de uma célula do arquivo `index` na planilha unida. */
  of(index: number, style: number): number {
    const known = this.known[index]?.get(style)
    if (known !== undefined) return known
    const source = this.sources[index]
    const node = source?.cells[style]
    const number = (name: string) => Number(attribute(node, name) ?? 0)
    const font = source?.fonts[number('fontId')]
    const fill = source?.fills[number('fillId')]
    const border = source?.borders[number('borderId')]
    const ids = {
      numFmtId: source ? this.formatId(source, number('numFmtId')) : 0,
      fontId: font === undefined ? 0 : this.fonts.add(font),
      fillId: fill === undefined ? 0 : this.fills.add(fill),
      borderId: border === undefined ? 0 : this.borders.add(border),
    }
    const alignment = node && source ? elements(node).flatMap((item) => (item.local === 'alignment' || item.local === 'protection' ? [source.plain(item)] : [])).join('') : ''
    const flags = `${ids.numFmtId ? ' applyNumberFormat="1"' : ''}${ids.fontId ? ' applyFont="1"' : ''}${ids.fillId ? ' applyFill="1"' : ''}${ids.borderId ? ' applyBorder="1"' : ''}${alignment.includes('<alignment') ? ' applyAlignment="1"' : ''}${alignment.includes('<protection') ? ' applyProtection="1"' : ''}`
    const quote = attribute(node, 'quotePrefix') === '1' ? ' quotePrefix="1"' : ''
    const attrs = `numFmtId="${ids.numFmtId}" fontId="${ids.fontId}" fillId="${ids.fillId}" borderId="${ids.borderId}" xfId="0"${quote}${flags}`
    const at = this.cells.add(alignment === '' ? `<xf ${attrs}/>` : `<xf ${attrs}>${alignment}</xf>`)
    this.known[index]?.set(style, at)
    return at
  }

  /** A aparência de uma regra de formatação condicional. */
  rule(index: number, id: number): number | null {
    const rule = this.sources[index]?.rules[id]
    if (rule === undefined) return null
    // O número do formato dentro da regra é só dela.
    return this.rules.add(rule)
  }

  /** Um texto com partes coloridas ou em negrito, com as cores deste arquivo resolvidas. */
  richText(index: number, inner: string): string {
    const source = this.sources[index]
    return source ? elements(parseMarkup(`<si>${inner}</si>`).root).map((node) => source.plain({ ...node, children: node.children })).join('') : inner
  }

  xml(): string {
    const list = (name: string, items: readonly string[]) => (items.length === 0 ? '' : `<${name} count="${items.length}">${items.join('')}</${name}>`)
    const formats = this.formats.items.map((code, index) => `<numFmt numFmtId="${FIRST_CUSTOM_FORMAT + index}" formatCode="${encodeXml(code)}"/>`)
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="${MAIN}">${list('numFmts', formats)}${list('fonts', this.fonts.items)}${list('fills', this.fills.items)}${list('borders', this.borders.items)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', this.cells.items)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${list('dxfs', this.rules.items)}</styleSheet>`
  }
}
