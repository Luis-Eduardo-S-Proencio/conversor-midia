/** Da apresentação do PowerPoint às páginas: cada slide, com o que herda do layout e do mestre. */
import { drawChart } from './chart'
import type { PartReader } from './docx-read'
import type { Measure, Op, OpsPage } from './ops'
import { openPart, type Part } from './package'
import { dashOf, fillOf, shapeOf, Theme, type Paint, type Shape } from './pptx-theme'
import { drawLine, fontOf, layoutText, type InlineItem, type LineRule, type RunStyle, type TextLine } from './text-layout'
import { at, child, childrenOf, find, flag, num, type XmlNode } from './xml'

export interface PptxResult {
  pages: OpsPage[]
  images: string[]
  /** Gráficos e vídeos que não são levados. */
  skipped: number
}

const pt = (value: string | undefined) => (num(value) ?? 0) / 12700

interface Box {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  flipH: boolean
  flipV: boolean
}

interface Transform {
  dx: number
  dy: number
  sx: number
  sy: number
}

const IDENTITY: Transform = { dx: 0, dy: 0, sx: 1, sy: 1 }

function readBox(xfrm: XmlNode | undefined): Box | null {
  const off = child(xfrm, 'off')
  const ext = child(xfrm, 'ext')
  if (!off || !ext) return null
  return { x: pt(off.attrs.x), y: pt(off.attrs.y), width: pt(ext.attrs.cx), height: pt(ext.attrs.cy), rotation: (num(xfrm?.attrs.rot) ?? 0) / 60_000, flipH: xfrm?.attrs.flipH === '1', flipV: xfrm?.attrs.flipV === '1' }
}

interface Level {
  marL: number
  indent: number
  align: 'left' | 'center' | 'right' | 'justify'
  before: { points?: number; percent?: number }
  after: { points?: number; percent?: number }
  spacing: LineRule
  bullet: { kind: 'none' } | { kind: 'char'; char: string; symbol: boolean } | { kind: 'number'; type: string; start: number }
  bulletColor?: string
  bulletSize?: number
  bulletFont?: string
  run: RunStyle
}

const SYMBOLS: Record<string, string> = { '§': '▪', 'Ø': '➢', 'ü': '✓', 'v': '❖', 'q': '❑', 'n': '■', 'o': '○', '·': '•', 'l': '●', '': '•' }

class Deck {
  private readonly read: PartReader
  private readonly measure: Measure
  private readonly images = new Set<string>()
  private skipped = 0
  private readonly cache = new Map<string, Part | null>()
  private defaults: XmlNode | undefined

  constructor(read: PartReader, measure: Measure) {
    this.read = read
    this.measure = measure
  }

  private part(path: string): Part | null {
    const known = this.cache.get(path)
    if (known !== undefined) return known
    const part = openPart(this.read, path)
    this.cache.set(path, part)
    return part
  }

  private related(part: Part | null, type: string): Part | null {
    const path = part?.relations.get(`type:${type}`)
    return path === undefined ? null : this.part(path)
  }

  layout(): PptxResult {
    const deck = this.part('ppt/presentation.xml')
    if (!deck) throw new Error('Sem ppt/presentation.xml')
    const size = child(deck.root, 'sldSz')
    const width = pt(size?.attrs.cx) || 960
    const height = pt(size?.attrs.cy) || 540
    this.defaults = child(deck.root, 'defaultTextStyle')
    const pages = childrenOf(child(deck.root, 'sldIdLst'), 'sldId').flatMap((node) => {
      const path = deck.relations.get(node.attrs['r:id'] ?? '')
      const slide = path === undefined ? null : this.part(path)
      return slide && slide.root.attrs.show !== '0' ? [this.slide(slide, width, height)] : []
    })
    return { pages, images: [...this.images], skipped: this.skipped }
  }

  private slide(slide: Part, width: number, height: number): OpsPage {
    const layout = this.related(slide, 'slideLayout')
    const master = this.related(layout, 'slideMaster')
    const theme = new Theme(this.related(master, 'theme')?.root ?? null, child(master?.root, 'clrMap'))
    const painter = new SlidePainter(theme, { slide, layout, master }, this.measure, this.defaults, (part, id) => this.image(part, id), () => {
      this.skipped += 1
    }, (path) => this.part(path))
    const ops: Op[] = []
    for (const part of [slide, layout, master]) {
      const bg = at(part?.root, 'cSld', 'bg')
      if (!part || !bg) continue
      painter.background(bg, part, width, height, ops)
      break
    }
    if (ops.length === 0) ops.push({ op: 'rect', x: 0, y: 0, width, height, fill: '#ffffff' })
    const showMaster = slide.root.attrs.showMasterSp !== '0'
    if (showMaster && master && layout?.root.attrs.showMasterSp !== '0') painter.tree(master, IDENTITY, ops, true)
    if (showMaster && layout) painter.tree(layout, IDENTITY, ops, true)
    painter.tree(slide, IDENTITY, ops, false)
    return { width, height, ops }
  }

