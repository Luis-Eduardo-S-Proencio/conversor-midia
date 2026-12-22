/** Do resultado do reconhecimento (TSV do Tesseract) às palavras, linhas e texto da página. */
import type { PageContent, TextRun, TextStyle } from '../document/page-content'

export interface OcrWord {
  text: string
  /** Em pixels da imagem. */
  x0: number
  y0: number
  x1: number
  y1: number
  /** De 0 a 100. */
  confidence: number
  /** Linha a que pertence (única na página). */
  line: number
  paragraph: number
}

export interface OcrPage {
  /** Medidas da imagem reconhecida, em pixels. */
  width: number
  height: number
  words: OcrWord[]
}

/** Abaixo disto, o "texto" costuma ser mancha, carimbo ou borda. */
const MIN_CONFIDENCE = 25

export function parseTsv(tsv: string): OcrWord[] {
  const words: OcrWord[] = []
  const lines = new Map<string, number>()
  const paragraphs = new Map<string, number>()
  const idOf = (map: Map<string, number>, key: string) => {
    const known = map.get(key)
    if (known !== undefined) return known
    map.set(key, map.size)
    return map.size - 1
  }
  for (const row of tsv.split('\n')) {
    const cells = row.split('\t')
    if (cells[0] !== '5') continue
    const [, page = '', block = '', par = '', line = '', , left = '0', top = '0', width = '0', height = '0', conf = '0'] = cells
    const text = cells.slice(11).join('\t').trim()
    const confidence = Number(conf)
    if (text === '' || confidence < MIN_CONFIDENCE) continue
    const paragraph = `${page}.${block}.${par}`
    const x0 = Number(left)
    const y0 = Number(top)
    words.push({ text, x0, y0, x1: x0 + Number(width), y1: y0 + Number(height), confidence, line: idOf(lines, `${paragraph}.${line}`), paragraph: idOf(paragraphs, paragraph) })
  }
  return words
}

export function ocrText({ words }: OcrPage): string {
  let text = ''
  let previous: OcrWord | undefined
  for (const word of words) {
    if (previous) text += word.paragraph !== previous.paragraph ? '\n\n' : word.line !== previous.line ? '\n' : ' '
    text += word.text
    previous = word
  }
  return text
}

export const averageConfidence = (pages: readonly OcrPage[]): number => {
  const words = pages.flatMap((page) => page.words)
  return words.length === 0 ? 0 : words.reduce((sum, word) => sum + word.confidence, 0) / words.length
}

const DESCENDERS = /[gjpqyçQ,;]/
const ASCENDERS = /[A-ZÀ-Ýbdfhklt0-9]/
/** Partes da altura da letra, em frações do tamanho: do topo das maiúsculas à base, e abaixo dela. */
const CAP = 0.7
const X_HEIGHT = 0.5
const DESCENT = 0.21

/** Tamanho da letra (na unidade da imagem) que dá esta caixa para esta palavra. */
function sizeFrom(word: OcrWord): number {
  const above = ASCENDERS.test(word.text) ? CAP : X_HEIGHT
  const below = DESCENDERS.test(word.text) ? DESCENT : 0
  return (word.y1 - word.y0) / (above + below)
}

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

export interface OcrLine {
  words: OcrWord[]
  /** Tamanho da letra e linha de base, em pixels. */
  size: number
  baseline: number
}

export function ocrLines(page: OcrPage): OcrLine[] {
  const groups = new Map<number, OcrWord[]>()
  for (const word of page.words) groups.set(word.line, [...(groups.get(word.line) ?? []), word])
  // O tamanho do parágrafo inteiro (a mediana) acerta mais que o de cada palavra.
  const sizes = new Map<number, number[]>()
  for (const word of page.words) sizes.set(word.paragraph, [...(sizes.get(word.paragraph) ?? []), sizeFrom(word)])
  return [...groups.values()].map((words) => {
    const size = median(sizes.get(words[0]?.paragraph ?? 0) ?? words.map(sizeFrom))
    const baseline = median(words.map((word) => word.y1 - (DESCENDERS.test(word.text) ? DESCENT * size : 0)))
    return { words: words.toSorted((a, b) => a.x0 - b.x0), size, baseline }
  })
}

/** Página reconhecida como conteúdo de PDF: segue pela mesma montagem do PDF para Word. `width` e `height` em pontos. */
export function contentFromOcr(page: OcrPage, width: number, height: number): PageContent {
  const scale = width / page.width
  const runs: TextRun[] = []
  for (const { words, size, baseline } of ocrLines(page)) {
    const points = Math.max(5, Math.round(size * scale * 2) / 2)
    const style: TextStyle = { font: 'Calibri', size: points, bold: false, italic: false, color: '000000' }
    let current: TextRun | undefined
    let xs: number[] = []
    for (const word of words) {
      const x0 = word.x0 * scale
      const x1 = word.x1 * scale
      const letters = Array.from(word.text)
      const step = (x1 - x0) / letters.length
      const own = letters.map((_, index) => x0 + index * step)
      // Espaço comum: continua o mesmo trecho; vão grande (coluna, tabela): trecho novo.
      if (current && x0 - current.x1 < points * 0.9) {
        xs.push(current.x1, ...own)
        current.text += ` ${word.text}`
        current.x1 = x1
      } else {
        xs = own
        current = { text: word.text, x0, x1, y: baseline * scale, style, xs, artifact: false }
        runs.push(current)
      }
    }
  }
  return { width, height, runs, hiddenRuns: [], rotated: [], rules: [], fills: [], images: [], links: [], dots: [], drawings: [], gradients: [] }
}
