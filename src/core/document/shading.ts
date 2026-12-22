/** Fundos pintados: de células, de caixas e de trechos de texto. */
import { rectOf } from './blocks'
import { columnIntervals } from './columns'
import { areaOf, centerInside, intersectionArea, overlap, unionOf, type Rect } from './geometry'
import type { Grid } from './grid'
import { spanRect, type Span } from './lines'
import type { Fill, PageContent } from './page-content'

/** Cor muito clara, que some no papel branco. */
function isPale(color: string): boolean {
  const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
  return red * 0.299 + green * 0.587 + blue * 0.114 > 200
}

/** Fundo visível no centro do retângulo: o último pintado, se não for branco. */
export function shadeAt(rect: Rect, fills: readonly Fill[]): string | undefined {
  const x = (rect.x0 + rect.x1) / 2
  const y = (rect.y0 + rect.y1) / 2
  let top: Fill | undefined
  for (const fill of fills) if (x >= fill.x0 && x <= fill.x1 && y >= fill.y0 && y <= fill.y1 && (!top || fill.order >= top.order)) top = fill
  return top && top.color !== 'FFFFFF' ? top.color : undefined
}

/**
 * Texto claro precisa do fundo que tinha, senão some na folha branca; sem fundo pintado (estava sobre uma
 * foto), passa a preto. Tarja do tamanho do texto (marca-texto) também fica.
 */
export function applyShades(spans: Span[], fills: readonly Fill[], page: PageContent, grids: readonly Grid[]): Span[] {
  return spans.map((span) => {
    const rect = spanRect(span)
    const shade = shadeAt(rect, fills)
    const cell = grids.flatMap((grid) => (centerInside(rect, grid) ? grid.cells.filter((item) => centerInside(rect, item)) : []))[0]
    // O fundo é o da célula: a tabela cuida dele.
    if (cell && shade === shadeAt(cellSample(cell), fills)) return span
    const highlight = fills.find((fill) => fill.color === shade && centerInside(rect, fill) && fill.y1 - fill.y0 < span.style.size * 1.9 && areaOf(fill) < page.width * page.height * 0.05)
    const band = highlight && { band: rectOf(highlight) }
    if (isPale(span.style.color)) return shade && !isPale(shade) ? { ...span, shade, ...band } : { ...span, style: { ...span.style, color: '000000' } }
    return shade && band ? { ...span, shade, ...band } : span
  })
}

/** Canto superior da célula, longe do texto, onde só se vê o fundo. */
export const cellSample = (cell: Rect): Rect => ({ x0: cell.x0 + 1.5, x1: cell.x0 + 2.5, y0: cell.y0 + 1.5, y1: cell.y0 + 2.5 })

/**
 * Caixa pintada isolada (faixa de título, aviso): vira uma célula com fundo, para o texto claro continuar
 * legível e os parágrafos ficarem juntos. Fundos de células e de linhas de tabela vêm em grupo e ficam de fora.
 */
export function findBoxes(page: PageContent, grids: readonly Grid[], spans: readonly Span[]): Grid[] {
  const visible = page.fills.filter((fill) => fill.color !== 'FFFFFF' && areaOf(fill) < page.width * page.height * 0.45)
  const isAlone = (fill: Fill) =>
    visible.every((other) => {
      if (other === fill) return true
      const sameColumn = Math.abs(other.x0 - fill.x0) < 2 && Math.abs(other.x1 - fill.x1) < 2 && Math.min(Math.abs(other.y0 - fill.y1), Math.abs(fill.y0 - other.y1)) < 40
      const sameRow = Math.abs(other.y0 - fill.y0) < 2 && Math.abs(other.y1 - fill.y1) < 2 && Math.min(Math.abs(other.x0 - fill.x1), Math.abs(fill.x0 - other.x1)) < 12
      return !sameColumn && !sameRow
    })
  const boxes: Grid[] = []
  for (const fill of visible.toSorted((a, b) => areaOf(b) - areaOf(a))) {
    const inside = spans.filter((span) => centerInside(spanRect(span), fill))
    const [first] = inside
    if (!first || fill.y1 - fill.y0 < first.style.size * 1.5 || fill.x1 - fill.x0 < 60 || !isAlone(fill)) continue
    const text = unionOf(inside.map(spanRect))
    // Do tamanho do texto: é marca-texto.
    if (text && text.x1 - text.x0 > (fill.x1 - fill.x0) * 0.93 && fill.y1 - fill.y0 < first.style.size * 1.9) continue
    // Trechos bem separados na mesma faixa: é uma linha de tabela pintada.
    if (columnIntervals(inside.map(spanRect), first.style.size * 1.5).length > 1) continue
    if (grids.some((grid) => intersectionArea(grid, fill) > 0) || boxes.some((box) => intersectionArea(box, fill) > 0)) continue
    // Texto que sai da caixa é só enfeite atrás dele; texto ao lado quer dizer que é uma célula.
    if (spans.some((span) => !inside.includes(span) && overlap(spanRect(span).y0, spanRect(span).y1, fill.y0, fill.y1) > 1)) continue
    const rect = rectOf(fill)
    boxes.push({ ...rect, xs: [rect.x0, rect.x1], ys: [rect.y0, rect.y1], cells: [{ ...rect, row: 0, column: 0, rowSpan: 1, columnSpan: 1, borders: {} }] })
  }
  return boxes
}
