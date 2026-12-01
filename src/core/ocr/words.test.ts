import { describe, expect, it } from 'vitest'
import { averageConfidence, contentFromOcr, ocrLines, ocrText, parseTsv } from './words'

const row = (par: number, line: number, word: number, left: number, top: number, width: number, height: number, conf: number, text: string) => [5, 1, 1, par, line, word, left, top, width, height, conf, text].join('\t')
const TSV = [
  'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
  ['4', 1, 1, 1, 1, 0, 0, 0, 100, 20, -1, ''].join('\t'),
  row(1, 1, 1, 100, 100, 100, 28, 96, 'Total'),
  row(1, 1, 2, 210, 100, 60, 28, 90, 'de'),
  row(1, 2, 1, 100, 150, 100, 28, 80, 'Venda'),
  row(2, 1, 1, 100, 250, 100, 28, 12, 'borrão'),
  row(2, 1, 2, 100, 250, 100, 28, 70, 'Fim'),
].join('\n')
const page = { width: 1000, height: 1400, words: parseTsv(TSV) }

describe('resultado do OCR', () => {
  it('só palavras com confiança, com linha e parágrafo', () => {
    expect(page.words.map((word) => word.text)).toEqual(['Total', 'de', 'Venda', 'Fim'])
    expect(ocrText(page)).toBe('Total de\nVenda\n\nFim')
    expect(averageConfidence([page])).toBe(84)
    expect(averageConfidence([])).toBe(0)
  })

  it('linhas com tamanho e base estimados', () => {
    const [first] = ocrLines(page)
    expect(first?.words.map((word) => word.text)).toEqual(['Total', 'de'])
    expect(first?.baseline).toBe(128)
    expect(first?.size).toBeCloseTo(40, 0)
  })

  it('vira conteúdo de página em pontos, pronto para a montagem do Word', () => {
    const content = contentFromOcr(page, 500, 700)
    expect(content.runs[0]).toMatchObject({ text: 'Total de', x0: 50, y: 64 })
    expect(content.runs[0]?.xs).toHaveLength('Total de'.length)
  })

  it('página sem texto', () => {
    expect(ocrText({ width: 1, height: 1, words: [] })).toBe('')
    expect(contentFromOcr({ width: 1, height: 1, words: [] }, 10, 10).runs).toEqual([])
  })
})
