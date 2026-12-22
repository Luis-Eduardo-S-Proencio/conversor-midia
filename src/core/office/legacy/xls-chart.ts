/** Gráfico do Excel 97 a 2003 (registros próprios, dentro da planilha) no XML do gráfico atual. */
import { parseXml } from '../xml'
import { attribute, Bytes, hexOf, xmlPart } from './bytes'
import { PROP, recordsOf } from './drawing'

export interface BiffRecord {
  type: number
  data: Bytes
}

/** Uma lista de células, com o formato de número delas. */
export interface CellList {
  values: Array<number | string | undefined>
  format: string
}

export interface ChartSource {
  /** Valores das células citadas por uma fórmula do gráfico. */
  cells: (formula: Bytes) => CellList
  color: (index: number) => string | undefined
  font: (index: number) => { name: string; size: number; bold: boolean; italic: boolean; color: number } | undefined
  format: (index: number) => string
  text: (data: Bytes, at: number) => string
}

const RECORD = {
  chart: 0x1002, series: 0x1003, dataFormat: 0x1006, line: 0x1007, marker: 0x1009, area: 0x100a, pie: 0x100b, label: 0x100c, seriesText: 0x100d, chartFormat: 0x1014, legend: 0x1015, bar: 0x1017, lines: 0x1018,
  pies: 0x1019, areas: 0x101a, scatter: 0x101b, axis: 0x101d, tick: 0x101e, valueRange: 0x101f, categoryRange: 0x1020, axisLine: 0x1021, text: 0x1025, font: 0x1026, object: 0x1027, frame: 0x1032, begin: 0x1033, end: 0x1034,
  shapeStream: 0x8a4, textStream: 0x8a5, radar: 0x103e, radarArea: 0x1040, axisParent: 0x1041, seriesGroup: 0x1045, format: 0x104e, source: 0x1051, smooth: 0x105d, cacheKind: 0x1065, fill: 0x1066,
} as const

interface ChartNode {
  type: number
  data: Bytes
  children: ChartNode[]
}

/** Os registros entre um "começo" e o "fim" pertencem ao que veio antes do começo. */
function treeOf(records: Iterable<BiffRecord>): ChartNode[] {
  const root: ChartNode[] = []
  const stack = [root]
  for (const { type, data } of records) {
    const list = stack.at(-1) ?? root
    if (type === RECORD.begin) stack.push(list.at(-1)?.children ?? [])
    else if (type === RECORD.end) {
      if (stack.length > 1) stack.pop()
    } else list.push({ type, data, children: [] })
  }
  return root
}

