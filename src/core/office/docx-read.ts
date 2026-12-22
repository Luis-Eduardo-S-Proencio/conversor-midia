/** Do XML do Word ao documento para desenhar: parágrafos com a aparência já resolvida, tabelas e seções. */
import { drawChart } from './chart'
import type { Measure, Op } from './ops'
import { openPart, resolvePath } from './package'
import { dashOf, shapeOf, Theme, type Paint, type Shape } from './pptx-theme'
import type { InlineItem, LineRule, RunStyle, TabStop } from './text-layout'
import { at, child, childrenOf, find, flag, num, parseXml, type XmlNode } from './xml'

export interface DocBorder {
  color: string
  width: number
  dash?: readonly number[]
}

export interface AnchoredItem {
  /** Posição em relação à folha ou ao parágrafo. */
  x: { from: 'page' | 'margin' | 'column'; offset: number; align?: 'left' | 'center' | 'right' }
  y: { from: 'page' | 'margin' | 'paragraph'; offset: number }
  width: number
  height: number
  behind: boolean
  /** As formas do desenho, com o lugar de cada uma a partir do canto dele. */
  shapes: PlacedShape[]
}

export interface PlacedShape {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  flipH: boolean
  flipV: boolean
  stroke?: DocBorder
  content:
    | { kind: 'image'; image: string; crop?: { left: number; top: number; right: number; bottom: number } }
    | { kind: 'drawing'; ops: readonly Op[] }
    | { kind: 'box'; shape: Shape; blocks: DocxBlock[]; fill?: Paint; inset: { top: number; right: number; bottom: number; left: number }; valign: 'top' | 'center' | 'bottom' }
}

export interface DocxParagraph {
  kind: 'paragraph'
  styleId: string
  items: InlineItem[]
  base: RunStyle
  align: 'left' | 'center' | 'right' | 'justify'
  left: number
  right: number
  firstLine: number
  before: number
  after: number
  contextual: boolean
  spacing: LineRule
  tabs: TabStop[]
  pageBreakBefore: boolean
  keepNext: boolean
  shade?: string
  borderTop?: DocBorder
  borderBottom?: DocBorder
  /** Marcador ou número da lista, no recuo. */
  label?: { text: string; style: RunStyle; width: number }
  anchored: AnchoredItem[]
}

export interface DocxCell {
  span: number
  merge?: 'start' | 'continue'
  borders: { top?: DocBorder; right?: DocBorder; bottom?: DocBorder; left?: DocBorder }
  shade?: string
  valign: 'top' | 'center' | 'bottom'
  padding: { top: number; right: number; bottom: number; left: number }
  blocks: DocxBlock[]
}

export interface DocxRow {
  cells: DocxCell[]
  height: number
  exact: boolean
  header: boolean
}

export interface DocxTable {
  kind: 'table'
  widths: number[]
  indent: number
  align: 'left' | 'center' | 'right'
  rows: DocxRow[]
}

export type DocxBlock = DocxParagraph | DocxTable | { kind: 'break'; type: 'page' | 'column' }

export interface DocxSection {
  width: number
  height: number
  margins: { top: number; right: number; bottom: number; left: number; header: number; footer: number }
  columns: { count: number; gap: number }
  continuous: boolean
  titlePage: boolean
  header: DocxBlock[]
  footer: DocxBlock[]
  firstHeader: DocxBlock[]
  firstFooter: DocxBlock[]
  blocks: DocxBlock[]
}

export interface DocxDocument {
  sections: DocxSection[]
  /** Notas de rodapé, na ordem das chamadas. */
  footnotes: DocxBlock[][]
  /** Entre dois parágrafos valem os dois espaços somados, e não o maior deles. */
  addSpaces: boolean
  /** Caminhos das imagens usadas, no pacote. */
  images: string[]
  /** O que não é levado. */
  charts: number
  equations: number
}

export type PartReader = (path: string) => string | null

/** Número da página e total: trocados ao desenhar cada página. */
export const PAGE_MARK = ''
export const PAGES_MARK = ''

const twip = (value: string | undefined, fallback = 0) => (num(value) ?? fallback * 20) / 20
const emu = (value: string | undefined) => (num(value) ?? 0) / 12700
const hexColor = (value: string | undefined): string | undefined => (value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : undefined)

const HIGHLIGHTS: Record<string, string> = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000' }

/** Marcadores das fontes de símbolos em caracteres comuns. */
const SYMBOLS: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0x6f: '○', 0xd8: '➢', 0xfc: '✓', 0x76: '❖', 0xa8: '◦', 0x6e: '■', 0x71: '❑', 0xe0: '→' }
const symbol = (text: string) => Array.from(text, (char) => {
  const code = char.codePointAt(0) ?? 0
  return code >= 0xf000 && code <= 0xf0ff ? (SYMBOLS[code - 0xf000] ?? '•') : char
}).join('')

type Props = XmlNode | undefined

interface Style {
  id: string
  basedOn?: string
  pPr: Props
  rPr: Props
  node: XmlNode
}

interface Level {
  format: string
  text: string
  start: number
  pPr: Props
  rPr: Props
  suffix: string
}

const ROMAN: ReadonlyArray<[number, string]> = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]

function formatNumber(value: number, format: string): string {
  switch (format) {
    case 'lowerLetter':
    case 'upperLetter': {
      const letter = String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.floor((value - 1) / 26) + 1)
      return format === 'upperLetter' ? letter.toUpperCase() : letter
    }
    case 'lowerRoman':
    case 'upperRoman': {
      let rest = value
      let text = ''
      for (const [amount, sign] of ROMAN) for (; rest >= amount; rest -= amount) text += sign
      return format === 'upperRoman' ? text.toUpperCase() : text
    }
    case 'decimalZero':
      return String(value).padStart(2, '0')
    case 'none':
      return ''
    default:
      return String(value)
  }
}

