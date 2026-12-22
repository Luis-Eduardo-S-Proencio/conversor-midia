/**
 * Apresentação do PowerPoint 97 a 2003 (PPT, [MS-PPT]) nas partes XML do PPTX.
 *
 * Cada slide sai completo: o fundo, as formas do mestre e as dele, com cores, letras e lugares já resolvidos. Assim o
 * slide não depende de um mestre refeito aqui, só do que o arquivo diz.
 */
import { UserError } from '../../user-error'
import { attribute, Bytes, hexOf, latin, OFFICE_NS, Relations, xmlPart, type Parts, type Unpackers } from './bytes'
import type { CompoundFile } from './compound'
import { boolProp, cropRect, customGeometry, bodyXml, defaultProps, fillXml, fixed, inheritProps, lineXml, STRAIGHT, NO_FILL, presetName, PROP, readBlipStore, readDrawing, recordIn, recordsOf, roundness, solid, uprightRect, type DrawRecord, type DrawShape, type LegacyImage, type Rect } from './drawing'
import { DAMAGED_LEGACY, LOCKED } from './messages'
import { NUMBER_SCHEMES, readLevels, readNumbering, readRuler, readTextLook, type LetterLook, type LevelLook, type ParagraphLook, type TextRun } from './ppt-text'

const RECORD = {
  edit: 0x0ff5,
  directory: 0x1772,
  documentAtom: 0x03e9,
  environment: 0x03f2,
  fonts: 0x07d5,
  font: 0x0fb7,
  textStyle: 0x0fa3,
  drawings: 0x040b,
  list: 0x0ff0,
  slideRef: 0x03f3,
  slideAtom: 0x03ef,
  slideInfo: 0x03f9,
  colors: 0x07f0,
  drawing: 0x040c,
  footers: 0x0fd9,
  footersAtom: 0x0fda,
  string: 0x0fba,
  textHeader: 0x0f9f,
  outlineRef: 0x0f9e,
  textUtf16: 0x0fa0,
  textLatin: 0x0fa8,
  textLook: 0x0fa1,
  ruler: 0x0fa6,
  slideNumber: 0x0fd8,
  dateMark: 0x0ff7,
  anyDateMark: 0x0ff8,
  footerMark: 0x0ffa,
  placeholder: 0x0bc3,
  numbering: 0x0fac,
} as const

/** A apresentação cifrada diz isso na primeira marca. */
const LOCKED_TOKEN = 0xf3d1c4df
/** O slide é medido em 1/576 de polegada. */
const EMU = 1587.5
const POINTS = 8
const MAX_GROUPS = 40

/** Os tipos de texto que seguem outro: corpo central, meio e quarto seguem o corpo; título central, o título. */
const TEXT_BASE: Record<number, number> = { 5: 1, 6: 0, 7: 1, 8: 1 }
const OTHER_TEXT = 4

const PLACEHOLDER = { date: 7, number: 8, footer: 9 } as const

interface TextBlock {
  type: number
  text: string
  look?: Bytes
  ruler?: Bytes
  /** Letras que viram o número do slide, a data ou o rodapé. */
  marks: Array<{ at: number; kind: 'number' | 'date' | 'footer' }>
}

interface Master {
  atom: Bytes
  container: Bytes
  shapes: DrawShape[]
  background: DrawShape | null
  colors: string[]
  styles: ReadonlyMap<number, LevelLook[]>
  above: Master | null
}

interface Footers {
  date: string
  number: boolean
  footer: string
}

interface Page {
  number: number
  relations: Relations
  colors: readonly string[]
  styles: ReadonlyMap<number, LevelLook[]>
  /** Os textos do slide guardados fora do desenho. */
  outline: readonly TextBlock[]
  footers: Footers
  background: string
  id: number
}

export function readPpt(file: CompoundFile, unpack: Unpackers): Parts {
  const main = file.stream('PowerPoint Document')
  const user = file.stream('Current User')
  if (!main || !user || user.length < 20) throw new UserError(DAMAGED_LEGACY)
  const head = new Bytes(user)
  if (head.u32(12) === LOCKED_TOKEN) throw new UserError(LOCKED)
  return new PptReader(new Bytes(main), head.u32(16), file.stream('Pictures'), unpack).read()
}

