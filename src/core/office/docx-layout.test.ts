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