export class DocxReader {
  private readonly styles = new Map<string, Style>()
  private defaultParagraph = ''
  private defaultRun: Props
  private defaultPar: Props
  private readonly levels = new Map<string, Map<number, Level>>()
  private readonly counters = new Map<string, number[]>()
  private readonly themeFonts: { major: string; minor: string } = { major: 'Calibri', minor: 'Calibri' }
  private readonly images = new Set<string>()
  private theme = new Theme(null, undefined)
  private settings: XmlNode | undefined
  private readonly noteNodes = { footnote: new Map<string, XmlNode>(), endnote: new Map<string, XmlNode>() }
  private readonly footnotes: DocxBlock[][] = []
  private readonly endnotes: DocxBlock[] = []
  private endnoteCount = 0
  /** Cor do texto sem cor própria: dentro de uma forma, a do estilo dela. */
  private ink = '#000000'
  private charts = 0
  private equations = 0
  private relations: Map<string, { target: string; external: boolean }> = new Map()
  private readonly read: PartReader
  /** Para os textos dos gráficos. Sem ela, os gráficos só são contados. */
  private readonly measure: Measure | undefined

  constructor(read: PartReader, measure?: Measure) {
    this.read = read
    this.measure = measure
  }

  document(): DocxDocument {
    const source = this.read('word/document.xml')
    if (source === null) throw new Error('Sem word/document.xml')
    this.loadTheme()
    this.loadStyles()
    this.loadNumbering()
    const settings = this.read('word/settings.xml')
    this.settings = settings === null ? undefined : parseXml(settings)
    this.loadNotes('footnote')
    this.loadNotes('endnote')
    this.relations = this.loadRelations('word/_rels/document.xml.rels')
    const body = child(parseXml(source), 'body')
    const sections = this.sections(body)
    const last = sections.at(-1)
    if (last && this.endnotes.length > 0) {
      const room = last.width - last.margins.left - last.margins.right
      last.blocks.push({ ...this.emptyParagraph(), right: last.columns.count > 1 ? 0 : Math.max(0, room - NOTE_LINE), borderBottom: { color: '#000000', width: 0.5 } }, ...this.endnotes)
    }
    const addSpaces = flag(at(this.settings, 'compat', 'doNotUseHTMLParagraphAutoSpacing')) ?? false
    return { sections, footnotes: this.footnotes, addSpaces, images: [...this.images], charts: this.charts, equations: this.equations }
  }

  /* Partes do pacote */

  private loadRelations(path: string): Map<string, { target: string; external: boolean }> {
    const source = this.read(path)
    const map = new Map<string, { target: string; external: boolean }>()
    if (source === null) return map
    for (const item of childrenOf(parseXml(source), 'Relationship')) map.set(item.attrs.Id ?? '', { target: item.attrs.Target ?? '', external: item.attrs.TargetMode === 'External' })
    return map
  }

  private loadTheme(): void {
    const source = this.read('word/theme/theme1.xml')
    if (source === null) return
    const root = parseXml(source)
    this.theme = new Theme(root, undefined)
    const fonts = find(root, 'fontScheme')
    this.themeFonts.major = at(fonts, 'majorFont', 'latin')?.attrs.typeface ?? 'Calibri'
    this.themeFonts.minor = at(fonts, 'minorFont', 'latin')?.attrs.typeface ?? 'Calibri'
  }

  private loadStyles(): void {
    const source = this.read('word/styles.xml')
    if (source === null) return
    const root = parseXml(source)
    this.defaultRun = at(root, 'docDefaults', 'rPrDefault', 'rPr')
    this.defaultPar = at(root, 'docDefaults', 'pPrDefault', 'pPr')
    for (const node of childrenOf(root, 'style')) {
      const id = node.attrs.styleId ?? ''
      this.styles.set(id, { id, basedOn: child(node, 'basedOn')?.attrs.val, pPr: child(node, 'pPr'), rPr: child(node, 'rPr'), node })
      if (node.attrs.type === 'paragraph' && node.attrs.default === '1') this.defaultParagraph = id
    }
  }

  private loadNumbering(): void {
    const source = this.read('word/numbering.xml')
    if (source === null) return
    const root = parseXml(source)
    const abstracts = new Map(childrenOf(root, 'abstractNum').map((node) => [node.attrs.abstractNumId ?? '', node]))
    for (const item of childrenOf(root, 'num')) {
      const abstract = abstracts.get(child(item, 'abstractNumId')?.attrs.val ?? '')
      const levels = new Map<number, Level>()
      for (const node of childrenOf(abstract, 'lvl')) {
        levels.set(num(node.attrs.ilvl) ?? 0, {
          format: child(node, 'numFmt')?.attrs.val ?? 'decimal',
          text: child(node, 'lvlText')?.attrs.val ?? '',
          start: num(child(node, 'start')?.attrs.val) ?? 1,
          pPr: child(node, 'pPr'),
          rPr: child(node, 'rPr'),
          suffix: child(node, 'suff')?.attrs.val ?? 'tab',
        })
      }
      for (const override of childrenOf(item, 'lvlOverride')) {
        const level = levels.get(num(override.attrs.ilvl) ?? 0)
        const start = num(child(override, 'startOverride')?.attrs.val)
        if (level && start !== undefined) levels.set(num(override.attrs.ilvl) ?? 0, { ...level, start })
      }
      this.levels.set(item.attrs.numId ?? '', levels)
    }
  }

  private loadNotes(kind: 'footnote' | 'endnote'): void {
    const source = this.read(`word/${kind}s.xml`)
    if (source === null) return
    for (const node of childrenOf(parseXml(source), kind)) if (!node.attrs.type) this.noteNodes[kind].set(node.attrs.id ?? '', node)
  }

