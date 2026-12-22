import { describe, expect, it } from 'vitest'
import { docxParts, escapeXml, safeLink } from './docx'
import type { Doc, DocBlock, Inline, Paragraph, TextProps } from './model'

const BASE: TextProps = { font: 'Arial', size: 11, bold: false, italic: false, color: '000000' }

const text = (value: string, props: Partial<TextProps> = {}, link?: string): Inline => ({ kind: 'text', text: value, props: { ...BASE, ...props }, ...(link !== undefined && { link }) })

const paragraph = (children: Inline[], extra: Partial<Paragraph> = {}): Paragraph => ({
  kind: 'paragraph',
  heading: 0,
  align: 'left',
  left: 0,
  right: 0,
  firstLine: 0,
  before: 0,
  after: 0,
  lineHeight: 1,
  tabs: [],
  children,
  ...extra,
})

const doc = (blocks: DocBlock[], extra: Partial<Doc> = {}): Doc => ({
  base: BASE,
  sections: [{ width: 595, height: 842, margins: { top: 72, right: 72, bottom: 72, left: 72, header: 36, footer: 36 }, start: 'page', columns: [], blocks }],
  header: [],
  footer: [],
  plainFirstPage: false,
  lists: [],
  footnotes: { numbering: { format: 'decimal', start: 1 }, notes: [] },
  endnotes: { numbering: { format: 'lowerRoman', start: 1 }, notes: [] },
  images: [],
  ...extra,
})

const parts = (value: Doc, images: Array<{ path: string }> = []) => new Map(docxParts(value, { images }).map((part) => [part.path, part.xml]))
const body = (value: Doc, images: Array<{ path: string }> = []) => parts(value, images).get('word/document.xml') ?? ''

describe('pacote', () => {
  it('tem as partes que o Word exige, declaradas e ligadas', () => {
    const files = parts(doc([paragraph([text('oi')])]))
    expect([...files.keys()]).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/settings.xml'])
    expect(files.get('[Content_Types].xml')).toContain('PartName="/word/document.xml"')
    expect(files.get('word/settings.xml')).toContain('w:val="15"')
  })

  it('cabeçalho, rodapé e numeração só entram quando existem', () => {
    const files = parts(doc([paragraph([text('oi')])], { header: [paragraph([text('topo')])], footer: [paragraph([{ kind: 'field', field: 'page', props: BASE }])], lists: [{ id: 1, kind: 'bullet', text: '•', start: 1, suffix: 'tab' }] }))
    expect(files.get('word/header1.xml')).toContain('topo')
    expect(files.get('word/footer1.xml')).toContain(' PAGE ')
    expect(files.get('word/numbering.xml')).toContain('w:lvlText w:val="•"')
    expect(files.get('word/document.xml')).toMatch(/<w:sectPr><w:headerReference[^>]*\/><w:footerReference/)
  })

  it('idioma para o corretor, com o português de padrão', () => {
    const files = new Map(docxParts(doc([]), { images: [], language: 'en-US' }).map((part) => [part.path, part.xml]))
    expect(files.get('word/styles.xml')).toContain('w:lang w:val="en-US"')
    expect(parts(doc([])).get('word/styles.xml')).toContain('w:lang w:val="pt-BR"')
  })
})

