/**
 * Documento do Word 97 a 2003 (DOC, [MS-DOC]) nas partes XML do DOCX.
 *
 * O texto fica em pedaços espalhados pelo arquivo (a tabela de pedaços diz a ordem); a aparência, em listas à parte,
 * presas à posição do texto no arquivo. Notas, cabeçalhos e caixas de texto vêm depois do texto principal, na mesma
 * numeração de letras ("cp").
 */
import { UserError } from '../../user-error'
import { attribute, Bytes, hexOf, latin, OFFICE_NS, Relations, xmlPart, type Parts, type Unpackers } from './bytes'
import type { CompoundFile } from './compound'
import { cellAlign, changesOf, lineXml, paragraphProps, rowProps, runProps, type Change, type Line, type ParagraphFacts, type RowFacts, type RunFacts } from './doc-props'
import { boolProp, cropRect, customGeometry, fixed, gradientXml, presetName, PROP, readBlipEntry, readBlipStore, readDrawing, readSingleShape, recordIn, recordsOf, uprightRect, type DrawShape, type LegacyImage, type Rect } from './drawing'
import { DAMAGED_LEGACY, LOCKED } from './messages'

const TOO_OLD = 'Este documento é de uma versão do Word anterior à de 1997. Abra-o no Word, salve uma cópia em DOCX e escolha a cópia.'

/** Posição de cada tabela na lista do começo do arquivo (pares de posição e tamanho). */
const TABLE = {
  styles: 1,
  footnoteRefs: 2,
  footnoteTexts: 3,
  sections: 6,
  headers: 11,
  runs: 12,
  paragraphs: 13,
  fonts: 15,
  options: 31,
  pieces: 33,
  shapes: 40,
  headerShapes: 41,
  endnoteRefs: 46,
  endnoteTexts: 47,
  drawings: 50,
  boxes: 56,
  headerBoxes: 58,
  lists: 73,
  listUses: 74,
} as const

const PAGE = 512
/** Onde o Word 2000 em diante guarda "não usar o espaçamento do HTML" (conferido no Word 16, com e sem a opção). */
const ADD_SPACES = { at: 512, bit: 0x04 }
/** Tabelas dentro de tabelas: além disto, o arquivo foi armado para estourar a pilha. */
const MAX_TABLES = 12
const EMU = 635

interface Piece {
  from: number
  to: number
  /** Posição do primeiro caractere no fluxo do texto. */
  at: number
  size: 1 | 2
  extra: Change[]
}

/** Trecho do arquivo com a mesma aparência. */
interface Format {
  from: number
  to: number
  list: Uint8Array
  style: number
  runs?: Map<number, RunFacts>
}

interface Paragraph {
  facts: ParagraphFacts
  xml: string
  /** Fim de célula ou de linha de tabela. */
  cellEnd: boolean
  row?: () => RowFacts
}

/** Onde o texto está: cada parte do pacote tem as próprias ligações e os próprios desenhos. */
interface Story {
  relations: Relations
  /** Desenhos soltos, pela posição do texto em que estão presos. */
  shapes: ReadonlyMap<number, Uint8Array>
  boxes: ReadonlyArray<{ from: number; to: number }>
}

interface OpenField {
  code: string
  result: boolean
  link?: string
  hidden: boolean
}

export function readDoc(file: CompoundFile, unpack: Unpackers): Parts {
  const main = file.stream('WordDocument')
  if (!main || main.length < 0x200) throw new UserError(DAMAGED_LEGACY)
  const head = new Bytes(main)
  const mark = head.u16(0)
  if (mark !== 0xa5ec) throw new UserError(mark === 0xa5dc || mark === 0xa59b || mark === 0xa59c ? TOO_OLD : DAMAGED_LEGACY)
  const flags = head.u16(0x0a)
  if ((flags & 0x100) !== 0) throw new UserError(LOCKED)
  const table = file.stream((flags & 0x200) !== 0 ? '1Table' : '0Table')
  if (!table) throw new UserError(DAMAGED_LEGACY)
  return new DocReader(head, new Bytes(table), new Bytes(file.stream('Data') ?? new Uint8Array()), unpack).read()
}

/** Cada letra pertence a um lugar só: notas, cabeçalhos e caixas que se repetem mais do que isto são de um arquivo armado. */
const REPEATS = 8

class DocReader {
  private readonly main: Bytes
  private readonly table: Bytes
  private readonly data: Bytes
  private readonly unpack: Unpackers
  private readonly parts: Parts = {}
  private readonly fonts: string[]
  private readonly pieces: Piece[]
  private readonly text: string
  private readonly runs: Format[]
  private readonly paragraphs: Format[]
  private readonly sectionEnds = new Set<number>()
  private readonly toggles = new Map<number, Map<number, boolean>>()
  private readonly pictures = new Map<number, string>()
  private readonly storeNames = new Map<number, string | null>()
  private images = 0
  private readonly store: Array<() => LegacyImage | null>
  private readonly drawn = new Map<number, DrawShape>()
  private readonly notes = new Map<number, string>()
  private readonly fields: OpenField[] = []
  /** Letras já percorridas, contando as repetidas. */
  private letters = 0

  constructor(main: Bytes, table: Bytes, data: Bytes, unpack: Unpackers) {
    this.main = main
    this.table = table
    this.data = data
    this.unpack = unpack
    this.fonts = this.readFonts()
    this.pieces = this.readPieces()
    this.text = this.pieces.map((piece) => this.pieceText(piece)).join('')
    this.runs = this.readFormats(TABLE.runs, 1)
    this.paragraphs = this.readFormats(TABLE.paragraphs, 13)
    const drawings = this.block(TABLE.drawings)
    this.store = readBlipStore(recordIn(drawings, 0xf000)?.data, main.bytes, unpack)
    this.readShapes(drawings)
  }

  /* Tabelas do arquivo */