  /** O número da nota, no texto e no começo dela. As de rodapé vão ao pé da página da chamada; as do fim, ao fim do documento. */
  private note(kind: 'footnote' | 'endnote', id: string, style: RunStyle, out: RunCollector): void {
    const node = this.noteNodes[kind].get(id)
    if (!node) return
    this.noteNodes[kind].delete(id)
    const index = this.footnotes.length
    if (kind === 'endnote') this.endnoteCount += 1
    const format = at(this.settings, `${kind}Pr`, 'numFmt')?.attrs.val ?? (kind === 'endnote' ? 'lowerRoman' : 'decimal')
    const label = formatNumber(kind === 'endnote' ? this.endnoteCount : index + 1, format)
    out.text(label, { ...style, vertical: 'super', ...(kind === 'footnote' && { note: index }) })
    // As figuras e os links da nota são os das relações dela, que aqui não são lidas.
    const blocks: DocxBlock[] = []
    if (kind === 'footnote') this.footnotes.push(blocks)
    blocks.push(...node.children.flatMap((inner) => this.block(inner)))
    const first = blocks.find((block): block is DocxParagraph => block.kind === 'paragraph')
    first?.items.unshift({ kind: 'text', text: label, style: { ...first.base, vertical: 'super' } })
    if (kind === 'endnote') this.endnotes.push(...blocks)
  }

  /* Aparência */

  private chain(id: string | undefined): Style[] {
    const list: Style[] = []
    for (let style = id === undefined ? undefined : this.styles.get(id); style && list.length < 20 && !list.includes(style); style = style.basedOn === undefined ? undefined : this.styles.get(style.basedOn)) list.unshift(style)
    return list
  }

  private applyRun(style: RunStyle, rPr: Props): RunStyle {
    if (!rPr) return style
    const next = { ...style }
    for (const node of rPr.children) {
      switch (node.name) {
        case 'rFonts': {
          const theme = node.attrs.asciiTheme ?? node.attrs.hAnsiTheme
          const face = theme ? (theme.startsWith('major') ? this.themeFonts.major : this.themeFonts.minor) : (node.attrs.ascii ?? node.attrs.hAnsi)
          if (face) next.family = face
          break
        }
        case 'sz':
          next.size = (num(node.attrs.val) ?? next.size * 2) / 2
          break
        case 'b':
          next.bold = flag(node) ?? next.bold
          break
        case 'i':
          next.italic = flag(node) ?? next.italic
          break
        case 'u':
          next.underline = node.attrs.val !== 'none'
          break
        case 'strike':
        case 'dstrike':
          next.strike = flag(node) ?? false
          break
        case 'caps':
        case 'smallCaps':
          next.caps = flag(node) ?? false
          break
        case 'color':
          next.color = hexColor(node.attrs.val) ?? (node.attrs.val === 'auto' ? this.ink : next.color)
          break
        case 'highlight':
          next.highlight = HIGHLIGHTS[node.attrs.val ?? '']
          break
        case 'shd':
          next.highlight = hexColor(node.attrs.fill) ?? next.highlight
          break
        case 'vertAlign':
          next.vertical = node.attrs.val === 'superscript' ? 'super' : node.attrs.val === 'subscript' ? 'sub' : undefined
          break
        default:
          break
      }
    }
    return next
  }

  private baseRun(): RunStyle {
    return this.applyRun({ family: 'Times New Roman', size: 10, bold: false, italic: false, color: this.ink }, this.defaultRun)
  }

  private border(node: XmlNode | undefined): DocBorder | undefined {
    if (!node || /^(nil|none)$/.test(node.attrs.val ?? 'none')) return undefined
    const style = node.attrs.val ?? ''
    return {
      color: hexColor(node.attrs.color) ?? '#000000',
      width: Math.max(0.25, (num(node.attrs.sz) ?? 4) / 8),
      ...(/dash/i.test(style) && { dash: [3, 2] }),
      ...(/dot/i.test(style) && { dash: [1, 1.5] }),
    }
  }

  private emptyParagraph(): DocxParagraph {
    return { kind: 'paragraph', styleId: '', items: [], base: this.baseRun(), align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, contextual: false, spacing: { rule: 'auto', factor: 1 }, tabs: [], pageBreakBefore: false, keepNext: false, anchored: [] }
  }

  private applyParagraph(target: DocxParagraph, pPr: Props): void {
    if (!pPr) return
    for (const node of pPr.children) {
      const { attrs } = node
      switch (node.name) {
        case 'jc':
          target.align = attrs.val === 'center' ? 'center' : attrs.val === 'right' || attrs.val === 'end' ? 'right' : attrs.val === 'both' || attrs.val === 'distribute' ? 'justify' : 'left'
          break
        case 'ind': {
          const left = attrs.left ?? attrs.start
          const right = attrs.right ?? attrs.end
          if (left !== undefined) target.left = twip(left)
          if (right !== undefined) target.right = twip(right)
          if (attrs.hanging !== undefined) target.firstLine = -twip(attrs.hanging)
          else if (attrs.firstLine !== undefined) target.firstLine = twip(attrs.firstLine)
          break
        }
        case 'spacing': {
          const auto = (value: string | undefined) => value === '1' || value === 'true'
          if (attrs.before !== undefined) target.before = twip(attrs.before)
          if (attrs.after !== undefined) target.after = twip(attrs.after)
          if (auto(attrs.beforeAutospacing)) target.before = 14
          if (auto(attrs.afterAutospacing)) target.after = 14
          const line = num(attrs.line)
          if (line !== undefined) target.spacing = attrs.lineRule === 'exact' || attrs.lineRule === 'atLeast' ? { rule: attrs.lineRule, points: line / 20 } : { rule: 'auto', factor: line / 240 }
          break
        }
        case 'contextualSpacing':
          target.contextual = flag(node) ?? false
          break
        case 'pageBreakBefore':
          target.pageBreakBefore = flag(node) ?? false
          break
        case 'keepNext':
          target.keepNext = flag(node) ?? false
          break
        case 'shd':
          target.shade = hexColor(attrs.fill) ?? (attrs.fill === 'auto' ? undefined : target.shade)
          break
        case 'pBdr':
          target.borderTop = this.border(child(node, 'top'))
          target.borderBottom = this.border(child(node, 'bottom'))
          break
        case 'framePr':
          // Quadro do número de página: aqui vale só o lado em que ele fica.
          if (attrs.xAlign === 'center' || attrs.xAlign === 'right') target.align = attrs.xAlign
          break
        case 'tabs':
          for (const tab of childrenOf(node, 'tab')) {
            const position = twip(attrs.pos ?? tab.attrs.pos)
            target.tabs = target.tabs.filter((other) => Math.abs(other.position - position) > 0.5)
            if (tab.attrs.val === 'clear') continue
            const align = tab.attrs.val === 'right' || tab.attrs.val === 'end' || tab.attrs.val === 'decimal' ? 'right' : tab.attrs.val === 'center' ? 'center' : 'left'
            target.tabs.push({ position, align, ...(tab.attrs.leader === 'dot' && { leader: 'dot' as const }), ...(tab.attrs.leader === 'underscore' && { leader: 'line' as const }) })
          }
          target.tabs.sort((a, b) => a.position - b.position)
          break
        default:
          break
      }
    }
  }

