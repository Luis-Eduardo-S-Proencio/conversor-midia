/**
 * Textos e marcas repetidos nas páginas (Editar PDF › Em todas as páginas): numeração, cabeçalho e rodapé e marca
 * d'água. As escolhas da pessoa, o que vai para o Worker e as contas de onde cada coisa cai, comuns à prévia e ao
 * arquivo. Medidas em pontos, na página como ela aparece; `y` contado de baixo, como no PDF.
 */
import { toWinAnsi, type FontFamily } from './elements'
import { parsePages } from './page-ranges'

export type Horizontal = 'left' | 'center' | 'right'
export type Vertical = 'top' | 'middle' | 'bottom'

export interface Size {
  width: number
  height: number
}

/* O que a pessoa escolhe */

export type NumberStyle = 'n' | 'n-total' | 'page-n' | 'page-n-total' | 'dash' | 'custom'

export const NUMBER_TEXT: Record<Exclude<NumberStyle, 'custom'>, string> = { n: '{pagina}', 'n-total': '{pagina} de {total}', 'page-n': 'Página {pagina}', 'page-n-total': 'Página {pagina} de {total}', dash: '– {pagina} –' }

interface TextLook {
  family: FontFamily
  size: number
  color: string
  /** Distância da borda. */
  margin: number
  /** Como a pessoa escreveu ("2-", "1-3, 5"); vazio = todas. */
  pages: string
}

export interface NumbersChoice extends TextLook {
  on: boolean
  style: NumberStyle
  vertical: 'top' | 'bottom'
  horizontal: Horizontal
  /** O formato escrito pela pessoa ("Folha {pagina}"), quando o estilo é o personalizado. */
  format: string
  /** O número da primeira página numerada. */
  start: number
  /** A capa fica sem número. */
  skipFirst: boolean
  /** A primeira página que recebe número. */
  from: number
  /** Aproximar ou afastar o número da borda nas páginas em que ele cairia sobre o conteúdo. */
  avoid: boolean
  bold: boolean
}

export interface HeaderChoice extends TextLook {
  on: boolean
  topLeft: string
  topCenter: string
  topRight: string
  bottomLeft: string
  bottomCenter: string
  bottomRight: string
  bold: boolean
}

export interface WatermarkChoice {
  on: boolean
  kind: 'text' | 'image'
  text: string
  image: Blob | null
  family: FontFamily
  bold: boolean
  color: string
  /** De 5 a 100. */
  opacity: number
  /** Parte da largura da página, de 5 a 100. */
  scale: number
  /** Graus, no sentido anti-horário. */
  rotation: number
  layout: 'single' | 'tile'
  place: `${Vertical}-${Horizontal}`
  behind: boolean
  pages: string
}

export interface StampChoices {
  numbers: NumbersChoice
  header: HeaderChoice
  watermark: WatermarkChoice
}

const LOOK: TextLook = { size: 11, color: '#333333', family: 'sans', margin: 28, pages: '' }

export const NO_STAMPS: StampChoices = {
  numbers: { ...LOOK, on: false, style: 'n', vertical: 'bottom', horizontal: 'center', format: 'Folha {pagina} de {total}', start: 1, skipFirst: false, from: 1, avoid: true, bold: false },
  header: { ...LOOK, on: false, topLeft: '', topCenter: '', topRight: '', bottomLeft: '', bottomCenter: '', bottomRight: '', bold: false },
  watermark: { on: false, kind: 'text', text: 'CONFIDENCIAL', image: null, family: 'sans', bold: true, color: '#d62466', opacity: 25, scale: 60, rotation: 45, layout: 'single', place: 'middle-center', behind: false, pages: '' },
}

/** Os seis lugares do cabeçalho e rodapé. */
export const HEADER_PLACES = [
  ['topLeft', 'left', 'top', 'Superior, à esquerda'],
  ['topCenter', 'center', 'top', 'Superior, no centro'],
  ['topRight', 'right', 'top', 'Superior, à direita'],
  ['bottomLeft', 'left', 'bottom', 'Inferior, à esquerda'],
  ['bottomCenter', 'center', 'bottom', 'Inferior, no centro'],
  ['bottomRight', 'right', 'bottom', 'Inferior, à direita'],
] as const

/* O que vai para o Worker */

/** Um texto repetido (numeração, cabeçalho e rodapé), pronto para desenhar. */
export interface TextStamp {
  /** Páginas do resultado que recebem, a partir de 1, em ordem. */
  pages: number[]
  items: Array<{ text: string; horizontal: Horizontal; vertical: 'top' | 'bottom' }>
  size: number
  color: string
  family: FontFamily
  bold: boolean
  margin: number
  /** Páginas (a partir de 1) em que a distância da borda é outra, para não cobrir o conteúdo. */
  margins?: Readonly<Record<number, number>>
  /** Primeiro número da contagem: "{pagina}" conta só as páginas marcadas, a partir dele. */
  start: number
  fileName: string
  date: string
}

