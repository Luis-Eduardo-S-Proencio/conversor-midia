/** Do documento montado às partes de um arquivo .docx (Office Open XML). O ZIP é feito por quem chama. */
import { naturalLineHeight } from './fonts'
import type { Border, CellBorders } from './grid'
import { sameProps } from './inlines'
import type { Cell, Doc, DocBlock, FloatPosition, Inline, ListDef, NoteList, Paragraph, Row, Section, Table, TextProps } from './model'
import type { NoteKind } from './page-content'

/** Figura pronta para entrar no arquivo. */
export interface DocxImage {
  /** Caminho dentro do pacote ("media/image1.png"). */
  path: string
}

export interface DocxOptions {
  images: readonly DocxImage[]
  /** Idioma para o corretor do Word. */
  language?: string
}

export interface DocxPart {
  path: string
  xml: string
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
const WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape'
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NAMESPACES = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}" xmlns:mc="${MC}" xmlns:wps="${WPS}"`

/** Caractere que o XML não aceita: de controle, substituto solto, FFFE e FFFF. */
function isXmlChar(code: number): boolean {
  return code === 9 || code === 10 || code === 13 || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || code >= 0x10000
}

export function escapeXml(text: string): string {
  let result = ''
  for (const char of text) {
    if (!isXmlChar(char.codePointAt(0) ?? 0)) continue
    if (char === '&') result += '&amp;'
    else if (char === '<') result += '&lt;'
    else if (char === '>') result += '&gt;'
    else if (char === '"') result += '&quot;'
    else result += char
  }
  return result
}

/** Pontos → vigésimos de ponto (a medida do Word), dentro do que ele aceita. */
const twips = (points: number) => Math.round(Math.max(-1584, Math.min(1584, points)) * 20)
const emu = (points: number) => Math.round(points * 12700)
const halfPoints = (size: number) => Math.max(2, Math.round(size * 2))

const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:', 'ftp:'])

/** Só endereços comuns e bem formados: um inválido faria o Word recusar o arquivo. */
export function safeLink(url: string): string | null {
  try {
    const parsed = new URL(url)
    return LINK_PROTOCOLS.has(parsed.protocol) && parsed.href.length < 2000 ? parsed.href : null
  } catch {
    return null // endereço malformado: o texto fica, sem o link
  }
}

/** Uma parte do documento (corpo, cabeçalho, rodapé) e as ligações dela com figuras e links. */
class PartWriter {
  private readonly relations: string[] = []
  private readonly links = new Map<string, string>()
  private readonly pictures = new Map<number, string>()
  private readonly doc: Doc
  private readonly images: readonly DocxImage[]
  private readonly headings: ReadonlyArray<TextProps>
  private readonly counter: { next: number }

  constructor(doc: Doc, images: readonly DocxImage[], headings: ReadonlyArray<TextProps>, counter: { next: number }) {
    this.doc = doc
    this.images = images
    this.headings = headings
    this.counter = counter
  }

  relate(type: string, target: string, external = false): string {
    const id = `rId${this.relations.length + 1}`
    this.relations.push(`<Relationship Id="${id}" Type="${R}/${type}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ''}/>`)
    return id
  }

  relationsXml(): string | null {
    return this.relations.length === 0 ? null : `${DECLARATION}<Relationships xmlns="${REL}">${this.relations.join('')}</Relationships>`
  }

  /* Texto */

  private runProps(props: TextProps, base: TextProps): string {
    const parts: string[] = []
    if (props.font !== base.font) {
      const font = escapeXml(props.font)
      parts.push(`<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`)
    }
    if (props.bold !== base.bold) parts.push(props.bold ? '<w:b/><w:bCs/>' : '<w:b w:val="0"/><w:bCs w:val="0"/>')
    if (props.italic !== base.italic) parts.push(props.italic ? '<w:i/><w:iCs/>' : '<w:i w:val="0"/><w:iCs w:val="0"/>')
    if (props.strike) parts.push('<w:strike/>')
    if (props.color !== base.color) parts.push(`<w:color w:val="${props.color}"/>`)
    if (props.size !== base.size) parts.push(`<w:sz w:val="${halfPoints(props.size)}"/><w:szCs w:val="${halfPoints(props.size)}"/>`)
    if (props.underline) parts.push('<w:u w:val="single"/>')
    if (props.shade !== undefined) parts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${props.shade}"/>`)
    if (props.vertical) parts.push(`<w:vertAlign w:val="${props.vertical === 'super' ? 'superscript' : 'subscript'}"/>`)
    if (props.rtl) parts.push('<w:rtl/>')
    return parts.length === 0 ? '' : `<w:rPr>${parts.join('')}</w:rPr>`
  }