  private block(index: number): Bytes {
    const at = 0x9a + index * 8
    if (at + 8 > this.main.length) return new Bytes(new Uint8Array())
    return new Bytes(this.table.slice(this.main.u32(at), this.main.u32(at + 4)))
  }

  /** Tamanho de cada parte do texto, em letras: principal, notas, cabeçalhos, (macros), comentários, notas do fim, caixas. */
  private bases() {
    const size = (at: number) => Math.max(0, this.main.i32(at))
    const footnotes = size(0x4c)
    const headers = footnotes + size(0x50)
    const endnotes = headers + size(0x54) + size(0x58) + size(0x5c)
    const boxes = endnotes + size(0x60)
    return { footnotes, headers, endnotes, boxes, headerBoxes: boxes + size(0x64) }
  }

  /** Lista de posições seguida dos dados de cada trecho. */
  private spans(index: number, size: number): Array<{ from: number; to: number; data: Bytes }> {
    const source = this.block(index)
    const count = Math.max(0, Math.floor((source.length - 4) / (4 + size)))
    return Array.from({ length: count }, (_, item) => ({
      from: source.u32(item * 4),
      to: source.u32(item * 4 + 4),
      data: new Bytes(source.slice((count + 1) * 4 + item * size, size)),
    }))
  }

  private readFonts(): string[] {
    const source = this.block(TABLE.fonts)
    const names: string[] = []
    if (source.length < 4) return names
    for (let at = 4; at < source.length && names.length < source.u16(0); at += source.u8(at) + 1) {
      const size = source.u8(at) + 1
      const name = size > 40 && at + size <= source.length ? source.utf16(at + 40, Math.floor((size - 40) / 2)) : ''
      names.push(name.split('\0')[0] ?? '')
    }
    return names
  }

  private readPieces(): Piece[] {
    const source = this.block(TABLE.pieces)
    const lists: Uint8Array[] = []
    let at = 0
    while (at + 3 <= source.length && source.u8(at) === 1) {
      lists.push(source.slice(at + 3, source.u16(at + 1)))
      at += 3 + source.u16(at + 1)
    }
    if (at + 5 > source.length || source.u8(at) !== 2) throw new UserError(DAMAGED_LEGACY)
    const list = new Bytes(source.slice(at + 5, source.u32(at + 1)))
    const count = Math.floor((list.length - 4) / 12)
    const pieces: Piece[] = []
    let total = 0
    for (let index = 0; index < count; index += 1) {
      const from = list.u32(index * 4)
      const to = list.u32(index * 4 + 4)
      const entry = (count + 1) * 4 + index * 8
      const position = list.u32(entry + 2)
      const change = list.u16(entry + 6)
      const size = (position & 0x40000000) !== 0 ? 1 : 2
      const start = size === 1 ? (position & 0x3fffffff) >>> 1 : position & 0x3fffffff
      total += to - from
      // Os pedaços não se repetem: juntos, nunca têm mais letras do que o arquivo tem bytes.
      if (from !== (pieces.at(-1)?.to ?? 0) || to < from || total > this.main.length) throw new UserError(DAMAGED_LEGACY)
      pieces.push({ from, to, at: start, size, extra: pieceChanges(change, lists) })
    }
    return pieces
  }

  private pieceText({ from, to, at, size }: Piece): string {
    const text = size === 1 ? latin(this.main.slice(at, to - from)) : this.main.utf16(at, to - from)
    // Um pedaço que passa do fim do arquivo não pode tirar os seguintes do lugar.
    return text.padEnd(to - from, '\0').slice(0, to - from)
  }

  /** Trechos com a mesma aparência, em páginas de 512 bytes: no fim de cada uma, quantos trechos ela tem. */
  private readFormats(index: typeof TABLE.runs | typeof TABLE.paragraphs, width: number): Format[] {
    const formats: Format[] = []
    for (const { data } of this.spans(index, 4)) {
      const page = new Bytes(this.main.slice((data.u32(0) & 0x3fffff) * PAGE, PAGE))
      if (page.length < PAGE) continue
      const count = page.u8(PAGE - 1)
      for (let item = 0; item < count && (count + 1) * 4 + item * width < PAGE - 1; item += 1) {
        const from = page.u32(item * 4)
        const to = page.u32(item * 4 + 4)
        const at = page.u8((count + 1) * 4 + item * width) * 2
        formats.push({ from, to, ...(index === TABLE.runs ? runList(page, at) : this.paragraphList(page, at)) })
      }
    }
    return formats.sort((a, b) => a.from - b.from)
  }

  private paragraphList(page: Bytes, at: number): { list: Uint8Array; style: number } {
    if (at === 0) return { list: new Uint8Array(), style: 0 }
    const short = page.u8(at)
    const [start, size] = short === 0 ? [at + 2, page.u8(at + 1) * 2] : [at + 1, short * 2 - 1]
    if (size < 2 || start + 2 > PAGE) return { list: new Uint8Array(), style: 0 }
    const list = page.slice(start + 2, size - 2)
    // Lista grande demais para a página (linha de tabela com muitas células): ela diz onde está no fluxo de dados.
    const code = list.length >= 6 ? new Bytes(list).u16(0) : 0
    const far = code === 0x6646 || code === 0x6645 ? new Bytes(list).u32(2) : -1
    if (far >= 0 && far + 2 <= this.data.length) return { list: this.data.slice(far + 2, this.data.u16(far)), style: page.u16(start) }
    return { list, style: page.u16(start) }
  }

  private pieceAt(position: number): Piece | undefined {
    return find(this.pieces, position)
  }

  private place(position: number): { piece: Piece; at: number } | null {
    const piece = this.pieceAt(position)
    return piece ? { piece, at: piece.at + (position - piece.from) * piece.size } : null
  }

  /* Pacote */

