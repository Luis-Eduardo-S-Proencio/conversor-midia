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

export interface ImagePage {
  width: number
  height: number
  images: PlacedImage[]
  /** O número escrito embaixo, ou `null`. */
  number: number | null
}

/** Pixels por ponto quando a página tem o tamanho da imagem (96 pontos por polegada, como na tela). */
const IMAGE_SCALE = 0.75
/** Maior lado de página que os leitores abrem (200 polegadas). */
export const MAX_PAGE_SIDE = 14_400
/** Faixa embaixo reservada ao número da página, em pontos. */
export const NUMBER_BAND = 22
/** Tamanho da letra do número, e o cinza dele (de 0 a 1). */
export const NUMBER_SIZE = 9
export const NUMBER_GRAY = 0.35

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
  const band = options.numbers ? NUMBER_BAND : 0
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
  const band = options.numbers ? NUMBER_BAND : 0
  if (options.size === 'image') {
    return images.map((image, index) => {
      const scale = Math.min(IMAGE_SCALE, (MAX_PAGE_SIDE - 2 * options.margin - band) / Math.max(image.width, image.height))
      const [width, height] = [image.width * scale, image.height * scale]
      const rect = { x: options.margin, y: options.margin, width, height }
      return { width: width + 2 * options.margin, height: height + 2 * options.margin + band, images: [{ index, cell: rect, image: rect }], number: options.numbers ? index + 1 : null }
    })
  }
  const pages: ImagePage[] = []
  for (let first = 0; first < images.length; first += options.perPage) {
    const group = images.slice(first, first + options.perPage)
    const chosen =
      options.orientation === 'auto'
        ? [layoutPage(group, first, options, false), layoutPage(group, first, options, true)].reduce((best, next) => (shownArea(next) > shownArea(best) ? next : best))
        : layoutPage(group, first, options, options.orientation === 'landscape')
    pages.push({ ...chosen, number: options.numbers ? pages.length + 1 : null })
  }
  return pages
}

/** Onde fica a linha de base do número, medida do alto da página. */
export const numberBaseline = (page: Pick<ImagePage, 'height'>, margin: number): number => page.height - margin - (NUMBER_BAND - NUMBER_SIZE) / 2