  /* Conteúdo */

  private sections(body: XmlNode | undefined): DocxSection[] {
    const sections: DocxSection[] = []
    let blocks: DocxBlock[] = []
    let previous: DocxSection | undefined
    const close = (sectPr: XmlNode | undefined) => {
      const section = this.section(sectPr, blocks, previous)
      sections.push(section)
      previous = section
      blocks = []
    }
    for (const node of body?.children ?? []) {
      if (node.name === 'sectPr') {
        close(node)
        continue
      }
      const inner = node.name === 'p' ? at(node, 'pPr', 'sectPr') : undefined
      const own = this.block(node)
      const [mark] = own
      // Parágrafo vazio que só guarda o fim da seção: no Word ele não ocupa lugar.
      const hidden = inner !== undefined && blocks.length > 0 && own.length === 1 && mark?.kind === 'paragraph' && mark.items.length === 0 && mark.anchored.length === 0 && !mark.label
      if (!hidden) blocks.push(...own)
      if (inner) close(inner)
    }
    if (blocks.length > 0 || sections.length === 0) close(undefined)
    return sections
  }

  private section(sectPr: XmlNode | undefined, blocks: DocxBlock[], previous: DocxSection | undefined): DocxSection {
    const size = child(sectPr, 'pgSz')
    const margin = child(sectPr, 'pgMar')?.attrs ?? {}
    const columns = child(sectPr, 'cols')?.attrs ?? {}
    const part = (kind: 'headerReference' | 'footerReference', type: string): DocxBlock[] | null => {
      const reference = childrenOf(sectPr, kind).find((node) => (node.attrs.type ?? 'default') === type)
      return reference ? this.part(reference.attrs['r:id'] ?? '') : null
    }
    return {
      width: twip(size?.attrs.w, 595.3),
      height: twip(size?.attrs.h, 841.9),
      margins: { top: Math.abs(twip(margin.top, 72)), right: twip(margin.right, 72), bottom: Math.abs(twip(margin.bottom, 72)), left: twip(margin.left, 72), header: twip(margin.header, 36), footer: twip(margin.footer, 36) },
      columns: { count: Math.min(6, Math.max(1, num(columns.num) ?? 1)), gap: twip(columns.space, 36) },
      continuous: child(sectPr, 'type')?.attrs.val === 'continuous',
      titlePage: flag(child(sectPr, 'titlePg')) ?? false,
      header: part('headerReference', 'default') ?? previous?.header ?? [],
      footer: part('footerReference', 'default') ?? previous?.footer ?? [],
      firstHeader: part('headerReference', 'first') ?? previous?.firstHeader ?? [],
      firstFooter: part('footerReference', 'first') ?? previous?.firstFooter ?? [],
      blocks,
    }
  }

  /** Cabeçalho ou rodapé, com as relações dele. */
  private part(id: string): DocxBlock[] {
    const target = this.relations.get(id)?.target.replace(/^\/?(word\/)?/, '')
    if (!target) return []
    const source = this.read(`word/${target}`)
    if (source === null) return []
    const outer = this.relations
    this.relations = this.loadRelations(`word/_rels/${target}.rels`)
    const blocks = parseXml(source).children.flatMap((node) => this.block(node))
    this.relations = outer
    return blocks
  }

  private block(node: XmlNode): DocxBlock[] {
    switch (node.name) {
      case 'p':
        return this.paragraph(node)
      case 'tbl':
        return [this.table(node)]
      case 'sdt':
        return (child(node, 'sdtContent')?.children ?? []).flatMap((inner) => this.block(inner))
      case 'ins':
      case 'moveTo':
      case 'customXml':
      case 'smartTag':
        return node.children.flatMap((inner) => this.block(inner))
      case 'AlternateContent':
        return this.alternate(node).flatMap((inner) => this.block(inner))
      default:
        return []
    }
  }

  private alternate(node: XmlNode): XmlNode[] {
    return child(node, 'Choice')?.children ?? child(node, 'Fallback')?.children ?? []
  }

  private paragraph(node: XmlNode, tableRun?: { pPr: Props; rPr: Props }): DocxBlock[] {
    const pPr = child(node, 'pPr')
    const styleId = child(pPr, 'pStyle')?.attrs.val ?? this.defaultParagraph
    const styles = this.chain(styleId)
    const target = this.emptyParagraph()
    target.styleId = styleId
    this.applyParagraph(target, this.defaultPar)
    if (tableRun) this.applyParagraph(target, tableRun.pPr)
    let run = this.baseRun()
    if (tableRun) run = this.applyRun(run, tableRun.rPr)
    for (const style of styles) run = this.applyRun(run, style.rPr)

    // Lista: do parágrafo ou do estilo dele; os recuos do nível vêm antes dos do parágrafo.
    const numPr = child(pPr, 'numPr') ?? styles.toReversed().map((style) => child(style.pPr, 'numPr')).find(Boolean)
    const numId = child(numPr, 'numId')?.attrs.val
    const ilvl = num(child(numPr, 'ilvl')?.attrs.val) ?? 0
    const level = numId === undefined || numId === '0' ? undefined : this.levels.get(numId)?.get(ilvl)
    for (const style of styles) this.applyParagraph(target, style.pPr)
    if (level) this.applyParagraph(target, level.pPr)
    this.applyParagraph(target, pPr)
    target.base = this.applyRun(run, child(pPr, 'rPr'))
    if (level && numId !== undefined) {
      const text = this.label(numId, ilvl, level)
      const style = this.applyRun(target.base, level.rPr)
      target.label = { text: symbol(text), style: { ...style, family: /symbol|wingdings|webdings/i.test(style.family) ? run.family : style.family, underline: false }, width: level.suffix === 'nothing' ? 0 : -1 }
    }

    const blocks: DocxBlock[] = []
    const content = new RunCollector(target, blocks)
    this.runs(node, run, content, undefined)
    content.close()
    return blocks
  }