  read(): Parts {
    const bases = this.bases()
    const sections = this.spans(TABLE.sections, 12)
    for (const { to } of sections) this.sectionEnds.add(to - 1)
    this.parts['word/styles.xml'] = this.stylesPart()
    this.parts['word/numbering.xml'] = this.numberingPart()
    this.parts['word/settings.xml'] = this.settingsPart()

    const relations = new Relations()
    const story: Story = { relations, shapes: this.anchors(TABLE.shapes, 0), boxes: this.boxes(TABLE.boxes, bases.boxes) }
    const plain: Story = { relations: new Relations(), shapes: new Map(), boxes: [] }
    this.notesPart('footnote', TABLE.footnoteRefs, TABLE.footnoteTexts, bases.footnotes, plain)
    this.notesPart('endnote', TABLE.endnoteRefs, TABLE.endnoteTexts, bases.endnotes, plain)

    const properties = this.sectionProps(sections, bases, relations)
    let body = ''
    for (const [index, { from, to }] of sections.entries()) {
      const last = index === sections.length - 1
      body += this.blocks(from, Math.min(to, bases.footnotes), story, last ? '' : properties[index])
      if (last) body += properties[index] ?? ''
    }
    if (sections.length === 0) body = this.blocks(0, bases.footnotes, story)
    this.parts['word/document.xml'] = xmlPart(`<w:document ${OFFICE_NS}><w:body>${body}</w:body></w:document>`)
    this.parts['word/_rels/document.xml.rels'] = relations.part()
    return this.parts
  }

  /** O que o documento diz de si: aqui, se os espaços entre parágrafos se somam. O Word 97 sempre soma e não grava isso. */
  private settingsPart(): Uint8Array {
    const options = this.block(TABLE.options)
    const adds = options.length <= ADD_SPACES.at || (options.u8(ADD_SPACES.at) & ADD_SPACES.bit) !== 0
    return xmlPart(`<w:settings><w:compat><w:doNotUseHTMLParagraphAutoSpacing w:val="${adds ? 1 : 0}"/><w:compatSetting w:name="compatibilityMode" w:val="15"/></w:compat></w:settings>`)
  }

  private stylesPart(): Uint8Array {
    const source = this.block(TABLE.styles)
    const styles: string[] = []
    let standard = ''
    if (source.length > 20) {
      const head = source.u16(0)
      const count = source.u16(2)
      const fixed = source.u16(4)
      standard = this.fonts[source.u16(14)] ?? ''
      const bases = new Map<number, number>()
      let at = 2 + head
      for (let index = 0; index < count && at + 2 <= source.length; index += 1) {
        const size = source.u16(at)
        const style = new Bytes(source.slice(at + 2, size))
        at += 2 + size
        if (style.length < fixed + 2 || fixed < 10) continue
        const kind = style.u16(2) & 0xf
        const base = style.u16(2) >> 4
        const lists = style.u16(4) & 0xf
        let place = fixed + 2 + style.u16(fixed) * 2 + 2
        const own: Uint8Array[] = []
        for (let item = 0; item < lists && place + 2 <= style.length; item += 1) {
          own.push(style.slice(place + 2, style.u16(place)))
          place += 2 + style.u16(place) + (style.u16(place) % 2)
        }
        if (kind !== 1 && kind !== 2) continue
        bases.set(index, base)
        const [first, second] = own
        const paragraph = kind === 1 && first ? [...changesOf(first.subarray(2))] : []
        const run = [...changesOf((kind === 1 ? second : first) ?? new Uint8Array())]
        this.toggles.set(index, new Map(run.filter(({ code, value }) => code >> 8 === 0x08 && value.length > 0).map(({ code, value }) => [code, value.u8(0) === 0x81 ? !this.styleToggle(base)(code) : value.u8(0) === 1])))
        this.styleBases.set(index, base)
        styles.push(
          `<w:style w:type="${kind === 1 ? 'paragraph' : 'character'}"${index === 0 ? ' w:default="1"' : ''} w:styleId="S${index}">${base === 0xfff ? '' : `<w:basedOn w:val="S${base}"/>`}<w:pPr>${paragraphProps(paragraph).xml}</w:pPr><w:rPr>${runProps(run, this.fonts, this.styleToggle(base)).xml}</w:rPr></w:style>`,
        )
      }
    }
    const family = attribute(standard === '' ? 'Times New Roman' : standard)
    return xmlPart(`<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${family}" w:hAnsi="${family}"/><w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults>${styles.join('')}</w:styles>`)
  }

  private readonly styleBases = new Map<number, number>()

  /** Se o estilo (ou o que ele segue) liga o negrito, o itálico... */
  private styleToggle(style: number): (code: number) => boolean {
    return (code) => {
      let id: number | undefined = style
      for (let step = 0; step < 20 && id !== undefined; step += 1) {
        const value = this.toggles.get(id)?.get(code)
        if (value !== undefined) return value
        id = this.styleBases.get(id)
      }
      return false
    }
  }

  private numberingPart(): Uint8Array {
    const at = 0x9a + TABLE.lists * 8
    const lists = this.block(TABLE.lists)
    const uses = this.block(TABLE.listUses)
    if (lists.length < 2 || uses.length < 4) return xmlPart('<w:numbering/>')
    const count = Math.min(lists.u16(0), Math.floor((lists.length - 2) / 28))
    const levels = new Map<number, string[]>()
    // Os níveis vêm logo depois da lista, fora do tamanho que ela declara.
    const cursor = { at: this.main.u32(at) + this.main.u32(at + 4) }
    for (let index = 0; index < count; index += 1) {
      const entry = 2 + index * 28
      const own: string[] = []
      for (let level = 0; level < ((lists.u8(entry + 26) & 1) !== 0 ? 1 : 9); level += 1) own.push(this.level(level, cursor))
      levels.set(lists.i32(entry), own)
    }
    const total = Math.min(uses.u32(0), Math.floor((uses.length - 4) / 16))
    const next = { at: 4 + total * 16 }
    let abstracts = ''
    let numbers = ''
    for (let index = 0; index < total; index += 1) {
      const entry = 4 + index * 16
      const own = [...(levels.get(uses.i32(entry)) ?? [])]
      next.at += 4
      for (let change = 0; change < uses.u8(entry + 12) && next.at + 8 <= uses.length; change += 1) {
        const start = uses.i32(next.at)
        const flags = uses.u32(next.at + 4)
        const level = flags & 0xf
        next.at += 8
        if ((flags & 0x20) !== 0) {
          const place = { at: this.main.u32(0x9a + TABLE.listUses * 8) + next.at }
          const before = place.at
          own[level] = this.level(level, place)
          next.at += place.at - before
        } else if ((flags & 0x10) !== 0) own[level] = (own[level] ?? '').replace(/<w:start w:val="-?\d+"\/>/, `<w:start w:val="${start}"/>`)
      }
      abstracts += `<w:abstractNum w:abstractNumId="${index}">${own.join('')}</w:abstractNum>`
      numbers += `<w:num w:numId="${index + 1}"><w:abstractNumId w:val="${index}"/></w:num>`
    }
    return xmlPart(`<w:numbering>${abstracts}${numbers}</w:numbering>`)
  }