export interface MarkStamp {
  pages: number[]
  mark: { kind: 'text'; text: string; family: FontFamily; bold: boolean; color: string } | { kind: 'image'; blob: Blob }
  /** Fração da largura da página. */
  scale: number
  opacity: number
  rotation: number
  layout: 'single' | 'tile'
  horizontal: Horizontal
  vertical: Vertical
  behind: boolean
}

export interface Stamps {
  numbers: TextStamp | null
  header: TextStamp | null
  watermark: MarkStamp | null
}

/** Páginas escritas pela pessoa, em ordem, ou o que está errado nelas. */
export function stampPages(text: string, total: number): number[] | { problem: string } {
  const result = parsePages(text, total)
  return result.ok ? result.pages.toSorted((a, b) => a - b) : { problem: result.message }
}

/** As páginas que recebem número: as escritas, menos a capa e as de antes do começo da numeração. */
export function numberedPages({ pages, skipFirst, from }: Pick<NumbersChoice, 'pages' | 'skipFirst' | 'from'>, total: number): number[] | { problem: string } {
  const result = stampPages(pages, total)
  return 'problem' in result ? result : result.filter((page) => page >= from && !(skipFirst && page === 1))
}

const NAMES = { numbers: 'Números nas páginas', header: 'Cabeçalho e rodapé', watermark: 'Marca-d’água' } as const

/** O que impede de exportar as marcas ligadas; `null` quando está tudo certo. */
export function stampsProblem(choices: StampChoices, total: number): string | null {
  const { numbers, header, watermark } = choices
  const pagesProblem = (name: keyof typeof NAMES, text: string) => {
    const pages = stampPages(text, total)
    return 'problem' in pages ? `${NAMES[name]}: ${pages.problem}` : null
  }
  if (numbers.on) {
    const pages = numberedPages(numbers, total)
    if ('problem' in pages) return `${NAMES.numbers}: ${pages.problem}`
    if (pages.length === 0) return `${NAMES.numbers}: nenhuma página recebe número com essas opções.`
    if (numbers.style === 'custom' && !numbers.format.includes('{pagina}')) return `${NAMES.numbers}: inclua {pagina} no formato personalizado.`
  }
  if (header.on) {
    if (HEADER_PLACES.every(([key]) => header[key].trim() === '')) return `${NAMES.header}: digite pelo menos um texto.`
    const problem = pagesProblem('header', header.pages)
    if (problem) return problem
  }
  if (watermark.on) {
    if (watermark.kind === 'text' && watermark.text.trim() === '') return `${NAMES.watermark}: digite o texto da marca.`
    if (watermark.kind === 'image' && !watermark.image) return `${NAMES.watermark}: escolha a imagem da marca.`
    return pagesProblem('watermark', watermark.pages)
  }
  return null
}

const pagesOf = (text: string, total: number) => {
  const pages = stampPages(text, total)
  return 'problem' in pages ? [] : pages
}

/** O começo da numeração, dito com as páginas de verdade: "A página 2 recebe o número 1." */
export function numbersHint(choice: NumbersChoice, total: number): string {
  const pages = numberedPages(choice, total)
  const [first] = 'problem' in pages ? [] : pages
  return first === undefined ? 'Nenhuma página recebe número com essas opções.' : `A página ${first} recebe o número ${choice.start}.`
}

export interface StampContext {
  fileName: string
  date: string
  /** Onde a numeração precisou mudar de distância (ver free-spot.ts). */
  margins?: Readonly<Record<number, number>>
}

/** As marcas ligadas, prontas para o Worker. `total`: páginas do resultado. */
export function resolveStamps(choices: StampChoices, total: number, { margins, ...context }: StampContext): Stamps {
  const { numbers, header, watermark } = choices
  const [vertical, horizontal] = watermark.place.split('-') as [Vertical, Horizontal]
  const image = watermark.kind === 'image' ? watermark.image : null
  const numbered = numberedPages(numbers, total)
  return {
    numbers: numbers.on
      ? {
          pages: 'problem' in numbered ? [] : numbered,
          items: [{ text: numbers.style === 'custom' ? numbers.format : NUMBER_TEXT[numbers.style], horizontal: numbers.horizontal, vertical: numbers.vertical }],
          size: numbers.size,
          color: numbers.color,
          family: numbers.family,
          bold: numbers.bold,
          margin: numbers.margin,
          ...(numbers.avoid && margins && { margins }),
          start: numbers.start,
          fileName: '',
          date: '',
        }
      : null,
    header: header.on
      ? {
          pages: pagesOf(header.pages, total),
          items: HEADER_PLACES.flatMap(([key, place, side]) => (header[key].trim() === '' ? [] : [{ text: header[key], horizontal: place, vertical: side }])),
          size: header.size,
          color: header.color,
          family: header.family,
          bold: header.bold,
          margin: header.margin,
          start: 1,
          ...context,
        }
      : null,
    watermark: watermark.on
      ? {
          pages: pagesOf(watermark.pages, total),
          mark: image ? { kind: 'image', blob: image } : { kind: 'text', text: watermark.text, family: watermark.family, bold: watermark.bold, color: watermark.color },
          scale: watermark.scale / 100,
          opacity: watermark.opacity / 100,
          rotation: watermark.rotation,
          layout: watermark.layout,
          horizontal,
          vertical,
          behind: watermark.behind,
        }
      : null,
  }
}