  private inline(inline: Inline, base: TextProps): string {
    switch (inline.kind) {
      case 'text': {
        const run = `<w:r>${this.runProps(inline.props, base)}<w:t xml:space="preserve">${escapeXml(inline.text)}</w:t></w:r>`
        const url = inline.link === undefined ? null : safeLink(inline.link)
        return url === null ? run : `<w:hyperlink r:id="${this.link(url)}">${run}</w:hyperlink>`
      }
      case 'tab':
        return `<w:r>${this.runProps(inline.props, base)}<w:tab/></w:r>`
      case 'break':
        return `<w:r><w:br w:type="${inline.type}"/></w:r>`
      case 'field':
        return this.field(inline.field === 'page' ? 'PAGE' : 'NUMPAGES', this.runProps(inline.props, base))
      case 'image':
        return this.picture(inline)
      case 'shape':
        return this.shape(inline)
      case 'note':
        return this.note(inline, this.runProps(inline.props, base))
    }
  }

  private field(instruction: string, properties: string): string {
    const run = (content: string) => `<w:r>${properties}${content}</w:r>`
    const mark = (type: string) => run(`<w:fldChar w:fldCharType="${type}"/>`)
    return mark('begin') + run(`<w:instrText xml:space="preserve"> ${instruction} </w:instrText>`) + mark('separate') + run('<w:t>1</w:t>') + mark('end')
  }

  /** O número da nota: contado pelo Word, ou o do PDF quando ele não segue uma sequência. */
  private note({ note, id, mark, self }: Extract<Inline, { kind: 'note' }>, properties: string): string {
    const counted = (note === 'footnote' ? this.doc.footnotes : this.doc.endnotes).numbering.format !== null
    const text = counted ? '' : `<w:t xml:space="preserve">${escapeXml(mark)}</w:t>`
    if (self) return `<w:r>${properties}${counted ? `<w:${note}Ref/>` : text}</w:r>`
    return `<w:r>${properties}<w:${note}Reference${counted ? '' : ' w:customMarkFollows="1"'} w:id="${id}"/>${text}</w:r>`
  }

  private link(url: string): string {
    const known = this.links.get(url)
    if (known) return known
    const id = this.relate('hyperlink', url, true)
    this.links.set(url, id)
    return id
  }

  private picture(inline: Extract<Inline, { kind: 'image' }>): string {
    const image = this.images[inline.image]
    if (!image) return ''
    const relation = this.pictures.get(inline.image) ?? this.relate('image', image.path)
    this.pictures.set(inline.image, relation)
    const id = this.counter.next
    this.counter.next += 1
    const cx = Math.max(1, emu(inline.width))
    const cy = Math.max(1, emu(inline.height))
    const graphic =
      `<a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Imagem ${id}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${relation}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`
    const extent = `<wp:extent cx="${cx}" cy="${cy}"/>`
    const names = `<wp:docPr id="${id}" name="Imagem ${id}"/><wp:cNvGraphicFramePr/>`
    const { float } = inline
    if (!float) return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">${extent}${names}${graphic}</wp:inline></w:drawing></w:r>`
    return `<w:r><w:drawing>${anchor(float, PICTURE_LEVEL + id, `${extent}<wp:effectExtent l="0" t="0" r="0" b="0"/>`, `${names}${graphic}`)}</w:drawing></w:r>`
  }