  private level(index: number, cursor: { at: number }): string {
    const { table } = this
    const { at } = cursor
    if (at + 30 > table.length) return ''
    const [runSize, paragraphSize] = [table.u8(at + 24), table.u8(at + 25)]
    const lists = at + 28
    const letters = lists + paragraphSize + runSize
    if (letters + 2 > table.length) return ''
    const count = table.u16(letters)
    cursor.at = letters + 2 + count * 2
    const format = NUMBER_FORMATS[table.u8(at + 4)] ?? 'decimal'
    const places = new Set(Array.from({ length: 9 }, (_, item) => table.u8(at + 6 + item)).filter((place) => place > 0))
    // No texto do nível, a letra de número baixo no lugar marcado é o número de um nível ("%1.").
    const text = Array.from({ length: Math.min(count, 64) }, (_, item) => (letters + 4 + item * 2 > table.length ? 0 : table.u16(letters + 2 + item * 2)))
      .map((code, item) => (places.has(item + 1) && code < 9 ? `%${code + 1}` : String.fromCharCode(code)))
      .join('')
    const paragraph = paragraphProps(changesOf(table.slice(lists, paragraphSize))).xml
    const run = runProps(changesOf(table.slice(lists + paragraphSize, runSize)), this.fonts, () => false).xml
    const follow = ['tab', 'space', 'nothing'][table.u8(at + 15)] ?? 'tab'
    return `<w:lvl w:ilvl="${index}"><w:start w:val="${table.i32(at)}"/><w:numFmt w:val="${format}"/><w:suff w:val="${follow}"/><w:lvlText w:val="${attribute(text)}"/><w:pPr>${paragraph}</w:pPr><w:rPr>${run}</w:rPr></w:lvl>`
  }

  /** Notas de rodapé ou do fim: o texto delas vai a uma parte própria, e o lugar da chamada fica anotado. */
  private notesPart(kind: 'footnote' | 'endnote', refs: number, texts: number, base: number, story: Story): void {
    const places = this.spans(refs, 2)
    const contents = this.spans(texts, 0)
    if (places.length === 0) return
    const notes = places.map(({ from }, index) => {
      const content = contents[index]
      this.notes.set(from, `<w:${kind}Reference w:id="${index + 1}"/>`)
      return `<w:${kind} w:id="${index + 1}">${content ? this.blocks(base + content.from, base + content.to, story) : ''}</w:${kind}>`
    })
    this.parts[`word/${kind}s.xml`] = xmlPart(`<w:${kind}s ${OFFICE_NS}>${notes.join('')}</w:${kind}s>`)
  }

  private sectionProps(sections: ReturnType<DocReader['spans']>, bases: ReturnType<DocReader['bases']>, relations: Relations): string[] {
    const stories = this.spans(TABLE.headers, 0)
    const shapes = this.anchors(TABLE.headerShapes, bases.headers)
    const boxes = this.boxes(TABLE.headerBoxes, bases.headerBoxes)
    let parts = 0
    const reference = (index: number, kind: 'header' | 'footer', type: string): string => {
      const span = stories[index]
      if (!span || span.to - span.from < 2) return ''
      const story: Story = { relations: new Relations(), shapes, boxes }
      parts += 1
      const name = `${kind}${parts}.xml`
      // O último fim de parágrafo é só a separação entre um cabeçalho e o seguinte.
      this.parts[`word/${name}`] = xmlPart(`<w:hdr ${OFFICE_NS}>${this.blocks(bases.headers + span.from, bases.headers + span.to - 1, story)}</w:hdr>`)
      this.parts[`word/_rels/${name}.rels`] = story.relations.part()
      return `<w:${kind}Reference w:type="${type}" r:id="${relations.add(kind, name)}"/>`
    }
    return sections.map(({ data }, index) => {
      const at = data.u32(2)
      const list = at === 0xffffffff || at + 2 > this.main.length ? new Uint8Array() : this.main.slice(at + 2, this.main.u16(at))
      const first = 6 + index * 6
      const references = [
        reference(first + 1, 'header', 'default'),
        reference(first + 3, 'footer', 'default'),
        reference(first + 4, 'header', 'first'),
        reference(first + 5, 'footer', 'first'),
      ].join('')
      return `<w:sectPr>${references}${sectionXml(changesOf(list))}</w:sectPr>`
    })
  }

  /* Texto */

  /** Os parágrafos e as tabelas de um intervalo do texto. */
  private blocks(from: number, end: number, story: Story, section = ''): string {
    const list: Paragraph[] = []
    this.fields.length = 0
    const to = Math.min(end, this.text.length)
    this.letters += Math.max(0, to - from)
    if (this.letters > this.text.length * REPEATS) throw new UserError(DAMAGED_LEGACY)
    let start = from
    for (let at = from; at < to; at += 1) {
      const code = this.text.charCodeAt(at)
      const last = at === to - 1
      if (code !== 0x0d && code !== 0x07 && !(code === 0x0c && this.sectionEnds.has(at)) && !last) continue
      const closed = code === 0x0d || code === 0x07 || code === 0x0c
      list.push(this.paragraph(start, closed ? at : at + 1, at, story, last ? section : ''))
      start = at + 1
    }
    return assemble(list, 0, list.length, 0)
  }