  private label(numId: string, ilvl: number, level: Level): string {
    const levels = this.levels.get(numId)
    const counters = this.counters.get(numId) ?? []
    counters[ilvl] = (counters[ilvl] ?? level.start - 1) + 1
    counters.length = ilvl + 1
    this.counters.set(numId, counters)
    if (level.format === 'bullet') return level.text
    return level.text.replace(/%(\d)/g, (_, digit: string) => {
      const index = Number(digit) - 1
      const other = levels?.get(index)
      return formatNumber(counters[index] ?? other?.start ?? 1, other?.format ?? 'decimal')
    })
  }

  private runs(node: XmlNode, base: RunStyle, out: RunCollector, link: string | undefined): void {
    for (const item of node.children) {
      switch (item.name) {
        case 'r':
          this.run(item, base, out, link)
          break
        case 'hyperlink': {
          const relation = this.relations.get(item.attrs['r:id'] ?? '')
          this.runs(item, base, out, relation?.external ? relation.target : link)
          break
        }
        case 'ins':
        case 'moveTo':
        case 'smartTag':
        case 'customXml':
        case 'fldSimple':
          if (item.name === 'fldSimple' && /\b(PAGE|NUMPAGES)\b/.test(item.attrs.instr ?? '')) {
            out.text(/NUMPAGES/.test(item.attrs.instr ?? '') ? PAGES_MARK : PAGE_MARK, base)
            break
          }
          this.runs(item, base, out, link)
          break
        case 'sdt':
          this.runs(child(item, 'sdtContent') ?? item, base, out, link)
          break
        case 'oMath':
        case 'oMathPara': {
          this.equations += 1
          const text = mathText(item)
          if (text !== '') out.text(text, { ...base, italic: true })
          break
        }
        case 'AlternateContent':
          for (const inner of this.alternate(item)) this.drawing(inner, base, out)
          break
        default:
          break
      }
    }
  }

  private run(node: XmlNode, base: RunStyle, out: RunCollector, link: string | undefined): void {
    const rPr = child(node, 'rPr')
    const characterStyle = child(rPr, 'rStyle')?.attrs.val
    let style = base
    for (const item of this.chain(characterStyle)) style = this.applyRun(style, item.rPr)
    style = this.applyRun(style, rPr)
    if (link !== undefined) style = { ...style, link }
    if (flag(child(rPr, 'vanish'))) return
    for (const item of node.children) {
      switch (item.name) {
        case 't':
          if (!out.inField()) out.text(/symbol|wingdings/i.test(style.family) ? symbol(item.text) : item.text, style)
          break
        case 'tab':
        case 'ptab':
          out.push({ kind: 'tab', style })
          break
        case 'br':
          if (item.attrs.type === 'page') out.breakPage('page')
          else if (item.attrs.type === 'column') out.breakPage('column')
          else out.push({ kind: 'break' })
          break
        case 'cr':
          out.push({ kind: 'break' })
          break
        case 'noBreakHyphen':
          out.text('‑', style)
          break
        case 'sym': {
          const code = Number.parseInt(item.attrs.char ?? '', 16)
          if (Number.isFinite(code)) out.text(symbol(String.fromCodePoint(code >= 0xf000 ? code : code + 0xf000)), style)
          break
        }
        case 'fldChar':
          out.field(item.attrs.fldCharType ?? '', style)
          break
        case 'instrText':
          out.instruction(item.text)
          break
        case 'footnoteReference':
          this.note('footnote', item.attrs.id ?? '', style, out)
          break
        case 'endnoteReference':
          this.note('endnote', item.attrs.id ?? '', style, out)
          break
        case 'drawing':
        case 'pict':
        case 'object':
          this.drawing(item, style, out)
          break
        case 'AlternateContent':
          for (const inner of this.alternate(item)) this.drawing(inner, style, out)
          break
        default:
          break
      }
    }
  }

  private imagePath(id: string | undefined): string | null {
    const target = id === undefined ? undefined : this.relations.get(id)
    if (!target || target.external) return null
    const path = target.target.startsWith('/') ? target.target.slice(1) : `word/${target.target.replace(/^\.\//, '')}`
    this.images.add(path)
    return path
  }

