/** Cabeçalho, rodapé e número de página: o que se repete nas pontas das páginas sai do texto corrido. */
import { groupByBaseline, spanRect } from './lines'
import { centerInside } from './geometry'
import type { Fill, PageContent, PlacedImage, Rule, TextRun } from './page-content'

/** Marcas que o gerador do Word troca por campos: número da página e total de páginas. */
export const PAGE_FIELD = ''
export const PAGES_FIELD = ''

export interface Furniture {
  /** Páginas sem o que virou cabeçalho e rodapé. */
  pages: PageContent[]
  /** Conteúdo do cabeçalho e do rodapé, no lugar em que estão na página; `null` quando não há. */
  header: PageContent | null
  footer: PageContent | null
  /** Quais páginas têm cabeçalho ou rodapé. */
  plainFirstPage: boolean
}

type Zone = 'header' | 'footer'

/** Faixa da página onde cabeçalho e rodapé podem estar. */
const ZONE = 0.13
/** Parte das páginas em que a linha precisa se repetir. */
const SHARE = 0.6
const POSITION_TOLERANCE = 4

interface RowInfo {
  runs: TextRun[]
  y: number
  /** Texto com os números trocados por "#", que mudam de página para página. */
  key: string
  text: string
}

const rowText = (runs: readonly TextRun[]) => runs.map((run) => run.text).join(' ')

function zoneRows(page: PageContent, zone: Zone): RowInfo[] {
  const limit = zone === 'header' ? page.height * ZONE : page.height * (1 - ZONE)
  const inZone = page.runs.filter((run) => (zone === 'header' ? run.y < limit : run.y > limit))
  const rows = groupByBaseline(inZone, (run) => run.style.size).map((runs): RowInfo => {
    const text = rowText(runs)
    return { runs, y: runs[0]?.y ?? 0, text, key: text.replace(/\d+/g, '#').toLowerCase() }
  })
  // De fora para dentro.
  return zone === 'header' ? rows : rows.toReversed()
}

const samePlace = (a: RowInfo, b: RowInfo, pageA: PageContent, pageB: PageContent) =>
  a.key === b.key && Math.abs(a.y - b.y) <= POSITION_TOLERANCE && Math.abs(pageA.height - pageB.height) < 1

/** A partir de quantas vezes a letra do texto corrido uma linha é um título, e não um cabeçalho. */
const TITLE_SCALE = 1.2
/** Só o número da página ("12", "Página 3 de 10"), com os números já trocados por "#". */
const PAGE_NUMBER = /^(p[aá]g(ina|\.)?|page)?\s*#(\s*(de|of|\/)\s*#)?$/

/** Tamanho da letra em que está a maior parte do texto do documento. */
function bodySize(pages: readonly PageContent[]): number {
  const letters = new Map<number, number>()
  for (const { style, text } of pages.flatMap((page) => page.runs)) letters.set(style.size, (letters.get(style.size) ?? 0) + text.length)
  return [...letters].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}

/** Linhas da ponta que se repetem em páginas suficientes (ou que o PDF já marca como enfeite). */
function repeatedRows(pages: readonly PageContent[], zone: Zone): RowInfo[][] {
  const all = pages.map((page) => zoneRows(page, zone))
  const needed = Math.max(2, Math.ceil(pages.length * SHARE))
  const titleSize = bodySize(pages) * TITLE_SCALE
  // "Capítulo 1", "Capítulo 2"... em letra grande no alto da página: o título de cada uma, que muda, e não o cabeçalho.
  const isTitle = (row: RowInfo) => zone === 'header' && row.runs.every((run) => run.style.size >= titleSize) && !PAGE_NUMBER.test(row.key) && all.some((rows) => rows.some((other) => other.key === row.key && other.text !== row.text))
  return all.map((rows, index) => {
    const page = pages[index]
    const kept: RowInfo[] = []
    for (const row of rows) {
      const tagged = row.runs.every((run) => run.artifact)
      const matches = page ? all.filter((others, other) => others.some((candidate) => samePlace(row, candidate, page, pages[other] ?? page))).length : 0
      // Só as linhas mais de fora: depois da primeira que não se repete, começa o texto.
      if (!tagged && (matches < needed || isTitle(row))) break
      kept.push(row)
    }
    return kept
  })
}