class PptReader {
  private readonly main: Bytes
  private readonly places = new Map<number, number>()
  private readonly document: Bytes
  private readonly fonts: string[] = []
  private readonly store: Array<() => LegacyImage | null>
  private readonly defaults: ReadonlyMap<number, number>
  private readonly styles = new Map<number, LevelLook[]>()
  private readonly masters = new Map<number, Master>()
  private readonly parts: Parts = {}
  private readonly images = new Map<number, string | null>()
  private count = 0

  constructor(main: Bytes, start: number, pictures: Uint8Array | null, unpack: Unpackers) {
    this.main = main
    const document = this.container(this.readDirectory(start))
    if (!document) throw new UserError(DAMAGED_LEGACY)
    this.document = document
    const environment = recordIn(document, RECORD.environment)?.data
    for (const record of recordsOf(recordIn(environment, RECORD.fonts)?.data ?? new Bytes(new Uint8Array()))) if (record.type === RECORD.font) this.fonts[record.instance] = record.data.utf16(0, Math.min(32, record.data.length >> 1)).split('\0')[0] ?? ''
    this.readStyles(environment, this.styles)
    const group = recordIn(recordIn(document, RECORD.drawings)?.data, 0xf000)?.data
    this.store = readBlipStore(group, pictures, unpack)
    this.defaults = defaultProps(group)
  }

  /** Onde está cada parte do arquivo: a última gravação vale mais que as anteriores. Devolve a do documento. */
  private readDirectory(start: number): number {
    let document = 0
    const seen = new Set<number>()
    for (let at = start; at > 0 && at + 36 <= this.main.length && !seen.has(at); ) {
      seen.add(at)
      if (this.main.u16(at + 2) !== RECORD.edit) break
      if (document === 0) {
        document = this.main.u32(at + 8 + 16)
        if (this.main.u32(at + 4) >= 32 && at + 40 <= this.main.length && this.main.u32(at + 8 + 28) !== 0) throw new UserError(LOCKED)
      }
      const directory = this.recordAt(this.main.u32(at + 8 + 12), RECORD.directory)
      for (let place = 0; directory && place + 4 <= directory.length; ) {
        const entry = directory.u32(place)
        place += 4
        for (let index = 0; index < entry >>> 20 && place + 4 <= directory.length; index += 1, place += 4) {
          const id = (entry & 0xfffff) + index
          if (!this.places.has(id)) this.places.set(id, directory.u32(place))
        }
      }
      at = this.main.u32(at + 8 + 8)
    }
    return document
  }

  private recordAt(at: number, type?: number): Bytes | null {
    if (at + 8 > this.main.length || (type !== undefined && this.main.u16(at + 2) !== type)) return null
    return new Bytes(this.main.slice(at + 8, this.main.u32(at + 4)))
  }

  private container(id: number): Bytes | null {
    const at = this.places.get(id)
    return at === undefined ? null : this.recordAt(at)
  }

  private readStyles(source: Bytes | undefined, styles: Map<number, LevelLook[]>): void {
    for (const record of recordsOf(source ?? new Bytes(new Uint8Array()))) if (record.type === RECORD.textStyle) styles.set(record.instance, readLevels(record.data, record.instance))
  }

  read(): Parts {
    const atom = recordIn(this.document, RECORD.documentAtom)?.data
    if (!atom || atom.length < 8) throw new UserError(DAMAGED_LEGACY)
    const lists = [...recordsOf(this.document)].filter((record) => record.type === RECORD.list)
    const masterRefs = lists.find((record) => record.instance === 1)
    const slides = lists.find((record) => record.instance === 0)
    if (masterRefs) this.readMasters(masterRefs.data)
    const footers = [...recordsOf(this.document)].find((record) => record.type === RECORD.footers && record.instance === 3)
    const first = atom.length >= 34 ? atom.u16(32) : 1
    const relations = new Relations()
    let ids = ''
    for (const [index, { reference, texts }] of (slides ? slideEntries(slides.data) : []).entries()) {
      const container = this.container(reference)
      if (!container) continue
      const name = `slides/slide${index + 1}.xml`
      this.slide(container, name, first + index, texts, footers?.data)
      ids += `<p:sldId id="${256 + index}" r:id="${relations.add('slide', name)}"/>`
    }
    this.parts['ppt/presentation.xml'] = xmlPart(`<p:presentation ${OFFICE_NS}><p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="${Math.round(atom.i32(0) * EMU)}" cy="${Math.round(atom.i32(4) * EMU)}"/></p:presentation>`)
    this.parts['ppt/_rels/presentation.xml.rels'] = relations.part()
    return this.parts
  }