describe('texto', () => {
  it('só a diferença em relação ao texto base', () => {
    const xml = body(doc([paragraph([text('comum '), text('forte', { bold: true, color: 'CC0000', size: 14, font: 'Georgia' })])]))
    expect(xml).toContain('<w:r><w:t xml:space="preserve">comum </w:t></w:r>')
    expect(xml).toContain('<w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="Georgia" w:cs="Georgia"/><w:b/><w:bCs/><w:color w:val="CC0000"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>')
  })

  it('nome e texto vindos do PDF nunca viram marcação', () => {
    const xml = body(doc([paragraph([text('<w:p> & "aspas" \u0000\u0007', { font: 'A"><x/>' })])]))
    expect(xml).toContain('&lt;w:p&gt; &amp; &quot;aspas&quot; </w:t>')
    expect(xml).toContain('w:ascii="A&quot;&gt;&lt;x/&gt;"')
  })

  it('escapeXml tira o que o XML não aceita e mantém o resto', () => {
    expect(escapeXml('a\u0001b\ud800c\ufffed😀é')).toBe('abcd😀é')
  })

  it('parágrafo: recuos, alinhamento, espaço, entrelinha e tabulação', () => {
    const xml = body(doc([paragraph([text('a')], { align: 'both', left: 36, firstLine: -18, before: 12, lineHeight: 1.5, tabs: [{ at: 100, align: 'right', leader: 'dot' }] })]))
    expect(xml).toContain('<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="2000"/></w:tabs><w:spacing w:before="240" w:line="360" w:lineRule="auto"/><w:ind w:left="720" w:hanging="360"/><w:jc w:val="both"/>')
  })

  it('da direita para a esquerda: o parágrafo e o texto marcados, cada marca no lugar que o Word exige', () => {
    const xml = body(doc([paragraph([text('שלום', { rtl: true, vertical: 'super' }), text(' 2026')], { rtl: true, before: 12, tabs: [{ at: 100, align: 'left' }] })]))
    expect(xml).toContain('<w:tabs><w:tab w:val="left" w:pos="2000"/></w:tabs><w:bidi/><w:spacing w:before="240"/>')
    expect(xml).toContain('<w:rPr><w:vertAlign w:val="superscript"/><w:rtl/></w:rPr><w:t xml:space="preserve">שלום</w:t>')
    expect(xml).toContain('<w:r><w:t xml:space="preserve"> 2026</w:t></w:r>')
  })

  it('título usa o estilo, que leva a aparência mais comum dele', () => {
    const files = parts(doc([paragraph([text('Título', { bold: true, size: 16 })], { heading: 1 })]))
    expect(files.get('word/document.xml')).toContain('<w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t')
    expect(files.get('word/styles.xml')).toMatch(/styleId="Heading1">.*?<w:b\/><w:bCs\/><w:sz w:val="32"\/>/)
  })

  it('item de lista: numeração ligada, sem o número no texto', () => {
    const xml = body(doc([paragraph([text('Item')], { list: { id: 3, props: BASE }, left: 18, firstLine: -18 })], { lists: [{ id: 3, kind: 'decimal', text: '%1.', start: 1, suffix: 'tab' }] }))
    expect(xml).toContain('<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>')
  })

  it('quebras, campos e texto em pé num quadro', () => {
    const xml = body(doc([paragraph([{ kind: 'break', type: 'page' }]), paragraph([text('margem')], { frame: { x: 20, y: 30, width: 12, height: 200, direction: 'up' } })]))
    expect(xml).toContain('<w:br w:type="page"/>')
    expect(xml).toContain('<w:framePr w:w="240" w:h="4000"')
    expect(xml).toContain('<w:textDirection w:val="btLr"/>')
  })
})

describe('notas', () => {
  const note = (mark: string, id: number, self = false): Inline => ({ kind: 'note', note: 'footnote', id, mark, ...(self && { self: true as const }), props: { ...BASE, vertical: 'super' } })
  const noted = (marks: readonly string[], format: 'decimal' | null) =>
    parts(doc([paragraph([text('Frase'), ...marks.map((mark, index) => note(mark, index + 1))])], { footnotes: { numbering: { format, start: 3 }, notes: marks.map((mark, index) => ({ id: index + 1, content: [paragraph([note(mark, index + 1, true), text(` Nota <${mark}>`, {}, 'https://exemplo.com')])] })) } }))

  it('uma parte só delas, declarada e ligada, com os filetes que o Word exige', () => {
    const files = noted(['3', '4'], 'decimal')
    const notes = files.get('word/footnotes.xml') ?? ''
    expect(notes).toContain('<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0">')
    expect(notes).toMatch(/<w:footnote w:id="1"><w:p><w:r><w:rPr><w:vertAlign w:val="superscript"\/><\/w:rPr><w:footnoteRef\/><\/w:r>.*Nota &lt;3&gt;.*<\/w:footnote><w:footnote w:id="2">/)
    expect(files.get('word/document.xml')).toMatch(/<w:footnoteReference w:id="1"\/>.*<w:footnoteReference w:id="2"\/>/)
    expect(files.get('word/settings.xml')).toContain('<w:footnotePr><w:numFmt w:val="decimal"/><w:numStart w:val="3"/><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat>')
    expect(files.get('[Content_Types].xml')).toContain('PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"')
    expect(files.get('word/_rels/document.xml.rels')).toContain('/footnotes" Target="footnotes.xml"')
    // O link de dentro da nota pertence à parte das notas.
    expect(files.get('word/_rels/footnotes.xml.rels')).toContain('https://exemplo.com')
    expect(files.has('word/endnotes.xml')).toBe(false)
  })

  it('números fora de sequência ficam escritos como no PDF', () => {
    const files = noted(['*', '7'], null)
    expect(files.get('word/document.xml')).toContain('<w:footnoteReference w:customMarkFollows="1" w:id="1"/><w:t xml:space="preserve">*</w:t>')
    expect(files.get('word/footnotes.xml')).not.toContain('footnoteRef/')
    expect(files.get('word/settings.xml')).not.toContain('numFmt')
  })
})