/** O texto que se repete nas pontas das páginas. */
export const repeatedText = (pages: readonly PageContent[]): Set<TextRun> =>
  new Set([...repeatedRows(pages, 'header'), ...repeatedRows(pages, 'footer')].flat().flatMap((row) => row.runs))

/** Troca os números que acompanham a página (e o total) pelas marcas de campo. */
function withFields(row: RowInfo, pageNumber: number, offset: number | null, total: number): TextRun[] {
  let usedPage = false
  return row.runs.map((run) => {
    const text = run.text.replace(/\d+/g, (digits) => {
      const value = Number(digits)
      if (offset !== null && !usedPage && value === pageNumber + offset) {
        usedPage = true
        return PAGE_FIELD
      }
      return value === total && (usedPage || /\b(de|of|\/)\s*$/i.test(run.text.slice(0, run.text.indexOf(digits)))) ? PAGES_FIELD : digits
    })
    return text === run.text ? run : { ...run, text, xs: Array.from(text, (_, index) => run.xs[Math.min(index, run.xs.length - 1)] ?? run.x0) }
  })
}

/** Diferença entre o número impresso e a posição da página, se for a mesma em todas. */
function pageOffset(rows: ReadonlyArray<{ row: RowInfo; page: number }>): number | null {
  const [first, ...rest] = rows
  if (!first) return null
  // Documento de uma página: só o "1" sozinho é, com certeza, o número dela.
  if (rest.length === 0) return /^1$/.test(first.row.text.trim()) && first.page === 1 ? 0 : null
  const numbers = (row: RowInfo) => [...row.text.matchAll(/\d+/g)].map((match) => Number(match[0]))
  for (const value of numbers(first.row)) {
    const offset = value - first.page
    if (rest.every(({ row, page }) => numbers(row).includes(page + offset))) return offset
  }
  return null
}

type Box = PlacedImage | Rule | Fill

const sameBox = (a: Box, b: Box) =>
  ('media' in a ? a.media : '') === ('media' in b ? b.media : '') &&
  Math.abs(a.x0 - b.x0) < POSITION_TOLERANCE && Math.abs(a.x1 - b.x1) < POSITION_TOLERANCE && Math.abs(a.y0 - b.y0) < POSITION_TOLERANCE && Math.abs(a.y1 - b.y1) < POSITION_TOLERANCE

/** Figuras, filetes e faixas que se repetem no mesmo lugar (logotipo do papel timbrado, linha do cabeçalho). */
function repeatedBoxes<T extends Box>(pages: readonly PageContent[], pick: (page: PageContent) => T[]): Set<T> {
  const needed = Math.max(2, Math.ceil(pages.length * SHARE))
  const lists = pages.map(pick)
  const result = new Set<T>()
  if (pages.length < 2) return result
  for (const list of lists) for (const item of list) if (lists.filter((other) => other.some((candidate) => sameBox(item, candidate))).length >= needed) result.add(item)
  return result
}

const emptyLike = (page: PageContent): PageContent => ({ ...page, runs: [], hiddenRuns: [], rotated: [], rules: [], fills: [], images: [], dots: [], drawings: [], gradients: [] })

