import { describe, expect, it } from 'vitest'
import type { Slide, SlideCell, SlideItem, SlideParagraph, SlideRun } from '../document/slides'
import { pptxParts, slideMedia } from './pptx-write'

const letters = (text: string, extra: Partial<SlideRun> = {}): SlideRun => ({ text, font: 'Arial', size: 20, bold: false, italic: false, underline: false, color: '112233', ...extra })
const paragraph = (runs: SlideRun[], extra: Partial<SlideParagraph> = {}): SlideParagraph => ({ align: 'left', runs, ...extra })
const box = (paragraphs: SlideParagraph[], extra: Partial<Extract<SlideItem, { kind: 'text' }>> = {}): SlideItem => ({ kind: 'text', x0: 10, y0: 20, x1: 110, y1: 44, paragraphs, lines: 1, ...extra })
const cell = (row: number, column: number, extra: Partial<SlideCell> = {}): SlideCell => ({ row, column, rowSpan: 1, columnSpan: 1, paragraphs: [paragraph([letters('x')])], borders: {}, valign: 'top', padding: { left: 5, right: 5, top: 3 }, ...extra })

const deck = (items: SlideItem[], extra: Partial<Slide> = {}): Slide => ({ width: 720, height: 540, items, ...extra })
const parts = (slides: Slide[], images = new Map<string, string>()) => new Map(pptxParts(slides, images).map((part) => [part.path, part.xml]))
const xmlOf = (slide: Slide, images?: Map<string, string>) => parts([slide], images).get('ppt/slides/slide1.xml') ?? ''

describe('texto', () => {
  it('aparência de cada trecho, sobrescrito e tachado incluídos', () => {
    const xml = xmlOf(deck([box([paragraph([letters('a', { bold: true, underline: true }), letters('2', { vertical: 'super' }), letters('i', { vertical: 'sub', strike: true })])])]))
    expect(xml).toContain('sz="2000" b="1" u="sng" dirty="0"')
    expect(xml).toContain('baseline="30000"')
    expect(xml).toContain('strike="sngStrike" baseline="-25000"')
  })

  it('marcador, recuo, tabulação e entrelinha, na ordem que o PowerPoint exige', () => {
    const xml = xmlOf(deck([box([paragraph([letters('Item')], { bullet: { char: '•', color: 'FF0000', scale: 0.8 }, hanging: 18, lineHeight: 0.9, before: 4, tabs: [{ at: 100, align: 'right' }] })])]))
    expect(xml).toContain(
      '<a:pPr marL="228600" indent="-228600" algn="l"><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPts val="400"/></a:spcBef>' +
        '<a:buClr><a:srgbClr val="FF0000"/></a:buClr><a:buSzPct val="80000"/><a:buFont typeface="Arial"/><a:buChar char="•"/><a:tabLst><a:tab pos="1270000" algn="r"/></a:tabLst></a:pPr>',
    )
    expect(xmlOf(deck([box([paragraph([letters('sem')])])]))).toContain('<a:buNone/></a:pPr>')
  })

  it('justificado; da direita para a esquerda, encostado no começo', () => {
    expect(xmlOf(deck([box([paragraph([letters('a')], { align: 'both' })])]))).toContain('algn="just"')
    expect(xmlOf(deck([box([paragraph([letters('ש')], { align: 'both', rtl: true })])]))).toContain('algn="r" rtl="1"')
  })

  it('caixa sem margens; uma linha nunca quebra; em pé, girada em volta do centro', () => {
    expect(xmlOf(deck([box([paragraph([letters('a')])])]))).toContain('wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"')
    const xml = xmlOf(deck([box([paragraph([letters('a')])], { x0: 100, x1: 120, y0: 100, y1: 300, rotation: 270 })]))
    expect(xml).toContain('<a:xfrm rot="16200000"><a:off x="127000" y="2413000"/><a:ext cx="2540000" cy="254000"/></a:xfrm>')
  })

  it('texto e nome de fonte do PDF nunca viram marcação; link só dos comuns', () => {
    const files = parts([deck([box([paragraph([letters('<a:p> & "x"', { font: 'A"><b/>', link: 'https://exemplo.com/?a=1&b=2' }), letters('ruim', { link: 'javascript:alert(1)' })])])])])
    const xml = files.get('ppt/slides/slide1.xml') ?? ''
    expect(xml).toContain('<a:t>&lt;a:p&gt; &amp; &quot;x&quot;</a:t>')
    expect(xml).toContain('typeface="A&quot;&gt;&lt;b/&gt;"')
    expect(xml.match(/hlinkClick/g)).toHaveLength(1)
    expect(files.get('ppt/slides/_rels/slide1.xml.rels')).not.toContain('javascript')
  })
})

