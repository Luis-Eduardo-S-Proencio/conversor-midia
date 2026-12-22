/**
 * Gráficos do Word, do Excel e do PowerPoint, desenhados com os valores guardados no arquivo: colunas, barras, linhas,
 * áreas, pizza, rosca, dispersão, bolhas e radar. O que o arquivo não diz (cores, divisões do eixo, lugar da
 * legenda) segue o que o Office faz.
 */
import { isDrawable, readGroups, scaleOf, stack, type ChartGroup, type Scale, type Series } from './chart-data'
import { formatValue } from './number-format'
import { familyOf, type Measure, type Op } from './ops'
import { dashOf, fillOf, type Paint, type Theme } from './pptx-theme'
import { fontOf, type RunStyle } from './text-layout'
import { at, child, childrenOf, find, num, type XmlNode } from './xml'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Line {
  color: string
  width: number
  dash?: readonly number[]
}

interface Entry {
  name: string
  fill?: Paint | null
  line?: Line | null
  marker?: Marker | null
}

interface Marker {
  symbol: string
  size: number
  fill?: Paint | null
  line?: Line | null
}

/** Folga entre a borda do gráfico e o que está dentro. */
const PAD = 7
const GRAY = '#868686'
const MARKERS = ['diamond', 'square', 'triangle', 'x', 'star', 'circle', 'plus', 'dot', 'dash']
/** A partir da sétima série, as mesmas seis cores do tema mais escuras ou mais claras. */
const SHADES: ReadonlyArray<ReadonlyArray<readonly [string, number]>> = [[], [['lumMod', 60_000]], [['lumMod', 80_000], ['lumOff', 20_000]], [['lumMod', 80_000]], [['lumMod', 60_000], ['lumOff', 40_000]], [['lumMod', 50_000]]]

const node = (name: string, attrs: Record<string, string>, children: XmlNode[] = []): XmlNode => ({ name, attrs, children, text: '' })
const round = (value: number) => value.toFixed(2)
const pointsPath = (points: ReadonlyArray<readonly [number, number]>, closed = false) => `M ${points.map(([x, y]) => `${round(x)} ${round(y)}`).join(' L ')}${closed ? ' Z' : ''}`
const isOn = (holder: XmlNode | undefined, name: string) => /^(1|true)$/.test(child(holder, name)?.attrs.val ?? '')
const lineHeight = (style: RunStyle) => {
  const { ascent, descent } = familyOf(style.family)
  return style.size * (ascent + descent)
}

/** Fatia de pizza (ou de rosca, com `inner`), com os ângulos em radianos a partir do alto, no sentido horário. */
function slicePath(cx: number, cy: number, radius: number, inner: number, from: number, to: number): string {
  const steps = Math.max(1, Math.ceil((to - from) / (Math.PI / 4)))
  const spot = (angle: number, r: number) => [cx + r * Math.sin(angle), cy - r * Math.cos(angle)] as const
  const arc = (r: number, start: number, end: number) => {
    const part = (end - start) / steps
    const reach = (4 / 3) * Math.tan(part / 4) * r
    return Array.from({ length: steps }, (_, index) => {
      const [a, b] = [start + part * index, start + part * (index + 1)]
      const [[ax, ay], [bx, by]] = [spot(a, r), spot(b, r)]
      return `C ${round(ax + reach * Math.cos(a))} ${round(ay + reach * Math.sin(a))} ${round(bx - reach * Math.cos(b))} ${round(by - reach * Math.sin(b))} ${round(bx)} ${round(by)}`
    }).join(' ')
  }
  const [startX, startY] = spot(from, radius)
  if (inner <= 0) return `M ${round(cx)} ${round(cy)} L ${round(startX)} ${round(startY)} ${arc(radius, from, to)} Z`
  const [endX, endY] = spot(to, inner)
  return `M ${round(startX)} ${round(startY)} ${arc(radius, from, to)} L ${round(endX)} ${round(endY)} ${arc(inner, to, from)} Z`
}

/** Curva que passa por todos os pontos, como a "linha suavizada" do Office. */
function smoothPath(points: ReadonlyArray<readonly [number, number]>): string {
  const [first] = points
  if (!first || points.length < 3) return pointsPath(points)
  const at = (index: number) => points[Math.min(points.length - 1, Math.max(0, index))] ?? first
  const parts = points.slice(1).map((end, index) => {
    const [before, start, after] = [at(index - 1), at(index), at(index + 2)]
    return `C ${round(start[0] + (end[0] - before[0]) / 6)} ${round(start[1] + (end[1] - before[1]) / 6)} ${round(end[0] - (after[0] - start[0]) / 6)} ${round(end[1] - (after[1] - start[1]) / 6)} ${round(end[0])} ${round(end[1])}`
  })
  return `M ${round(first[0])} ${round(first[1])} ${parts.join(' ')}`
}

/** Um eixo de valores com a escala e a aparência. */
interface ValueAxis {
  node: XmlNode | undefined
  id: string
  scale: Scale
  format: string
  style: RunStyle
  shown: boolean
  /** Na ponta de cima ou da direita, em vez da de baixo ou da esquerda. */
  far: boolean
  reversed: boolean
}

interface CategoryAxis {
  node: XmlNode | undefined
  labels: string[]
  style: RunStyle
  shown: boolean
  far: boolean
  reversed: boolean
  /** Os pontos ficam no meio de cada divisão (barras) ou em cima dela (áreas). */
  between: boolean
}

class ChartPainter {
  private readonly space: XmlNode
  private readonly theme: Theme
  private readonly measure: Measure
  private readonly ops: Op[] = []
  private readonly base: RunStyle
  private readonly groups: ChartGroup[]
  private readonly box: Rect

  constructor(space: XmlNode, box: Rect, theme: Theme, measure: Measure) {
    this.space = space
    this.box = box
    this.theme = theme
    this.measure = measure
    this.groups = readGroups(space)
    this.base = this.styled({ family: theme.minor, size: 10, bold: false, italic: false, color: this.scheme('tx1') }, child(space, 'txPr'))
  }

  /* Aparência */

  private scheme(name: string, changes: ReadonlyArray<readonly [string, number]> = []): string {
    return this.theme.paint(node('x', {}, [node('schemeClr', { val: name }, changes.map(([change, value]) => node(change, { val: String(value) })))]))?.color ?? '#000000'
  }

  private accent(index: number): string {
    return this.scheme(`accent${(index % 6) + 1}`, SHADES[Math.floor(index / 6) % SHADES.length])
  }

  private styled(style: RunStyle, holder: XmlNode | undefined): RunStyle {
    const properties = find(holder, 'defRPr')
    return properties ? this.applied(style, properties) : style
  }

  private applied(style: RunStyle, properties: XmlNode): RunStyle {
    const { sz, b, i } = properties.attrs
    const on = (value: string) => value === '1' || value === 'true'
    const color = this.theme.fill(properties)?.color
    const family = this.theme.font(child(properties, 'latin')?.attrs.typeface)
    return { ...style, ...(sz !== undefined && { size: (num(sz) ?? 1000) / 100 }), ...(b !== undefined && { bold: on(b) }), ...(i !== undefined && { italic: on(i) }), ...(color && { color }), ...(family && { family }) }
  }