describe('formas e fundos', () => {
  it('forma: de verdade, atrás do texto, no lugar da página, com cor, contorno e cantos', () => {
    const xml = body(doc([paragraph([{ kind: 'shape', width: 100, height: 50, float: { x: 72, y: 200, behind: true }, fill: '4472C4', line: { color: '2F528F', thickness: 1 }, radius: 5 }, text('oi')])]))
    expect(xml).toContain('<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor')
    expect(xml).toContain('behindDoc="1"')
    expect(xml).toContain('<wp:positionH relativeFrom="page"><wp:posOffset>914400</wp:posOffset></wp:positionH>')
    expect(xml).toContain('<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 10000"/></a:avLst></a:prstGeom><a:solidFill><a:srgbClr val="4472C4"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="2F528F"/></a:solidFill></a:ln>')
    expect(xml).toMatch(/xmlns:mc=.*xmlns:wps=|xmlns:wps=.*xmlns:mc=/)
  })

  it('só moldura, sem preenchimento; reta, sem cantos', () => {
    const xml = body(doc([paragraph([{ kind: 'shape', width: 100, height: 50, float: { x: 0, y: 0, behind: true }, radius: 0 }])]))
    expect(xml).toContain('<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln>')
  })

  it('linha vazia da altura pedida, até a maior que o Word aceita', () => {
    expect(body(doc([paragraph([], { height: 300 })]))).toContain('<w:spacing w:line="6000" w:lineRule="exact"/>')
    expect(body(doc([paragraph([], { height: 9000 })]))).toContain('w:line="31680"')
  })

  it('parágrafo só com o que flutua não ocupa altura; com texto, continua normal', () => {
    const float: Inline = { kind: 'image', image: 0, width: 72, height: 36, float: { x: 10, y: 20, behind: false } }
    expect(body(doc([paragraph([float])], { images: ['a'] }))).toContain('<w:spacing w:line="20" w:lineRule="exact"/>')
    expect(body(doc([paragraph([float, text('a')])], { images: ['a'] }))).not.toContain('w:lineRule="exact"')
    expect(body(doc([paragraph([{ kind: 'image', image: 0, width: 72, height: 36 }])], { images: ['a'] }))).not.toContain('w:lineRule="exact"')
  })

  it('fundo do parágrafo inteiro, no lugar que o Word exige', () => {
    expect(body(doc([paragraph([text('a')], { shade: 'DDEBF7', tabs: [{ at: 100, align: 'left' }] })]))).toContain('<w:pPr><w:shd w:val="clear" w:color="auto" w:fill="DDEBF7"/><w:tabs>')
  })

  it('bordas nas espessuras do menu do Word: as do meio ele desenha apagadas', () => {
    const size = (thickness: number) => /<w:bottom w:val="single" w:sz="(\d+)"/.exec(body(doc([paragraph([text('a')], { rule: { color: '000000', thickness, space: 1 } })])))?.[1]
    expect([0.36, 0.48, 0.72, 1, 1.3, 2.3, 6, 10].map(size)).toEqual(['2', '4', '6', '8', '12', '18', '48', '80'])
  })
})