  private image(part: Part, id: string | undefined): string | null {
    const path = id === undefined ? undefined : part.relations.get(id)
    if (path === undefined) return null
    this.images.add(path)
    return path
  }
}

interface Parts {
  slide: Part
  layout: Part | null
  master: Part | null
}

class SlidePainter {
  private readonly theme: Theme
  private readonly parts: Parts
  private readonly measure: Measure
  private readonly defaults: XmlNode | undefined
  private readonly image: (part: Part, id: string | undefined) => string | null
  private readonly skip: () => void
  private readonly open: (path: string) => Part | null
  /** Gráfico sem cor de fundo escrita ganha papel branco e contorno (no Excel) ou fica transparente (no PowerPoint). */
  private readonly framed: boolean

  constructor(theme: Theme, parts: Parts, measure: Measure, defaults: XmlNode | undefined, image: (part: Part, id: string | undefined) => string | null, skip: () => void, open: (path: string) => Part | null, framed = false) {
    this.theme = theme
    this.parts = parts
    this.measure = measure
    this.defaults = defaults
    this.image = image
    this.skip = skip
    this.open = open
    this.framed = framed
  }

  background(bg: XmlNode, part: Part, width: number, height: number, ops: Op[]): void {
    const properties = child(bg, 'bgPr')
    const picture = find(child(properties, 'blipFill'), 'blip')
    if (picture) {
      const image = this.image(part, picture.attrs['r:embed'])
      if (image) {
        ops.push({ op: 'image', x: 0, y: 0, width, height, image })
        return
      }
    }
    const paint = properties ? this.theme.fill(properties) : this.theme.paint(child(bg, 'bgRef'))
    ops.push({ op: 'rect', x: 0, y: 0, width, height, fill: '#ffffff', ...fillOf(paint) })
  }

  tree(part: Part, transform: Transform, ops: Op[], inherited: boolean): void {
    this.shapes(at(part.root, 'cSld', 'spTree')?.children ?? [], part, transform, ops, inherited)
  }

  shapes(nodes: readonly XmlNode[], part: Part, transform: Transform, ops: Op[], inherited: boolean): void {
    for (const node of nodes) {
      const placeholder = find(node, 'nvPr') && find(find(node, 'nvPr'), 'ph')
      // Os espaços reservados do layout e do mestre são modelos, não desenho.
      if (inherited && placeholder) continue
      if (find(node, 'cNvPr')?.attrs.hidden === '1') continue
      switch (node.name) {
        case 'sp':
        case 'cxnSp':
          this.shape(node, part, transform, ops, placeholder)
          break
        case 'pic':
          this.picture(node, part, transform, ops, placeholder)
          break
        case 'grpSp':
          this.group(node, part, transform, ops, inherited)
          break
        case 'graphicFrame':
          this.frame(node, part, transform, ops, placeholder)
          break
        case 'AlternateContent':
          this.shapes((child(node, 'Fallback') ?? child(node, 'Choice'))?.children ?? [], part, transform, ops, inherited)
          break
        default:
          break
      }
    }
  }

  private place(box: Box, { dx, dy, sx, sy }: Transform): Box {
    return { ...box, x: box.x * sx + dx, y: box.y * sy + dy, width: box.width * sx, height: box.height * sy }
  }

  private group(node: XmlNode, part: Part, transform: Transform, ops: Op[], inherited: boolean): void {
    const xfrm = at(node, 'grpSpPr', 'xfrm')
    const outer = readBox(xfrm)
    const chOff = child(xfrm, 'chOff')
    const chExt = child(xfrm, 'chExt')
    if (!outer || !chOff || !chExt) {
      this.shapes(node.children, part, transform, ops, inherited)
      return
    }
    const box = this.place(outer, transform)
    const sx = pt(chExt.attrs.cx) > 0 ? box.width / pt(chExt.attrs.cx) : 1
    const sy = pt(chExt.attrs.cy) > 0 ? box.height / pt(chExt.attrs.cy) : 1
    const inner: Op[] = []
    this.shapes(node.children, part, { dx: box.x - pt(chOff.attrs.x) * sx, dy: box.y - pt(chOff.attrs.y) * sy, sx, sy }, inner, inherited)
    this.wrap(box, inner, ops)
  }