  /** Forma de verdade, que dá para recolorir e mover no Word. Fica acima das figuras de fundo e abaixo do texto. */
  private shape({ width, height, float, fill, line, radius }: Extract<Inline, { kind: 'shape' }>): string {
    const id = this.counter.next
    this.counter.next += 1
    const cx = Math.max(1, emu(width))
    const cy = Math.max(1, emu(height))
    const rounding = Math.round(Math.min(50_000, (radius / Math.max(1, Math.min(width, height))) * 100_000))
    const geometry = rounding > 0 ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${rounding}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>'
    const paint = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`
    const graphic =
      `<a:graphic><a:graphicData uri="${WPS}"><wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>${geometry}` +
      `${fill === undefined ? '<a:noFill/>' : paint(fill)}${line ? `<a:ln w="${emu(line.thickness)}">${paint(line.color)}</a:ln>` : '<a:ln><a:noFill/></a:ln>'}</wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic>`
    const body = anchor(float, SHAPE_LEVEL + id, `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>`, `<wp:docPr id="${id}" name="Forma ${id}"/><wp:cNvGraphicFramePr/>${graphic}`)
    return `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${body}</w:drawing></mc:Choice></mc:AlternateContent></w:r>`
  }

  /* Parágrafos */

  private paragraph(paragraph: Paragraph, options: { section?: string; emptySize?: number } = {}): string {
    const base = paragraph.heading === 0 ? this.doc.base : (this.headings[paragraph.heading - 1] ?? this.doc.base)
    const properties: string[] = []
    if (paragraph.heading > 0) properties.push(`<w:pStyle w:val="Heading${paragraph.heading}"/>`)
    if (paragraph.frame) {
      const { x, y, width, height } = paragraph.frame
      properties.push(`<w:framePr w:w="${twips(width)}" w:h="${twips(height)}" w:hRule="exact" w:wrap="around" w:vAnchor="page" w:hAnchor="page" w:x="${Math.max(1, twips(x))}" w:y="${Math.max(1, twips(y))}"/>`)
    }
    if (paragraph.list) properties.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${paragraph.list.id}"/></w:numPr>`)
    if (paragraph.rule) properties.push(`<w:pBdr>${border('bottom', paragraph.rule, Math.round(paragraph.rule.space))}</w:pBdr>`)
    if (paragraph.shade !== undefined) properties.push(`<w:shd w:val="clear" w:color="auto" w:fill="${paragraph.shade}"/>`)
    if (paragraph.tabs.length > 0) {
      const stops = paragraph.tabs.map((tab) => `<w:tab w:val="${tab.align}"${tab.leader ? ` w:leader="${tab.leader}"` : ''} w:pos="${twips(tab.at)}"/>`)
      properties.push(`<w:tabs>${stops.join('')}</w:tabs>`)
    }
    if (paragraph.rtl) properties.push('<w:bidi/>')
    const empty = paragraph.children.length === 0
    // Só com o que flutua: a linha é apenas onde ele fica preso, e não pode empurrar o que vem depois.
    const anchorOnly = !empty && paragraph.children.every((inline) => inline.kind === 'shape' || (inline.kind === 'image' && inline.float !== undefined))
    const size = anchorOnly ? 1 : empty ? (options.emptySize ?? (paragraph.before > 0 || paragraph.rule || options.section ? 1 : this.doc.base.size)) : null
    const spacing = [
      ...(paragraph.before > 0 ? [`w:before="${twips(paragraph.before)}"`] : []),
      ...(paragraph.after > 0 ? [`w:after="${twips(paragraph.after)}"`] : []),
      ...(paragraph.height !== undefined ? [`w:line="${twips(Math.min(MAX_LINE, paragraph.height))}" w:lineRule="exact"`] : size !== null && size <= 2 ? ['w:line="20" w:lineRule="exact"'] : Math.abs(paragraph.lineHeight - 1) > 0.005 ? [`w:line="${Math.round(paragraph.lineHeight * 240)}" w:lineRule="auto"`] : []),
    ]
    if (spacing.length > 0) properties.push(`<w:spacing ${spacing.join(' ')}/>`)
    const left = twips(paragraph.left)
    const right = twips(paragraph.right)
    const first = twips(paragraph.firstLine)
    // O recuo do nível da lista só deixa de valer com o do parágrafo escrito.
    if (left !== 0 || right !== 0 || first !== 0 || paragraph.list) {
      properties.push(`<w:ind w:left="${left}"${right === 0 ? '' : ` w:right="${right}"`}${first < 0 ? ` w:hanging="${-first}"` : ` w:firstLine="${first}"`}/>`)
    }
    if (paragraph.align !== 'left') properties.push(`<w:jc w:val="${paragraph.align}"/>`)
    if (paragraph.frame) properties.push(`<w:textDirection w:val="${paragraph.frame.direction === 'up' ? 'btLr' : 'tbRl'}"/>`)
    if (paragraph.list) properties.push(this.runProps({ ...paragraph.list.props, underline: undefined, shade: undefined }, base))
    else if (size !== null) properties.push(`<w:rPr><w:sz w:val="${halfPoints(size)}"/><w:szCs w:val="${halfPoints(size)}"/></w:rPr>`)
    if (options.section) properties.push(options.section)
    const pPr = properties.length > 0 ? `<w:pPr>${properties.join('')}</w:pPr>` : ''
    return `<w:p>${pPr}${paragraph.children.map((inline) => this.inline(inline, base)).join('')}</w:p>`
  }

  /* Tabelas */

  private table(table: Table): string {
    const total = table.widths.reduce((sum, width) => sum + width, 0)
    const grid = table.widths.map((width) => `<w:gridCol w:w="${Math.max(1, twips(width))}"/>`).join('')
    const properties =
      `<w:tblPr><w:tblW w:w="${twips(total)}" w:type="dxa"/><w:tblInd w:w="${twips(table.indent)}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
      `<w:tblCellMar><w:left w:w="${twips(table.padding.left)}" w:type="dxa"/><w:right w:w="${twips(table.padding.right)}" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    return `<w:tbl>${properties}<w:tblGrid>${grid}</w:tblGrid>${table.rows.map((row) => this.row(row, table)).join('')}</w:tbl>`
  }

  private row(row: Row, table: Table): string {
    let column = 0
    const cells = row.cells.map((cell) => {
      const width = table.widths.slice(column, column + cell.columnSpan).reduce((sum, value) => sum + value, 0)
      column += cell.columnSpan
      return this.cell(cell, width, row.height)
    })
    return `<w:tr><w:trPr><w:trHeight w:val="${Math.max(1, twips(row.height))}"/></w:trPr>${cells.join('')}</w:tr>`
  }

  private cell(cell: Cell, width: number, height: number): string {
    const borders = cellBorders(cell.borders)
    const properties = [
      `<w:tcW w:w="${Math.max(1, twips(width))}" w:type="dxa"/>`,
      ...(cell.columnSpan > 1 ? [`<w:gridSpan w:val="${cell.columnSpan}"/>`] : []),
      ...(cell.merge ? [cell.merge === 'start' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>'] : []),
      ...(borders === '' ? [] : [`<w:tcBorders>${borders}</w:tcBorders>`]),
      ...(cell.shade === undefined ? [] : [`<w:shd w:val="clear" w:color="auto" w:fill="${cell.shade}"/>`]),
      ...(cell.valign === 'top' ? [] : [`<w:vAlign w:val="${cell.valign}"/>`]),
    ]
    // Célula vazia e baixa: letra do tamanho que cabe, para a linha não crescer.
    const fitting = Math.max(1, Math.min(this.doc.base.size, Math.floor(height / naturalLineHeight(this.doc.base.font))))
    return `<w:tc><w:tcPr>${properties.join('')}</w:tcPr>${this.blocks(cell.content, fitting)}</w:tc>`
  }

  blocks(blocks: readonly DocBlock[], emptySize?: number): string {
    return blocks.map((block) => (block.kind === 'table' ? this.table(block) : this.paragraph(block, emptySize === undefined ? {} : { emptySize }))).join('')
  }

  /** Blocos de uma seção; as propriedades dela vão no último parágrafo. */
  section(section: Section, properties: string): string {
    const last = section.blocks.at(-1)
    if (last?.kind === 'paragraph') return this.blocks(section.blocks.slice(0, -1)) + this.paragraph(last, { section: properties })
    return this.blocks(section.blocks) + this.paragraph(EMPTY, { section: properties })
  }

  /** Última seção: as propriedades fecham o corpo, e depois de tabela é preciso um parágrafo. */
  lastSection(section: Section, properties: string): string {
    const closing = section.blocks.at(-1)?.kind === 'table' ? this.paragraph(EMPTY, { emptySize: 1 }) : ''
    return this.blocks(section.blocks) + closing + properties
  }
}

/** Alturas na pilha: as figuras embaixo, as formas em cima delas. */
const PICTURE_LEVEL = 251_658_240
const SHAPE_LEVEL = PICTURE_LEVEL + 1_000_000

/** Algo solto na folha, em posição contada da borda dela. */
function anchor({ x, y, behind, wraps = !behind }: FloatPosition, level: number, size: string, content: string): string {
  return (
    `<wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="${level}" behindDoc="${behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">` +
    `<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH>` +
    `<wp:positionV relativeFrom="page"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>${size}${wraps ? '<wp:wrapSquare wrapText="bothSides"/>' : '<wp:wrapNone/>'}${content}</wp:anchor>`
  )
}

/** Maior altura de linha que o Word aceita, em pontos. */
const MAX_LINE = 1584

const EMPTY: Paragraph = { kind: 'paragraph', heading: 0, align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, lineHeight: 1, tabs: [], children: [] }

/** Espessuras do menu do Word, em oitavos de ponto: as do meio ele desenha como a menor, e a borda sairia apagada. */
const BORDER_SIZES = [2, 4, 6, 8, 12, 18, 24, 36, 48]

function borderSize(thickness: number): number {
  const size = thickness * 8
  if (size > 52) return Math.min(96, Math.round(size))
  return BORDER_SIZES.reduce((best, option) => (Math.abs(option - size) < Math.abs(best - size) ? option : best))
}

function border(side: string, { color, thickness }: Border, space = 0): string {
  return `<w:${side} w:val="single" w:sz="${borderSize(thickness)}" w:space="${space}" w:color="${color}"/>`
}

const cellBorders = ({ top, left, bottom, right }: CellBorders) =>
  (top ? border('top', top) : '') + (left ? border('left', left) : '') + (bottom ? border('bottom', bottom) : '') + (right ? border('right', right) : '')

function sectionProperties(section: Section, references: string, plainFirstPage: boolean): string {
  const { margins, columns } = section
  const landscape = section.width > section.height ? ' w:orient="landscape"' : ''
  const list = columns.map((column) => `<w:col w:w="${Math.max(1, twips(column.width))}" w:space="${Math.max(0, twips(column.gap))}"/>`).join('')
  const cols = columns.length > 1 ? `<w:cols w:num="${columns.length}" w:equalWidth="0">${list}</w:cols>` : ''
  return (
    `<w:sectPr>${references}<w:type w:val="${section.start === 'page' ? 'nextPage' : 'continuous'}"/>` +
    `<w:pgSz w:w="${twips(section.width)}" w:h="${twips(section.height)}"${landscape}/>` +
    `<w:pgMar w:top="${twips(margins.top)}" w:right="${twips(margins.right)}" w:bottom="${twips(margins.bottom)}" w:left="${twips(margins.left)}" w:header="${twips(margins.header)}" w:footer="${twips(margins.footer)}" w:gutter="0"/>` +
    `${cols}${plainFirstPage ? '<w:titlePg/>' : ''}</w:sectPr>`
  )
}

/* Estilos */

/** Aparência mais comum de cada nível de título: vai no estilo, para editar todos de uma vez. */
function headingProps(doc: Doc): TextProps[] {
  return [1, 2, 3].map((level) => {
    const counts: Array<{ props: TextProps; letters: number }> = []
    for (const section of doc.sections) {
      for (const block of section.blocks) {
        if (block.kind !== 'paragraph' || block.heading !== level) continue
        for (const child of block.children) {
          if (child.kind !== 'text') continue
          const plain = { ...child.props, underline: undefined, strike: undefined, vertical: undefined, shade: undefined }
          const known = counts.find((entry) => sameProps(entry.props, plain))
          if (known) known.letters += child.text.length
          else counts.push({ props: plain, letters: child.text.length })
        }
      }
    }
    return counts.toSorted((a, b) => b.letters - a.letters)[0]?.props ?? { ...doc.base, bold: true }
  })
}

function styleRunProps(props: TextProps, base: TextProps): string {
  const font = escapeXml(props.font)
  return (
    (props.font === base.font ? '' : `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>`) +
    (props.bold ? '<w:b/><w:bCs/>' : '') +
    (props.italic ? '<w:i/><w:iCs/>' : '') +
    (props.color === base.color ? '' : `<w:color w:val="${props.color}"/>`) +
    `<w:sz w:val="${halfPoints(props.size)}"/><w:szCs w:val="${halfPoints(props.size)}"/>`
  )
}

function stylesXml(doc: Doc, headings: readonly TextProps[], language: string): string {
  const { base } = doc
  const font = escapeXml(base.font)
  const size = halfPoints(base.size)
  const headingStyles = headings
    .map(
      (props, index) =>
        `<w:style w:type="paragraph" w:styleId="Heading${index + 1}"><w:name w:val="heading ${index + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>` +
        `<w:pPr><w:keepNext/><w:outlineLvl w:val="${index}"/></w:pPr><w:rPr>${styleRunProps(props, base)}</w:rPr></w:style>`,
    )
    .join('')
  return (
    `${DECLARATION}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>` +
    `<w:color w:val="${base.color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="${escapeXml(language)}" w:eastAsia="${escapeXml(language)}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>` +
    `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
    `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>` +
    `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/>` +
    `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>` +
    `${headingStyles}</w:styles>`
  )
}

/* Listas */

const NUMBER_FORMATS: Readonly<Record<ListDef['kind'], string>> = {
  bullet: 'bullet',
  decimal: 'decimal',
  lowerLetter: 'lowerLetter',
  upperLetter: 'upperLetter',
  lowerRoman: 'lowerRoman',
  upperRoman: 'upperRoman',
}

function numberingXml(lists: readonly ListDef[]): string {
  const abstracts = lists.map((list) => {
    return (
      `<w:abstractNum w:abstractNumId="${list.id}"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="${list.start}"/><w:numFmt w:val="${NUMBER_FORMATS[list.kind]}"/>` +
      `<w:suff w:val="${list.suffix}"/><w:lvlText w:val="${escapeXml(list.text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>`
    )
  })
  const numbers = lists.map((list) => `<w:num w:numId="${list.id}"><w:abstractNumId w:val="${list.id}"/></w:num>`)
  return `${DECLARATION}<w:numbering xmlns:w="${W}">${abstracts.join('')}${numbers.join('')}</w:numbering>`
}

