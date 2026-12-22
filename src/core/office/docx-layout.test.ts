import { describe, expect, it } from 'vitest'
import { layoutDocx } from './docx-layout'
import { DocxReader } from './docx-read'
import type { Measure, Op, OpsPage } from './ops'

/** Largura fixa por letra: o bastante para as contas de página, sem fonte de verdade. */
const measure: Measure = (text, _font, size) => text.length * size * 0.5

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

/** A4 com margens de 2,5 cm em cima e embaixo, como o Word. */
const SECTION = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708"/></w:sectPr>'

function layout(body: string): OpsPage[] {
  const document = `<w:document ${W}><w:body>${body}${SECTION}</w:body></w:document>`
  return layoutDocx(new DocxReader((path) => (path === 'word/document.xml' ? document : null)).document(), measure)
}

const paragraph = (text: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`

function texts(ops: readonly Op[]): Array<Extract<Op, { op: 'text' }>> {
  return ops.flatMap((op) => (op.op === 'text' ? [op] : op.op === 'group' ? texts(op.ops) : []))
}

/** Documento com outras partes (notas, gráfico) e as relações dele. */
function layoutParts(body: string, parts: Record<string, string>): OpsPage[] {
  const all: Record<string, string> = { 'word/document.xml': `<w:document ${W}><w:body>${body}${SECTION}</w:body></w:document>`, ...parts }
  return layoutDocx(new DocxReader((path) => all[path] ?? null, measure).document(), measure)
}

describe('Word para PDF: linhas', () => {
  const lines = (body: string) => {
    const rows = new Map<number, string>()
    for (const op of texts(layout(body).flatMap((page) => page.ops)).toSorted((one, other) => one.y - other.y || one.x - other.x)) rows.set(Math.round(op.y), (rows.get(Math.round(op.y)) ?? '') + op.text)
    return [...rows.values()]
  }
  const run = (text: string, rPr = '') => `<w:r>${rPr && `<w:rPr>${rPr}</w:rPr>`}<w:t xml:space="preserve">${text}</w:t></w:r>`

  // O Word grava a palavra em pedaços (metade em negrito, a vírgula fora dele): a linha não quebra entre eles.
  it('palavra partida em trechos desce inteira para a linha seguinte', () => {
    // 82 letras de 5 pontos cabem na linha de 425 pontos; "palavra" só não cabe a partir do "vra,".
    const filler = `${'x'.repeat(79)} `
    const [first, second] = lines(`<w:p>${run(filler)}${run('pala', '<w:b/>')}${run('vra, fim')}</w:p>`)
    expect(first?.trim()).toBe('x'.repeat(79))
    expect(second).toBe('palavra,fim')
  })

  it('depois de um hífen a linha ainda pode quebrar, mesmo entre trechos', () => {
    const [first, second] = lines(`<w:p>${run(`${'x'.repeat(79)} `)}${run('bem-')}${run('sucedido')}</w:p>`)
    expect(first).toContain('bem-')
    expect(second).toBe('sucedido')
  })
})

describe('Word para PDF: notas e gráficos', () => {
  it('a nota de rodapé fica no pé da página da chamada', () => {
    const note = '<w:p><w:r><w:t>Texto da nota</w:t></w:r></w:p>'
    const pages = layoutParts(`<w:p><w:r><w:t>Corpo</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p>${paragraph('Outra', '<w:pageBreakBefore/>')}`, {
      'word/footnotes.xml': `<w:footnotes ${W}><w:footnote w:id="2">${note}</w:footnote></w:footnotes>`,
    })
    expect(pages).toHaveLength(2)
    const [first] = pages
    const placed = texts(first?.ops ?? [])
    const [body, foot] = ['Corpo', 'nota'].map((text) => placed.find((op) => op.text.includes(text)))
    expect(foot!.y).toBeGreaterThan(body!.y + 500)
    expect(foot!.y).toBeLessThanOrEqual(first!.height - 1417 / 20 + 1)
  })

  const CHART = '<c:chartSpace xmlns:c="c" xmlns:a="a"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/><c:ser><c:idx val="0"/><c:val><c:numRef><c:numCache><c:ptCount val="2"/><c:pt idx="0"><c:v>1</c:v></c:pt><c:pt idx="1"><c:v>2</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>'
  const drawing = '<w:p><w:r><w:drawing><wp:inline xmlns:wp="wp"><wp:extent cx="2540000" cy="1270000"/><a:graphic xmlns:a="a"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="c" xmlns:r="r" r:id="rId9"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
  const RELS = '<Relationships><Relationship Id="rId9" Target="charts/chart1.xml"/></Relationships>'

  it('gráfico na linha do texto é desenhado no tamanho dele, e o texto continua embaixo', () => {
    const [page] = layoutParts(`${drawing}${paragraph('Depois')}`, { 'word/_rels/document.xml.rels': RELS, 'word/charts/chart1.xml': CHART })
    const view = page?.ops.find((op) => op.op === 'view')
    expect(view).toMatchObject({ width: 201, height: 101 })
    expect(texts(page?.ops ?? []).find((op) => op.text === 'Depois')!.y).toBeGreaterThan((view as { y: number }).y + 100)
  })

  it('gráfico que falta no pacote é contado, para o aviso', () => {
    const source = `<w:document ${W}><w:body>${drawing}${SECTION}</w:body></w:document>`
    expect(new DocxReader((path) => (path === 'word/document.xml' ? source : null), measure).document().charts).toBe(1)
  })
})

describe('Word para PDF: páginas', () => {
  it('documento de mais de 1000 páginas não é recusado: o número de páginas vem do conteúdo', () => {
    const body = Array.from({ length: 1100 }, (_, index) => paragraph(`Página${index + 1}`, '<w:pageBreakBefore/>')).join('')
    const pages = layout(body)
    expect(pages).toHaveLength(1100)
    expect(texts(pages[1099]?.ops ?? []).map((op) => op.text)).toEqual(['Página1100'])
  })

  // Conferido no Word 16: "quebra de página antes" no alto de uma página não cria página em branco; a quebra manual,
  // sim (no começo do documento, deixa a primeira página vazia).
  it('quebra de página antes, já no alto da página, não cria página em branco; a quebra manual cria', () => {
    const pageTexts = (body: string) => layout(body).map((page) => texts(page.ops).map((op) => op.text))
    const hard = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    expect(pageTexts(paragraph('Um', '<w:pageBreakBefore/>') + paragraph('Dois', '<w:pageBreakBefore/>'))).toEqual([['Um'], ['Dois']])
    expect(pageTexts(paragraph('Um') + hard + paragraph('Dois', '<w:pageBreakBefore/>'))).toEqual([['Um'], ['Dois']])
    expect(pageTexts(hard + paragraph('Um'))).toEqual([[], ['Um']])
  })

  it('célula que diz ocupar milhões de colunas não trava nem estoura a memória', () => {
    const started = performance.now()
    const pages = layout('<w:tbl><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:trPr><w:gridBefore w:val="900000000"/></w:trPr><w:tc><w:tcPr><w:gridSpan w:val="900000000"/></w:tcPr><w:p><w:r><w:t>Célula</w:t></w:r></w:p></w:tc></w:tr></w:tbl>')
    expect(pages.flatMap((page) => texts(page.ops).map((op) => op.text))).toEqual(['Célula'])
    expect(performance.now() - started).toBeLessThan(2000)
  })

  it('linha de tabela mais alta que duas páginas continua nas seguintes, sem texto fora da folha', () => {
    const lines = Array.from({ length: 300 }, (_, index) => paragraph(`Linha${index + 1}`)).join('')
    const pages = layout(`<w:tbl><w:tblGrid><w:gridCol w:w="8000"/></w:tblGrid><w:tr><w:tc>${lines}</w:tc></w:tr></w:tbl>`)
    const placed = pages.flatMap((page, index) => texts(page.ops).map((op) => ({ text: op.text, y: op.y, page: index, height: page.height })))
    // Cada linha aparece uma vez só, na ordem, e dentro da área de texto (2,5 cm de margem embaixo).
    expect(placed.map((item) => item.text)).toEqual(Array.from({ length: 300 }, (_, index) => `Linha${index + 1}`))
    for (const item of placed) expect(item.y).toBeLessThanOrEqual(item.height - 1417 / 20 + 1)
    expect(pages.length).toBeGreaterThanOrEqual(5)
  })
})