  /** Contorno escrito no arquivo; `null` é "sem linha", e a falta dele fica com o que o Office usa. */
  private line(holder: XmlNode | undefined, fallback: Line | null): Line | null {
    const line = child(child(holder, 'spPr'), 'ln')
    if (!line) return fallback
    const paint = this.theme.fill(line)
    if (paint === null) return null
    const width = line.attrs.w === undefined ? (fallback?.width ?? 0.75) : (num(line.attrs.w) ?? 9525) / 12_700
    const color = paint?.color ?? fallback?.color
    return color === undefined ? null : { color, width, ...dashOf(line, width) }
  }

  private fill(holder: XmlNode | undefined, fallback: string | null): Paint | null {
    const paint = this.theme.fill(child(holder, 'spPr'))
    return paint === undefined ? (fallback === null ? null : { color: fallback, opacity: 1 }) : paint
  }

  /* Texto */

  private widthOf(text: string, style: RunStyle): number {
    return this.measure(text, fontOf(style), style.size)
  }

  private put(text: string, style: RunStyle, x: number, y: number, align: 'left' | 'center' | 'right' = 'left', out = this.ops): void {
    if (text === '') return
    const shift = align === 'left' ? 0 : this.widthOf(text, style) * (align === 'center' ? 0.5 : 1)
    out.push({ op: 'text', x: x - shift, y: y + familyOf(style.family).ascent * style.size, text, font: fontOf(style), size: style.size, color: style.color })
  }

  /** Linhas em volta de um ponto, giradas se pedido. */
  private centered(lines: readonly string[], style: RunStyle, cx: number, cy: number, rotation = 0): void {
    const height = lineHeight(style)
    const out: Op[] = []
    for (const [index, text] of lines.entries()) this.put(text, style, cx, cy - (height * lines.length) / 2 + height * index, 'center', out)
    if (rotation === 0) this.ops.push(...out)
    else this.ops.push({ op: 'group', cx, cy, rotation, ops: out })
  }

