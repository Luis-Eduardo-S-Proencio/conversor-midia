import { describe, expect, it } from 'vitest'
import type { Measure, Op, OpsPage } from './ops'
import { layoutXlsx, type XlsxOptions } from './xlsx-layout'

/** Largura fixa por letra: o bastante para as contas de página, sem fonte de verdade. */
const measure: Measure = (text, _font, size) => text.length * size * 0.5

const OPTIONS: XlsxOptions = { orientation: 'portrait', fitWidth: true, gridLines: false, titles: false }

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'

/** Pacote mínimo com uma planilha: o que vai dentro de `<worksheet>`. */
function workbook(sheet: string, more: Record<string, string> = {}): (path: string) => string | null {
  const parts: Record<string, string> = {
    'xl/workbook.xml': `<workbook ${NS}><sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': `<worksheet ${NS}>${sheet}</worksheet>`,
    ...more,
  }
  return (path) => parts[path] ?? null
}

const cell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`

function layout(sheet: string, options: XlsxOptions = OPTIONS): OpsPage[] {
  return layoutXlsx(workbook(sheet), options, measure).pages
}

const textsOf = (page: OpsPage | undefined): string[] => (page?.ops ?? []).flatMap((op: Op) => (op.op === 'text' ? [op.text] : []))

describe('Excel para PDF: páginas', () => {
  it('planilha de mais de 1000 páginas não é recusada: o número de páginas vem dos dados', () => {
    // Linhas de 60 pontos: 12 por página A4 em pé.
    const rows = Array.from({ length: 12_100 }, (_, index) => `<row r="${index + 1}">${cell(`A${index + 1}`, `L${index + 1}`)}</row>`).join('')
    const pages = layout(`<sheetFormatPr defaultRowHeight="60"/><sheetData>${rows}</sheetData>`)
    expect(pages).toHaveLength(Math.ceil(12_100 / 12))
    expect(textsOf(pages.at(-1))).toEqual(['L12097', 'L12098', 'L12099', 'L12100'])
  })

  it('página sem nenhuma célula fica de fora, como no Excel', () => {
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Começo')}</row><row r="300">${cell('A300', 'Fim')}</row></sheetData>`)
    expect(pages.map(textsOf)).toEqual([['Começo'], ['Fim']])
  })

  it('células muito distantes (a primeira e a última do Excel) dão duas páginas, sem percorrer o vazio', () => {
    const started = performance.now()
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Começo')}</row><row r="1048576">${cell('XFD1048576', 'Fim')}</row></sheetData>`, { ...OPTIONS, orientation: 'auto' })
    expect(pages.map(textsOf)).toEqual([['Começo'], ['Fim']])
    expect(performance.now() - started).toBeLessThan(5000)
  })

  it('mesclagem enorme não trava: só a célula de cima à esquerda aparece', () => {
    const pages = layout(`<sheetData><row r="1">${cell('A1', 'Título')}</row><row r="1048576">${cell('XFD1048576', 'Fim')}</row></sheetData><mergeCells count="1"><mergeCell ref="A1:XFD1048575"/></mergeCells>`)
    expect(pages.map(textsOf)).toEqual([['Título'], ['Fim']])
  })

  it('a ordem das páginas é a do Excel: primeiro para baixo, depois para o lado', () => {
    // Colunas largas (200 pontos) sem encolher: duas por página; 49 linhas de 15 pontos por página.
    const rows = [1, 100].map((row) => `<row r="${row}">${['A', 'B', 'C', 'D'].map((column) => cell(`${column}${row}`, `${column}${row}`)).join('')}</row>`).join('')
    const pages = layout(`<cols><col min="1" max="4" width="37" customWidth="1"/></cols><sheetData>${rows}</sheetData>`, { ...OPTIONS, fitWidth: false })
    expect(pages.map(textsOf)).toEqual([['A1', 'B1'], ['A100', 'B100'], ['C1', 'D1'], ['C100', 'D100']])
  })
})

describe('Excel para PDF: números justos na coluna', () => {
  // Coluna de 47,25 pontos: 8 algarismos têm 44, mais que o espaço entre as margens de dentro, mas cabem.
  const tight = (first: string) => layout(`<cols><col min="1" max="2" width="9" customWidth="1"/></cols><sheetData><row r="1">${first}${cell('B1', 'ok')}</row></sheetData>`)

  it('número que cabe na célula sai inteiro, mesmo com a vizinha preenchida', () => {
    expect(textsOf(tight('<c r="A1"><v>12345678</v></c>')[0])).toEqual(['12345678', 'ok'])
  })

  it('e fica dentro da célula, sem passar para a coluna de antes', () => {
    const startOf = (first: string) => (tight(first)[0]?.ops ?? []).flatMap((op) => (op.op === 'text' ? [op.x] : []))[0] ?? 0
    // Uma letra tem 5,5 pontos, e a margem de dentro, 2,5.
    const cellLeft = startOf('<c r="A1"><v>1</v></c>') + 5.5 + 2.5 - 47.25
    expect(startOf('<c r="A1"><v>12345678</v></c>')).toBeGreaterThanOrEqual(cellLeft - 0.01)
  })

  it('texto do mesmo tamanho continua cortado na vizinha preenchida', () => {
    expect(textsOf(tight(cell('A1', 'ABCDEFGH'))[0])[0]).not.toBe('ABCDEFGH')
  })
})

describe('Excel para PDF: figuras, formas e gráficos', () => {
  const EMU = 12_700
  const drawingParts = (anchors: string, more: Record<string, string> = {}) => ({
    'xl/worksheets/_rels/sheet1.xml.rels': '<Relationships><Relationship Id="rId1" Target="../drawings/drawing1.xml"/></Relationships>',
    'xl/drawings/drawing1.xml': `<xdr:wsDr xmlns:xdr="xdr" xmlns:a="a" xmlns:r="r" xmlns:c="c">${anchors}</xdr:wsDr>`,
    'xl/drawings/_rels/drawing1.xml.rels': '<Relationships><Relationship Id="rId1" Target="../media/image1.png"/><Relationship Id="rId2" Target="../charts/chart1.xml"/></Relationships>',
    ...more,
  })
  const picture = '<xdr:pic><xdr:blipFill><a:blip r:embed="rId1"/></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"/></xdr:spPr></xdr:pic>'
  const chartFrame = '<xdr:graphicFrame><a:graphic><a:graphicData><c:chart r:id="rId2"/></a:graphicData></a:graphic></xdr:graphicFrame>'
  const CHART = '<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/><c:spPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></c:spPr><c:val><c:numRef><c:numCache><c:ptCount val="1"/><c:pt idx="0"><c:v>3</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>'
  const flat = (ops: readonly Op[]): Op[] => ops.flatMap((op) => (op.op === 'view' || op.op === 'group' ? flat(op.ops) : [op]))
  const run = (sheet: string, parts: Record<string, string>) => layoutXlsx(workbook(sheet, parts), OPTIONS, measure)

  it('figura presa a uma célula sai no lugar e no tamanho dela, mesmo sem dados embaixo', () => {
    const anchor = `<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>5</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${100 * EMU}" cy="${50 * EMU}"/>${picture}</xdr:oneCellAnchor>`
    const { pages, skipped } = run(`<sheetData><row r="1">${cell('A1', 'Título')}</row></sheetData><drawing r:id="rId1"/>`, drawingParts(anchor))
    const image = pages.flatMap((page) => flat(page.ops)).find((op) => op.op === 'image')
    expect(image).toMatchObject({ image: 'xl/media/image1.png', width: 100, height: 50 })
    expect(skipped).toBe(0)
  })

  it('gráfico na planilha e folha que é só um gráfico são desenhados', () => {
    const anchor = `<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="${400 * EMU}" cy="${200 * EMU}"/>${chartFrame}</xdr:absoluteAnchor>`
    const parts = drawingParts(anchor, { 'xl/charts/chart1.xml': CHART })
    const red = (result: ReturnType<typeof run>) => result.pages.flatMap((page) => flat(page.ops)).filter((op) => op.op === 'rect' && op.fill?.toLowerCase() === '#ff0000')
    expect(red(run('<sheetData/><drawing r:id="rId1"/>', parts))).toHaveLength(1)
    expect(red(run('', { ...parts, 'xl/worksheets/sheet1.xml': `<chartsheet ${NS}><drawing r:id="rId1"/></chartsheet>` }))).toHaveLength(1)
  })

  it('o que não dá para desenhar é contado', () => {
    const anchor = `<xdr:absoluteAnchor><xdr:pos x="0" y="0"/><xdr:ext cx="${400 * EMU}" cy="${200 * EMU}"/>${chartFrame}</xdr:absoluteAnchor>`
    expect(run(`<sheetData><row r="1">${cell('A1', 'Dado')}</row></sheetData><drawing r:id="rId1"/>`, drawingParts(anchor)).skipped).toBe(1)
  })
})