  /* Mestres */

  private readMasters(list: Bytes): void {
    const containers = new Map<number, Bytes>()
    for (const record of recordsOf(list)) {
      if (record.type !== RECORD.slideRef || record.data.length < 16) continue
      const container = this.container(record.data.u32(0))
      if (container) containers.set(record.data.u32(12), container)
    }
    const build = (id: number, depth: number): Master | null => {
      const known = this.masters.get(id)
      if (known) return known
      const container = containers.get(id)
      const atom = recordIn(container, RECORD.slideAtom)?.data
      if (!container || !atom || atom.length < 22 || depth > 3) return null
      const above = atom.u32(12) === 0 ? null : build(atom.u32(12), depth + 1)
      const own = new Map<number, LevelLook[]>()
      this.readStyles(container, own)
      // Texto de caixa comum segue o padrão do arquivo, e não o do mestre.
      const styles = new Map([...(above?.styles ?? []), ...own, ...this.styles])
      const colors = above && (atom.u16(20) & 2) !== 0 ? above.colors : schemeOf(container)
      const master: Master = { atom, container, ...this.drawing(container), colors, styles, above }
      this.masters.set(id, master)
      return master
    }
    for (const id of containers.keys()) build(id, 0)
  }

  private drawing(container: Bytes): { shapes: DrawShape[]; background: DrawShape | null } {
    const drawing = recordIn(recordIn(container, RECORD.drawing)?.data, 0xf002)
    return drawing ? readDrawing(drawing.data) : { shapes: [], background: null }
  }

  /* Slides */

  private slide(container: Bytes, name: string, number: number, outline: readonly TextBlock[], common: Bytes | undefined): void {
    const atom = recordIn(container, RECORD.slideAtom)?.data
    const master = atom && atom.length >= 22 ? (this.masters.get(atom.u32(12)) ?? null) : null
    const flags = atom && atom.length >= 22 ? atom.u16(20) : 7
    const info = recordIn(container, RECORD.slideInfo)?.data
    const hidden = info !== undefined && info.length >= 12 && (info.u16(10) & 4) !== 0
    const { shapes, background } = this.drawing(container)
    const colors = master && (flags & 2) !== 0 ? master.colors : schemeOf(container)
    const footers = footersOf(recordIn(container, RECORD.footers)?.data ?? common)
    const page: Page = { number, relations: new Relations(), colors, styles: master?.styles ?? this.styles, outline, footers, background: colors[0] ?? 'ffffff', id: 2 }

    // O fundo do mestre pode seguir o de outro mestre (o de título segue o principal).
    let fund = (flags & 4) !== 0 ? null : background
    for (let above = master; !fund && above; above = above.above) fund = (above.atom.u16(20) & 4) !== 0 && above.above ? null : above.background
    const paint = fund ? this.fill(fund, inheritProps(fund.props, this.defaults), page) : ''

    const own = new Set(shapes.map((shape) => placeholderOf(shape)))
    const layers: string[] = []
    for (let above = (flags & 1) !== 0 ? master : null; above; above = above.above && (above.atom.u16(20) & 1) !== 0 ? above.above : null) layers.unshift(this.masterShapes(above, own, page))
    const drawn = shapes.map((shape) => this.shape(shape, null, page, master, 0)).join('')
    const bg = paint === '' || paint === NO_FILL ? '' : `<p:bg><p:bgPr>${paint}</p:bgPr></p:bg>`
    this.parts[`ppt/${name}`] = xmlPart(`<p:sld ${OFFICE_NS}${hidden ? ' show="0"' : ''}><p:cSld>${bg}<p:spTree>${layers.join('')}${drawn}</p:spTree></p:cSld></p:sld>`)
    this.parts[`ppt/slides/_rels/${name.slice('slides/'.length)}.rels`] = page.relations.part()
  }