  private wrap(box: Box, inner: Op[], ops: Op[]): void {
    if (box.rotation === 0 && !box.flipH && !box.flipV) ops.push(...inner)
    else ops.push({ op: 'group', cx: box.x + box.width / 2, cy: box.y + box.height / 2, rotation: box.rotation, flipH: box.flipH, flipV: box.flipV, ops: inner })
  }

  /** O mesmo espaço reservado no layout e no mestre. */
  private inheritance(placeholder: XmlNode | undefined): XmlNode[] {
    if (!placeholder) return []
    const type = placeholder.attrs.type ?? 'body'
    const { idx } = placeholder.attrs
    const search = (part: Part | null, byIndex: boolean): XmlNode | undefined => {
      const shapes = at(part?.root, 'cSld', 'spTree')?.children ?? []
      const marks = shapes.flatMap((node) => {
        const ph = find(find(node, 'nvPr'), 'ph')
        return ph ? [{ node, ph }] : []
      })
      const same = (a: string, b: string) => a === b || (/^(title|ctrTitle)$/.test(a) && /^(title|ctrTitle)$/.test(b)) || (/^(body|subTitle|obj)$/.test(a) && /^(body|subTitle|obj)$/.test(b))
      return (
        (byIndex && idx !== undefined ? marks.find((mark) => mark.ph.attrs.idx === idx)?.node : undefined) ??
        marks.find((mark) => (mark.ph.attrs.type ?? 'body') === type)?.node ??
        marks.find((mark) => same(mark.ph.attrs.type ?? 'body', type))?.node
      )
    }
    return [search(this.parts.layout, true), search(this.parts.master, false)].filter((node): node is XmlNode => node !== undefined)
  }

  private boxOf(node: XmlNode, placeholder: XmlNode | undefined, transform: Transform): Box | null {
    const own = readBox(at(node, 'spPr', 'xfrm'))
    if (own) return this.place(own, transform)
    for (const parent of this.inheritance(placeholder)) {
      const box = readBox(at(parent, 'spPr', 'xfrm'))
      if (box) return box
    }
    return null
  }

  private shape(node: XmlNode, part: Part, transform: Transform, ops: Op[], placeholder: XmlNode | undefined): void {
    const box = this.boxOf(node, placeholder, transform)
    if (!box) return
    const chain = [node, ...this.inheritance(placeholder)]
    const spPr = child(node, 'spPr')
    const style = child(node, 'style')
    const styleColor = (name: string) => this.theme.paint(child(style, name))
    let fill: Paint | null | undefined
    for (const item of chain) {
      fill = this.theme.fill(child(item, 'spPr'))
      if (fill !== undefined) break
    }
    if (fill === undefined && style && (num(child(style, 'fillRef')?.attrs.idx) ?? 0) > 0) fill = styleColor('fillRef')
    const lineNode = chain.map((item) => at(item, 'spPr', 'ln')).find(Boolean)
    let stroke = this.theme.fill(lineNode)
    if (stroke === undefined && style && (num(child(style, 'lnRef')?.attrs.idx) ?? 0) > 0) stroke = styleColor('lnRef')
    const line = lineNode?.attrs.w === undefined ? 1 : pt(lineNode.attrs.w)
    const inner: Op[] = []
    const picture = find(child(spPr, 'blipFill'), 'blip')
    const geometry = shapeOf(chain.map((item) => child(item, 'spPr')).find((item) => child(item, 'prstGeom') ?? child(item, 'custGeom')), box.width, box.height)
    const dash = dashOf(lineNode, line)
    const paint = { ...fillOf(fill), ...(stroke && { stroke: stroke.color, line, ...dash }) }
    if (picture) {
      const image = this.image(part, picture.attrs['r:embed'])
      if (image) inner.push({ op: 'image', x: box.x, y: box.y, width: box.width, height: box.height, image })
    } else if (geometry.kind === 'line') {
      if (stroke) {
        if (geometry.d === undefined) inner.push({ op: 'line', x1: box.x, y1: box.y, x2: box.x + box.width, y2: box.y + box.height, color: stroke.color, width: line, ...dash })
        else inner.push({ op: 'path', x: box.x, y: box.y, d: geometry.d, stroke: stroke.color, line, ...dash })
        this.arrow(lineNode, box, geometry.near, stroke.color, line, inner)
      }
    } else if (fill || stroke) {
      if (geometry.kind === 'path') inner.push({ op: 'path', x: box.x, y: box.y, d: geometry.d, box: { width: box.width, height: box.height }, ...paint })
      else inner.push({ op: geometry.kind, x: box.x, y: box.y, width: box.width, height: box.height, ...paint })
    }
    const body = child(node, 'txBody')
    const texts: Op[] = []
    if (body) this.text(body, chain, box, placeholder, texts, styleColor('fontRef')?.color)
    // O texto gira com a forma, mas não fica espelhado.
    if (box.flipH || box.flipV) {
      this.wrap(box, inner, ops)
      this.wrap({ ...box, flipH: false, flipV: false }, texts, ops)
    } else this.wrap(box, [...inner, ...texts], ops)
  }

