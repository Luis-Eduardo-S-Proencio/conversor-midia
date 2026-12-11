/** Dos slides às partes de um arquivo .pptx (Office Open XML). O ZIP e as figuras são de quem chama. */
import { escapeXml, safeLink, type DocxPart } from '../document/docx'
import type { Align } from '../document/paragraphs'
import type { Slide, SlideCell, SlideItem, SlideParagraph, SlideRun } from '../document/slides'

const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const NAMESPACES = `xmlns:a="${A}" xmlns:r="${R}" xmlns:p="${P}"`
const TYPE = 'application/vnd.openxmlformats-officedocument.presentationml'

const emu = (points: number) => Math.round(points * 12700)
/** O PowerPoint aceita de 1 a 56 polegadas. */
const slideSide = (points: number) => Math.min(51_206_400, Math.max(914_400, emu(points)))
const ALIGN: Record<Align, string> = { left: 'l', center: 'ctr', right: 'r', both: 'l' }

const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`

class Relations {
  private readonly items: string[] = []

  add(type: string, target: string, external = false): string {
    const id = `rId${this.items.length + 1}`
    this.items.push(`<Relationship Id="${id}" Type="${R}/${type}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ''}/>`)
    return id
  }

  xml(): string {
    return `${DECLARATION}<Relationships xmlns="${PACKAGE_RELS}">${this.items.join('')}</Relationships>`
  }
}

function runXml(run: SlideRun, relations: Relations): string {
  const link = run.link === undefined ? null : safeLink(run.link)
  const click = link === null ? '' : `<a:hlinkClick r:id="${relations.add('hyperlink', link, true)}"/>`
  const face = escapeXml(run.font)
  return `<a:r><a:rPr lang="pt-BR" sz="${Math.round(Math.min(400, Math.max(1, run.size)) * 100)}"${run.bold ? ' b="1"' : ''}${run.italic ? ' i="1"' : ''}${run.underline ? ' u="sng"' : ''} dirty="0">${fill(run.color)}<a:latin typeface="${face}"/><a:cs typeface="${face}"/>${click}</a:rPr><a:t>${escapeXml(run.text)}</a:t></a:r>`
}

function paragraphXml(paragraph: SlideParagraph, relations: Relations): string {
  // Justificado da direita para a esquerda: a última linha encosta no começo, à direita.
  const align = paragraph.rtl && paragraph.align === 'both' ? 'r' : ALIGN[paragraph.align]
  return `<a:p><a:pPr algn="${align}"${paragraph.rtl ? ' rtl="1"' : ''}><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/></a:pPr>${paragraph.runs.map((run) => runXml(run, relations)).join('')}</a:p>`
}

const bodyParagraphs = (paragraphs: readonly SlideParagraph[], relations: Relations) => paragraphs.map((paragraph) => paragraphXml(paragraph, relations)).join('') || '<a:p><a:endParaRPr lang="pt-BR"/></a:p>'

const frame = (tag: 'a' | 'p', x: number, y: number, width: number, height: number, attributes = '') =>
  `<${tag}:xfrm${attributes}><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${Math.max(1, emu(width))}" cy="${Math.max(1, emu(height))}"/></${tag}:xfrm>`