  private drawing(node: XmlNode, base: RunStyle, out: RunCollector): void {
    if (node.name !== 'drawing') {
      const data = find(node, 'imagedata')
      const path = this.imagePath(data?.attrs['r:id'])
      const shape = find(node, 'shape')
      const css = shape?.attrs.style ?? ''
      const side = (name: string) => {
        const match = new RegExp(`(?:^|;)\\s*${name}:([\\d.]+)(pt|in|px)?`).exec(css)
        return match ? Number(match[1]) * (match[2] === 'in' ? 72 : match[2] === 'px' ? 0.75 : 1) : 0
      }
      if (path && side('width') > 0) out.push({ kind: 'image', image: path, width: side('width'), height: side('height') })
      const text = data ? undefined : find(node, 'txbxContent')
      if (text) for (const inner of text.children) if (inner.name === 'p') this.runs(inner, base, out, undefined)
      return
    }
    const frame = child(node, 'inline') ?? child(node, 'anchor')
    const extent = child(frame, 'extent')
    if (!frame || !extent) return
    const width = emu(extent.attrs.cx)
    const height = emu(extent.attrs.cy)
    const graphic = at(frame, 'graphic', 'graphicData')
    const chart = this.chart(graphic, width, height)
    if (!chart && /chart|diagram/.test(graphic?.attrs.uri ?? '')) {
      this.charts += 1
      return
    }
    const picture = find(graphic, 'pic')
    const blip = find(picture, 'blip')
    const path = picture ? this.imagePath(blip?.attrs['r:embed']) : null
    const crop = cropOf(find(picture, 'srcRect'))
    const box = picture ? undefined : find(graphic, 'txbxContent')
    if (frame.name === 'inline') {
      if (chart) out.push({ kind: 'drawing', ops: chart, width, height })
      else if (path) out.push({ kind: 'image', image: path, width, height, ...(crop && { crop }) })
      else if (box) for (const inner of box.children) if (inner.name === 'p') this.runs(inner, base, out, undefined)
      return
    }
    const wraps = ['wrapTopAndBottom', 'wrapSquare', 'wrapTight', 'wrapThrough'].some((name) => child(frame, name))
    const behind = frame.attrs.behindDoc === '1'
    if (path && wraps && !behind && child(graphic, 'pic')) {
      // Figura com texto em volta: entra na própria linha, para nada ficar por cima do texto.
      out.push({ kind: 'image', image: path, width, height, ...(crop && { crop }) })
      return
    }
    if (chart && wraps && !behind) {
      out.push({ kind: 'drawing', ops: chart, width, height })
      return
    }
    const horizontal = child(frame, 'positionH')
    const vertical = child(frame, 'positionV')
    const alignText = child(horizontal, 'align')?.text.trim()
    const whole = { x: 0, y: 0, width, height }
    const shapes: PlacedShape[] = chart ? [{ ...whole, rotation: 0, flipH: false, flipV: false, content: { kind: 'drawing', ops: chart } }] : (graphic?.children ?? []).flatMap((item) => this.shapes(item, whole))
    if (shapes.length === 0) return
    out.anchor({
      x: { from: horizontal?.attrs.relativeFrom === 'page' ? 'page' : horizontal?.attrs.relativeFrom === 'margin' ? 'margin' : 'column', offset: emu(child(horizontal, 'posOffset')?.text), ...(alignText === 'center' || alignText === 'right' || alignText === 'left' ? { align: alignText } : {}) },
      y: { from: vertical?.attrs.relativeFrom === 'page' ? 'page' : vertical?.attrs.relativeFrom === 'margin' ? 'margin' : 'paragraph', offset: emu(child(vertical, 'posOffset')?.text) },
      width,
      height,
      behind,
      shapes,
    })
  }

  private chart(graphic: XmlNode | undefined, width: number, height: number): Op[] | null {
    const target = this.relations.get(child(graphic, 'chart')?.attrs['r:id'] ?? '')
    const part = !this.measure || !target || target.external ? null : openPart(this.read, resolvePath('word/document.xml', target.target))
    return part && this.measure ? drawChart(part.root, { x: 0, y: 0, width, height }, this.theme, this.measure, true) : null
  }

  /** As formas de um desenho; de um grupo, cada uma no lugar dela. */
  private shapes(node: XmlNode, place: { x: number; y: number; width: number; height: number }): PlacedShape[] {
    if (node.name === 'wgp' || node.name === 'grpSp') {
      const space = at(node, 'grpSpPr', 'xfrm')
      const [from, size] = [child(space, 'chOff')?.attrs, child(space, 'chExt')?.attrs]
      const sx = place.width / (emu(size?.cx) || place.width || 1)
      const sy = place.height / (emu(size?.cy) || place.height || 1)
      return node.children.flatMap((item) => {
        const own = at(item, 'spPr', 'xfrm') ?? at(item, 'grpSpPr', 'xfrm')
        const [off, ext] = [child(own, 'off')?.attrs, child(own, 'ext')?.attrs]
        if (!off || !ext) return []
        return this.shapes(item, { x: place.x + (emu(off.x) - emu(from?.x)) * sx, y: place.y + (emu(off.y) - emu(from?.y)) * sy, width: emu(ext.cx) * sx, height: emu(ext.cy) * sy })
      })
    }
    if (node.name !== 'pic' && node.name !== 'wsp') return []
    const spPr = child(node, 'spPr')
    const xfrm = child(spPr, 'xfrm')?.attrs
    const style = child(node, 'style')
    const stroke = this.outline(child(spPr, 'ln'), child(style, 'lnRef'))
    const base = { ...place, rotation: (num(xfrm?.rot) ?? 0) / 60_000, flipH: xfrm?.flipH === '1', flipV: xfrm?.flipV === '1', ...(stroke && { stroke }) }
    if (node.name === 'pic') {
      const image = this.imagePath(find(node, 'blip')?.attrs['r:embed'])
      const crop = cropOf(find(node, 'srcRect'))
      return image ? [{ ...base, content: { kind: 'image', image, ...(crop && { crop }) } }] : []
    }
    const fillRef = child(style, 'fillRef')
    const fill = this.theme.fill(spPr) ?? (this.theme.fill(spPr) === undefined && (num(fillRef?.attrs.idx) ?? 0) > 0 ? this.theme.paint(fillRef) : undefined)
    const body = child(node, 'bodyPr')?.attrs
    const inset = (name: string, fallback: number) => (body?.[name] === undefined ? fallback : emu(body[name]))
    const outside = this.ink
    this.ink = this.theme.paint(child(style, 'fontRef'))?.color ?? '#000000'
    const blocks = (find(node, 'txbxContent')?.children ?? []).flatMap((inner) => this.block(inner))
    this.ink = outside
    return [
      {
        ...base,
        content: {
          kind: 'box',
          shape: shapeOf(spPr, place.width, place.height),
          blocks,
          ...(fill && { fill }),
          inset: { top: inset('tIns', 3.6), right: inset('rIns', 7.2), bottom: inset('bIns', 3.6), left: inset('lIns', 7.2) },
          valign: body?.anchor === 'ctr' ? 'center' : body?.anchor === 'b' ? 'bottom' : 'top',
        },
      },
    ]
  }