  private arrow(node: XmlNode | undefined, box: Box, near: Extract<Shape, { kind: 'line' }>['near'], color: string, width: number, ops: Op[]): void {
    const [afterStart, beforeEnd] = near ?? [[box.width, box.height], [0, 0]]
    const ends = [[child(node, 'tailEnd'), box.x + box.width, box.y + box.height, box.x + beforeEnd[0], box.y + beforeEnd[1]], [child(node, 'headEnd'), box.x, box.y, box.x + afterStart[0], box.y + afterStart[1]]] as const
    for (const [end, x, y, fromX, fromY] of ends) {
      if (!end || !end.attrs.type || end.attrs.type === 'none') continue
      const angle = Math.atan2(y - fromY, x - fromX)
      const size = Math.max(5, width * 4)
      const corner = (side: number) => `${(Math.cos(angle + Math.PI + side * 0.4) * size).toFixed(2)} ${(Math.sin(angle + Math.PI + side * 0.4) * size).toFixed(2)}`
      ops.push({ op: 'path', x, y, d: `M 0 0 L ${corner(1)} L ${corner(-1)} Z`, fill: color })
    }
  }

  private picture(node: XmlNode, part: Part, transform: Transform, ops: Op[], placeholder: XmlNode | undefined): void {
    const box = this.boxOf(node, placeholder, transform)
    const blip = at(node, 'blipFill', 'blip')
    const image = box ? this.image(part, blip?.attrs['r:embed']) : null
    if (!box || !image) return
    const rect = at(node, 'blipFill', 'srcRect')?.attrs ?? {}
    const share = (name: string) => Math.min(0.95, Math.max(0, (num(rect[name]) ?? 0) / 100_000))
    const crop = { left: share('l'), top: share('t'), right: share('r'), bottom: share('b') }
    const cropped = crop.left + crop.top + crop.right + crop.bottom > 0
    const inner: Op[] = [{ op: 'image', x: box.x, y: box.y, width: box.width, height: box.height, image, ...(cropped && { crop }) }]
    const stroke = this.theme.fill(at(node, 'spPr', 'ln'))
    if (stroke) inner.push({ op: 'rect', x: box.x, y: box.y, width: box.width, height: box.height, stroke: stroke.color, line: pt(at(node, 'spPr', 'ln')?.attrs.w) || 1 })
    this.wrap(box, inner, ops)
  }

  private frame(node: XmlNode, part: Part, transform: Transform, ops: Op[], placeholder: XmlNode | undefined): void {
    const raw = readBox(child(node, 'xfrm'))
    const box = raw ? this.place(raw, transform) : this.boxOf(node, placeholder, transform)
    if (!box) return
    const data = at(node, 'graphic', 'graphicData')
    const table = child(data, 'tbl')
    if (table) {
      this.table(table, box, ops)
      return
    }
    // SmartArt: o PowerPoint guarda também o desenho pronto.
    const drawing = [...part.relations.entries()].find(([id, path]) => !id.startsWith('type:') && /diagrams\/drawing\d*\.xml$/.test(path))?.[1]
    const diagram = /diagram/.test(data?.attrs.uri ?? '') && drawing !== undefined ? this.open(drawing) : null
    const shapes = diagram ? child(diagram.root, 'spTree')?.children : undefined
    if (diagram && shapes) {
      this.shapes(shapes, diagram, { dx: box.x, dy: box.y, sx: 1, sy: 1 }, ops, false)
      return
    }
    const chart = part.relations.get(child(data, 'chart')?.attrs['r:id'] ?? '')
    const space = chart === undefined ? null : this.open(chart)
    const drawn = space && drawChart(space.root, box, this.theme, this.measure, this.framed)
    if (drawn) {
      ops.push(...drawn)
      return
    }
    const fallback = find(data, 'pic')
    if (fallback) this.picture(fallback, part, transform, ops, undefined)
    else this.skip()
  }

  /* Texto */