  private paragraph(from: number, to: number, mark: number, story: Story, section: string): Paragraph {
    const place = this.place(mark)
    const format = place ? find(this.paragraphs, place.at) : undefined
    const style = format?.style ?? 0
    const changes = [...changesOf(format?.list ?? new Uint8Array()), ...(place?.piece.extra ?? [])]
    const facts = paragraphProps(changes)
    const own = place ? this.runAt(place.at, place.piece, style).facts.xml : ''
    const row = facts.rowEnd || facts.innerRowEnd ? () => rowProps(changes) : undefined
    const props = `<w:pPr><w:pStyle w:val="S${style}"/>${facts.xml}<w:rPr>${own}</w:rPr>${section}</w:pPr>`
    return {
      facts,
      xml: row ? '' : `<w:p>${props}${this.content(from, to, style, story)}</w:p>`,
      cellEnd: this.text.charCodeAt(mark) === 0x07 || facts.innerCellEnd,
      ...(row && { row }),
    }
  }

  private runAt(at: number, piece: Piece, style: number): { facts: RunFacts; end: number } {
    const format = find(this.runs, at)
    if (!format) return { facts: runProps(piece.extra, this.fonts, this.styleToggle(style)), end: Number.POSITIVE_INFINITY }
    if (piece.extra.length > 0) return { facts: runProps([...changesOf(format.list), ...piece.extra], this.fonts, this.styleToggle(style)), end: format.to }
    format.runs ??= new Map()
    const known = format.runs.get(style) ?? runProps(changesOf(format.list), this.fonts, this.styleToggle(style))
    format.runs.set(style, known)
    return { facts: known, end: format.to }
  }

  private content(from: number, to: number, style: number, story: Story): string {
    let xml = ''
    for (let at = from; at < to; ) {
      const place = this.place(at)
      if (!place) break
      const { piece } = place
      const { facts, end } = this.runAt(place.at, piece, style)
      const until = Math.max(at + 1, Math.min(to, piece.to, piece.from + Math.ceil((end - piece.at) / piece.size)))
      if (!facts.deleted) xml += this.run(at, until, facts, story)
      at = until
    }
    return xml
  }

  /** Um trecho com a mesma aparência: letras comuns, campos, figuras, notas e quebras. */
  private run(from: number, to: number, facts: RunFacts, story: Story): string {
    let xml = ''
    let text = ''
    const props = `<w:rPr>${facts.xml}</w:rPr>`
    const emit = (content: string) => {
      const link = this.fields.findLast((field) => field.link !== undefined)?.link
      const run = `<w:r>${props}${content}</w:r>`
      xml += link === undefined ? run : `<w:hyperlink r:id="${story.relations.add('hyperlink', link, true)}">${run}</w:hyperlink>`
    }
    const flush = () => {
      if (text !== '') emit(`<w:t xml:space="preserve">${attribute(text)}</w:t>`)
      text = ''
    }
    for (let at = from; at < to; at += 1) {
      const code = this.text.charCodeAt(at)
      if (code >= 0x13 && code <= 0x15) {
        flush()
        const mark = this.field(code)
        if (mark !== '') emit(`<w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>${mark}</w:instrText></w:r><w:r>${props}<w:fldChar w:fldCharType="end"/>`)
        continue
      }
      const open = this.fields.at(-1)
      if (open && !open.result) {
        open.code += this.text.charAt(at)
        continue
      }
      if (this.fields.some((field) => !field.result || field.hidden)) continue
      if (facts.symbol && code === 0x28) {
        flush()
        emit(`<w:sym w:font="${attribute(facts.symbol.font)}" w:char="${facts.symbol.code.toString(16)}"/>`)
        continue
      }
      if (code >= 0x20) {
        text += this.text.charAt(at)
        continue
      }
      const special = this.special(code, at, facts, story)
      if (special === '') continue
      flush()
      emit(special)
    }
    flush()
    return xml
  }

  private special(code: number, at: number, facts: RunFacts, story: Story): string {
    switch (code) {
      case 0x01:
        return facts.special && !facts.data && facts.picture !== undefined ? this.inlinePicture(facts.picture, story) : ''
      case 0x02:
        return this.notes.get(at) ?? ''
      case 0x08:
        return this.floating(at, story)
      case 0x09:
        return '<w:tab/>'
      case 0x0b:
        return '<w:br/>'
      case 0x0c:
        return '<w:br w:type="page"/>'
      case 0x0e:
        return '<w:br w:type="column"/>'
      case 0x1e:
        return '<w:noBreakHyphen/>'
      default:
        return ''
    }
  }