/** Filetes das notas, que o Word quer na parte delas e citados nas configurações. */
const NOTE_RULES = [
  ['separator', -1],
  ['continuationSeparator', 0],
] as const

function settingsXml(doc: Doc): string {
  const notes = (kind: NoteKind, { numbering, notes: list }: NoteList) => {
    if (list.length === 0) return ''
    const format = numbering.format === null ? '' : `<w:numFmt w:val="${numbering.format}"/><w:numStart w:val="${numbering.start}"/>`
    return `<w:${kind}Pr>${format}${NOTE_RULES.map(([, id]) => `<w:${kind} w:id="${id}"/>`).join('')}</w:${kind}Pr>`
  }
  return (
    `${DECLARATION}<w:settings xmlns:w="${W}"><w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/>` +
    `${notes('footnote', doc.footnotes)}${notes('endnote', doc.endnotes)}` +
    '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>'
  )
}

const OVERRIDE_TYPES: ReadonlyArray<readonly [path: RegExp, type: string]> = [
  [/^word\/document\.xml$/, 'document.main'],
  [/^word\/styles\.xml$/, 'styles'],
  [/^word\/settings\.xml$/, 'settings'],
  [/^word\/numbering\.xml$/, 'numbering'],
  [/^word\/header\d\.xml$/, 'header'],
  [/^word\/footer\d\.xml$/, 'footer'],
  [/^word\/footnotes\.xml$/, 'footnotes'],
  [/^word\/endnotes\.xml$/, 'endnotes'],
]