  private applyRun(style: RunStyle, rPr: XmlNode | undefined): RunStyle {
    if (!rPr) return style
    const next = { ...style }
    if (rPr.attrs.sz !== undefined) next.size = (num(rPr.attrs.sz) ?? 1800) / 100
    if (rPr.attrs.b !== undefined) next.bold = rPr.attrs.b === '1' || rPr.attrs.b === 'true'
    if (rPr.attrs.i !== undefined) next.italic = rPr.attrs.i === '1' || rPr.attrs.i === 'true'
    if (rPr.attrs.u !== undefined) next.underline = rPr.attrs.u !== 'none'
    if (rPr.attrs.strike !== undefined) next.strike = rPr.attrs.strike !== 'noStrike'
    if (rPr.attrs.cap !== undefined) next.caps = rPr.attrs.cap !== 'none'
    const baseline = num(rPr.attrs.baseline)
    if (baseline !== undefined) next.vertical = baseline > 0 ? 'super' : baseline < 0 ? 'sub' : undefined
    const face = this.theme.font(child(rPr, 'latin')?.attrs.typeface)
    if (face) next.family = face
    const paint = this.theme.fill(rPr)
    if (paint) next.color = paint.color
    const highlight = this.theme.paint(child(rPr, 'highlight'))
    if (highlight) next.highlight = highlight.color
    return next
  }

  private applyLevel(level: Level, pPr: XmlNode | undefined): Level {
    if (!pPr) return level
    const next: Level = { ...level, run: this.applyRun(level.run, child(pPr, 'defRPr')) }
    if (pPr.attrs.marL !== undefined) next.marL = pt(pPr.attrs.marL)
    if (pPr.attrs.indent !== undefined) next.indent = pt(pPr.attrs.indent)
    if (pPr.attrs.algn !== undefined) next.align = ({ ctr: 'center', r: 'right', just: 'justify', dist: 'justify' } as const)[pPr.attrs.algn as 'ctr' | 'r' | 'just' | 'dist'] ?? 'left'
    const gap = (node: XmlNode | undefined) => {
      const points = num(child(node, 'spcPts')?.attrs.val)
      const percent = num(child(node, 'spcPct')?.attrs.val?.replace('%', '000'))
      return points !== undefined ? { points: points / 100 } : percent !== undefined ? { percent: percent / 100_000 } : undefined
    }
    next.before = gap(child(pPr, 'spcBef')) ?? next.before
    next.after = gap(child(pPr, 'spcAft')) ?? next.after
    const spacing = gap(child(pPr, 'lnSpc'))
    if (spacing && 'points' in spacing && spacing.points !== undefined) next.spacing = { rule: 'exact', points: spacing.points }
    else if (spacing && 'percent' in spacing && spacing.percent !== undefined) next.spacing = { rule: 'auto', factor: spacing.percent }
    for (const node of pPr.children) {
      if (node.name === 'buNone') next.bullet = { kind: 'none' }
      else if (node.name === 'buChar') next.bullet = { kind: 'char', char: node.attrs.char ?? '•', symbol: /wingdings|symbol|webdings/i.test(child(pPr, 'buFont')?.attrs.typeface ?? '') }
      else if (node.name === 'buAutoNum') next.bullet = { kind: 'number', type: node.attrs.type ?? 'arabicPeriod', start: num(node.attrs.startAt) ?? 1 }
      else if (node.name === 'buClr') next.bulletColor = this.theme.paint(node)?.color
      else if (node.name === 'buFont') next.bulletFont = this.theme.font(node.attrs.typeface)
      else if (node.name === 'buSzPct') next.bulletSize = (num(node.attrs.val) ?? 100_000) / 100_000
    }
    return next
  }

  private levels(chain: readonly XmlNode[], placeholder: XmlNode | undefined, color: string | undefined): (index: number) => Level {
    const type = placeholder?.attrs.type ?? (placeholder ? 'body' : undefined)
    const styles = child(this.parts.master?.root, 'txStyles')
    const family = type === undefined ? 'otherStyle' : /title/i.test(type) && type !== 'subTitle' ? 'titleStyle' : /^(body|subTitle|obj)$/.test(type) ? 'bodyStyle' : 'otherStyle'
    // Em caixa comum, o PowerPoint segue o padrão da apresentação, e não o "otherStyle" do mestre.
    const common = type === undefined ? [child(styles, family), this.defaults] : [this.defaults, child(styles, family)]
    const sources = [...common, ...chain.toReversed().map((node) => at(node, 'txBody', 'lstStyle'))]
    return (index) => {
      const dark = this.theme.paint({ name: 'x', attrs: {}, text: '', children: [{ name: 'schemeClr', attrs: { val: 'tx1' }, text: '', children: [] }] })?.color ?? '#000000'
      let level: Level = { marL: 0, indent: 0, align: 'left', before: {}, after: {}, spacing: { rule: 'auto', factor: 1 }, bullet: { kind: 'none' }, run: { family: this.theme.minor, size: 18, bold: false, italic: false, color: dark } }
      for (const source of sources) level = this.applyLevel(level, child(source, `lvl${index + 1}pPr`))
      return color ? { ...level, run: { ...level.run, color } } : level
    }
  }