describe('formas, linhas e fundo', () => {
  const shape = (extra: Partial<Extract<SlideItem, { kind: 'shape' }>>): SlideItem => ({ kind: 'shape', geometry: 'rect', radius: 0, x0: 0, y0: 0, x1: 100, y1: 50, color: '4472C4', ...extra })

  it('retângulo, cantos arredondados, círculo e triângulo', () => {
    expect(xmlOf(deck([shape({})]))).toContain('<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="4472C4"/></a:solidFill><a:ln><a:noFill/></a:ln>')
    expect(xmlOf(deck([shape({ radius: 10, line: { color: '000000', thickness: 1 } })]))).toContain('<a:gd name="adj" fmla="val 20000"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="4472C4"/></a:solidFill><a:ln w="12700">')
    expect(xmlOf(deck([shape({ geometry: 'ellipse' }), shape({ geometry: 'triangle' })]))).toMatch(/prst="ellipse".*prst="triangle"/)
  })

  it('seta na ponta certa', () => {
    const line = (arrows?: { start?: boolean; end?: boolean }): SlideItem => ({ kind: 'line', x0: 0, y0: 10, x1: 100, y1: 10, color: 'FF0000', thickness: 2, ...(arrows && { arrows }) })
    expect(xmlOf(deck([line({ end: true })]))).toContain('</a:solidFill><a:tailEnd type="triangle"/></a:ln>')
    expect(xmlOf(deck([line({ start: true })]))).toContain('</a:solidFill><a:headEnd type="triangle"/></a:ln>')
    expect(xmlOf(deck([line()]))).not.toMatch(/headEnd|tailEnd/)
  })

  it('fundo do slide: a cor, ou a figura do degradê, ligada ao arquivo dela', () => {
    expect(xmlOf(deck([], { background: { color: '1F3864' } }))).toContain('<p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="1F3864"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>')
    const slide = deck([{ kind: 'image', x0: 0, y0: 0, x1: 10, y1: 10, media: 'foto' }], { background: { media: 'fundo' } })
    expect(slideMedia(slide)).toEqual(['fundo', 'foto'])
    const files = parts([slide], new Map([['fundo', 'ppt/media/image1.png'], ['foto', 'ppt/media/image2.jpg']]))
    const relation = /<p:bgPr><a:blipFill><a:blip r:embed="(rId\d+)"/.exec(files.get('ppt/slides/slide1.xml') ?? '')?.[1]
    expect(files.get('ppt/slides/_rels/slide1.xml.rels')).toContain(`Id="${relation}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"`)
    // Figura que não ficou pronta: sem fundo, e não uma ligação quebrada.
    expect(xmlOf(slide)).not.toContain('<p:bg>')
  })
})

describe('tabela', () => {
  it('bordas, margens e posição do texto de cada célula; as mescladas repetem as bordas', () => {
    const blue = { color: '4472C4', thickness: 1 }
    const xml = xmlOf(deck([{ kind: 'table', x0: 0, y0: 0, x1: 200, y1: 60, widths: [100, 100], heights: [30, 30], cells: [cell(0, 0, { columnSpan: 2, borders: { top: blue, bottom: blue }, valign: 'center', shade: 'DDEBF7' }), cell(1, 0), cell(1, 1)] }]))
    expect(xml).toContain('<a:tc gridSpan="2">')
    expect(xml).toContain('<a:tcPr marL="63500" marR="63500" marT="38100" marB="0" anchor="ctr">')
    const line = (tag: string) => `<a:${tag} w="12700"><a:solidFill><a:srgbClr val="4472C4"/></a:solidFill></a:${tag}>`
    const none = (tag: string) => `<a:${tag} w="0"><a:noFill/></a:${tag}>`
    expect(xml).toContain(`${none('lnL')}${none('lnR')}${line('lnT')}${line('lnB')}<a:solidFill><a:srgbClr val="DDEBF7"/></a:solidFill></a:tcPr>`)
    expect(xml).toMatch(/<a:tc hMerge="1">.*?<a:lnT w="12700">/)
  })
})

it('páginas de medidas diferentes: tudo encolhe junto, centralizado no tamanho da primeira', () => {
  const half = deck([box([paragraph([letters('a')], { hanging: 10, before: 6, tabs: [{ at: 50, align: 'left' }] })]), { kind: 'shape', geometry: 'rect', radius: 20, x0: 0, y0: 0, x1: 200, y1: 200, color: 'FF0000' }], { width: 1440, height: 1080 })
  const xml = parts([deck([]), half]).get('ppt/slides/slide2.xml') ?? ''
  expect(xml).toContain('sz="1000"')
  expect(xml).toContain('marL="63500" indent="-63500"')
  expect(xml).toContain('<a:spcPts val="300"/>')
  expect(xml).toContain('<a:tab pos="317500" algn="l"/>')
  // O raio encolhe com a forma: a proporção do canto é a mesma.
  expect(xml).toContain('fmla="val 10000"')
})