const first = (nodes: readonly ChartNode[] | undefined, type: number) => nodes?.find((node) => node.type === type)
const all = (nodes: readonly ChartNode[] | undefined, type: number) => nodes?.filter((node) => node.type === type) ?? []
const solid = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`

const DASHES = ['solid', 'dash', 'dot', 'dashDot', 'lgDashDotDot']
const SYMBOLS = ['none', 'square', 'diamond', 'triangle', 'x', 'star', 'dot', 'dash', 'circle', 'plus']

class ChartWriter {
  private readonly source: ChartSource
  private readonly nodes: ChartNode[]
  /** Valores guardados junto do gráfico: o tipo (1: valores; 2: categorias; 3: bolhas) e a série. */
  private readonly cache = new Map<string, Array<number | string | undefined>>()

  constructor(records: readonly BiffRecord[], source: ChartSource) {
    this.source = source
    const tree = treeOf(records)
    this.nodes = first(tree, RECORD.chart)?.children ?? []
    let kind = 0
    for (const { type, data } of records) {
      if (type === RECORD.cacheKind) kind = data.u16(0)
      if (kind === 0 || (type !== 0x203 && type !== 0x204)) continue
      const id = `${kind}:${data.u16(2)}`
      const list = this.cache.get(id) ?? []
      list[data.u16(0)] = type === 0x203 ? data.f64(6) : source.text(data, 6)
      this.cache.set(id, list)
    }
  }

  /* Aparência */

  /**
   * Do Excel 2007 em diante, a aparência vem também como no formato atual, em XML, ao lado do registro antigo: é a exata.
   * Vazia, quer dizer "a do tema". `undefined` quando o arquivo é de antes disso. No eixo, `part` 1 são as linhas de grade.
   */
  private modern(nodes: readonly ChartNode[] | undefined, type: number, part = 0): string | undefined {
    const shape = type === RECORD.shapeStream
    const node = nodes?.find((item) => item.type === type && (!shape || item.data.u16(12) === part))
    if (!node) return undefined
    const start = shape ? 24 : 20
    const xml = new TextDecoder().decode(node.data.bytes.subarray(start, start + node.data.u32(start - 4))).replace(/^\uFEFF?<\?xml[^>]*\?>\s*/, '')
    if (xml === '') return ''
    try {
      return parseXml(xml).name === (shape ? 'spPr' : 'txPr') ? xml : undefined
    } catch {
      // Cortado ou estragado: vale o registro antigo.
      return undefined
    }
  }

  /** A aparência atual, quando há, ou a que os registros antigos dizem. */
  private look(nodes: readonly ChartNode[], old: () => string, part = 0): string {
    return this.modern(nodes, RECORD.shapeStream, part) ?? `<c:spPr>${old()}</c:spPr>`
  }

  /** Contorno: vazio quando é automático e nada diz de que cor. */
  private lineXml(node: ChartNode | undefined, automatic?: string): string {
    if (!node) return ''
    const { data } = node
    const style = data.u16(4)
    const own = (data.u16(8) & 1) === 0
    if (own && style === 5) return '<a:ln><a:noFill/></a:ln>'
    const color = own ? hexOf(data.u32(0)) : automatic
    if (color === undefined) return ''
    const width = own ? ([3175, 9525, 19_050, 28_575][data.i16(6) + 1] ?? 9525) : 9525
    return `<a:ln w="${width}">${solid(color)}<a:prstDash val="${DASHES[style] ?? 'solid'}"/></a:ln>`
  }

  /** Fundo: a cor exata fica nas propriedades do desenho; a do registro é a mais parecida da paleta. */
  private fillXml(nodes: readonly ChartNode[], automatic?: string): string {
    const area = first(nodes, RECORD.area)?.data
    if (!area) return automatic === undefined ? '' : solid(automatic)
    if ((area.u16(10) & 1) !== 0) return automatic === undefined ? '' : solid(automatic)
    if (area.u16(8) === 0) return '<a:noFill/>'
    const exact = this.exactColor(nodes)
    return solid(exact ?? hexOf(area.u32(0)))
  }

  private exactColor(nodes: readonly ChartNode[]): string | undefined {
    const data = first(nodes, RECORD.fill)?.data
    for (const record of data ? recordsOf(data) : []) {
      if (record.type !== 0xf00b) continue
      for (let index = 0; index < record.instance && index * 6 + 6 <= record.data.length; index += 1) {
        if ((record.data.u16(index * 6) & 0x3fff) !== PROP.fillColor) continue
        const value = record.data.u32(index * 6 + 2)
        return (value & 0x1900_0000) === 0 ? hexOf(value) : (value & 0x0800_0000) !== 0 ? this.source.color(value & 0xff) : undefined
      }
    }
    return undefined
  }

  private frameXml(node: ChartNode | undefined, automatic: { fill?: string; line?: string } = {}): string {
    return node ? this.look(node.children, () => this.fillXml(node.children, automatic.fill) + this.lineXml(first(node.children, RECORD.line), automatic.line)) : ''
  }

  private letters(nodes: readonly ChartNode[] | undefined, tag: string): string {
    const index = first(nodes, RECORD.font)?.data.u16(0)
    const font = index === undefined ? undefined : this.source.font(index)
    if (!font) return `<a:${tag}/>`
    const color = this.source.color(font.color)
    return `<a:${tag} sz="${Math.round(font.size * 100)}" b="${font.bold ? 1 : 0}" i="${font.italic ? 1 : 0}">${color ? solid(color) : ''}<a:latin typeface="${attribute(font.name)}"/></a:${tag}>`
  }

  private textXml(nodes: readonly ChartNode[] | undefined): string {
    return this.modern(nodes, RECORD.textStream) || (first(nodes, RECORD.font) ? `<c:txPr><a:bodyPr/><a:p><a:pPr>${this.letters(nodes, 'defRPr')}</a:pPr></a:p></c:txPr>` : '')
  }

  /** O título do gráfico (1) ou de um eixo (2: valores; 3: categorias). */
  private titleXml(holders: readonly ChartNode[], kind: number, fallback = ''): string {
    const node = holders.find((item) => item.type === RECORD.text && first(item.children, RECORD.object)?.data.u16(0) === kind)
    if (!node) return ''
    const written = first(node.children, RECORD.seriesText)
    const text = written ? this.source.text(written.data, 2) : fallback
    if (text === '') return ''
    const lines = text.split(/\r?\n|\r/).map((line) => `<a:p><a:r>${this.letters(node.children, 'rPr')}<a:t>${attribute(line)}</a:t></a:r></a:p>`)
    return `<c:title><c:tx><c:rich>${lines.join('')}</c:rich></c:tx></c:title>`
  }

  /* Dados */

  private list(series: ChartNode, order: number, kind: number): CellList {
    const node = series.children.find((item) => item.type === RECORD.source && item.data.u8(0) === kind)
    const size = node ? node.data.u16(6) : 0
    const cached = this.cache.get(`${kind}:${order}`)
    const cells = node && size > 0 ? this.source.cells(new Bytes(node.data.slice(8, size))) : { values: [], format: 'General' }
    return { values: cached && cached.length > 0 ? cached : cells.values, format: cells.format }
  }

  private listXml(tag: string, { values, format }: CellList): string {
    if (values.length === 0) return ''
    const numeric = values.every((value) => typeof value !== 'string')
    const points = Array.from(values, (value, index) => (value === undefined ? '' : `<c:pt idx="${index}"><c:v>${attribute(String(value))}</c:v></c:pt>`)).join('')
    const count = `<c:ptCount val="${values.length}"/>`
    return `<c:${tag}>${numeric ? `<c:numRef><c:numCache><c:formatCode>${attribute(format)}</c:formatCode>${count}${points}</c:numCache></c:numRef>` : `<c:strRef><c:strCache>${count}${points}</c:strCache></c:strRef>`}</c:${tag}>`
  }

  private labels(flags: number | undefined): string {
    if (flags === undefined) return ''
    const show = (name: string, on: boolean) => `<c:${name} val="${on ? 1 : 0}"/>`
    return `<c:dLbls>${show('showVal', (flags & 1) !== 0)}${show('showCatName', (flags & 0x14) !== 0)}${show('showSerName', (flags & 0x40) !== 0)}${show('showPercent', (flags & 6) !== 0)}</c:dLbls>`
  }

  private seriesXml(series: ChartNode, order: number, kind: string): string {
    const formats = all(series.children, RECORD.dataFormat)
    const whole = formats.find((node) => node.data.u16(0) === 0xffff)
    const drawn = kind === 'lineChart' || kind === 'scatterChart' || kind === 'radarChart'
    // As cores automáticas do Excel antigo: oito da paleta para fundos e, depois delas, oito para linhas.
    const automatic = (index: number) => this.source.color((drawn ? 32 : 24) + (index % 8)) ?? '000000'
    const look = (node: ChartNode, index: number) => {
      const color = automatic(index)
      const line = first(node.children, RECORD.line)
      if (!drawn) return this.look(node.children, () => this.fillXml(node.children, color) + this.lineXml(line, '000000'))
      return this.look(node.children, () => this.lineXml(line, color)) + this.markerXml(first(node.children, RECORD.marker), index, color, node.children)
    }
    const pull = (node: ChartNode | undefined) => {
      const share = first(node?.children, RECORD.pie)?.data.u16(0) ?? 0
      return share > 0 ? `<c:explosion val="${Math.min(400, share)}"/>` : ''
    }
    const points = formats
      .filter((node) => node !== whole && node.data.u16(0) < 4000)
      .map((node) => `<c:dPt><c:idx val="${node.data.u16(0)}"/>${pull(node)}${look(node, node.data.u16(0))}</c:dPt>`)
      .join('')
    const name = first(series.children, RECORD.seriesText)
    const title = name ? this.source.text(name.data, 2) : String(this.list(series, order, 0).values[0] ?? '')
    const scattered = kind === 'scatterChart' || kind === 'bubbleChart'
    const smooth = ((first(whole?.children, RECORD.smooth)?.data.u16(0) ?? 0) & 1) !== 0 ? '<c:smooth val="1"/>' : ''
    return `<c:ser><c:idx val="${order}"/><c:order val="${order}"/><c:tx><c:v>${attribute(title)}</c:v></c:tx>${whole ? look(whole, order) : ''}${pull(whole)}${points}${this.labels(first(whole?.children, RECORD.label)?.data.u16(0))}${this.listXml(scattered ? 'xVal' : 'cat', this.list(series, order, 2))}${this.listXml(scattered ? 'yVal' : 'val', this.list(series, order, 1))}${kind === 'bubbleChart' ? this.listXml('bubbleSize', this.list(series, order, 3)) : ''}${smooth}</c:ser>`
  }

  private markerXml(node: ChartNode | undefined, order: number, automatic: string, nodes: readonly ChartNode[]): string {
    if (!node) return ''
    const { data } = node
    const flags = data.u16(10)
    if ((flags & 1) !== 0) return `<c:marker><c:symbol val="${['diamond', 'square', 'triangle', 'x', 'star', 'circle', 'plus', 'dot', 'dash'][order % 9]}"/><c:size val="5"/><c:spPr>${solid(automatic)}</c:spPr></c:marker>`
    const [line, fill] = [hexOf(data.u32(0)), hexOf(data.u32(4))]
    const size = data.length >= 20 ? Math.round(data.u32(16) / 20) : 5
    return `<c:marker><c:symbol val="${SYMBOLS[data.u16(8)] ?? 'none'}"/><c:size val="${Math.min(72, Math.max(2, size))}"/>${this.look(nodes, () => `${(flags & 0x10) !== 0 ? '<a:noFill/>' : solid(this.exactColor(nodes) ?? fill)}${(flags & 0x20) !== 0 ? '<a:ln><a:noFill/></a:ln>' : `<a:ln w="9525">${solid(line)}</a:ln>`}`, 1)}</c:marker>`
  }

  /* Eixos e grupos */

  private axisXml(node: ChartNode, id: number, across: number, holders: readonly ChartNode[], horizontal: boolean, secondary: boolean): string {
    const value = node.data.u16(0) === 1 || first(node.children, RECORD.valueRange) !== undefined
    const lies = node.data.u16(0) === 0 ? !horizontal : horizontal
    const lines = new Map<number, ChartNode | undefined>()
    for (const [index, item] of node.children.entries()) if (item.type === RECORD.axisLine) lines.set(item.data.u16(0), node.children[index + 1])
    const range = first(node.children, RECORD.valueRange)?.data
    const flags = range?.u16(40) ?? 0
    const limit = (name: string, bit: number, at: number) => (range && (flags & bit) === 0 ? `<c:${name} val="${(flags & 0x20) !== 0 ? 10 ** range.f64(at) : range.f64(at)}"/>` : '')
    const reversed = range ? (flags & 0x40) !== 0 : ((first(node.children, RECORD.categoryRange)?.data.u16(6) ?? 0) & 4) !== 0
    const tick = first(node.children, RECORD.tick)?.data
    const marks = ['none', 'in', 'out', 'cross'][tick?.u8(0) ?? 2] ?? 'out'
    const format = first(node.children, RECORD.format)?.data.u16(0)
    const grid = lines.get(1)
    // Só o eixo de valores diz se os pontos ficam no meio da divisão, e quem sabe é o das categorias.
    const middle = first(holders.find((item) => item.type === RECORD.axis && item.data.u16(0) === 0)?.children, RECORD.categoryRange)
    return `<c:${value ? 'valAx' : 'catAx'}><c:axId val="${id}"/><c:scaling>${(flags & 0x20) !== 0 ? '<c:logBase val="10"/>' : ''}<c:orientation val="${reversed ? 'maxMin' : 'minMax'}"/>${limit('max', 2, 8)}${limit('min', 1, 0)}</c:scaling><c:delete val="0"/><c:axPos val="${lies ? (secondary ? 't' : 'b') : secondary ? 'r' : 'l'}"/>${grid ? `<c:majorGridlines>${this.look(node.children, () => this.lineXml(grid, '000000'), 1)}</c:majorGridlines>` : ''}${this.titleXml(holders, node.data.u16(0) === 1 ? 2 : 3)}${format === undefined ? '' : `<c:numFmt formatCode="${attribute(this.source.format(format))}" sourceLinked="0"/>`}<c:majorTickMark val="${marks}"/><c:tickLblPos val="${['none', 'low', 'high', 'nextTo'][tick?.u8(2) ?? 3] ?? 'nextTo'}"/>${this.look(node.children, () => this.lineXml(lines.get(0), '000000'))}${this.textXml(node.children)}<c:crossAx val="${across}"/>${value && middle ? `<c:crossBetween val="${(middle.data.u16(6) & 1) !== 0 ? 'between' : 'midCat'}"/>` : ''}${limit('majorUnit', 4, 16)}</c:${value ? 'valAx' : 'catAx'}>`
  }

  private kindOf(group: ChartNode): { name: string; head: string; tail: string; horizontal: boolean } | null {
    const grouping = (stacked: boolean, percent: boolean, plain: string) => `<c:grouping val="${percent ? 'percentStacked' : stacked ? 'stacked' : plain}"/>`
    const varied = `<c:varyColors val="${group.data.u16(16) & 1}"/>`
    const flat = { horizontal: false, tail: '' }
    for (const { type, data } of group.children) {
      switch (type) {
        case RECORD.bar: {
          const flags = data.u16(4)
          const horizontal = (flags & 1) !== 0
          return { name: 'barChart', horizontal, head: `<c:barDir val="${horizontal ? 'bar' : 'col'}"/>${grouping((flags & 2) !== 0, (flags & 4) !== 0, 'clustered')}${varied}`, tail: `<c:gapWidth val="${data.u16(2)}"/><c:overlap val="${-data.i16(0)}"/>` }
        }
        case RECORD.lines:
          return { ...flat, name: 'lineChart', head: `${grouping((data.u16(0) & 1) !== 0, (data.u16(0) & 2) !== 0, 'standard')}${varied}`, tail: '<c:marker val="1"/>' }
        case RECORD.areas:
          return { ...flat, name: 'areaChart', head: `${grouping((data.u16(0) & 1) !== 0, (data.u16(0) & 2) !== 0, 'standard')}${varied}` }
        case RECORD.pies: {
          const hole = data.u16(2)
          return { ...flat, name: hole > 0 ? 'doughnutChart' : 'pieChart', head: varied, tail: `<c:firstSliceAng val="${data.u16(0)}"/>${hole > 0 ? `<c:holeSize val="${hole}"/>` : ''}` }
        }
        case RECORD.scatter:
          return data.length >= 6 && (data.u16(4) & 1) !== 0 ? { ...flat, name: 'bubbleChart', head: varied, tail: `<c:bubbleScale val="${data.u16(0)}"/>` } : { ...flat, name: 'scatterChart', head: `<c:scatterStyle val="lineMarker"/>${varied}` }
        case RECORD.radar:
        case RECORD.radarArea:
          return { ...flat, name: 'radarChart', head: `<c:radarStyle val="${type === RECORD.radarArea ? 'filled' : 'marker'}"/>${varied}` }
        default:
          break
      }
    }
    return null
  }

  private legendXml(node: ChartNode | undefined): string {
    if (!node) return ''
    const { data } = node
    let place = ['b', 'tr', 't', 'r', 'l'][data.u8(16)]
    // Solta: o lado é o da borda mais perto (as medidas vão de 0 a 4000).
    if (place === undefined) {
      const [x, y, width, height] = [data.u32(0), data.u32(4), data.u32(8), data.u32(12)]
      const [[nearest] = ['r']] = ([['r', 4000 - x - width], ['b', 4000 - y - height], ['l', x], ['t', y]] as const).toSorted((one, other) => one[1] - other[1])
      place = nearest
    }
    const text = first(node.children, RECORD.text)
    return `<c:legend><c:legendPos val="${place}"/>${this.textXml(text?.children)}</c:legend>`
  }

  write(): Uint8Array | null {
    const series = all(this.nodes, RECORD.series)
    const body: string[] = []
    let legend = ''
    for (const parent of all(this.nodes, RECORD.axisParent)) {
      const secondary = parent.data.u16(0) === 1
      const base = secondary ? 3 : 1
      let horizontal = false
      let round = false
      for (const group of all(parent.children, RECORD.chartFormat)) {
        const kind = this.kindOf(group)
        // Um tipo desconhecido no meio deixaria o gráfico pela metade: melhor avisar que ele ficou de fora.
        if (!kind) return null
        const number = group.data.length >= 20 ? group.data.u16(18) : 0
        const own = series.flatMap((node, order) => ((first(node.children, RECORD.seriesGroup)?.data.u16(0) ?? 0) === number ? [this.seriesXml(node, order, kind.name)] : []))
        horizontal ||= kind.horizontal
        round ||= /pie|doughnut/.test(kind.name)
        body.push(`<c:${kind.name}>${kind.head}${own.join('')}${kind.tail}${/pie|doughnut/.test(kind.name) ? '' : `<c:axId val="${base}"/><c:axId val="${base + 1}"/>`}</c:${kind.name}>`)
        legend ||= this.legendXml(first(group.children, RECORD.legend))
      }
      if (round) continue
      for (const axis of all(parent.children, RECORD.axis)) {
        const type = axis.data.u16(0)
        if (type <= 1) body.push(this.axisXml(axis, base + type, base + 1 - type, parent.children, horizontal, secondary))
      }
      // O fundo da área do gráfico vem logo depois dos eixos.
      if (!secondary) body.push(this.frameXml(first(parent.children, RECORD.frame), { fill: 'c0c0c0', line: '808080' }))
    }
    if (body.length === 0) return null
    const [only] = series
    const name = series.length === 1 && only ? first(only.children, RECORD.seriesText) : undefined
    const title = this.titleXml(this.nodes, 1, name ? this.source.text(name.data, 2) : '')
    return xmlPart(
      `<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><c:chart>${title}<c:plotArea>${body.join('')}</c:plotArea>${legend}</c:chart>${this.frameXml(first(this.nodes, RECORD.frame), { fill: 'ffffff', line: '000000' })}</c:chartSpace>`,
    )
  }
}

/** O XML do gráfico, ou `null` quando ele é de um tipo que não traduzimos (superfície, ações). */
export const legacyChart = (records: readonly BiffRecord[], source: ChartSource): Uint8Array | null => new ChartWriter(records, source).write()