  /** Contorno da forma: o dela ou o do estilo que ela segue. */
  private outline(line: XmlNode | undefined, style: XmlNode | undefined): DocBorder | undefined {
    const own = this.theme.fill(line)
    if (own === null) return undefined
    const index = num(style?.attrs.idx) ?? 0
    const paint = own ?? (index > 0 ? this.theme.paint(style) : undefined)
    const width = line?.attrs.w === undefined ? Math.max(0.5, index / 2) : Math.max(0.25, emu(line.attrs.w))
    return paint && { color: paint.color, width, ...dashOf(line, width) }
  }

  /* Tabelas */

  /** Até o Word 2010, o recuo da tabela é o do texto da primeira célula, e a borda fica para fora dele. */
  private textAtIndent(): boolean {
    if (!this.settings) return false
    const mode = childrenOf(child(this.settings, 'compat'), 'compatSetting').find((node) => node.attrs.name === 'compatibilityMode')
    return (num(mode?.attrs.val) ?? 12) < 15
  }

  private table(node: XmlNode): DocxTable {
    const tblPr = child(node, 'tblPr')
    const styles = this.chain(child(tblPr, 'tblStyle')?.attrs.val)
    const look = child(tblPr, 'tblLook')?.attrs ?? {}
    const mask = Number.parseInt(look.val ?? '04A0', 16)
    const uses = (name: string, bit: number) => (look[name] === undefined ? (mask & bit) !== 0 : look[name] === '1')
    const conditional = (type: string) => styles.flatMap((style) => childrenOf(style.node, 'tblStylePr').filter((item) => item.attrs.type === type))
    const firstRow = uses('firstRow', 0x20) ? conditional('firstRow') : []
    const lastRow = uses('lastRow', 0x40) ? conditional('lastRow') : []
    const firstColumn = uses('firstColumn', 0x80) ? conditional('firstCol') : []
    const bands = look.noHBand === '1' || (mask & 0x200) !== 0 ? [] : conditional('band1Horz')

    const borderSets = [...styles.map((style) => at(style.node, 'tblPr', 'tblBorders')), child(tblPr, 'tblBorders')]
    const tableBorder = (side: string): DocBorder | undefined => {
      let border: DocBorder | undefined
      for (const set of borderSets) {
        const found = child(set, side)
        if (found) border = this.border(found)
      }
      return border
    }
    const inner = { h: tableBorder('insideH'), v: tableBorder('insideV') }
    const outer = { top: tableBorder('top'), bottom: tableBorder('bottom'), left: tableBorder('left') ?? tableBorder('start'), right: tableBorder('right') ?? tableBorder('end') }
    const margin = (side: string, other: string, fallback: number) => {
      let value = fallback
      for (const set of [...styles.map((style) => at(style.node, 'tblPr', 'tblCellMar')), child(tblPr, 'tblCellMar')]) {
        const found = child(set, side) ?? child(set, other)
        if (found) value = twip(found.attrs.w)
      }
      return value
    }
    const padding = { top: margin('top', 'top', 0), bottom: margin('bottom', 'bottom', 0), left: margin('left', 'start', 5.4), right: margin('right', 'end', 5.4) }

    const grid = childrenOf(child(node, 'tblGrid'), 'gridCol').map((column) => twip(column.attrs.w))
    const rowNodes = node.children.flatMap((item) => (item.name === 'tr' ? [item] : item.name === 'sdt' ? childrenOf(child(item, 'sdtContent'), 'tr') : []))
    const rows = rowNodes.map((row, rowIndex): DocxRow => {
      const trPr = child(row, 'trPr')
      const height = child(trPr, 'trHeight')
      const cellNodes = row.children.flatMap((item) => (item.name === 'tc' ? [item] : item.name === 'sdt' ? childrenOf(child(item, 'sdtContent'), 'tc') : []))
      const last = rowIndex === rowNodes.length - 1
      const rowStyles = [...(rowIndex % 2 === (firstRow.length > 0 ? 1 : 0) ? bands : []), ...(rowIndex === 0 ? firstRow : []), ...(last ? lastRow : [])]
      const before = columnSpan(child(trPr, 'gridBefore')?.attrs.val, 0)
      const cells = cellNodes.map((cell, cellIndex): DocxCell => {
        const tcPr = child(cell, 'tcPr')
        const cellStyles = [...rowStyles, ...(cellIndex === 0 ? firstColumn : [])]
        const own = child(tcPr, 'tcBorders')
        const side = (name: string, other: string, fallback: DocBorder | undefined): DocBorder | undefined => {
          let border = fallback
          for (const item of cellStyles) {
            const found = child(at(item, 'tcPr', 'tcBorders'), name) ?? child(at(item, 'tcPr', 'tcBorders'), other)
            if (found) border = this.border(found)
          }
          const found = child(own, name) ?? child(own, other)
          return found ? this.border(found) : border
        }
        let shade: string | undefined
        for (const item of cellStyles) shade = hexColor(at(item, 'tcPr', 'shd')?.attrs.fill) ?? shade
        const ownShade = child(tcPr, 'shd')
        if (ownShade) shade = hexColor(ownShade.attrs.fill) ?? (ownShade.attrs.fill === 'auto' ? undefined : shade)
        const merge = child(tcPr, 'vMerge')
        const cellMargin = child(tcPr, 'tcMar')
        const pad = (name: string, other: string, value: number) => {
          const found = child(cellMargin, name) ?? child(cellMargin, other)
          return found ? twip(found.attrs.w) : value
        }
        const valign = child(tcPr, 'vAlign')?.attrs.val
        const tableRun = {
          pPr: mergeProps([...styles.map((style) => style.pPr), ...cellStyles.map((item) => child(item, 'pPr'))]),
          rPr: mergeProps([...styles.map((style) => style.rPr), ...cellStyles.map((item) => child(item, 'rPr'))]),
        }
        return {
          span: columnSpan(child(tcPr, 'gridSpan')?.attrs.val, 1),
          ...(merge && { merge: merge.attrs.val === 'restart' ? ('start' as const) : ('continue' as const) }),
          borders: {
            top: side('top', 'top', rowIndex === 0 ? outer.top : inner.h),
            bottom: side('bottom', 'bottom', last ? outer.bottom : inner.h),
            left: side('left', 'start', cellIndex === 0 ? outer.left : inner.v),
            right: side('right', 'end', cellIndex === cellNodes.length - 1 ? outer.right : inner.v),
          },
          ...(shade !== undefined && { shade }),
          valign: valign === 'center' ? 'center' : valign === 'bottom' ? 'bottom' : 'top',
          padding: { top: pad('top', 'top', padding.top), bottom: pad('bottom', 'bottom', padding.bottom), left: pad('left', 'start', padding.left), right: pad('right', 'end', padding.right) },
          blocks: cell.children.flatMap((item) => (item.name === 'p' ? this.paragraph(item, tableRun) : this.block(item))),
        }
      })
      if (before > 0) cells.unshift({ span: before, borders: {}, valign: 'top', padding: { top: 0, right: 0, bottom: 0, left: 0 }, blocks: [] })
      return { cells, height: height ? twip(height.attrs.val) : 0, exact: height?.attrs.hRule === 'exact', header: flag(child(trPr, 'tblHeader')) ?? false }
    })

    const columns = Math.max(grid.length, ...rows.map((row) => row.cells.reduce((sum, cell) => sum + cell.span, 0)))
    const widths = Array.from({ length: columns }, (_, index) => grid[index] ?? 0)
    const align = child(tblPr, 'jc')?.attrs.val
    return { kind: 'table', widths, indent: twip(child(tblPr, 'tblInd')?.attrs.w) - (this.textAtIndent() ? padding.left : 0), align: align === 'center' ? 'center' : align === 'right' || align === 'end' ? 'right' : 'left', rows }
  }
}

