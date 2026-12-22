/**
 * Retângulos pintados ou contornados que não são fundo de célula nem de texto: quadrados coloridos, painéis,
 * faixas, a moldura da página. No Word entram como formas de verdade, atrás do texto, no lugar que tinham.
 */
import type { Block, ShapeBlock, TableBlock } from './blocks'
import { areaOf, centerInside, type Rect } from './geometry'
import type { Grid } from './grid'
import type { Span } from './lines'
import type { PageContent, PlacedImage } from './page-content'

/** Menor que isto é enfeite de linha ou de letra. */
const MIN_SIDE = 5
/** Formas demais numa página: as maiores bastam, e o arquivo continua abrindo depressa. */
const MAX_SHAPES = 120

const tablesOf = (blocks: readonly Block[]): TableBlock[] =>
  blocks.flatMap((block) => (block.kind === 'table' ? [block] : block.kind === 'columns' ? block.columns.flatMap((column) => tablesOf(column.blocks)) : []))

const sameRect = (a: Rect, b: Rect, tolerance: number) =>
  Math.abs(a.x0 - b.x0) <= tolerance && Math.abs(a.x1 - b.x1) <= tolerance && Math.abs(a.y0 - b.y0) <= tolerance && Math.abs(a.y1 - b.y1) <= tolerance

/** Branco, ou quase: não aparece no papel. */
const isWhite = (color: string) => [0, 2, 4].every((at) => Number.parseInt(color.slice(at, at + 2), 16) > 250)

/** Moldura de um contorno só, com a cor e a espessura do lado de cima (os outros são iguais). */
function frameOf(grid: Grid, page: PageContent): ShapeBlock | null {
  const [cell] = grid.cells
  const line = cell && (cell.borders.top ?? cell.borders.left)
  if (!cell || !line || grid.cells.length > 1) return null
  const outline = page.rules.find((rule) => rule.outline && sameRect(rule.outline, grid, 2))?.outline
  return { kind: 'shape', x0: grid.x0, x1: grid.x1, y0: grid.y0, y1: grid.y1, line, radius: outline?.radius ?? 0 }
}

/**
 * As formas da página, da de baixo para a de cima. `frames`: molduras vazias ou em volta da página inteira;
 * `covering`: imagens do tamanho da página, que ficam atrás de tudo.
 */
export function looseShapes(page: PageContent, blocks: readonly Block[], spans: readonly Span[], frames: readonly Grid[], covering: readonly PlacedImage[]): ShapeBlock[] {
  const tables = tablesOf(blocks)
  const bands = spans.flatMap((span) => (span.band ? [span.band] : []))
  const images = page.images.filter((image) => !covering.includes(image))
  const outlines = frames.flatMap((grid) => frameOf(grid, page) ?? [])
  const isUsed = (rect: Rect) =>
    bands.some((band) => sameRect(band, rect, 0.1)) ||
    tables.some((table) => centerInside(rect, table) && areaOf(rect) <= areaOf(table) * 1.2) ||
    images.some((image) => centerInside(rect, image) && areaOf(rect) <= areaOf(image) * 1.1)
  const shapes: ShapeBlock[] = []
  for (const { x0, x1, y0, y1, color, radius = 0 } of page.fills.toSorted((a, b) => a.order - b.order)) {
    const rect = { x0: Math.max(0, x0), x1: Math.min(page.width, x1), y0: Math.max(0, y0), y1: Math.min(page.height, y1) }
    if (isWhite(color) || rect.x1 - rect.x0 < MIN_SIDE || rect.y1 - rect.y0 < MIN_SIDE || isUsed(rect)) continue
    const at = outlines.findIndex((frame) => sameRect(frame, rect, 2))
    const [frame] = at < 0 ? [] : outlines.splice(at, 1)
    shapes.push({ kind: 'shape', ...rect, fill: color, radius: frame?.radius || radius, ...(frame?.line && { line: frame.line }) })
  }
  shapes.push(...outlines.filter((frame) => !isUsed(frame)))
  if (shapes.length <= MAX_SHAPES) return shapes
  const largest = new Set(shapes.toSorted((a, b) => areaOf(b) - areaOf(a)).slice(0, MAX_SHAPES))
  return shapes.filter((shape) => largest.has(shape))
}

/**
 * Põe cada forma antes do primeiro bloco que vem abaixo do alto dela: presa a um parágrafo da mesma altura, ela
 * fica na página certa. Altera a própria lista.
 */
export function placeShapes(blocks: Block[], shapes: readonly ShapeBlock[]): void {
  for (const shape of shapes) {
    const at = blocks.findIndex((block) => block.kind !== 'shape' && block.y1 > shape.y0)
    if (at < 0) blocks.push(shape)
    else blocks.splice(at, 0, shape)
  }
}