  private text(body: XmlNode, chain: readonly XmlNode[], box: Box, placeholder: XmlNode | undefined, ops: Op[], color: string | undefined): void {
    const bodies = chain.map((node) => at(node, 'txBody', 'bodyPr'))
    const attribute = (name: string) => bodies.map((node) => node?.attrs[name]).find((value) => value !== undefined)
    const inset = (name: string, fallback: number) => (attribute(name) === undefined ? fallback : pt(attribute(name)))
    const left = inset('lIns', 7.2)
    const right = inset('rIns', 7.2)
    const top = inset('tIns', 3.6)
    const bottom = inset('bIns', 3.6)
    const fit = bodies.map((node) => child(node, 'normAutofit')).find(Boolean)
    const scale = (num(fit?.attrs.fontScale?.replace('%', '000')) ?? 100_000) / 100_000
    const reduction = (num(fit?.attrs.lnSpcReduction?.replace('%', '000')) ?? 0) / 100_000
    const vertical = attribute('vert')
    const turned = vertical === 'vert' || vertical === 'vert270' || vertical === 'eaVert' || vertical === 'mongolianVert'
    const area = turned ? { x: box.x + (box.width - box.height) / 2, y: box.y + (box.height - box.width) / 2, width: box.height, height: box.width } : box
    const width = area.width - left - right
    const noWrap = attribute('wrap') === 'none'
    const { lines, height } = this.paragraphs(childrenOf(body, 'p'), this.levels(chain, placeholder, color), width, noWrap, scale, reduction)
    const anchor = attribute('anchor') ?? 't'
    const room = area.height - top - bottom
    const start = area.y + top + (anchor === 'ctr' ? (room - height) / 2 : anchor === 'b' ? room - height : 0)
    const inner: Op[] = []
    for (const line of lines) {
      const shift = noWrap && line.align !== 'left' ? (line.align === 'center' ? (width - line.line.width) / 2 : width - line.line.width) : 0
      drawLine(line.line, area.x + left + line.x + shift, start + line.y, inner)
    }
    if (turned) ops.push({ op: 'group', cx: box.x + box.width / 2, cy: box.y + box.height / 2, rotation: vertical === 'vert270' ? 270 : 90, ops: inner })
    else ops.push(...inner)
  }

  private paragraphs(nodes: readonly XmlNode[], levelOf: (index: number) => Level, width: number, noWrap: boolean, scale: number, reduction: number): { lines: Array<{ line: TextLine; x: number; y: number; align: string }>; height: number } {
    const lines: Array<{ line: TextLine; x: number; y: number; align: string }> = []
    const counters = new Map<number, { type: string; value: number }>()
    let y = 0
    for (const [index, node] of nodes.entries()) {
      const pPr = child(node, 'pPr')
      const depth = Math.min(8, num(pPr?.attrs.lvl) ?? 0)
      const level = this.applyLevel(levelOf(depth), pPr)
      const base = { ...this.applyRun(level.run, child(node, 'endParaRPr')) }
      const items: InlineItem[] = []
      const scaled = (style: RunStyle): RunStyle => ({ ...style, size: style.size * scale })
      for (const run of node.children) {
        if (run.name === 'r' || run.name === 'fld') {
          const style = scaled(this.applyRun(level.run, child(run, 'rPr')))
          for (const [piece, text] of (child(run, 't')?.text ?? '').split('\t').entries()) {
            if (piece > 0) items.push({ kind: 'tab', style })
            if (text !== '') items.push({ kind: 'text', text: text.replaceAll('\v', ' '), style })
          }
        } else if (run.name === 'br') items.push({ kind: 'break' })
        else if (run.name === 'AlternateContent' || run.name === 'm') {
          const text = find(run, 't')?.text
          if (text) items.push({ kind: 'text', text, style: scaled(level.run) })
        }
      }
      const filled = items.some((item) => item.kind === 'text')
      const first = items.find((item) => item.kind === 'text')
      const lead = first?.kind === 'text' ? first.style : scaled(level.run)
      let label: string | null = null
      if (filled && level.bullet.kind === 'char') label = level.bullet.symbol ? (SYMBOLS[level.bullet.char] ?? '•') : level.bullet.char
      else if (filled && level.bullet.kind === 'number') {
        const previous = counters.get(depth)
        const value = previous?.type === level.bullet.type ? previous.value + 1 : level.bullet.start
        counters.set(depth, { type: level.bullet.type, value })
        label = numberLabel(value, level.bullet.type)
      }
      if (level.bullet.kind !== 'number') counters.delete(depth)
      for (const key of [...counters.keys()]) if (key > depth) counters.delete(key)
      const symbolFont = /wingdings|symbol|webdings/i.test(level.bulletFont ?? '')
      const style: RunStyle = { ...lead, underline: false, ...(level.bulletFont && !symbolFont && level.bullet.kind === 'char' && { family: level.bulletFont }), ...(level.bulletColor && { color: level.bulletColor }), ...(level.bulletSize && { size: lead.size * level.bulletSize }) }
      // Marcador mais largo que o recuo: o texto começa logo depois dele.
      const hangs = label !== null && this.measure(label, fontOf(style), style.size) < -level.indent
      const tabs = hangs ? [{ position: 0, align: 'left' as const }] : []
      if (label !== null) items.unshift({ kind: 'text', text: label, style }, ...(hangs ? [{ kind: 'tab' as const, style }] : level.indent < 0 ? [] : [{ kind: 'text' as const, text: ' ', style }]))
      const spacing: LineRule = level.spacing.rule === 'auto' ? { rule: 'auto', factor: Math.max(0.5, level.spacing.factor - reduction) } : level.spacing
      const set = layoutText(items, { width: Math.max(8, width - level.marL), firstLine: level.indent, align: level.align, tabs, spacing, defaultTab: 72, noWrap }, scaled(filled ? lead : base), this.measure)
      const gap = (value: Level['before']) => value.points ?? (value.percent ?? 0) * lead.size
      if (index > 0) y += gap(level.before) * (scale < 1 ? scale : 1)
      for (const line of set) {
        lines.push({ line, x: level.marL, y, align: level.align })
        y += line.height
      }
      if (index < nodes.length - 1) y += gap(level.after) * (scale < 1 ? scale : 1)
    }
    return { lines, height: y }
  }