describe('links', () => {
  it('só endereços comuns e bem formados', () => {
    expect(safeLink('https://exemplo.com/a b')).toBe('https://exemplo.com/a%20b')
    expect(safeLink('mailto:oi@exemplo.com')).toBe('mailto:oi@exemplo.com')
    expect(safeLink('javascript:alert(1)')).toBeNull()
    expect(safeLink('file:///C:/segredo.txt')).toBeNull()
    expect(safeLink('não é link')).toBeNull()
  })

  it('link vira ligação externa; o recusado fica só como texto', () => {
    const files = parts(doc([paragraph([text('site', {}, 'https://exemplo.com/?a=1&b=2'), text('ruim', {}, 'javascript:alert(1)')])]))
    expect(files.get('word/_rels/document.xml.rels')).toContain('Target="https://exemplo.com/?a=1&amp;b=2" TargetMode="External"')
    expect(files.get('word/_rels/document.xml.rels')).not.toContain('javascript')
    expect(files.get('word/document.xml')?.match(/<w:hyperlink/g)).toHaveLength(1)
  })
})

describe('tabelas e figuras', () => {
  it('grade, mesclagem, bordas e fundo', () => {
    const cell = { columnSpan: 1, borders: {}, valign: 'top' as const, content: [paragraph([text('x')])] }
    const xml = body(
      doc([
        {
          kind: 'table',
          indent: 5,
          widths: [100, 50],
          padding: { left: 5, right: 2 },
          rows: [
            { height: 20, cells: [{ ...cell, columnSpan: 2, shade: 'EEEEEE', borders: { top: { color: '000000', thickness: 0.5 } } }] },
            { height: 20, cells: [{ ...cell, merge: 'start', valign: 'center' }, cell] },
          ],
        },
      ]),
    )
    expect(xml).toContain('<w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="1000"/></w:tblGrid>')
    expect(xml).toContain('<w:tcW w:w="3000" w:type="dxa"/><w:gridSpan w:val="2"/><w:tcBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="EEEEEE"/>')
    expect(xml).toContain('<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>')
    // Depois da última tabela é preciso um parágrafo.
    expect(xml).toMatch(/<\/w:tbl><w:p>.*<\/w:p><w:sectPr>/)
  })

  it('figura no texto e figura solta, com a mesma ligação', () => {
    const files = parts(
      doc([paragraph([{ kind: 'image', image: 0, width: 72, height: 36 }]), paragraph([{ kind: 'image', image: 0, width: 72, height: 36, float: { x: 10, y: 20, behind: true } }])], { images: ['a'] }),
      [{ path: 'media/image1.png' }],
    )
    const xml = files.get('word/document.xml') ?? ''
    expect(xml).toContain('<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="914400" cy="457200"/>')
    expect(xml).toContain('behindDoc="1"')
    expect(xml).toContain('<wp:wrapNone/>')
    expect(files.get('word/_rels/document.xml.rels')?.match(/media\/image1\.png/g)).toHaveLength(1)
  })

  it('seções: a primeira leva o cabeçalho, as colunas têm a largura delas', () => {
    const base = doc([paragraph([text('um')])])
    const [section] = base.sections
    if (!section) throw new Error('sem seção')
    const xml = body({ ...base, sections: [section, { ...section, start: 'continuous', columns: [{ width: 200, gap: 20 }, { width: 220, gap: 0 }], blocks: [paragraph([text('dois')])] }] })
    expect(xml.match(/<w:sectPr>/g)).toHaveLength(2)
    expect(xml).toContain('<w:type w:val="continuous"/>')
    expect(xml).toContain('<w:cols w:num="2" w:equalWidth="0"><w:col w:w="4000" w:space="400"/><w:col w:w="4400" w:space="0"/></w:cols>')
  })

  it('folha deitada', () => {
    const base = doc([paragraph([text('um')])])
    const [section] = base.sections
    if (!section) throw new Error('sem seção')
    expect(body({ ...base, sections: [{ ...section, width: 842, height: 595 }] })).toContain('<w:pgSz w:w="16840" w:h="11900" w:orient="landscape"/>')
  })
})