/** Comprimento da linha que separa as notas do texto: duas polegadas. */
export const NOTE_LINE = 144

/** O Word não faz tabela com mais de 63 colunas. */
const MAX_TABLE_COLUMNS = 63

/**
 * Quantas colunas a célula (ou o recuo da linha) ocupa, dentro do que o Word permite. Sem isso, um número enorme
 * escrito num arquivo de poucos KB reservava uma coluna para cada unidade: 30 milhões levavam segundos e 1,7 GB.
 */
const columnSpan = (value: string | undefined, fallback: number) => Math.min(MAX_TABLE_COLUMNS, Math.max(fallback, Math.trunc(num(value) ?? fallback)))

const mergeProps = (props: readonly Props[]): XmlNode | undefined => {
  const children = props.flatMap((item) => item?.children ?? [])
  return children.length > 0 ? { name: 'merged', attrs: {}, children, text: '' } : undefined
}

function cropOf(node: XmlNode | undefined): { left: number; top: number; right: number; bottom: number } | undefined {
  if (!node) return undefined
  const part = (name: string) => Math.min(0.95, Math.max(0, (num(node.attrs[name]) ?? 0) / 100_000))
  const crop = { left: part('l'), top: part('t'), right: part('r'), bottom: part('b') }
  return crop.left + crop.top + crop.right + crop.bottom > 0 ? crop : undefined
}

/** Fórmula em texto corrido: os símbolos na ordem em que aparecem. */
function mathText(node: XmlNode): string {
  return node.name === 't' ? node.text : node.children.map(mathText).join('')
}

/** Junta os trechos do parágrafo, tratando campos (número de página) e quebras de página no meio do texto. */
class RunCollector {
  private readonly stack: Array<{ instruction: string; result: boolean; hidden: boolean }> = []
  private current: DocxParagraph
  private readonly template: DocxParagraph
  private readonly blocks: DocxBlock[]

  constructor(template: DocxParagraph, blocks: DocxBlock[]) {
    this.template = template
    this.current = template
    this.blocks = blocks
  }

  inField(): boolean {
    const field = this.stack.at(-1)
    return field !== undefined && (!field.result || field.hidden)
  }

  field(type: string, style: RunStyle): void {
    if (type === 'begin') this.stack.push({ instruction: '', result: false, hidden: false })
    const field = this.stack.at(-1)
    if (!field) return
    if (type === 'separate' || (type === 'end' && !field.result)) {
      const mark = /\bNUMPAGES\b|\bSECTIONPAGES\b/.test(field.instruction) ? PAGES_MARK : /\bPAGE\b/.test(field.instruction) ? PAGE_MARK : null
      if (mark !== null) {
        this.current.items.push({ kind: 'text', text: mark, style })
        field.hidden = true
      }
      field.result = true
    }
    if (type === 'end') this.stack.pop()
  }

  instruction(text: string): void {
    const field = this.stack.at(-1)
    if (field && !field.result) field.instruction += text
  }

  text(text: string, style: RunStyle): void {
    if (text === '') return
    const last = this.current.items.at(-1)
    if (last?.kind === 'text' && last.style === style) last.text += text
    else this.current.items.push({ kind: 'text', text, style })
  }

  push(item: InlineItem): void {
    if (!this.inField()) this.current.items.push(item)
  }

  anchor(item: AnchoredItem): void {
    this.current.anchored.push(item)
  }

  breakPage(type: 'page' | 'column'): void {
    if (this.current.items.length > 0 || this.current.anchored.length > 0) this.blocks.push({ ...this.current, after: 0 })
    this.blocks.push({ kind: 'break', type })
    const { label: _label, ...rest } = this.template
    this.current = { ...rest, items: [], anchored: [], before: 0, firstLine: 0, pageBreakBefore: false }
  }

  close(): void {
    // Parágrafo que só tinha a quebra não deixa uma linha vazia no alto da página seguinte.
    if (this.current !== this.template && this.current.items.length === 0 && this.current.anchored.length === 0) return
    this.blocks.push(this.current)
  }
}