  /** Começo, meio e fim de um campo. Devolve o número de página ou o total, que são refeitos em cada folha. */
  private field(code: number): string {
    if (code === 0x13) {
      this.fields.push({ code: '', result: false, hidden: false })
      return ''
    }
    const open = this.fields.at(-1)
    if (!open) return ''
    if (code === 0x15) this.fields.pop()
    if (open.result) return ''
    open.result = true
    const number = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.exec(open.code)
    if (number) {
      open.hidden = true
      return (number[1] ?? '').toUpperCase()
    }
    const link = /^\s*HYPERLINK\s+(?:"([^"]+)"|([^\s"\\]+))/i.exec(open.code)
    const target = link?.[1] ?? link?.[2]
    if (target !== undefined) open.link = target
    return ''
  }

  /* Figuras e caixas */

  private addImage(image: LegacyImage | null): string | null {
    if (!image) return null
    this.images += 1
    const name = `media/image${this.images}.${image.extension}`
    this.parts[`word/${name}`] = image.bytes
    return name
  }

  private inlinePicture(at: number, story: Story): string {
    const { data } = this
    if (at + 0x44 > data.length) return ''
    const size = data.u32(at)
    const head = data.u16(at + 4)
    let from = at + head
    // Figura ligada a um arquivo de fora: o nome dele vem antes.
    if (data.u16(at + 6) === 0x66 && from < data.length) from += 1 + data.u8(from)
    const inner = new Bytes(data.slice(from, Math.max(0, at + size - from)))
    const shapes = [...recordsOf(inner)]
    const shape = shapes.find((record) => record.type === 0xf004)
    const known = this.pictures.get(at)
    const blip = shapes.find((record) => record.type !== 0xf004)
    const name = known ?? (blip ? this.addImage(readBlipEntry(blip, null, this.unpack)) : null)
    if (!name) return ''
    this.pictures.set(at, name)
    const width = (data.i16(at + 28) * data.u16(at + 32)) / 1000
    const height = (data.i16(at + 30) * data.u16(at + 34)) / 1000
    const props = (shape ? readSingleShape(shape.data) : null)?.props ?? new Map<number, number>()
    return `<w:drawing><wp:inline><wp:extent cx="${Math.round(width * EMU)}" cy="${Math.round(height * EMU)}"/>${picture(story.relations.add('image', name), props)}</wp:inline></w:drawing>`
  }

  private readShapes(drawings: Bytes): void {
    // Depois da lista de figuras, um desenho para o texto e outro para os cabeçalhos, cada um com um byte na frente.
    const group = recordIn(drawings, 0xf000)
    if (!group) return
    let at = group.start + group.data.length + 1
    while (at + 8 <= drawings.length) {
      const size = drawings.u32(at + 4)
      if (drawings.u16(at + 2) === 0xf002) for (const shape of readDrawing(new Bytes(drawings.slice(at + 8, size))).shapes) this.drawn.set(shape.id, shape)
      at += 8 + size + 1
    }
  }

  private anchors(index: number, base: number): Map<number, Uint8Array> {
    return new Map(this.spans(index, 26).map(({ from, data }) => [base + from, data.bytes]))
  }

  private boxes(index: number, base: number): Array<{ from: number; to: number }> {
    return this.spans(index, 22).map(({ from, to }) => ({ from: base + from, to: base + to }))
  }

  /** Desenho solto preso a este ponto do texto; de um grupo, cada forma por si. */
  private floating(at: number, story: Story): string {
    const bytes = story.shapes.get(at)
    if (!bytes) return ''
    const spot = new Bytes(bytes)
    const shape = this.drawn.get(spot.i32(0))
    if (!shape) return ''
    const rect: Rect = { left: spot.i32(4), top: spot.i32(8), right: spot.i32(12), bottom: spot.i32(16) }
    return this.shapeXml(shape, rect, shape, spot.u16(20), story, 0)
  }

  private shapeXml(shape: DrawShape, rect: Rect, outer: DrawShape, flags: number, story: Story, depth: number): string {
    if (shape.group && depth < MAX_TABLES) {
      const { space, shapes } = shape.group
      const scaleX = (rect.right - rect.left) / (space.right - space.left || 1)
      const scaleY = (rect.bottom - rect.top) / (space.bottom - space.top || 1)
      return shapes
        .map((item) => {
          const inner = item.child ?? space
          const own = { left: rect.left + (inner.left - space.left) * scaleX, right: rect.left + (inner.right - space.left) * scaleX, top: rect.top + (inner.top - space.top) * scaleY, bottom: rect.top + (inner.bottom - space.top) * scaleY }
          return this.shapeXml(item, own, outer, flags, story, depth + 1)
        })
        .join('')
    }
    const { props } = shape
    if (boolProp(outer.props, PROP.shapeBits, 1) === true) return ''
    const number = props.get(PROP.picture)
    const name = number === undefined || number === 0 ? null : this.storePicture(number)
    let content: string
    if (name) content = picture(story.relations.add('image', name), props)
    else {
      const box = story.boxes[(props.get(PROP.textId) ?? 0) / 0x10000 - 1]
      // Letreiro (WordArt): sem as letras dele, sobraria uma caixa vazia.
      if (shape.preset >= WORD_ART.from && shape.preset <= WORD_ART.to) return ''
      const text = box ? `<wps:txbx><w:txbxContent>${this.aside(box.from, Math.max(box.from, box.to - 1), story)}</w:txbxContent></wps:txbx>` : ''
      content = `<a:graphic><a:graphicData uri="shape"><wps:wsp><wps:spPr>${turnXml(shape)}${customGeometry(shape) ?? `<a:prstGeom prst="${presetName(shape)}"/>`}${paint(shape, props)}</wps:spPr>${text}${bodyXml(props)}</wps:wsp></a:graphicData></a:graphic>`
    }
    return anchorXml(uprightRect(rect, fixed(props.get(PROP.rotation))), outer, flags, content)
  }

  /** O texto de uma caixa, sem perder os campos abertos em volta dela. */
  private aside(from: number, to: number, story: Story): string {
    const outside = [...this.fields]
    const xml = this.blocks(from, to, { ...story, shapes: new Map() })
    this.fields.splice(0, this.fields.length, ...outside)
    return xml
  }

  private storePicture(number: number): string | null {
    const known = this.storeNames.get(number)
    if (known !== undefined) return known
    const name = this.addImage(this.store[number - 1]?.() ?? null)
    this.storeNames.set(number, name)
    return name
  }
}

const WORD_ART = { from: 136, to: 175 }

const NUMBER_FORMATS: Record<number, string> = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 22: 'decimalZero', 23: 'bullet', 255: 'none' }

/** O trecho que contém a posição, em uma lista em ordem. */
function find<T extends { from: number; to: number }>(list: readonly T[], position: number): T | undefined {
  let low = 0
  let high = list.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const item = list[middle]
    if (!item) return undefined
    if (position < item.from) high = middle - 1
    else if (position >= item.to) low = middle + 1
    else return item
  }
  return undefined
}