  /** O que o mestre põe em todos os slides: os desenhos dele e, se o slide pede, data, rodapé e número. */
  private masterShapes(master: Master, own: ReadonlySet<number>, page: Page): string {
    const { date, footer, number } = page.footers
    const wanted: Record<number, boolean> = { [PLACEHOLDER.date]: date !== '', [PLACEHOLDER.footer]: footer !== '', [PLACEHOLDER.number]: number }
    return master.shapes
      .filter((shape) => {
        const kind = placeholderOf(shape)
        return kind === 0 || (wanted[kind] === true && !own.has(kind))
      })
      .map((shape) => this.shape(shape, null, page, master.above, 0))
      .join('')
  }

  private shape(shape: DrawShape, inside: Rect | null, page: Page, master: Master | null, depth: number): string {
    const spot = shape.child && inside ? shape.child : anchorOf(shape.anchor)
    const props = this.propsOf(shape, master)
    if (!spot || boolProp(props, PROP.shapeBits, 1) === true) return ''
    const rotation = fixed(props.get(PROP.rotation))
    const rect = uprightRect(spot, rotation)
    const size = (value: number) => Math.round(value * EMU)
    const place = `<a:off x="${size(rect.left)}" y="${size(rect.top)}"/><a:ext cx="${size(rect.right - rect.left)}" cy="${size(rect.bottom - rect.top)}"/>`
    // O trapézio antigo tem o lado maior em cima.
    const flipV = shape.flipV !== (shape.preset === 8)
    const turn = `rot="${Math.round(rotation * 60_000)}" flipH="${shape.flipH ? 1 : 0}" flipV="${flipV ? 1 : 0}"`
    page.id += 1
    const head = `<p:cNvPr id="${page.id}" name=""/>`
    if (shape.group) {
      if (depth > MAX_GROUPS) return ''
      const { space, shapes } = shape.group
      const inner = `<a:chOff x="${size(space.left)}" y="${size(space.top)}"/><a:chExt cx="${size(space.right - space.left)}" cy="${size(space.bottom - space.top)}"/>`
      return `<p:grpSp><p:nvGrpSpPr>${head}</p:nvGrpSpPr><p:grpSpPr><a:xfrm ${turn}>${place}${inner}</a:xfrm></p:grpSpPr>${shapes.map((item) => this.shape(item, space, page, master, depth + 1)).join('')}</p:grpSp>`
    }
    const number = props.get(PROP.picture)
    if (number !== undefined && number !== 0) {
      const image = this.image(number)
      // O padrão do arquivo é para formas: figura só tem borda quando ela mesma diz.
      const line = boolProp(shape.props, PROP.lineBits, 3) === true ? lineXml(props, page.colors) : ''
      return image ? `<p:pic><p:nvPicPr>${head}</p:nvPicPr><p:blipFill><a:blip r:embed="${page.relations.add('image', `../${image}`)}"/>${cropRect(props)}</p:blipFill><p:spPr><a:xfrm ${turn}>${place}</a:xfrm>${line}</p:spPr></p:pic>` : ''
    }
    const geometry = customGeometry(shape) ?? `<a:prstGeom prst="${presetName(shape)}">${roundness(shape, props)}</a:prstGeom>`
    const straight = STRAIGHT.has(shape.preset)
    const paint = straight ? NO_FILL : this.fill(shape, props, page)
    const body = this.text(shape, props, page)
    return `<p:sp><p:nvSpPr>${head}</p:nvSpPr><p:spPr><a:xfrm ${turn}>${place}</a:xfrm>${geometry}${paint}${lineXml(props, page.colors)}</p:spPr>${body}</p:sp>`
  }

  /** O que a forma diz, por cima da forma do mestre que ela segue e do padrão do arquivo. */
  private propsOf(shape: DrawShape, master: Master | null): Map<number, number> {
    let base: ReadonlyMap<number, number> = this.defaults
    const follow = shape.props.get(PROP.master)
    const kind = MASTER_OF[placeholderOf(shape)]
    for (let above = master; above; above = above.above) {
      const model = above.shapes.find((item) => (follow !== undefined && follow !== 0 ? item.id === follow : kind !== undefined && placeholderOf(item) === kind))
      if (!model) continue
      base = inheritProps(model.props, this.defaults)
      break
    }
    return inheritProps(shape.props, base)
  }