  /* Tabelas */

  private table(table: XmlNode, box: Box, ops: Op[]): void {
    const widths = childrenOf(child(table, 'tblGrid'), 'gridCol').map((column) => pt(column.attrs.w))
    const properties = child(table, 'tblPr')?.attrs ?? {}
    const accent = this.theme.paint({ name: 'x', attrs: {}, text: '', children: [{ name: 'schemeClr', attrs: { val: 'accent1' }, text: '', children: [] }] })?.color ?? '#4472c4'
    const styled = child(child(table, 'tblPr'), 'tableStyleId') !== undefined
    const rows = childrenOf(table, 'tr')
    const levelFor = (header: boolean) => (index: number): Level => {
      const level = this.levels([], undefined, undefined)(index)
      return header ? { ...level, run: { ...level.run, bold: true, color: '#ffffff' } } : level
    }
    const prepared = rows.map((row, rowIndex) => {
      const header = styled && rowIndex === 0 && properties.firstRow === '1'
      let column = 0
      const cells = childrenOf(row, 'tc').map((cell) => {
        const span = num(cell.attrs.gridSpan) ?? 1
        const width = widths.slice(column, column + span).reduce((sum, value) => sum + value, 0)
        const x = widths.slice(0, column).reduce((sum, value) => sum + value, 0)
        const tcPr = child(cell, 'tcPr')
        const margin = (name: string, fallback: number) => (tcPr?.attrs[name] === undefined ? fallback : pt(tcPr.attrs[name]))
        const inset = { left: margin('marL', 7.2), right: margin('marR', 7.2), top: margin('marT', 3.6), bottom: margin('marB', 3.6) }
        const merged = flag({ name: 'x', attrs: { val: cell.attrs.hMerge ?? cell.attrs.vMerge ?? '0' }, children: [], text: '' }) ?? false
        const text = merged ? { lines: [], height: 0 } : this.paragraphs(childrenOf(child(cell, 'txBody'), 'p'), levelFor(header), width - inset.left - inset.right, false, 1, 0)
        column += 1
        return { tcPr, x, width, inset, text, merged, rowSpan: num(cell.attrs.rowSpan) ?? 1, header, band: styled && properties.bandRow === '1' && (rowIndex - (properties.firstRow === '1' ? 1 : 0)) % 2 === 0 }
      })
      const height = Math.max(pt(row.attrs.h), ...cells.filter((cell) => cell.rowSpan === 1).map((cell) => cell.text.height + cell.inset.top + cell.inset.bottom))
      return { cells, height }
    })
    let y = box.y
    for (const [rowIndex, row] of prepared.entries()) {
      for (const cell of row.cells) {
        if (cell.merged) continue
        const height = prepared.slice(rowIndex, rowIndex + cell.rowSpan).reduce((sum, item) => sum + item.height, 0)
        const x = box.x + cell.x
        const own = this.theme.fill(cell.tcPr)
        const fill = own === undefined ? (cell.header ? accent : styled ? lighten(accent, cell.band ? 0.8 : 0.9) : undefined) : own?.color
        if (fill) ops.push({ op: 'rect', x, y, width: cell.width, height, fill })
        const edge = (name: string, x1: number, y1: number, x2: number, y2: number) => {
          const line = child(cell.tcPr, name)
          const paint = this.theme.fill(line)
          if (paint) ops.push({ op: 'line', x1, y1, x2, y2, color: paint.color, width: pt(line?.attrs.w) || 1 })
          else if (line === undefined && styled) ops.push({ op: 'line', x1, y1, x2, y2, color: '#ffffff', width: 1 })
        }
        edge('lnL', x, y, x, y + height)
        edge('lnR', x + cell.width, y, x + cell.width, y + height)
        edge('lnT', x, y, x + cell.width, y)
        edge('lnB', x, y + height, x + cell.width, y + height)
        const anchor = cell.tcPr?.attrs.anchor ?? 't'
        const room = height - cell.inset.top - cell.inset.bottom
        const top = y + cell.inset.top + (anchor === 'ctr' ? (room - cell.text.height) / 2 : anchor === 'b' ? room - cell.text.height : 0)
        for (const line of cell.text.lines) drawLine(line.line, x + cell.inset.left + line.x, top + line.y, ops)
      }
      y += row.height
    }
  }
}