function runList(page: Bytes, at: number): { list: Uint8Array; style: number } {
  return { list: at === 0 ? new Uint8Array() : page.slice(at + 1, page.u8(at)), style: 0 }
}

/** Mudanças gravadas junto do pedaço (salvamento rápido do Word 97 e 2000): uma lista ou uma mudança só. */
const SHORT_CHANGES: Record<number, number> = { 0x05: 0x2403, 0x08: 0x2406, 0x09: 0x2407, 0x55: 0x0835, 0x56: 0x0836, 0x57: 0x0837, 0x5a: 0x083a, 0x5b: 0x083b, 0x5c: 0x083c, 0x5e: 0x2a3e, 0x62: 0x2a42, 0x68: 0x2a48 }

function pieceChanges(value: number, lists: readonly Uint8Array[]): Change[] {
  if (value === 0) return []
  if ((value & 1) !== 0) return [...changesOf(lists[value >> 1] ?? new Uint8Array())]
  const code = SHORT_CHANGES[(value >> 1) & 0x7f]
  return code === undefined ? [] : [{ code, value: new Bytes(Uint8Array.of(value >> 8)) }]
}

/* Seções */

function sectionXml(changes: Iterable<Change>): string {
  const page = { width: 12_240, height: 15_840, left: 1800, right: 1800, top: 1440, bottom: 1440, header: 720, footer: 720, gutter: 0 }
  let type = 'nextPage'
  let title = false
  let columns = 1
  let gap = 720
  for (const { code, value } of changes) {
    switch (code) {
      case 0x3009:
        type = value.u8(0) === 0 ? 'continuous' : 'nextPage'
        break
      case 0x300a:
        title = value.u8(0) !== 0
        break
      case 0x500b:
        columns = value.u16(0) + 1
        break
      case 0x900c:
        gap = value.u16(0)
        break
      case 0xb01f:
        page.width = value.u16(0)
        break
      case 0xb020:
        page.height = value.u16(0)
        break
      case 0xb021:
        page.left = value.u16(0)
        break
      case 0xb022:
        page.right = value.u16(0)
        break
      case 0x9023:
        page.top = value.i16(0)
        break
      case 0x9024:
        page.bottom = value.i16(0)
        break
      case 0xb017:
        page.header = value.u16(0)
        break
      case 0xb018:
        page.footer = value.u16(0)
        break
      case 0xb025:
        page.gutter = value.u16(0)
        break
      default:
        break
    }
  }
  return `<w:type w:val="${type}"/><w:pgSz w:w="${page.width}" w:h="${page.height}"/><w:pgMar w:top="${page.top}" w:right="${page.right}" w:bottom="${page.bottom}" w:left="${page.left + page.gutter}" w:header="${page.header}" w:footer="${page.footer}"/><w:cols w:num="${columns}" w:space="${gap}"/><w:titlePg w:val="${title ? 1 : 0}"/>`
}

/* Tabelas */

/** Junta os parágrafos seguidos que estão em tabela; o que está em tabela dentro de tabela é montado pela mesma regra. */
function assemble(list: readonly Paragraph[], from: number, to: number, depth: number): string {
  let xml = ''
  for (let at = from; at < to; ) {
    const item = list[at]
    if (!item) break
    if (item.facts.depth <= depth || depth >= MAX_TABLES) {
      xml += item.xml
      at += 1
      continue
    }
    let end = at
    while (end < to && (list[end]?.facts.depth ?? 0) > depth) end += 1
    xml += tableXml(list, at, end, depth + 1)
    at = end
  }
  return xml
}

function tableXml(list: readonly Paragraph[], from: number, to: number, depth: number): string {
  const rows: Array<{ facts: RowFacts; cells: string[] }> = []
  let cells: string[] = []
  let start = from
  for (let at = from; at < to; at += 1) {
    const item = list[at]
    if (!item || item.facts.depth !== depth) continue
    if (item.row) {
      rows.push({ facts: item.row(), cells })
      cells = []
      start = at + 1
    } else if (item.cellEnd) {
      cells.push(assemble(list, start, at + 1, depth))
      start = at + 1
    }
  }
  // Linha sem fim (arquivo cortado): o texto continua aparecendo, fora da tabela.
  const rest = cells.join('') + assemble(list, start, to, depth)
  if (rows.length === 0) return rest
  const edges = columnEdges(rows.map((row) => row.facts))
  const [first] = rows
  const grid = edges.slice(1).map((edge, index) => `<w:gridCol w:w="${edge - (edges[index] ?? 0)}"/>`).join('')
  const align = ['left', 'center', 'right'][first?.facts.align ?? 0] ?? 'left'
  const head = `<w:tblPr><w:tblInd w:w="${edges[0] ?? 0}"/><w:jc w:val="${align}"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>`
  return `<w:tbl>${head}${rows.map((row, index) => rowXml(row.facts, row.cells, edges, index === 0, index === rows.length - 1)).join('')}</w:tbl>${rest}`
}

/** Divisões mais perto que isto (meio milímetro) são a mesma coluna, arrastada de leve em uma linha. */
const SAME_EDGE = 20

function columnEdges(rows: readonly RowFacts[]): number[] {
  const edges: number[] = []
  for (const edge of rows.flatMap((row) => row.edges).sort((a, b) => a - b)) if (edges.length === 0 || edge - (edges.at(-1) ?? 0) > SAME_EDGE) edges.push(edge)
  return edges
}

const nearest = (edges: readonly number[], value: number): number => {
  const index = edges.findIndex((edge) => value - edge <= SAME_EDGE)
  return index === -1 ? edges.length - 1 : index
}

