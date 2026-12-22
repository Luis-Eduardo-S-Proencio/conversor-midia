/**
 * Imagens para PDF: onde cada imagem cai em cada página, em pontos (1/72 de polegada), com a origem no canto de cima,
 * à esquerda. A prévia da tela e o Worker usam o mesmo plano: o que a pessoa vê é o arquivo.
 */
import type { Dimensions } from '../image/resize'

export type ImagePageSize = 'a4' | 'a5' | 'a3' | 'letter' | 'legal' | 'image'
export type ImagePageOrientation = 'auto' | 'portrait' | 'landscape'
/** `contain`: a imagem inteira, com sobra; `cover`: o espaço todo, cortando o que passar. */
export type ImageFit = 'contain' | 'cover'
export const PER_PAGE = [1, 2, 4, 6, 9] as const
export type PerPage = (typeof PER_PAGE)[number]

export interface ImagePagesOptions {
  size: ImagePageSize
  orientation: ImagePageOrientation
  /** Em pontos. */
  margin: number
  fit: ImageFit
  perPage: PerPage
  /** Espaço entre as imagens da mesma página, em pontos. */
  gap: number
  /** Número da página embaixo, no meio. */
  numbers: boolean
}

/** Lado menor e maior, em pontos. */
export const PAGE_SIZES: Readonly<Record<Exclude<ImagePageSize, 'image'>, readonly [number, number]>> = {
  a5: [419.53, 595.28],
  a4: [595.28, 841.89],
  a3: [841.89, 1190.55],
  letter: [612, 792],
  legal: [612, 1008],
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface PlacedImage {
  /** Posição na lista de imagens. */
  index: number
  /** O espaço dela; no `cover`, o que passar dele é cortado. */
  cell: Rect
  image: Rect
}

/** O número da página, no meio da faixa livre entre as imagens e a margem de baixo. */
export interface PageNumber {
  value: number
  /** Tamanho da letra, em pontos. */
  size: number
  /** Onde a faixa começa, medido do alto da página. */
  top: number
  /** Linha de base do número, medida do alto da página. */
  baseline: number
}

export interface ImagePage {
  width: number
  height: number
  images: PlacedImage[]
  /** O número escrito embaixo, ou `null`. */
  number: PageNumber | null
}

/** Pixels por ponto quando a página tem o tamanho da imagem (96 pontos por polegada, como na tela). */
const IMAGE_SCALE = 0.75
/** Maior lado de página que os leitores abrem (200 polegadas). */
export const MAX_PAGE_SIDE = 14_400
/**
 * O número numa página A4, em pontos: a letra e a faixa reservada a ele. Nas outras, na proporção do lado menor: a
 * página do tamanho de uma foto de celular tem mais de 60 cm, e uma letra de tamanho fixo sumia nela.
 */
const NUMBER = { size: 14, band: 36 }
/** Em página pequena, a letra não fica menor que esta parte da de A4. */
const MIN_NUMBER_SCALE = 0.75
/** Altura de um algarismo, em partes do tamanho da letra. */
export const DIGIT_HEIGHT = 0.72
/** O cinza do número (de 0 a 1). */
export const NUMBER_GRAY = 0.2

const numberScale = (shortSide: number) => Math.max(MIN_NUMBER_SCALE, shortSide / PAGE_SIZES.a4[0])
const bandFor = (shortSide: number, { numbers }: ImagePagesOptions) => (numbers ? NUMBER.band * numberScale(shortSide) : 0)

function placeNumber(value: number, shortSide: number, height: number, options: ImagePagesOptions): PageNumber | null {
  if (!options.numbers) return null
  const size = NUMBER.size * numberScale(shortSide)
  const band = bandFor(shortSide, options)
  const top = height - options.margin - band
  return { value, size, top, baseline: top + (band + size * DIGIT_HEIGHT) / 2 }
}

/** Colunas e linhas de cada quantidade por página: deitada, mais colunas; em pé, mais linhas. */
function gridOf(perPage: PerPage, landscape: boolean): readonly [number, number] {
  const grids: Record<PerPage, readonly [number, number]> = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] }
  const [columns, rows] = grids[perPage]
  return landscape ? [rows, columns] : [columns, rows]
}

function fitInto(image: Dimensions, cell: Rect, fit: ImageFit): Rect {
  const ratios = [cell.width / image.width, cell.height / image.height]
  const scale = fit === 'contain' ? Math.min(...ratios) : Math.max(...ratios)
  const [width, height] = [image.width * scale, image.height * scale]
  return { x: cell.x + (cell.width - width) / 2, y: cell.y + (cell.height - height) / 2, width, height }
}

function layoutPage(images: readonly Dimensions[], first: number, options: ImagePagesOptions, landscape: boolean): Omit<ImagePage, 'number'> {
  const [short, long] = PAGE_SIZES[options.size === 'image' ? 'a4' : options.size]
  const [width, height] = landscape ? [long, short] : [short, long]
  const band = bandFor(short, options)
  const [columns, rows] = gridOf(options.perPage, landscape)
  const room = { width: Math.max(1, width - 2 * options.margin), height: Math.max(1, height - 2 * options.margin - band) }
  const cellWidth = Math.max(1, (room.width - options.gap * (columns - 1)) / columns)
  const cellHeight = Math.max(1, (room.height - options.gap * (rows - 1)) / rows)
  const placed = images.map((image, offset) => {
    const [column, row] = [offset % columns, Math.floor(offset / columns)]
    const cell = { x: options.margin + column * (cellWidth + options.gap), y: options.margin + row * (cellHeight + options.gap), width: cellWidth, height: cellHeight }
    return { index: first + offset, cell, image: fitInto(image, cell, options.fit) }
  })
  return { width, height, images: placed }
}

const shownArea = (page: Omit<ImagePage, 'number'>) => page.images.reduce((sum, { image, cell }) => sum + Math.min(image.width, cell.width) * Math.min(image.height, cell.height), 0)

/** As páginas do PDF, na ordem das imagens. "Automática" escolhe, página a página, a posição em que as imagens aparecem maiores. */
export function planImagePages(images: readonly Dimensions[], options: ImagePagesOptions): ImagePage[] {
  if (options.size === 'image') {
    // A faixa do número cresce com a imagem: entra na conta do maior lado que os leitores abrem.
    const bandShare = options.numbers ? NUMBER.band / PAGE_SIZES.a4[0] : 0
    const room = MAX_PAGE_SIDE - 2 * options.margin - bandFor(0, options)
    return images.map((image, index) => {
      const scale = Math.min(IMAGE_SCALE, room / (Math.max(image.width, image.height) + bandShare * Math.min(image.width, image.height)))
      const [width, height] = [image.width * scale, image.height * scale]
      const short = Math.min(width, height)
      const rect = { x: options.margin, y: options.margin, width, height }
      const pageHeight = height + 2 * options.margin + bandFor(short, options)
      return { width: width + 2 * options.margin, height: pageHeight, images: [{ index, cell: rect, image: rect }], number: placeNumber(index + 1, short, pageHeight, options) }
    })
  }
  const pages: ImagePage[] = []
  for (let first = 0; first < images.length; first += options.perPage) {
    const group = images.slice(first, first + options.perPage)
    const chosen =
      options.orientation === 'auto'
        ? [layoutPage(group, first, options, false), layoutPage(group, first, options, true)].reduce((best, next) => (shownArea(next) > shownArea(best) ? next : best))
        : layoutPage(group, first, options, options.orientation === 'landscape')
    pages.push({ ...chosen, number: placeNumber(pages.length + 1, Math.min(chosen.width, chosen.height), chosen.height, options) })
  }
  return pages
}