function textXml(item: Extract<SlideItem, { kind: 'text' }>, id: number, relations: Relations): string {
  let { x0, y0 } = item
  let width = item.x1 - item.x0
  let height = item.y1 - item.y0
  const rotated = item.rotation === 90 || item.rotation === 270
  if (rotated) {
    // O PowerPoint gira em volta do centro: a caixa deitada tem largura e altura trocadas.
    const [cx, cy] = [x0 + width / 2, y0 + height / 2]
    ;[width, height] = [height, width]
    x0 = cx - width / 2
    y0 = cy - height / 2
  }
  const single = item.lines === 1
  // Folga para a letra trocada não quebrar a linha; texto de uma linha só nunca quebra.
  const slack = single ? 0 : Math.max(2, width * 0.015)
  const rotation = item.rotation ? ` rot="${item.rotation * 60000}"` : ''
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Texto ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${frame('a', x0, y0, width + slack, height, rotation)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="${single ? 'none' : 'square'}" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/>${bodyParagraphs(item.paragraphs, relations)}</p:txBody></p:sp>`
}

function cellBorders(bordered: boolean): string {
  const line = bordered ? `w="9525">${fill('7F7F7F')}` : 'w="0"><a:noFill/>'
  return ['lnL', 'lnR', 'lnT', 'lnB'].map((side) => `<a:${side} ${line}</a:${side}>`).join('')
}

function cellXml(cell: SlideCell | undefined, spanned: 'h' | 'v' | 'both' | undefined, relations: Relations): string {
  if (!cell || spanned) {
    const marks = `${spanned === 'h' || spanned === 'both' ? ' hMerge="1"' : ''}${spanned === 'v' || spanned === 'both' ? ' vMerge="1"' : ''}`
    return `<a:tc${marks}><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="pt-BR" sz="800"/></a:p></a:txBody><a:tcPr marL="36000" marR="36000" marT="18000" marB="18000">${cellBorders(false)}<a:noFill/></a:tcPr></a:tc>`
  }
  const spans = `${cell.columnSpan > 1 ? ` gridSpan="${cell.columnSpan}"` : ''}${cell.rowSpan > 1 ? ` rowSpan="${cell.rowSpan}"` : ''}`
  return `<a:tc${spans}><a:txBody><a:bodyPr/><a:lstStyle/>${bodyParagraphs(cell.paragraphs, relations)}</a:txBody><a:tcPr marL="36000" marR="36000" marT="18000" marB="18000" anchor="ctr">${cellBorders(cell.bordered)}${cell.shade ? fill(cell.shade) : '<a:noFill/>'}</a:tcPr></a:tc>`
}

function tableXml(item: Extract<SlideItem, { kind: 'table' }>, id: number, relations: Relations): string {
  const rows = item.heights.map((height, row) => {
    const cells = item.widths.map((_, column) => {
      const own = item.cells.find((cell) => cell.row === row && cell.column === column)
      if (own) return cellXml(own, undefined, relations)
      const over = item.cells.find((cell) => row >= cell.row && row < cell.row + cell.rowSpan && column >= cell.column && column < cell.column + cell.columnSpan)
      if (!over) return cellXml(undefined, undefined, relations)
      return cellXml(undefined, over.row === row ? 'h' : over.column === column ? 'v' : 'both', relations)
    })
    return `<a:tr h="${emu(height)}">${cells.join('')}</a:tr>`
  })
  const grid = item.widths.map((width) => `<a:gridCol w="${emu(width)}"/>`).join('')
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Tabela ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${frame('p', item.x0, item.y0, item.x1 - item.x0, item.y1 - item.y0)}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/><a:tblGrid>${grid}</a:tblGrid>${rows.join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
}

function itemXml(item: SlideItem, id: number, relations: Relations, images: ReadonlyMap<string, string>): string {
  switch (item.kind) {
    case 'text':
      return textXml(item, id, relations)
    case 'table':
      return tableXml(item, id, relations)
    case 'image': {
      const path = images.get(item.media)
      if (path === undefined) return ''
      const relation = relations.add('image', path.replace(/^ppt\//, '../'))
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Figura ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${relation}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${frame('a', item.x0, item.y0, item.x1 - item.x0, item.y1 - item.y0)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    }
    case 'rect':
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Forma ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frame('a', item.x0, item.y0, item.x1 - item.x0, item.y1 - item.y0)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill(item.color)}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`
    case 'line': {
      const horizontal = item.x1 - item.x0 >= item.y1 - item.y0
      const middleX = (item.x0 + item.x1) / 2
      const middleY = (item.y0 + item.y1) / 2
      const box = horizontal ? frame('a', item.x0, middleY, item.x1 - item.x0, 0) : frame('a', middleX, item.y0, 0, item.y1 - item.y0)
      return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="Linha ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${box.replace(/c([xy])="1"/g, 'c$1="0"')}<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${Math.max(3175, emu(item.thickness))}">${fill(item.color)}</a:ln></p:spPr></p:cxnSp>`
    }
  }
}

const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'

/** Páginas de medidas diferentes cabem, centralizadas, no tamanho da primeira. */
function fitted(slide: Slide, width: number, height: number): SlideItem[] {
  if (Math.abs(slide.width - width) < 1 && Math.abs(slide.height - height) < 1) return slide.items
  const scale = Math.min(width / slide.width, height / slide.height)
  const dx = (width - slide.width * scale) / 2
  const dy = (height - slide.height * scale) / 2
  const paragraphs = (list: SlideParagraph[]) => list.map((paragraph) => ({ ...paragraph, runs: paragraph.runs.map((run) => ({ ...run, size: run.size * scale })) }))
  return slide.items.map((item): SlideItem => {
    const place = { x0: item.x0 * scale + dx, x1: item.x1 * scale + dx, y0: item.y0 * scale + dy, y1: item.y1 * scale + dy }
    if (item.kind === 'text') return { ...item, ...place, paragraphs: paragraphs(item.paragraphs) }
    if (item.kind !== 'table') return { ...item, ...place }
    return { ...item, ...place, widths: item.widths.map((side) => side * scale), heights: item.heights.map((side) => side * scale), cells: item.cells.map((cell) => ({ ...cell, paragraphs: paragraphs(cell.paragraphs) })) }
  })
}

function themeXml(): string {
  const color = (name: string, value: string) => `<a:${name}><a:srgbClr val="${value}"/></a:${name}>`
  const scheme = [['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '44546A'], ['lt2', 'E7E6E6'], ['accent1', '4472C4'], ['accent2', 'ED7D31'], ['accent3', 'A5A5A5'], ['accent4', 'FFC000'], ['accent5', '5B9BD5'], ['accent6', '70AD47'], ['hlink', '0563C1'], ['folHlink', '954F72']] as const
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  const line = `<a:ln w="6350">${solid}</a:ln>`
  const effect = '<a:effectStyle><a:effectLst/></a:effectStyle>'
  const font = '<a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/>'
  return `${DECLARATION}<a:theme xmlns:a="${A}" name="Tema"><a:themeElements><a:clrScheme name="Tema">${scheme.map(([name, value]) => color(name, value)).join('')}</a:clrScheme><a:fontScheme name="Tema"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Tema"><a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${effect.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`
}

/** `images`: caminho de cada figura no pacote ("ppt/media/image1.png"). */
export function pptxParts(slides: readonly Slide[], images: ReadonlyMap<string, string>): DocxPart[] {
  const [first] = slides
  const width = first?.width ?? 720
  const height = first?.height ?? 540
  const parts: DocxPart[] = []
  const deck = new Relations()
  const master = deck.add('slideMaster', 'slideMasters/slideMaster1.xml')
  const ids = slides.map((_, index) => deck.add('slide', `slides/slide${index + 1}.xml`))
  deck.add('theme', 'theme/theme1.xml')

  for (const [index, slide] of slides.entries()) {
    const relations = new Relations()
    relations.add('slideLayout', '../slideLayouts/slideLayout1.xml')
    const items = fitted(slide, width, height).map((item, at) => itemXml(item, at + 2, relations, images))
    parts.push({ path: `ppt/slides/slide${index + 1}.xml`, xml: `${DECLARATION}<p:sld ${NAMESPACES}><p:cSld><p:spTree>${EMPTY_TREE}${items.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>` })
    parts.push({ path: `ppt/slides/_rels/slide${index + 1}.xml.rels`, xml: relations.xml() })
  }

  const layoutRels = new Relations()
  layoutRels.add('slideMaster', '../slideMasters/slideMaster1.xml')
  const masterRels = new Relations()
  const layoutId = masterRels.add('slideLayout', '../slideLayouts/slideLayout1.xml')
  masterRels.add('theme', '../theme/theme1.xml')
  const rootRels = new Relations()
  rootRels.add('officeDocument', 'ppt/presentation.xml')
  const override = (path: string, type: string) => `<Override PartName="/${path}" ContentType="${type}"/>`

  return [
    {
      path: '[Content_Types].xml',
      xml: `${DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>${override('ppt/presentation.xml', `${TYPE}.presentation.main+xml`)}${override('ppt/slideMasters/slideMaster1.xml', `${TYPE}.slideMaster+xml`)}${override('ppt/slideLayouts/slideLayout1.xml', `${TYPE}.slideLayout+xml`)}${override('ppt/theme/theme1.xml', 'application/vnd.openxmlformats-officedocument.theme+xml')}${slides.map((_, index) => override(`ppt/slides/slide${index + 1}.xml`, `${TYPE}.slide+xml`)).join('')}</Types>`,
    },
    { path: '_rels/.rels', xml: rootRels.xml() },
    {
      path: 'ppt/presentation.xml',
      xml: `${DECLARATION}<p:presentation ${NAMESPACES}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="${master}"/></p:sldMasterIdLst><p:sldIdLst>${ids.map((id, index) => `<p:sldId id="${256 + index}" r:id="${id}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${slideSide(width)}" cy="${slideSide(height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    },
    { path: 'ppt/_rels/presentation.xml.rels', xml: deck.xml() },
    {
      path: 'ppt/slideMasters/slideMaster1.xml',
      xml: `${DECLARATION}<p:sldMaster ${NAMESPACES}><p:cSld><p:bg><p:bgPr>${fill('FFFFFF')}<a:effectLst/></p:bgPr></p:bg><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="${layoutId}"/></p:sldLayoutIdLst></p:sldMaster>`,
    },
    { path: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', xml: masterRels.xml() },
    { path: 'ppt/slideLayouts/slideLayout1.xml', xml: `${DECLARATION}<p:sldLayout ${NAMESPACES} type="blank"><p:cSld name="Em branco"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>` },
    { path: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', xml: layoutRels.xml() },
    { path: 'ppt/theme/theme1.xml', xml: themeXml() },
    ...parts,
  ]
}