  private fill(shape: DrawShape, props: ReadonlyMap<number, number>, page: Page): string {
    if (boolProp(props, PROP.fillBits, 4) === false) return NO_FILL
    const type = props.get(PROP.fillType) ?? 0
    if (type === 9) return solid(page.background)
    if (type === 2 || type === 3) {
      const image = this.image(props.get(PROP.fillPicture) ?? 0)
      if (image) return `<a:blipFill><a:blip r:embed="${page.relations.add('image', `../${image}`)}"/></a:blipFill>`
    }
    return fillXml(shape, props, page.colors)
  }

  private image(number: number): string | null {
    const known = this.images.get(number)
    if (known !== undefined) return known
    const image = this.store[number - 1]?.() ?? null
    let name: string | null = null
    if (image) {
      this.count += 1
      name = `media/image${this.count}.${image.extension}`
      this.parts[`ppt/${name}`] = image.bytes
    }
    this.images.set(number, name)
    return name
  }

  /* Texto */

  private text(shape: DrawShape, props: ReadonlyMap<number, number>, page: Page): string {
    if (!shape.textbox) return ''
    const [own] = textBlocks(recordsOf(shape.textbox))
    const reference = recordIn(shape.textbox, RECORD.outlineRef)?.data
    const outline = reference && reference.length >= 4 ? page.outline[reference.u32(0)] : undefined
    const block = outline ? { ...outline, ruler: own?.ruler ?? outline.ruler } : own
    if (!block || block.text === '') return ''
    const numbers = numberingOf(shape.client)
    const levels = (level: number) => levelLook(page.styles, block.type, level)
    const look = block.look ? readTextLook(block.look, block.text.length) : { paragraphs: [], letters: [] }
    const ruler = block.ruler ? readRuler(block.ruler) : []
    const marks = new Map(block.marks.map((mark) => [mark.at, mark.kind]))

    let xml = ''
    let start = 0
    for (const line of block.text.split('\r')) {
      const run = runAt(look.paragraphs, start)
      const level = run?.level ?? 0
      const base = levels(level)
      const first = runAt(look.letters, start)?.look
      const paragraph: ParagraphLook = { ...base.paragraph, ...ruler[level], ...run?.look }
      if (paragraph.bullet) paragraph.number = numbers[first?.extra ?? 0]
      const letters: LetterLook = { ...base.letters, ...first }
      xml += `<a:p>${this.paragraphXml(paragraph, letters, page)}${this.runs(line, start, look.letters, base.letters, marks, page)}<a:endParaRPr${this.lettersXml({ ...base.letters, ...runAt(look.letters, start + line.length)?.look }, page)}</a:endParaRPr></a:p>`
      start += line.length + 1
    }
    return `<p:txBody>${bodyXml(props)}${xml}</p:txBody>`
  }

  private runs(line: string, start: number, letters: ReadonlyArray<TextRun<LetterLook>>, base: LetterLook, marks: ReadonlyMap<number, 'number' | 'date' | 'footer'>, page: Page): string {
    let xml = ''
    let text = ''
    let style = ''
    const flush = () => {
      if (text !== '') xml += `<a:r><a:rPr${style}</a:rPr><a:t>${attribute(text)}</a:t></a:r>`
      text = ''
    }
    let from = 0
    let look: TextRun<LetterLook> | undefined
    let until = start
    for (let at = start; at < start + line.length; at += 1) {
      if (at >= until) {
        const [run, end] = runSpan(letters, at)
        until = end
        if (run !== look || from === 0) {
          flush()
          look = run
          style = this.lettersXml({ ...base, ...run?.look }, page)
        }
        from += 1
      }
      const char = line.charAt(at - start)
      const mark = marks.get(at)
      if (mark) text += mark === 'number' ? String(page.number) : mark === 'date' ? page.footers.date : page.footers.footer
      else if (char === '\v') {
        flush()
        xml += '<a:br/>'
      } else text += char
    }
    flush()
    return xml
  }