function lighten(hex: string, share: number): string {
  return `#${[1, 3, 5].map((from) => Math.round(Number.parseInt(hex.slice(from, from + 2), 16) * (1 - share) + 255 * share).toString(16).padStart(2, '0')).join('')}`
}

const ROMAN: ReadonlyArray<[number, string]> = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]

function numberLabel(value: number, type: string): string {
  let text = String(value)
  if (/^alpha/.test(type)) text = String.fromCharCode(97 + ((value - 1) % 26))
  else if (/^roman/.test(type)) {
    let rest = value
    text = ''
    for (const [amount, sign] of ROMAN) for (; rest >= amount; rest -= amount) text += sign
  }
  if (/Uc/.test(type)) text = text.toUpperCase()
  if (/ParenBoth/.test(type)) return `(${text})`
  if (/ParenR/.test(type)) return `${text})`
  return /Plain/.test(type) ? text : `${text}.`
}

/** Uma forma, figura ou gráfico de planilha, no lugar dado pelas células. O texto sem tamanho escrito sai em 11 pontos. */
export function drawSheetShape(shape: XmlNode, rect: { x: number; y: number; width: number; height: number }, drawing: Part, theme: Theme, measure: Measure, open: (path: string) => Part | null, skip: () => void): Op[] {
  const size = element('defRPr', { sz: '1100' })
  const defaults = element('defaultTextStyle', {}, Array.from({ length: 9 }, (_, index) => element(`lvl${index + 1}pPr`, {}, [size])))
  const image = (part: Part, id: string | undefined) => (id === undefined ? null : (part.relations.get(id) ?? null))
  const ops: Op[] = []
  new SlidePainter(theme, { slide: drawing, layout: null, master: null }, measure, defaults, image, skip, open, true).shapes([placed(shape, rect)], drawing, IDENTITY, ops, false)
  return ops
}

const element = (name: string, attrs: Record<string, string>, children: XmlNode[] = []): XmlNode => ({ name, attrs, children, text: '' })

/** A mesma forma com o lugar trocado. Deitada (entre 45° e 135°), as células guardam o lugar que ela ocupa já girada. */
function placed(shape: XmlNode, rect: { x: number; y: number; width: number; height: number }): XmlNode {
  const holder = shape.name === 'graphicFrame' ? undefined : shape.name === 'grpSp' ? 'grpSpPr' : 'spPr'
  const xfrm = holder ? at(shape, holder, 'xfrm') : child(shape, 'xfrm')
  const turn = (((num(xfrm?.attrs.rot) ?? 0) / 60_000) % 180 + 180) % 180
  const [width, height] = turn >= 45 && turn < 135 ? [rect.height, rect.width] : [rect.width, rect.height]
  const emu = (value: number) => String(Math.round(value * 12_700))
  const off = element('off', { x: emu(rect.x + (rect.width - width) / 2), y: emu(rect.y + (rect.height - height) / 2) })
  const place = element('xfrm', xfrm?.attrs ?? {}, [off, element('ext', { cx: emu(width), cy: emu(height) }), ...(xfrm?.children ?? []).filter((item) => /^ch(Off|Ext)$/.test(item.name))])
  const swap = (node: XmlNode): XmlNode => ({ ...node, children: [place, ...node.children.filter((item) => item.name !== 'xfrm')] })
  if (!holder) return swap(shape)
  const own = child(shape, holder) ?? element(holder, {})
  return { ...shape, children: [...shape.children.filter((item) => item !== own), swap(own)] }
}

export const layoutPptx = (read: PartReader, measure: Measure): PptxResult => new Deck(read, measure).layout()