  private wrap(text: string, style: RunStyle, width: number): string[] {
    const lines: string[] = []
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const last = lines.at(-1)
      if (last !== undefined && this.widthOf(`${last} ${word}`, style) <= width) lines[lines.length - 1] = `${last} ${word}`
      else lines.push(word)
    }
    return lines
  }

  private titleOf(holder: XmlNode | undefined, fallback: string, style: RunStyle): { lines: string[]; style: RunStyle } | null {
    if (!holder) return null
    const rich = at(holder, 'tx', 'rich')
    const [first] = childrenOf(rich, 'p')
    const run = child(find(first, 'r'), 'rPr')
    const own = this.styled(this.styled(style, child(holder, 'txPr')), first)
    const look = run ? this.applied(own, run) : own
    const written = rich
      ? childrenOf(rich, 'p').map((paragraph) =>
          paragraph.children
            .filter((item) => item.name === 'r' || item.name === 'fld')
            .map((item) => child(item, 't')?.text ?? '')
            .join(''),
        )
      : [find(child(holder, 'tx'), 'v')?.text ?? fallback]
    const lines = written.flatMap((text) => this.wrap(text, look, this.box.width - 2 * PAD))
    return lines.length > 0 ? { lines, style: look } : null
  }

  /** Lugar escolhido à mão, em frações do gráfico. */
  private manual(holder: XmlNode | undefined): { x?: number; y?: number; width?: number; height?: number; inner: boolean } | null {
    const layout = at(holder, 'layout', 'manualLayout')
    if (!layout) return null
    const value = (name: string) => num(child(layout, name)?.attrs.val)
    const [x, y, w, h] = [value('x'), value('y'), value('w'), value('h')]
    if (child(layout, 'xMode')?.attrs.val !== 'edge') return null
    const { box } = this
    return {
      inner: child(layout, 'layoutTarget')?.attrs.val === 'inner',
      ...(x !== undefined && { x: box.x + x * box.width }),
      ...(y !== undefined && { y: box.y + y * box.height }),
      ...(w !== undefined && { width: w * box.width }),
      ...(h !== undefined && { height: h * box.height }),
    }
  }

  /* Aparência das séries */

  private byPoint(group: ChartGroup): boolean {
    if (group.kind === 'pie' || group.kind === 'doughnut') return child(group.node, 'varyColors')?.attrs.val !== '0'
    return group.kind === 'bar' && group.series.length === 1 && isOn(group.node, 'varyColors')
  }

  private pointNode(series: Series, point: number): XmlNode | undefined {
    return childrenOf(series.node, 'dPt').find((item) => num(child(item, 'idx')?.attrs.val) === point)
  }

  private pointFill(group: ChartGroup, series: Series, point: number): Paint | null {
    const automatic = this.accent(this.byPoint(group) ? point : series.index)
    return this.fill(this.pointNode(series, point), null) ?? (this.theme.fill(child(this.pointNode(series, point), 'spPr')) === null ? null : this.fill(series.node, automatic))
  }

  private pointLine(series: Series, point: number): Line | null {
    return this.line(this.pointNode(series, point), this.line(series.node, null))
  }

  private seriesLine(series: Series): Line | null {
    return this.line(series.node, { color: this.accent(series.index), width: 2.25 })
  }

  private marker(group: ChartGroup, series: Series, point?: number): Marker | null {
    const own = point === undefined ? undefined : child(this.pointNode(series, point), 'marker')
    const holder = own ?? child(series.node, 'marker')
    const symbol = child(holder, 'symbol')?.attrs.val ?? (group.kind === 'line' && !isOn(group.node, 'marker') ? 'none' : group.kind === 'radar' && child(group.node, 'radarStyle')?.attrs.val !== 'marker' ? 'none' : 'auto')
    if (symbol === 'none') return null
    const color = this.accent(series.index)
    return { symbol: symbol === 'auto' ? (MARKERS[series.index % MARKERS.length] ?? 'circle') : symbol, size: num(child(holder, 'size')?.attrs.val) ?? 7, fill: this.fill(holder, color), line: this.line(holder, { color, width: 0.75 }) }
  }

  private drawMarker({ symbol, size, fill, line }: Marker, x: number, y: number): void {
    const half = size / 2
    const stroke = line && { stroke: line.color, line: line.width }
    const paint = { ...fillOf(fill), ...stroke }
    const corner = { x: x - half, y: y - half }
    if (symbol === 'circle') this.ops.push({ op: 'ellipse', ...corner, width: size, height: size, ...paint })
    else if (symbol === 'square') this.ops.push({ op: 'rect', ...corner, width: size, height: size, ...paint })
    else if (symbol === 'dash' || symbol === 'dot') this.ops.push({ op: 'rect', x: symbol === 'dot' ? x : x - half, y: y - size / 6, width: symbol === 'dot' ? half : size, height: size / 3, ...paint })
    else if (symbol === 'diamond' || symbol === 'triangle') this.ops.push({ op: 'path', ...corner, d: pointsPath(symbol === 'diamond' ? [[half, 0], [size, half], [half, size], [0, half]] : [[half, 0], [size, size], [0, size]], true), box: { width: size, height: size }, ...paint })
    else {
      const color = line?.color ?? fill?.color ?? '#000000'
      const cross = (dx: number, dy: number) => this.ops.push({ op: 'line', x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy, color, width: line?.width ?? 0.75 })
      if (symbol !== 'plus') cross(half, half)
      if (symbol !== 'plus') cross(half, -half)
      if (symbol !== 'x') cross(0, half)
      if (symbol === 'plus') cross(half, 0)
    }
  }

  /* Rótulos de dados */

  private labelText(group: ChartGroup, series: Series, point: number, total: number): { text: string; style: RunStyle; place: string } | null {
    const lists = [child(series.node, 'dLbls'), child(group.node, 'dLbls')].filter((item): item is XmlNode => item !== undefined)
    const own = childrenOf(lists[0], 'dLbl').find((item) => num(child(item, 'idx')?.attrs.val) === point)
    const [list = own] = lists
    if (!list || isOn(own ?? list, 'delete')) return null
    const holder = own ?? list
    const read = (name: string) => child(holder, name) ?? child(list, name)
    const shows = (name: string) => /^(1|true)$/.test(read(name)?.attrs.val ?? '')
    const style = this.styled(this.styled(this.base, child(list, 'txPr')), child(own, 'txPr'))
    const place = read('dLblPos')?.attrs.val ?? ''
    const written = at(own, 'tx', 'rich')
    if (written) return { text: childrenOf(written, 'p').map((paragraph) => paragraph.children.map((run) => child(run, 't')?.text ?? '').join('')).join(' '), style, place }
    const value = series.values[point]
    if (value === undefined) return null
    const code = read('numFmt')
    const format = code && code.attrs.sourceLinked !== '1' ? (code.attrs.formatCode ?? 'General') : undefined
    const parts = [
      ...(shows('showSerName') ? [series.name] : []),
      ...(shows('showCatName') ? [series.categories[point] ?? String(point + 1)] : []),
      ...(shows('showVal') ? [formatValue(value, format ?? series.format).text] : []),
      ...(shows('showPercent') ? [formatValue(total === 0 ? 0 : Math.abs(value) / total, format !== undefined && !shows('showVal') ? format : '0%').text] : []),
    ].filter((text) => text !== '')
    return parts.length > 0 ? { text: parts.join(read('separator')?.text || '; '), style, place } : null
  }

  /* O gráfico */

  paint(framed: boolean): Op[] {
    const { box } = this
    const chart = child(this.space, 'chart')
    const paper = this.fill(this.space, framed ? this.scheme('bg1') : null)
    const frame = this.line(this.space, framed ? { color: GRAY, width: 0.75 } : null)
    if (paper || frame) this.ops.push({ op: 'rect', ...box, ...fillOf(paper), ...(frame && { stroke: frame.color, line: frame.width, ...(frame.dash && { dash: frame.dash }) }) })

    let area: Rect = { x: box.x + PAD, y: box.y + PAD, width: box.width - 2 * PAD, height: box.height - 2 * PAD }
    const single = this.groups.length === 1 && this.groups[0]?.series.length === 1 ? (this.groups[0].series[0]?.name ?? '') : ''
    const titleNode = isOn(chart, 'autoTitleDeleted') ? undefined : child(chart, 'title')
    const written = find(child(this.space, 'txPr'), 'defRPr')?.attrs.sz !== undefined
    const title = this.titleOf(titleNode, single, { ...this.base, bold: true, size: this.base.size * (written ? 1.2 : 1.8) })
    if (title) {
      const height = lineHeight(title.style) * title.lines.length
      const spot = this.manual(titleNode)
      const width = Math.max(...title.lines.map((line) => this.widthOf(line, title.style)))
      const [cx, top] = [spot?.x === undefined ? box.x + box.width / 2 : spot.x + width / 2 + 3, spot?.y ?? area.y]
      this.centered(title.lines, title.style, cx, top + height / 2)
      if (!isOn(titleNode, 'overlay')) area = { ...area, y: area.y + height + 6, height: area.height - height - 6 }
    }
    area = this.legend(child(chart, 'legend'), area)
    const plot = child(chart, 'plotArea')
    if (this.groups.some((group) => group.kind === 'pie' || group.kind === 'doughnut')) this.pies(plot, area)
    else if (this.groups.some((group) => group.kind === 'radar')) this.radar(plot, area)
    else this.cartesian(plot, area)
    return this.ops
  }

  private entries(): Entry[] {
    return this.groups.flatMap((group) => {
      if (this.byPoint(group)) {
        const [series] = group.series
        return series ? series.values.map((_, point) => ({ name: series.categories[point] || String(point + 1), fill: this.pointFill(group, series, point), line: this.pointLine(series, point) })) : []
      }
      const list = group.series.map((series): Entry => {
        if (group.kind === 'bar' || group.kind === 'area' || (group.kind === 'radar' && child(group.node, 'radarStyle')?.attrs.val === 'filled')) return { name: series.name, fill: this.fill(series.node, this.accent(series.index)), line: this.line(series.node, null) }
        if (group.kind === 'bubble') return { name: series.name, marker: { symbol: 'circle', size: 6, fill: this.fill(series.node, this.accent(series.index)) } }
        return { name: series.name, line: this.seriesLine(series), marker: this.marker(group, series) }
      })
      return list
    })
  }

  /** Desenha a legenda e devolve o que sobra da área. */
  private legend(holder: XmlNode | undefined, area: Rect): Rect {
    if (!holder) return area
    const hidden = new Set(childrenOf(holder, 'legendEntry').flatMap((item) => (isOn(item, 'delete') ? [num(child(item, 'idx')?.attrs.val) ?? -1] : [])))
    const place = child(holder, 'legendPos')?.attrs.val ?? 'r'
    const side = place === 'r' || place === 'l' || place === 'tr'
    let entries = this.entries().filter((entry, index) => !hidden.has(index) && entry.name !== '')
    // Ao lado de colunas empilhadas, a ordem acompanha a pilha.
    const [group] = this.groups
    if (side && this.groups.length === 1 && group?.stacked && !group.horizontal && group.kind !== 'line') entries = entries.toReversed()
    if (entries.length === 0) return area
    const style = this.styled(this.base, child(holder, 'txPr'))
    const lines = entries.some((entry) => entry.fill === undefined && entry.line)
    const swatch = lines ? 20 : style.size * 0.5
    const row = lineHeight(style)
    const spot = this.manual(holder)
    const limit = side ? Math.max(20, area.width * 0.4) : (spot?.width ?? area.width)
    const items = entries.map((entry) => {
      const name = this.clipped(entry.name, style, limit - swatch - 4)
      return { entry, name, width: swatch + 4 + this.widthOf(name, style) }
    })
    const widest = Math.max(...items.map((item) => item.width))
    const paintAt = ({ entry, name }: (typeof items)[number], x: number, y: number) => {
      const middle = y + row / 2
      if (entry.fill !== undefined) this.ops.push({ op: 'rect', x: x + (swatch - style.size * 0.5) / 2, y: middle - style.size * 0.25, width: style.size * 0.5, height: style.size * 0.5, ...fillOf(entry.fill), ...(entry.line && { stroke: entry.line.color, line: entry.line.width }) })
      else if (entry.line) this.ops.push({ op: 'line', x1: x, y1: middle, x2: x + swatch, y2: middle, color: entry.line.color, width: entry.line.width, ...(entry.line.dash && { dash: entry.line.dash }) })
      if (entry.marker) this.drawMarker(entry.marker, x + swatch / 2, middle)
      this.put(name, style, x + swatch + 4, y)
    }
    if (side) {
      const step = Math.min(row * 1.45, (spot?.height ?? area.height) / items.length)
      const height = step * items.length
      const x = spot?.x ?? (place === 'l' ? area.x : area.x + area.width - widest)
      const y = spot?.y ?? (place === 'tr' ? area.y : Math.max(area.y, area.y + (area.height - height) / 2))
      for (const [index, item] of items.entries()) paintAt(item, x, y + step * index + (step - row) / 2)
      if (isOn(holder, 'overlay')) return area
      return { ...area, x: place === 'l' ? area.x + widest + 10 : area.x, width: Math.max(10, area.width - widest - 10) }
    }
    const rows: Array<typeof items> = [[]]
    let used = 0
    for (const item of items) {
      if (used > 0 && used + item.width > limit) {
        rows.push([])
        used = 0
      }
      rows.at(-1)?.push(item)
      used += item.width + 12
    }
    const height = row * rows.length
    const top = spot?.y ?? (place === 't' ? area.y : area.y + area.height - height)
    for (const [index, list] of rows.entries()) {
      const total = list.reduce((sum, item) => sum + item.width + 12, -12)
      let x = (spot?.x === undefined ? area.x : spot.x) + (limit - total) / 2
      for (const item of list) {
        paintAt(item, x, top + row * index)
        x += item.width + 12
      }
    }
    if (isOn(holder, 'overlay')) return area
    return { ...area, y: place === 't' ? area.y + height + 8 : area.y, height: Math.max(10, area.height - height - 8) }
  }

  private clipped(text: string, style: RunStyle, width: number): string {
    if (this.widthOf(text, style) <= width) return text
    let count = text.length
    while (count > 1 && this.widthOf(`${text.slice(0, count)}…`, style) > width) count -= 1
    return `${text.slice(0, count)}…`
  }

  /* Pizza e rosca */

  private pies(plot: XmlNode | undefined, area: Rect): void {
    const groups = this.groups.filter((group) => group.kind === 'pie' || group.kind === 'doughnut')
    const [group] = groups
    if (!group) return
    const rings = group.kind === 'doughnut' ? group.series : group.series.slice(0, 1)
    const labels = rings.map((series) => {
      const total = series.values.reduce<number>((sum, value) => sum + Math.abs(value ?? 0), 0)
      return { series, total, texts: series.values.map((_, point) => this.labelText(group, series, point, total)) }
    })
    const outside = (place: string) => place === 'outEnd'
    const spot = this.manual(plot)
    const placed = spot?.width !== undefined && spot.height !== undefined && spot.x !== undefined && spot.y !== undefined
    const room = placed ? { x: spot.x ?? 0, y: spot.y ?? 0, width: spot.width ?? 0, height: spot.height ?? 0 } : area
    const shares = placed ? 1 : labels.some((ring) => ring.texts.some((label) => label && group.kind === 'pie')) ? 0.78 : 0.9
    const radius = Math.max(4, (Math.min(room.width, room.height) / 2) * shares)
    const [cx, cy] = [room.x + room.width / 2, room.y + room.height / 2]
    const hole = group.kind === 'doughnut' ? radius * Math.min(0.9, Math.max(0.1, (num(child(group.node, 'holeSize')?.attrs.val) ?? 50) / 100)) : 0
    const thick = (radius - hole) / Math.max(1, rings.length)
    const start = ((num(child(group.node, 'firstSliceAng')?.attrs.val) ?? 0) * Math.PI) / 180
    const texts: Array<() => void> = []
    for (const [ring, { series, total, texts: names }] of labels.entries()) {
      if (total === 0) continue
      const [inner, outer] = group.kind === 'doughnut' ? [hole + thick * ring, hole + thick * (ring + 1)] : [0, radius]
      let from = start
      for (const [point, value] of series.values.entries()) {
        const sweep = (Math.abs(value ?? 0) / total) * 2 * Math.PI
        if (sweep <= 0) continue
        const middle = from + sweep / 2
        const pull = ((num(child(this.pointNode(series, point) ?? series.node, 'explosion')?.attrs.val) ?? num(child(series.node, 'explosion')?.attrs.val) ?? 0) / 100) * radius * 0.5
        const [px, py] = [cx + Math.sin(middle) * pull, cy - Math.cos(middle) * pull]
        const line = this.pointLine(series, point)
        this.ops.push({ op: 'path', x: px - outer, y: py - outer, d: slicePath(outer, outer, outer, inner, from, from + sweep), box: { width: outer * 2, height: outer * 2 }, ...fillOf(this.pointFill(group, series, point)), ...(line && { stroke: line.color, line: line.width }) })
        const label = names[point]
        if (label) {
          const lines = label.text.split('\n')
          const [w, h] = [Math.max(...lines.map((text) => this.widthOf(text, label.style))), lineHeight(label.style) * lines.length]
          // Fatia estreita demais para o texto: ele sai para fora, como no "melhor ajuste" do Office.
          const tight = label.place !== 'ctr' && label.place !== 'inEnd' && group.kind === 'pie' && sweep < Math.PI && outer * 0.68 * 2 * Math.sin(sweep / 2) < Math.min(w, h * 1.2)
          const out = outside(label.place) || tight
          const distance = out ? outer + 4 + Math.abs(Math.sin(middle)) * (w / 2) + Math.abs(Math.cos(middle)) * (h / 2) : group.kind === 'doughnut' ? (inner + outer) / 2 : outer * (label.place === 'ctr' ? 0.5 : 0.68)
          texts.push(() => this.centered(lines, label.style, px + Math.sin(middle) * distance, py - Math.cos(middle) * distance))
        }
        from += sweep
      }
    }
    for (const text of texts) text()
  }

  /* Radar */

  private radar(plot: XmlNode | undefined, area: Rect): void {
    const groups = this.groups.filter((group) => group.kind === 'radar')
    const labels = groups.flatMap((group) => group.series).reduce<string[]>((longest, series) => (series.categories.length > longest.length ? series.categories : longest), [])
    const count = Math.max(labels.length, ...groups.flatMap((group) => group.series.map((series) => series.values.length)))
    if (count === 0) return
    const style = this.styled(this.base, child(child(plot, 'catAx'), 'txPr'))
    const axis = child(plot, 'valAx')
    const values = groups.flatMap((group) => group.series.flatMap((series) => series.values.filter((value) => value !== undefined)))
    const [cx, cy] = [area.x + area.width / 2, area.y + area.height / 2]
    const radius = Math.max(8, Math.min(area.width / 2 - Math.max(0, ...labels.map((label) => this.widthOf(label, style))) - 6, area.height / 2 - lineHeight(style) - 4))
    const scale = scaleOf(axis, Math.min(...values), Math.max(...values), false, radius / (style.size * 1.5))
    const spot = (index: number, value: number) => {
      const angle = (index / count) * 2 * Math.PI
      const r = (radius * Math.max(0, value - scale.min)) / (scale.max - scale.min)
      return [r * Math.sin(angle) + radius, radius - r * Math.cos(angle)] as const
    }
    const corner = { x: cx - radius, y: cy - radius }
    const ring = (value: number) => pointsPath(Array.from({ length: count }, (_, index) => spot(index, value)), true)
    const grid = this.line(child(axis, 'majorGridlines'), { color: GRAY, width: 0.75 })
    if (grid && child(axis, 'majorGridlines')) for (const tick of scale.ticks.slice(1)) this.ops.push({ op: 'path', ...corner, d: ring(tick), stroke: grid.color, line: grid.width })
    for (const group of groups) {
      const filled = child(group.node, 'radarStyle')?.attrs.val === 'filled'
      for (const series of group.series) {
        const points = series.values.map((value, index) => spot(index, value ?? 0))
        const line = filled ? this.line(series.node, null) : this.seriesLine(series)
        this.ops.push({ op: 'path', ...corner, d: pointsPath(points, true), box: { width: radius * 2, height: radius * 2 }, ...(filled && fillOf(this.fill(series.node, this.accent(series.index)))), ...(line && { stroke: line.color, line: line.width }) })
        const marker = filled ? null : this.marker(group, series)
        if (marker) for (const [x, y] of points) this.drawMarker(marker, corner.x + x, corner.y + y)
      }
    }
    for (const [index, label] of labels.entries()) {
      const angle = (index / count) * 2 * Math.PI
      const distance = radius + 4
      const [dx, dy] = [Math.sin(angle), Math.cos(angle)]
      this.centered([label], style, cx + dx * distance + dx * (this.widthOf(label, style) / 2), cy - dy * distance - dy * (lineHeight(style) / 2))
    }
    if (!isOn(axis, 'delete')) {
      const look = this.styled(this.base, child(axis, 'txPr'))
      for (const tick of scale.ticks) this.put(this.tickText(axis, tick, 'General', false), look, cx - 4, cy - (radius * (tick - scale.min)) / (scale.max - scale.min) - lineHeight(look) / 2, 'right')
    }
  }

  /* Colunas, barras, linhas, áreas, dispersão e bolhas */

  private tickText(axis: XmlNode | undefined, value: number, source: string, percent: boolean): string {
    const code = child(axis, 'numFmt')
    const format = code && code.attrs.sourceLinked !== '1' ? (code.attrs.formatCode ?? source) : percent ? '0%' : source
    return formatValue(value, format).text
  }

  private cartesian(plot: XmlNode | undefined, area: Rect): void {
    const axes = new Map((plot?.children ?? []).filter((item) => /^(cat|val|date|ser)Ax$/.test(item.name)).map((item) => [child(item, 'axId')?.attrs.val ?? '', item]))
    const horizontal = this.groups.some((group) => group.kind === 'bar' && group.horizontal)
    const scattered = this.groups.some((group) => group.kind === 'scatter' || group.kind === 'bubble')
    const stacks = this.groups.map((group) => stack(group))
    /** Qual eixo de valores cada grupo usa: o que não é o das categorias. */
    const owner = this.groups.map((group) => {
      const found = group.axes.filter((id) => axes.get(id)?.name === 'valAx')
      return (scattered ? found.at(-1) : found[0]) ?? 'valores'
    })
    const crossing = this.groups.map((group) => group.axes.find((id) => /^(cat|date)Ax$/.test(axes.get(id)?.name ?? '')) ?? (scattered ? group.axes[0] : undefined))

    const extent = (id: string): { low: number; high: number; percent: boolean; format: string } => {
      let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
      let percent = false
      let format = 'General'
      for (const [index, group] of this.groups.entries()) {
        if (owner[index] !== id) continue
        percent ||= group.percent
        if (format === 'General') format = group.series.find((series) => series.format !== 'General')?.format ?? format
        for (const spans of stacks[index] ?? [])
          for (const span of spans) {
            if (!span) continue
            low = Math.min(low, span[1])
            high = Math.max(high, span[1])
            // Barra e área partem do zero: ele conta, como no Office, quando elas empilham.
            if (group.stacked) low = Math.min(low, span[0])
          }
      }
      return { low, high, percent, format }
    }
    const styleOf = (axis: XmlNode | undefined) => this.styled(this.base, child(axis, 'txPr'))
    const valueAxes = [...new Set(owner)].map((id): ValueAxis => {
      const axis = axes.get(id)
      const { low, high, percent, format } = extent(id)
      const place = child(axis, 'axPos')?.attrs.val
      return { node: axis, id, scale: scaleOf(axis, low, high, percent, 5), format: percent ? '0%' : format, style: styleOf(axis), shown: axis !== undefined && !isOn(axis, 'delete'), far: place === 'r' || place === 't', reversed: at(axis, 'scaling', 'orientation')?.attrs.val === 'maxMin' }
    })
    const mainId = crossing.find((id) => id !== undefined) ?? ''
    const mainNode = axes.get(mainId)
    const longest = this.groups.flatMap((group) => group.series).reduce<string[]>((best, series) => (series.categories.length > best.length ? series.categories : best), [])
    const count = Math.max(1, longest.length, ...this.groups.flatMap((group) => group.series.map((series) => series.values.length)))
    const opposite = axes.get(owner[0] ?? '')
    const between = this.groups.some((group) => group.kind === 'bar') || child(opposite, 'crossBetween')?.attrs.val !== 'midCat'
    const categories: CategoryAxis = {
      node: mainNode,
      labels: Array.from({ length: count }, (_, index) => longest[index] ?? String(index + 1)),
      style: styleOf(mainNode),
      shown: mainNode !== undefined && !isOn(mainNode, 'delete'),
      far: /^[tr]$/.test(child(mainNode, 'axPos')?.attrs.val ?? ''),
      reversed: at(mainNode, 'scaling', 'orientation')?.attrs.val === 'maxMin',
      between,
    }
    /** Na dispersão, o eixo de baixo também é de valores. */
    const across: ValueAxis | null = scattered
      ? (() => {
          const xs = this.groups.flatMap((group) => group.series.flatMap((series) => this.xsOf(series).filter((value) => value !== undefined)))
          return { node: mainNode, id: mainId, scale: scaleOf(mainNode, Math.min(...xs), Math.max(...xs), false, 5), format: 'General', style: categories.style, shown: categories.shown, far: categories.far, reversed: categories.reversed }
        })()
      : null

    const titles = [...valueAxes.map((axis) => ({ axis, upright: horizontal })), { axis: categories, upright: !horizontal }].map(({ axis, upright }) => ({ axis, upright, title: this.titleOf(child(axis.node, 'title'), '', { ...this.base, bold: true }) }))
    let outer = area
    for (const { axis, upright, title } of titles) {
      if (!title || !axis.shown) continue
      const size = lineHeight(title.style) * title.lines.length
      if (upright) outer = { ...outer, y: axis.far ? outer.y + size + 4 : outer.y, height: outer.height - size - 4 }
      else outer = { ...outer, x: axis.far ? outer.x : outer.x + size + 4, width: outer.width - size - 4 }
    }

    const spot = this.manual(plot)
    const placed = spot?.width !== undefined && spot.height !== undefined && spot.x !== undefined && spot.y !== undefined ? { x: spot.x, y: spot.y, width: spot.width, height: spot.height } : null
    if (placed && !spot?.inner) outer = placed
    let inner: Rect = placed && spot?.inner ? placed : { ...outer, x: outer.x + 20, width: outer.width - 24, height: outer.height - 18 }
    const labelsShown = (axis: XmlNode | undefined) => child(axis, 'tickLblPos')?.attrs.val !== 'none'
    const rescale = () => {
      for (const axis of valueAxes) {
        const { low, high, percent } = extent(axis.id)
        axis.scale = scaleOf(axis.node, low, high, percent, horizontal ? inner.width / (this.widthOf(this.tickText(axis.node, axis.scale.max, axis.format, false), axis.style) + axis.style.size) : inner.height / (axis.style.size * 1.75))
      }
      if (across) {
        const xs = this.groups.flatMap((group) => group.series.flatMap((series) => this.xsOf(series).filter((value) => value !== undefined)))
        across.scale = scaleOf(across.node, Math.min(...xs), Math.max(...xs), false, inner.width / (this.widthOf(this.tickText(across.node, across.scale.max, 'General', false), across.style) + across.style.size))
      }
    }
    let turn: 0 | 45 | 90 = 0
    // O tamanho dos números decide a área, e a área decide quantos números cabem: três voltas bastam para acertar.
    for (let round = 0; round < 3; round += 1) {
      rescale()
      if (placed && spot?.inner) {
        turn = this.turnOf(categories, inner.width / count)
        continue
      }
      let [left, right, top, bottom] = [0, 0, 0, 0]
      for (const axis of valueAxes) {
        if (!axis.shown || !labelsShown(axis.node)) continue
        const texts = axis.scale.ticks.map((tick) => this.tickText(axis.node, tick, axis.format, false))
        const size = horizontal ? lineHeight(axis.style) + 5 : Math.max(...texts.map((text) => this.widthOf(text, axis.style))) + 7
        if (horizontal && axis.far) top += size
        else if (horizontal) bottom += size
        else if (axis.far) right += size
        else left += size
      }
      if (categories.shown && labelsShown(categories.node)) {
        let size: number
        if (horizontal) size = Math.min(outer.width * 0.45, Math.max(...categories.labels.map((label) => this.widthOf(label, categories.style)))) + 7
        else if (across) size = lineHeight(across.style) + 6
        else {
          turn = this.turnOf(categories, inner.width / count)
          const wide = Math.min(outer.height * 0.45, Math.max(...categories.labels.map((label) => this.widthOf(label, categories.style))))
          const rows = turn === 0 ? Math.max(1, ...categories.labels.map((label) => this.wrap(label, categories.style, inner.width / count).length)) : 1
          size = (turn === 90 ? wide : turn === 45 ? (wide + lineHeight(categories.style)) * 0.71 : lineHeight(categories.style) * rows) + 6
        }
        // Com valores negativos, os nomes ficam junto do zero e não pedem espaço na borda.
        const [main] = valueAxes
        const low = main && !across && main.scale.min < 0 && main.scale.max > 0 && child(categories.node, 'tickLblPos')?.attrs.val === 'nextTo'
        const spare = low ? (Math.abs(main.scale.min) / (main.scale.max - main.scale.min)) * (horizontal ? inner.width : inner.height) : 0
        size = Math.max(0, size - spare)
        if (horizontal && categories.far) right += size
        else if (horizontal) left += size
        else if (categories.far) top += size
        else bottom += size
      }
      // Metade do primeiro e do último número passa da ponta do eixo.
      const edge = lineHeight(valueAxes[0]?.style ?? this.base) / 2
      if (!horizontal) [top, bottom] = [Math.max(top, edge), Math.max(bottom, edge)]
      else right = Math.max(right, edge * 1.5)
      if (across) right = Math.max(right, edge * 1.5)
      inner = { x: outer.x + left, y: outer.y + top, width: Math.max(10, outer.width - left - Math.max(4, right)), height: Math.max(10, outer.height - top - bottom) }
    }

    const back = this.fill(plot, null)
    const border = this.line(plot, null)
    if (back || border) this.ops.push({ op: 'rect', ...inner, ...fillOf(back), ...(border && { stroke: border.color, line: border.width }) })

    /** Lugar de um valor no eixo dele: na vertical, de baixo para cima. */
    const along = (axis: ValueAxis, value: number, flat: boolean) => {
      const { min, max, log } = axis.scale
      const share = log ? (Math.log(Math.max(value, min)) - Math.log(min)) / (Math.log(max) - Math.log(min)) : (Math.min(max, Math.max(min, value)) - min) / (max - min)
      const way = axis.reversed ? 1 - share : share
      return flat ? inner.x + way * inner.width : inner.y + (1 - way) * inner.height
    }
    const slot = (horizontal ? inner.height : inner.width) / (between ? count : Math.max(1, count - 1))
    /** Começo da divisão de uma categoria; `share` anda dentro dela. */
    const categoryAt = (index: number, share = 0.5) => {
      const offset = (between ? index + share : index + share - 0.5) * slot
      const total = horizontal ? inner.height : inner.width
      // Barras deitadas começam embaixo.
      const way = categories.reversed !== horizontal ? total - offset : offset
      return (horizontal ? inner.y : inner.x) + way
    }
    const zero = (axis: ValueAxis) => along(axis, axis.scale.log ? axis.scale.min : 0, horizontal)

    /* Linhas de grade */
    for (const [index, axis] of valueAxes.entries()) {
      const grid = child(axis.node, 'majorGridlines')
      const line = grid && this.line(grid, { color: GRAY, width: 0.75 })
      if (!line || (index > 0 && !axis.shown)) continue
      for (const tick of axis.scale.ticks) this.rule(horizontal, along(axis, tick, horizontal), inner, line)
    }
    const grid = child(categories.node, 'majorGridlines')
    const gridLine = grid && this.line(grid, { color: GRAY, width: 0.75 })
    if (gridLine && across) for (const tick of across.scale.ticks) this.rule(true, along(across, tick, true), inner, gridLine)
    else if (gridLine) for (let index = 0; index <= count - (between ? 0 : 1); index += 1) this.rule(!horizontal, categoryAt(index, between ? 0 : 0.5), inner, gridLine)

    /* Séries, com as áreas por baixo e as linhas por cima */
    const labels: Array<() => void> = []
    const order = ['area', 'bar', 'line', 'scatter', 'bubble']
    for (const [index, group] of [...this.groups.entries()].toSorted(([, one], [, other]) => order.indexOf(one.kind) - order.indexOf(other.kind))) {
      const axis = valueAxes.find((item) => item.id === owner[index])
      const spans = stacks[index]
      if (!axis || !spans) continue
      if (group.kind === 'bar') this.bars(group, spans, slot, categoryAt, (value) => along(axis, value, horizontal), labels)
      else if (group.kind === 'scatter' || group.kind === 'bubble') {
        if (across) this.dots(group, inner, (value) => along(across, value, true), (value) => along(axis, value, false), labels)
      } else this.lines(group, spans, (point) => categoryAt(point), (value) => along(axis, value, false), zero(axis), labels)
    }

    /* Eixos */
    const [main] = valueAxes
    for (const axis of valueAxes) {
      if (!axis.shown) continue
      const edge = horizontal ? (axis.far ? inner.y : inner.y + inner.height) : axis.far ? inner.x + inner.width : inner.x
      this.valueAxis(axis, horizontal, edge, inner, (value) => along(axis, value, horizontal), labelsShown(axis.node))
    }
    if (across?.shown) {
      const y = main && main.scale.min < 0 && main.scale.max > 0 ? along(main, 0, false) : across.far ? inner.y : inner.y + inner.height
      this.valueAxis(across, true, y, inner, (value) => along(across, value, true), labelsShown(across.node))
    } else if (categories.shown && main) this.categoryAxis(categories, horizontal, zero(main), inner, turn, slot, categoryAt, labelsShown(categories.node))
    for (const label of labels) label()

    /* Títulos dos eixos */
    for (const { axis, upright, title } of titles) {
      if (!title || !axis.shown) continue
      const size = lineHeight(title.style) * title.lines.length
      if (upright) this.centered(title.lines, title.style, inner.x + inner.width / 2, axis.far ? area.y + size / 2 : area.y + area.height - size / 2)
      else this.centered(title.lines, title.style, axis.far ? area.x + area.width - size / 2 : area.x + size / 2, inner.y + inner.height / 2, -90)
    }
  }

  private xsOf(series: Series): Array<number | undefined> {
    return series.xs.some((value) => value !== undefined) ? series.xs : series.values.map((_, index) => index + 1)
  }

  /** Linha de um lado a outro da área: em pé (`upright`, em x) ou deitada (em y). */
  private rule(upright: boolean, place: number, area: Rect, line: Line): void {
    const { color, width, dash } = line
    this.ops.push({ op: 'line', ...(upright ? { x1: place, x2: place, y1: area.y, y2: area.y + area.height } : { x1: area.x, x2: area.x + area.width, y1: place, y2: place }), color, width, ...(dash && { dash }) })
  }

  /** Nomes que não cabem lado a lado, nem quebrados em linhas, giram. */
  private turnOf(axis: CategoryAxis, slot: number): 0 | 45 | 90 {
    const written = num(find(child(axis.node, 'txPr'), 'bodyPr')?.attrs.rot)
    if (written !== undefined && Math.abs(written) <= 90 * 60_000) return Math.abs(written) > 75 * 60_000 ? 90 : Math.abs(written) > 15 * 60_000 ? 45 : 0
    const words = axis.labels.flatMap((label) => label.split(/\s+/))
    const fits = Math.max(0, ...words.map((word) => this.widthOf(word, axis.style))) <= slot - 2 && Math.max(...axis.labels.map((label) => this.wrap(label, axis.style, slot).length)) <= 3
    return fits ? 0 : slot > lineHeight(axis.style) * 1.4 ? 45 : 90
  }

  private valueAxis(axis: ValueAxis, flat: boolean, edge: number, area: Rect, place: (value: number) => number, labelled: boolean): void {
    const line = this.line(axis.node, { color: GRAY, width: 0.75 })
    if (line) this.rule(!flat, edge, area, line)
    const outward = axis.far === flat ? -1 : 1
    for (const tick of axis.scale.ticks) {
      const spot = place(tick)
      this.tick(axis.node, !flat, spot, edge, flat ? outward : -outward, line)
      if (!labelled) continue
      const text = this.tickText(axis.node, tick, axis.format, false)
      if (flat) this.put(text, axis.style, spot, axis.far ? edge - lineHeight(axis.style) - 5 : edge + 5, 'center')
      else this.put(text, axis.style, axis.far ? edge + 6 : edge - 6, spot - lineHeight(axis.style) / 2, axis.far ? 'left' : 'right')
    }
  }

  /** Risquinho da divisão, para fora, para dentro ou dos dois lados do eixo. */
  private tick(axis: XmlNode | undefined, flat: boolean, spot: number, edge: number, outward: number, line: Line | null): void {
    const kind = child(axis, 'majorTickMark')?.attrs.val ?? 'out'
    if (!line || kind === 'none') return
    const [from, to] = [kind === 'out' ? 0 : -4 * outward, kind === 'in' ? 0 : 4 * outward]
    this.ops.push({ op: 'line', ...(flat ? { x1: edge + from, x2: edge + to, y1: spot, y2: spot } : { x1: spot, x2: spot, y1: edge + from, y2: edge + to }), color: line.color, width: line.width })
  }

  private categoryAxis(axis: CategoryAxis, horizontal: boolean, edge: number, area: Rect, turn: 0 | 45 | 90, slot: number, place: (index: number, share?: number) => number, labelled: boolean): void {
    const line = this.line(axis.node, { color: GRAY, width: 0.75 })
    if (line) this.rule(horizontal, edge, area, line)
    const count = axis.labels.length
    const outward = axis.far === horizontal ? 1 : -1
    if (slot > 3) for (let index = 0; index <= count - (axis.between ? 0 : 1); index += 1) this.tick(axis.node, horizontal, place(index, axis.between ? 0 : 0.5), edge, horizontal ? outward : -outward, line)
    if (!labelled) return
    const { style } = axis
    const height = lineHeight(style)
    const position = child(axis.node, 'tickLblPos')?.attrs.val ?? 'nextTo'
    const far = position === 'high' ? !axis.far : axis.far
    const start = position === 'nextTo' ? edge : horizontal ? (far ? area.x + area.width : area.x) : far ? area.y : area.y + area.height
    const asked = num(child(axis.node, 'tickLblSkip')?.attrs.val)
    // Nomes demais para o espaço: um a cada tantos.
    const skip = Math.max(1, asked ?? Math.ceil((turn === 0 && !horizontal ? 1 : height * 0.95) / Math.max(0.01, slot)))
    for (let index = 0; index < count; index += skip) {
      const label = axis.labels[index] ?? ''
      const middle = place(index)
      if (horizontal) {
        this.put(this.clipped(label, style, area.width), style, far ? start + 6 : start - 6, middle - height / 2, far ? 'left' : 'right')
        continue
      }
      if (turn === 0) {
        const lines = this.wrap(label, style, slot * skip)
        for (const [row, text] of lines.entries()) this.put(text, style, middle, far ? start - 5 - height * (lines.length - row) : start + 5 + height * row, 'center')
        continue
      }
      // Girado, o fim do nome encosta na divisão dele.
      const text = this.clipped(label, style, area.height)
      const width = this.widthOf(text, style)
      const angle = (turn * Math.PI) / 180
      const reach = width / 2 + 1
      this.centered([text], style, middle - (far ? -1 : 1) * Math.cos(angle) * reach, start + (far ? -1 : 1) * (5 + Math.sin(angle) * reach + (turn === 45 ? height * 0.35 : 0)), -turn)
    }
  }

  private bars(group: ChartGroup, spans: ReturnType<typeof stack>, slot: number, categoryAt: (index: number, share: number) => number, place: (value: number) => number, labels: Array<() => void>): void {
    const overlap = Math.min(100, Math.max(-100, num(child(group.node, 'overlap')?.attrs.val) ?? (group.stacked ? 100 : 0))) / 100
    const gap = Math.min(500, Math.max(0, num(child(group.node, 'gapWidth')?.attrs.val) ?? 150)) / 100
    const lanes = group.stacked ? 1 : Math.max(1, group.series.length)
    /** Largura de cada barra, em frações da divisão. */
    const share = 1 / (lanes - (lanes - 1) * overlap + gap)
    for (const [order, series] of group.series.entries()) {
      const start = (gap / 2) * share + (group.stacked ? 0 : order * share * (1 - overlap))
      for (const [point, span] of (spans[order] ?? []).entries()) {
        if (!span) continue
        const [a, b] = [categoryAt(point, start), categoryAt(point, start + share)]
        const [from, to] = [place(span[0]), place(span[1])]
        const [low, size] = [Math.min(a, b), Math.max(0.2, Math.min(slot, Math.abs(b - a)))]
        const rect = group.horizontal ? { x: Math.min(from, to), y: low, width: Math.abs(to - from), height: size } : { x: low, y: Math.min(from, to), width: size, height: Math.abs(to - from) }
        const line = this.pointLine(series, point)
        const paint = this.pointFill(group, series, point)
        if (paint || line) this.ops.push({ op: 'rect', ...rect, ...fillOf(paint), ...(line && { stroke: line.color, line: line.width }) })
        const label = this.labelText(group, series, point, 0)
        if (!label) continue
        labels.push(() => {
          const half = group.horizontal ? this.widthOf(label.text, label.style) / 2 : lineHeight(label.style) / 2
          const where = label.place || (group.stacked ? 'ctr' : 'outEnd')
          const way = (group.horizontal ? to >= from : to <= from) ? 1 : -1
          const forward = group.horizontal ? way : -way
          const spot = where === 'ctr' ? (from + to) / 2 : where === 'inEnd' ? to - forward * (half + 2) : where === 'inBase' ? from + forward * (half + 2) : to + forward * (half + 2)
          this.centered([label.text], label.style, group.horizontal ? spot : low + size / 2, group.horizontal ? low + size / 2 : spot)
        })
      }
    }
  }

  private lines(group: ChartGroup, spans: ReturnType<typeof stack>, categoryAt: (index: number) => number, place: (value: number) => number, zero: number, labels: Array<() => void>): void {
    const blanks = at(this.space, 'chart', 'dispBlanksAs')?.attrs.val ?? 'gap'
    // Áreas soltas: a primeira fica atrás, como no Office.
    for (const [order, series] of group.series.entries()) {
      const list = spans[order] ?? []
      const runs: Array<Array<readonly [number, number, number]>> = [[]]
      for (const [point, span] of list.entries()) {
        if (span) runs.at(-1)?.push([categoryAt(point), place(span[1]), group.stacked ? place(span[0]) : zero])
        else if (blanks === 'zero' || group.kind === 'area') runs.at(-1)?.push([categoryAt(point), zero, zero])
        else if (blanks === 'gap') runs.push([])
      }
      for (const run of runs) {
        if (run.length === 0) continue
        const top = run.map(([x, y]) => [x, y] as const)
        if (group.kind === 'area') {
          const bottom = run.map(([x, , y]) => [x, y] as const).toReversed()
          const all = [...top, ...bottom]
          const [left, high] = [Math.min(...all.map(([x]) => x)), Math.min(...all.map(([, y]) => y))]
          const line = this.line(series.node, null)
          this.ops.push({ op: 'path', x: left, y: high, d: pointsPath(all.map(([x, y]) => [x - left, y - high] as const), true), box: { width: Math.max(...all.map(([x]) => x)) - left, height: Math.max(...all.map(([, y]) => y)) - high }, ...fillOf(this.fill(series.node, this.accent(series.index))), ...(line && { stroke: line.color, line: line.width }) })
        } else if (run.length > 1) this.trace(top, series)
      }
      for (const [point, span] of list.entries()) {
        if (!span) continue
        const [x, y] = [categoryAt(point), place(span[1])]
        const marker = group.kind === 'line' ? this.marker(group, series, point) : null
        if (marker) this.drawMarker(marker, x, y)
        this.pointLabel(group, series, point, x, group.kind === 'area' ? (y + (group.stacked ? place(span[0]) : zero)) / 2 : y, marker?.size ?? 0, labels)
      }
    }
  }

  private trace(points: ReadonlyArray<readonly [number, number]>, series: Series): void {
    const line = this.seriesLine(series)
    if (!line) return
    const smooth = child(series.node, 'smooth')
    this.ops.push({ op: 'path', x: 0, y: 0, d: smooth && smooth.attrs.val !== '0' ? smoothPath(points) : pointsPath(points), stroke: line.color, line: line.width, ...(line.dash && { dash: line.dash }) })
  }

  private pointLabel(group: ChartGroup, series: Series, point: number, x: number, y: number, size: number, labels: Array<() => void>): void {
    const label = this.labelText(group, series, point, 0)
    if (!label) return
    labels.push(() => {
      const [half, tall] = [this.widthOf(label.text, label.style) / 2, lineHeight(label.style) / 2]
      const away = size / 2 + 3
      const place = label.place || (group.kind === 'area' ? 'ctr' : 'r')
      this.centered([label.text], label.style, place === 'r' ? x + away + half : place === 'l' ? x - away - half : x, place === 't' ? y - away - tall : place === 'b' ? y + away + tall : y)
    })
  }

  private dots(group: ChartGroup, area: Rect, across: (value: number) => number, up: (value: number) => number, labels: Array<() => void>): void {
    const largest = Math.max(0, ...group.series.flatMap((series) => series.sizes.map((value) => Math.abs(value ?? 0))))
    const biggest = (Math.min(area.width, area.height) / 4) * ((num(child(group.node, 'bubbleScale')?.attrs.val) ?? 100) / 100)
    for (const series of group.series) {
      const xs = this.xsOf(series)
      const points = series.values.flatMap((value, point) => {
        const x = xs[point]
        return value === undefined || x === undefined ? [] : [{ point, x: across(x), y: up(value) }]
      })
      if (group.kind === 'scatter' && points.length > 1) this.trace(points.map(({ x, y }) => [x, y] as const), series)
      for (const { point, x, y } of points) {
        let size = 0
        if (group.kind === 'bubble') {
          size = largest > 0 ? Math.sqrt(Math.abs(series.sizes[point] ?? 0) / largest) * biggest : 6
          const line = this.pointLine(series, point)
          this.ops.push({ op: 'ellipse', x: x - size / 2, y: y - size / 2, width: size, height: size, ...fillOf(this.pointFill(group, series, point)), ...(line && { stroke: line.color, line: line.width }) })
        } else {
          const marker = this.marker(group, series, point)
          size = marker?.size ?? 0
          if (marker) this.drawMarker(marker, x, y)
        }
        this.pointLabel(group, series, point, x, y, size, labels)
      }
    }
  }
}

/**
 * As operações do gráfico no lugar pedido, ou `null` quando é de um tipo que não desenhamos. `framed`: fundo branco e
 * contorno quando o arquivo não diz nada, como no Excel e no Word (no PowerPoint, o gráfico é transparente).
 */
export function drawChart(space: XmlNode, place: Rect, theme: Theme, measure: Measure, framed: boolean): Op[] | null {
  if (!isDrawable(space) || place.width < 20 || place.height < 20) return null
  return new ChartPainter(space, place, theme, measure).paint(framed)
}