/* Onde cada coisa cai */

/** Largura de um texto na letra do carimbo, no tamanho dado. */
export type Measure = (text: string, size: number) => number

export interface TextRun {
  /** Já nas letras que as fontes padrão do PDF têm. */
  text: string
  x: number
  /** Linha de base, contada de baixo. */
  y: number
  /** Letras trocadas por "?" nesta linha. */
  replaced: number
}

const xOf = (horizontal: Horizontal, width: number, content: number, margin: number) => (horizontal === 'left' ? margin : horizontal === 'right' ? width - margin - content : (width - content) / 2)

/** As linhas de um texto repetido numa página: a `index`-ésima entre as marcadas (a partir de 0). */
export function textRuns(stamp: TextStamp, index: number, page: Size, measure: Measure): TextRun[] {
  const margin = stamp.margins?.[stamp.pages[index] ?? 0] ?? stamp.margin
  const total = stamp.start + stamp.pages.length - 1
  return stamp.items.flatMap((item) => {
    const filled = item.text
      .replaceAll('{pagina}', String(stamp.start + index))
      .replaceAll('{total}', String(total))
      .replaceAll('{data}', stamp.date)
      .replaceAll('{arquivo}', stamp.fileName)
    const lines = filled.split('\n')
    return lines.map((raw, line) => {
      const safe = toWinAnsi(raw)
      const y = item.vertical === 'top' ? page.height - margin - stamp.size * (0.75 + line * 1.25) : margin + stamp.size * (0.2 + (lines.length - 1 - line) * 1.25)
      return { text: safe.text, x: xOf(item.horizontal, page.width, measure(safe.text, stamp.size), stamp.margin), y, replaced: safe.replaced }
    })
  })
}

/** O texto da marca é medido neste tamanho; a altura dele é a das maiúsculas. */
export const MARK_UNIT = 100
export const MARK_ASCENT = 0.72 * MARK_UNIT

/** Medidas da marca de texto, a partir da largura dela em `MARK_UNIT`. */
export const textMarkSize = (width: number): Size => ({ width: Math.max(1, width), height: MARK_ASCENT })

export interface MarkPlace {
  /** Centro da marca, com `y` contado de baixo. */
  cx: number
  cy: number
  width: number
  height: number
}

const MARGIN = 24

/** Onde a marca entra numa página: uma vez, no lugar escolhido, ou repetida na página toda. */
export function markPlaces(stamp: Pick<MarkStamp, 'scale' | 'rotation' | 'layout' | 'horizontal' | 'vertical'>, mark: Size, page: Size): MarkPlace[] {
  const angle = (stamp.rotation * Math.PI) / 180
  const width = page.width * stamp.scale
  const height = (width / mark.width) * mark.height
  const boxWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height
  const boxHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height
  if (stamp.layout === 'single') {
    const cx = stamp.horizontal === 'left' ? MARGIN + boxWidth / 2 : stamp.horizontal === 'right' ? page.width - MARGIN - boxWidth / 2 : page.width / 2
    const cy = stamp.vertical === 'top' ? page.height - MARGIN - boxHeight / 2 : stamp.vertical === 'bottom' ? MARGIN + boxHeight / 2 : page.height / 2
    return [{ cx, cy, width, height }]
  }
  const places: MarkPlace[] = []
  const stepX = boxWidth * 1.35
  const stepY = boxHeight * 1.6
  for (let row = 0, y = stepY / 2; y < page.height + stepY / 2; row += 1, y += stepY) {
    for (let x = row % 2 === 0 ? stepX / 2 : 0; x < page.width + stepX / 2; x += stepX) places.push({ cx: x, cy: y, width, height })
  }
  return places
}

/** Canto de baixo, à esquerda, da marca girada (o ponto em torno do qual ela gira), para o centro cair no lugar. */
export function markCorner({ cx, cy, width, height }: MarkPlace, rotation: number): { x: number; y: number } {
  const angle = (rotation * Math.PI) / 180
  return {
    x: cx - (Math.cos(angle) * width) / 2 + (Math.sin(angle) * height) / 2,
    y: cy - (Math.sin(angle) * width) / 2 - (Math.cos(angle) * height) / 2,
  }
}