function contentTypesXml(paths: readonly string[]): string {
  const overrides = paths.flatMap((path) => {
    const match = OVERRIDE_TYPES.find(([pattern]) => pattern.test(path))
    return match ? [`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${match[1]}+xml"/>`] : []
  })
  return (
    `${DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    `<Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${overrides.join('')}</Types>`
  )
}

/** Partes de texto do .docx, na ordem em que devem entrar no ZIP. As figuras entram à parte, em "word/media". */
export function docxParts(doc: Doc, { images, language = 'pt-BR' }: DocxOptions): DocxPart[] {
  const headings = headingProps(doc)
  const counter = { next: 1 }
  const body = new PartWriter(doc, images, headings, counter)
  const parts: DocxPart[] = []
  body.relate('styles', 'styles.xml')
  body.relate('settings', 'settings.xml')
  if (doc.lists.length > 0) body.relate('numbering', 'numbering.xml')

  let references = ''
  for (const zone of ['header', 'footer'] as const) {
    const blocks = doc[zone]
    if (blocks.length === 0) continue
    const writer = new PartWriter(doc, images, headings, counter)
    const tag = zone === 'header' ? 'hdr' : 'ftr'
    const closing = blocks.at(-1)?.kind === 'table' ? '<w:p/>' : ''
    parts.push({ path: `word/${zone}1.xml`, xml: `${DECLARATION}<w:${tag} ${NAMESPACES}>${writer.blocks(blocks)}${closing}</w:${tag}>` })
    const relations = writer.relationsXml()
    if (relations) parts.push({ path: `word/_rels/${zone}1.xml.rels`, xml: relations })
    references += `<w:${zone}Reference w:type="default" r:id="${body.relate(zone, `${zone}1.xml`)}"/>`
  }

  for (const kind of ['footnote', 'endnote'] as const) {
    const { notes } = doc[`${kind}s`]
    if (notes.length === 0) continue
    const writer = new PartWriter(doc, images, headings, counter)
    const rules = NOTE_RULES.map(([type, id]) => `<w:${kind} w:type="${type}" w:id="${id}"><w:p><w:r><w:${type}/></w:r></w:p></w:${kind}>`)
    const texts = notes.map(({ id, content }) => `<w:${kind} w:id="${id}">${writer.blocks(content)}${content.at(-1)?.kind === 'paragraph' ? '' : '<w:p/>'}</w:${kind}>`)
    parts.push({ path: `word/${kind}s.xml`, xml: `${DECLARATION}<w:${kind}s ${NAMESPACES}>${rules.join('')}${texts.join('')}</w:${kind}s>` })
    const relations = writer.relationsXml()
    if (relations) parts.push({ path: `word/_rels/${kind}s.xml.rels`, xml: relations })
    body.relate(`${kind}s`, `${kind}s.xml`)
  }

  const content = doc.sections
    .map((section, index) => {
      // As referências valem para as seções seguintes: só a primeira precisa delas.
      const properties = sectionProperties(section, index === 0 ? references : '', index === 0 && doc.plainFirstPage)
      return index === doc.sections.length - 1 ? body.lastSection(section, properties) : body.section(section, properties)
    })
    .join('')

  parts.unshift(
    { path: 'word/document.xml', xml: `${DECLARATION}<w:document ${NAMESPACES}><w:body>${content}</w:body></w:document>` },
    { path: 'word/_rels/document.xml.rels', xml: body.relationsXml() ?? '' },
    { path: 'word/styles.xml', xml: stylesXml(doc, headings, language) },
    { path: 'word/settings.xml', xml: settingsXml(doc) },
    ...(doc.lists.length > 0 ? [{ path: 'word/numbering.xml', xml: numberingXml(doc.lists) }] : []),
  )
  return [
    { path: '[Content_Types].xml', xml: contentTypesXml(parts.map((part) => part.path)) },
    { path: '_rels/.rels', xml: `${DECLARATION}<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>` },
    ...parts,
  ]
}