function rowXml(row: RowFacts, contents: readonly string[], edges: readonly number[], first: boolean, last: boolean): string {
  const before = nearest(edges, row.edges[0] ?? 0)
  let xml = ''
  for (let index = 0; index < row.cells.length; index += 1) {
    const cell = row.cells[index]
    if (!cell || (cell.joined && index > 0)) continue
    let end = index + 1
    while (row.cells[end]?.joined) end += 1
    const span = Math.max(1, nearest(edges, row.edges[end] ?? 0) - nearest(edges, row.edges[index] ?? 0))
    const line = (side: 'top' | 'left' | 'bottom' | 'right', outer: boolean): Line | null => {
      const own = (side === 'right' ? row.cells[end - 1] : cell)?.lines[side]
      return own === undefined ? (row.borders[outer ? side : side === 'top' || side === 'bottom' ? 'insideH' : 'insideV'] ?? null) : own
    }
    const borders = lineXml('top', line('top', first)) + lineXml('left', line('left', index === 0)) + lineXml('bottom', line('bottom', last)) + lineXml('right', line('right', end === row.cells.length))
    const margins = (['top', 'left', 'bottom', 'right'] as const).map((side) => `<w:${side} w:w="${cell.padding[side] ?? row.padding[side]}"/>`).join('')
    const merge = cell.vertical === 0 ? '' : cell.vertical === 1 ? '<w:vMerge/>' : '<w:vMerge w:val="restart"/>'
    const shade = cell.shade ? `<w:shd w:val="clear" w:fill="${cell.shade}"/>` : ''
    xml += `<w:tc><w:tcPr><w:gridSpan w:val="${span}"/>${merge}<w:tcBorders>${borders}</w:tcBorders>${shade}<w:tcMar>${margins}</w:tcMar><w:vAlign w:val="${cellAlign(cell.align)}"/></w:tcPr>${contents[index] ?? ''}</w:tc>`
  }
  const height = row.height === 0 ? '' : `<w:trHeight w:val="${Math.abs(row.height)}" w:hRule="${row.height < 0 ? 'exact' : 'atLeast'}"/>`
  return `<w:tr><w:trPr>${before > 0 ? `<w:gridBefore w:val="${before}"/>` : ''}${height}<w:tblHeader w:val="${row.header ? 1 : 0}"/></w:trPr>${xml}</w:tr>`
}

/* Desenhos */

const picture = (relation: string, props: ReadonlyMap<number, number>): string =>
  `<a:graphic><a:graphicData uri="picture"><pic:pic><pic:blipFill><a:blip r:embed="${relation}"/>${cropRect(props)}</pic:blipFill></pic:pic></a:graphicData></a:graphic>`

/** Fundo e contorno: sem nada escrito, branco com linha preta de 0,75 ponto. */
function paint(shape: DrawShape, props: ReadonlyMap<number, number>): string {
  const written = (value: number | undefined, fallback: string) => (value === undefined || (value & 0x1900_0000) !== 0 ? fallback : hexOf(value))
  const color = (id: number, fallback: string) => written(props.get(id), fallback)
  const fore = color(PROP.fillColor, 'ffffff')
  const fill = boolProp(props, PROP.fillBits, 4) === false ? '' : gradientXml(shape, props, { fore, back: color(PROP.fillBack, 'ffffff'), of: (value) => written(value, fore) }) || `<a:solidFill><a:srgbClr val="${fore}"/></a:solidFill>`
  const line = boolProp(props, PROP.lineBits, 3) === false ? '' : `<a:ln w="${props.get(PROP.lineWidth) ?? 9525}"><a:solidFill><a:srgbClr val="${color(PROP.lineColor, '000000')}"/></a:solidFill></a:ln>`
  return fill + line
}

const turnXml = (shape: DrawShape): string => `<a:xfrm rot="${Math.round(fixed(shape.props.get(PROP.rotation)) * 60_000)}" flipH="${shape.flipH ? 1 : 0}" flipV="${shape.flipV ? 1 : 0}"/>`

/** Folga do texto dentro da caixa e onde ele fica na altura. */
function bodyXml(props: ReadonlyMap<number, number>): string {
  const side = (name: string, id: number, fallback: number) => ` ${name}="${props.get(id) ?? fallback}"`
  const anchor = ['t', 'ctr', 'b'][(props.get(PROP.anchorText) ?? 0) % 3] ?? 't'
  return `<wps:bodyPr${side('lIns', PROP.textLeft, 91_440)}${side('tIns', PROP.textTop, 45_720)}${side('rIns', PROP.textRight, 91_440)}${side('bIns', PROP.textBottom, 45_720)} anchor="${anchor}"/>`
}

const ALIGNS = ['', 'left', 'center', 'right']
const HORIZONTAL = ['margin', 'page', 'column', 'column']
const VERTICAL = ['margin', 'page', 'paragraph', 'paragraph']
const POSITION = { horizontal: 0x38f, horizontalFrom: 0x390, verticalFrom: 0x392 }

function anchorXml(rect: Rect, outer: DrawShape, flags: number, content: string): string {
  const fromX = HORIZONTAL[outer.props.get(POSITION.horizontalFrom) ?? (flags >> 1) & 3] ?? 'column'
  const fromY = VERTICAL[outer.props.get(POSITION.verticalFrom) ?? (flags >> 3) & 3] ?? 'paragraph'
  const align = ALIGNS[outer.props.get(POSITION.horizontal) ?? 0] ?? ''
  const wrap = (flags >> 5) & 0xf
  const emu = (value: number) => Math.round(value * EMU)
  const x = align !== '' && !outer.group ? `<wp:align>${align}</wp:align>` : `<wp:posOffset>${emu(rect.left)}</wp:posOffset>`
  const around = wrap === 3 ? '<wp:wrapNone/>' : wrap === 1 ? '<wp:wrapTopAndBottom/>' : '<wp:wrapSquare/>'
  return `<w:drawing><wp:anchor behindDoc="${(flags & 0x4000) !== 0 && wrap === 3 ? 1 : 0}"><wp:positionH relativeFrom="${fromX}">${x}</wp:positionH><wp:positionV relativeFrom="${fromY}"><wp:posOffset>${emu(rect.top)}</wp:posOffset></wp:positionV><wp:extent cx="${emu(rect.right - rect.left)}" cy="${emu(rect.bottom - rect.top)}"/>${around}${content}</wp:anchor></w:drawing>`
}