  /** Atributos e filhos de `rPr`, a partir do nome dele: quem chama fecha. */
  private lettersXml(look: LetterLook, page: Page): string {
    const font = this.fonts[look.font ?? 0]
    const raised = look.position === undefined || look.position === 0 ? '' : ` baseline="${look.position * 1000}"`
    return ` sz="${(look.size ?? 18) * 100}" b="${look.bold ? 1 : 0}" i="${look.italic ? 1 : 0}" u="${look.underline ? 'sng' : 'none'}"${raised}>${solid(textColor(look.color, page.colors))}${font ? `<a:latin typeface="${attribute(font)}"/>` : ''}`
  }

  private paragraphXml(look: ParagraphLook, letters: LetterLook, page: Page): string {
    const gap = (value: number | undefined) => (value === undefined ? '<a:spcPts val="0"/>' : value < 0 ? `<a:spcPts val="${Math.round((-value / POINTS) * 100)}"/>` : `<a:spcPct val="${value * 1000}"/>`)
    const left = look.left ?? 0
    const first = look.first ?? left
    let bullet = '<a:buNone/>'
    if (look.bullet) {
      const color = look.bulletOwnColor && look.bulletColor !== undefined ? textColor(look.bulletColor, page.colors) : textColor(letters.color, page.colors)
      const size = look.bulletOwnSize && look.bulletSize !== undefined && look.bulletSize > 0 ? `<a:buSzPct val="${look.bulletSize * 1000}"/>` : ''
      const font = this.fonts[(look.bulletOwnFont ? look.bulletFont : undefined) ?? letters.font ?? 0] ?? ''
      const code = look.bulletChar ?? 0x2022
      const mark = look.number
        ? `<a:buAutoNum type="${NUMBER_SCHEMES[look.number.scheme] ?? 'arabicPeriod'}" startAt="${look.number.start}"/>`
        : `<a:buChar char="${attribute(String.fromCharCode(code >= 0xf000 && code <= 0xf0ff ? code - 0xf000 : code))}"/>`
      bullet = `<a:buClr><a:srgbClr val="${color}"/></a:buClr>${size}<a:buFont typeface="${attribute(font)}"/>${mark}`
    }
    return `<a:pPr marL="${Math.round(left * EMU)}" indent="${Math.round((first - left) * EMU)}" algn="${ALIGNS[look.align ?? 0] ?? 'l'}"><a:lnSpc>${gap(look.line ?? 100)}</a:lnSpc><a:spcBef>${gap(look.before)}</a:spcBef><a:spcAft>${gap(look.after)}</a:spcAft>${bullet}</a:pPr>`
  }
}

const ALIGNS = ['l', 'ctr', 'r', 'just', 'just', 'just', 'just']
/** O espaço reservado do mestre que cada um do slide segue. */
const MASTER_OF: Record<number, number> = { 13: 1, 15: 1, 14: 2, 16: 2, 18: 2, 19: 2 }

/** Os textos de cada slide, na ordem em que as caixas os citam. */
function slideEntries(list: Bytes): Array<{ reference: number; texts: TextBlock[] }> {
  const entries: Array<{ reference: number; records: DrawRecord[] }> = []
  for (const record of recordsOf(list)) {
    if (record.type === RECORD.slideRef && record.data.length >= 4) entries.push({ reference: record.data.u32(0), records: [] })
    else entries.at(-1)?.records.push(record)
  }
  return entries.map(({ reference, records }) => ({ reference, texts: textBlocks(records) }))
}

function textBlocks(records: Iterable<DrawRecord>): TextBlock[] {
  const blocks: TextBlock[] = []
  // A caixa que só traz a régua (o texto está fora dela) também conta.
  const current = (): TextBlock => {
    const last = blocks.at(-1)
    if (last) return last
    const block: TextBlock = { type: OTHER_TEXT, text: '', marks: [] }
    blocks.push(block)
    return block
  }
  for (const { type, data } of records) {
    const at = data.length >= 4 ? data.u32(0) : 0
    if (type === RECORD.textHeader) blocks.push({ type: at, text: '', marks: [] })
    else if (type === RECORD.textUtf16) current().text = data.utf16(0, data.length >> 1)
    else if (type === RECORD.textLatin) current().text = latin(data.bytes)
    else if (type === RECORD.textLook) current().look = data
    else if (type === RECORD.ruler) current().ruler = data
    else if (type === RECORD.slideNumber) current().marks.push({ at, kind: 'number' })
    else if (type === RECORD.dateMark || type === RECORD.anyDateMark) current().marks.push({ at, kind: 'date' })
    else if (type === RECORD.footerMark) current().marks.push({ at, kind: 'footer' })
  }
  return blocks
}

