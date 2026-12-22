import type { Fill, PageContent, PlacedImage, Rule, TextRun, TextStyle } from '../core/document/page-content'

/** Páginas de PDF já lidas, montadas à mão para testar a análise sem o pdf.js. */

/** Largura média de uma letra, em frações do tamanho: todas iguais, para as contas dos testes serem simples. */
export const CHAR = 0.5

export const STYLE: TextStyle = { font: 'Arial', size: 10, bold: false, italic: false, color: '000000' }

export function run(text: string, x: number, y: number, style: Partial<TextStyle> = {}, extra: Partial<TextRun> = {}): TextRun {
  const full = { ...STYLE, ...style }
  const step = full.size * CHAR
  return { text, x0: x, x1: x + text.length * step, y, style: full, xs: Array.from(text, (_, index) => x + index * step), artifact: false, ...extra }
}

/** Texto que termina em `x1`. */
export function runRight(text: string, x1: number, y: number, style: Partial<TextStyle> = {}): TextRun {
  return run(text, x1 - text.length * (style.size ?? STYLE.size) * CHAR, y, style)
}

/** Texto com o centro em `x`. */
export function runCenter(text: string, x: number, y: number, style: Partial<TextStyle> = {}): TextRun {
  return run(text, x - (text.length * (style.size ?? STYLE.size) * CHAR) / 2, y, style)
}

/** Quebra um texto em linhas de até `chars` letras, uma embaixo da outra. */
export function lines(text: string, x: number, y: number, chars: number, { leading = 12, style = {}, justify = false }: { leading?: number; style?: Partial<TextStyle>; justify?: boolean } = {}): TextRun[] {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const last = rows.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= chars) rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
  }
  const width = chars * (style.size ?? STYLE.size) * CHAR
  return rows.map((row, index) => {
    const made = run(row, x, y + index * leading, style)
    // Justificado: a linha estica até a borda (menos a última).
    return justify && index < rows.length - 1 ? { ...made, x1: x + width } : made
  })
}

export const hRule = (x0: number, x1: number, y: number, thickness = 0.5, color = '000000'): Rule => ({ x0, x1, y0: y, y1: y, horizontal: true, thickness, color })
export const vRule = (x: number, y0: number, y1: number, thickness = 0.5, color = '000000'): Rule => ({ x0: x, x1: x, y0, y1, horizontal: false, thickness, color })

/** Linhas de uma grade completa. */
export const gridRules = (xs: readonly number[], ys: readonly number[]): Rule[] => [
  ...ys.map((y) => hRule(xs[0] ?? 0, xs.at(-1) ?? 0, y)),
  ...xs.map((x) => vRule(x, ys[0] ?? 0, ys.at(-1) ?? 0)),
]

export const fill = (x0: number, y0: number, x1: number, y1: number, color: string, order = 0): Fill => ({ x0, y0, x1, y1, color, order })

export const image = (x0: number, y0: number, x1: number, y1: number, media = 'figura'): PlacedImage => ({ x0, y0, x1, y1, source: { kind: 'object', id: media }, media, quarterTurns: 0, mirrored: false })

/** Página A4 com o que for pedido. */
export function page(content: Partial<PageContent> = {}): PageContent {
  return { width: 595, height: 842, runs: [], hiddenRuns: [], rotated: [], rules: [], fills: [], images: [], links: [], dots: [], drawings: [], gradients: [], ...content }
}

export const LOREM =
  'O presente instrumento tem por objeto a prestação de serviços de manutenção preventiva e corretiva dos equipamentos descritos no anexo, obrigando a contratada a executar as atividades com zelo e dentro dos prazos estabelecidos pelas partes envolvidas neste contrato.'