/** Separa cabeçalho e rodapé do texto de todas as páginas. */
export function extractFurniture(pages: readonly PageContent[]): Furniture {
  const none: Furniture = { pages: [...pages], header: null, footer: null, plainFirstPage: false }
  const [firstPage] = pages
  if (!firstPage) return none

  const rows = { header: repeatedRows(pages, 'header'), footer: repeatedRows(pages, 'footer') }
  const images = repeatedBoxes(pages, (page) => page.images.filter((image) => image.y1 < page.height * 0.3 || image.y0 > page.height * 0.75 || isBackdrop(image, page)))
  const rules = repeatedBoxes(pages, (page) => page.rules.filter((rule) => rule.horizontal && (rule.y0 < page.height * ZONE || rule.y0 > page.height * (1 - ZONE))))

  const removed = new Set<TextRun>([...rows.header, ...rows.footer].flat().flatMap((row) => row.runs))
  // A faixa pintada atrás do cabeçalho vai com ele: no corpo, ficaria por cima do texto dele.
  const isLow = (fill: Fill, page: PageContent) => fill.y1 - fill.y0 < page.height * 0.3 && (fill.y1 < page.height * 0.3 || fill.y0 > page.height * 0.7)
  const fills = repeatedBoxes(pages, (page) => page.fills.filter((fill) => isLow(fill, page) && (fill.y0 < page.height * ZONE || fill.y1 > page.height * (1 - ZONE))))
  for (const page of pages) {
    const texts = page.runs.filter((run) => removed.has(run)).map(spanRect)
    for (const fill of page.fills) if (isLow(fill, page) && texts.some((text) => centerInside(text, fill))) fills.add(fill)
  }

  const build = (zone: Zone): PageContent | null => {
    const zoneOf = rows[zone]
    const inZone = (box: Box, page: PageContent) => (zone === 'header') === ((box.y0 + box.y1) / 2 < page.height / 2 || ('source' in box && isBackdrop(box, page)))
    // A página com mais linhas repetidas serve de modelo; a segunda costuma ser a mais típica.
    const order = pages.map((_, index) => index).toSorted((a, b) => (zoneOf[b]?.length ?? 0) - (zoneOf[a]?.length ?? 0) || (a === 1 ? -1 : b === 1 ? 1 : a - b))
    const model = order[0] ?? 0
    const page = pages[model]
    if (!page) return null
    const modelRows = zoneOf[model] ?? []
    const modelImages = page.images.filter((image) => images.has(image) && inZone(image, page))
    const modelRules = page.rules.filter((rule) => rules.has(rule) && inZone(rule, page))
    if (modelRows.length === 0 && modelImages.length === 0) return null
    const runs = modelRows.flatMap((row) => {
      const same = zoneOf.flatMap((list, index) => list.filter((other) => other.key === row.key).map((other) => ({ row: other, page: index + 1 })))
      return withFields(row, model + 1, pageOffset(same), pages.length)
    })
    return { ...emptyLike(page), runs, images: modelImages, rules: modelRules, links: page.links, fills: page.fills.filter((fill) => fills.has(fill) && inZone(fill, page)) }
  }
  const header = build('header')
  const footer = build('footer')

  const stripped = pages.map((page) => ({
    ...page,
    runs: page.runs.filter((run) => !removed.has(run)),
    images: page.images.filter((image) => !images.has(image)),
    rules: page.rules.filter((rule) => !rules.has(rule) || (header === null && footer === null)),
    fills: page.fills.filter((fill) => !fills.has(fill) || (fill.y0 < page.height / 2 ? header : footer) === null),
  }))
  const firstIsPlain = pages.length > 1 && (rows.header[0]?.length ?? 0) === 0 && (rows.footer[0]?.length ?? 0) === 0 && !firstPage.images.some((image) => images.has(image))
  return { pages: stripped, header, footer, plainFirstPage: firstIsPlain && (header !== null || footer !== null) }
}

const isBackdrop = (image: PlacedImage, page: PageContent) => (image.x1 - image.x0) * (image.y1 - image.y0) > page.width * page.height * 0.6

/** Área ocupada pelo texto do cabeçalho ou do rodapé. */
export function furnitureExtent(content: PageContent): { y0: number; y1: number } | null {
  const rects = [...content.runs.map(spanRect), ...content.images, ...content.rules]
  if (rects.length === 0) return null
  return { y0: Math.min(...rects.map((rect) => rect.y0)), y1: Math.max(...rects.map((rect) => rect.y1)) }
}