/** A lista de numeração da caixa, dentro das marcas que o PowerPoint 2000 acrescentou. */
function numberingOf(client: Bytes | undefined): Array<ParagraphLook['number']> {
  const tags = recordIn(client, 0x1388)?.data
  if (tags) {
    for (const tag of recordsOf(tags)) {
      const list = recordIn(recordIn(tag.data, 0x138b)?.data, RECORD.numbering)
      if (list) return readNumbering(list.data)
    }
  }
  return []
}

function runSpan<T>(runs: ReadonlyArray<TextRun<T>>, at: number): [TextRun<T> | undefined, number] {
  let end = 0
  for (const run of runs) {
    end += run.count
    if (at < end) return [run, end]
  }
  return [runs.at(-1), Number.POSITIVE_INFINITY]
}
const runAt = <T>(runs: ReadonlyArray<TextRun<T>>, at: number) => runSpan(runs, at)[0]

/** Cada nível completa o de cima, e cada tipo completa o que ele segue. */
function levelLook(styles: ReadonlyMap<number, LevelLook[]>, type: number, level: number): LevelLook {
  const base = TEXT_BASE[type]
  const look: LevelLook = base === undefined ? { paragraph: {}, letters: {} } : levelLook(styles, base, level)
  const own = styles.get(type) ?? []
  for (const item of own.slice(0, level + 1)) {
    Object.assign(look.paragraph, item.paragraph)
    Object.assign(look.letters, item.letters)
  }
  return look
}

function placeholderOf(shape: DrawShape): number {
  const atom = recordIn(shape.client, RECORD.placeholder)?.data
  return atom && atom.length >= 5 ? atom.u8(4) : 0
}

function anchorOf(data: Bytes | undefined): Rect | null {
  if (!data) return null
  if (data.length >= 16) return { top: data.i32(0), left: data.i32(4), right: data.i32(8), bottom: data.i32(12) }
  return data.length >= 8 ? { top: data.i16(0), left: data.i16(2), right: data.i16(4), bottom: data.i16(6) } : null
}

const FALLBACK_COLORS = ['ffffff', '000000', '808080', '000000', 'bbe0e3', '333399', '009999', '99cc00']

function schemeOf(container: Bytes): string[] {
  const record = [...recordsOf(container)].find((item) => item.type === RECORD.colors && item.instance === 1)
  return FALLBACK_COLORS.map((color, index) => (record && record.data.length >= index * 4 + 4 ? hexOf(record.data.u32(index * 4)) : color))
}

/** Cor de texto: o último byte é o lugar na paleta do slide, ou 254 quando ela vem escrita. */
function textColor(value: number | undefined, colors: readonly string[]): string {
  if (value === undefined) return colors[1] ?? '000000'
  const index = value >>> 24
  return index === 0xfe ? hexOf(value) : (colors[index] ?? colors[1] ?? '000000')
}

function footersOf(container: Bytes | undefined): Footers {
  const atom = recordIn(container, RECORD.footersAtom)?.data
  if (!container || !atom || atom.length < 4) return { date: '', number: false, footer: '' }
  const flags = atom.u16(2)
  const text = (instance: number) => {
    for (const record of recordsOf(container)) if (record.type === RECORD.string && record.instance === instance) return record.data.utf16(0, record.data.length >> 1)
    return ''
  }
  // "Atualizar automaticamente" é a data de hoje, como o PowerPoint imprime.
  const today = (flags & 2) !== 0 ? new Date().toLocaleDateString('pt-BR') : text(0)
  return { date: (flags & 1) !== 0 ? today : '', number: (flags & 8) !== 0, footer: (flags & 0x20) !== 0 ? text(2) : '' }
}
