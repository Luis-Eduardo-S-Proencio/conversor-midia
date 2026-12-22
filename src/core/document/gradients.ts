/**
 * Degradês e estampas: o PDF os guarda como uma receita de pintura, sem uma cor só. No slide, viram figura
 * atrás do texto. No Word e no Excel, com texto por cima, viram o fundo da cor média (o texto continua
 * editável); sem texto, são um desenho como os outros; do tamanho da página, são enfeite e ficam de fora.
 */
import { areaOf, centerInside, type Rect } from './geometry'
import { spanRect } from './lines'
import type { Gradient, PageContent } from './page-content'

/** Parte da página a partir da qual é o fundo dela. */
const BACKDROP_SHARE = 0.6

const channels = (color: string) => [0, 2, 4].map((at) => Number.parseInt(color.slice(at, at + 2), 16))

/**
 * Cor média de um degradê do pdf.js (`["RadialAxial", tipo, caixa, [[posição, "#rrggbb"], ...], ...]`), com cada
 * cor pesando pelo trecho que ocupa. As outras receitas (malha, estampa) não têm como ser resumidas.
 */
export function meanColor(recipe: unknown): string | undefined {
  if (!Array.isArray(recipe) || recipe[0] !== 'RadialAxial' || !Array.isArray(recipe[3])) return undefined
  const stops = (recipe[3] as unknown[]).flatMap((stop) => {
    const [at, color] = Array.isArray(stop) ? (stop as unknown[]) : []
    const hex = typeof color === 'string' ? /^#([0-9a-f]{6})$/i.exec(color)?.[1] : undefined
    return typeof at === 'number' && hex ? [{ at: Math.min(1, Math.max(0, at)), rgb: channels(hex) }] : []
  })
  const [first] = stops
  if (!first) return undefined
  const sum = [0, 0, 0]
  const add = (rgb: readonly number[], weight: number) => rgb.forEach((value, index) => (sum[index] = (sum[index] ?? 0) + value * weight))
  // Antes da primeira cor e depois da última, a cor é a da ponta.
  add(first.rgb, first.at)
  stops.forEach((stop, index) => {
    const next = stops[index + 1]
    if (next) add(stop.rgb.map((value, channel) => (value + (next.rgb[channel] ?? 0)) / 2), next.at - stop.at)
    else add(stop.rgb, 1 - stop.at)
  })
  return sum.map((value) => Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, '0')).join('').toUpperCase()
}

export const isBackdrop = (rect: Rect, page: { width: number; height: number }) => areaOf(rect) >= page.width * page.height * BACKDROP_SHARE

/** Word e Excel: cada degradê vira fundo, desenho ou nada (ver acima). */
export function settleGradients(page: PageContent): PageContent {
  if (page.gradients.length === 0) return page
  const fills = [...page.fills]
  const drawings = [...page.drawings]
  const runs = [...page.runs, ...page.hiddenRuns]
  for (const { color, order, ...area } of page.gradients) {
    if (isBackdrop(area, page)) continue
    if (!runs.some((run) => centerInside(spanRect(run), area))) drawings.push(area)
    else if (color !== null) fills.push({ ...area, color, order })
  }
  return { ...page, fills, drawings, gradients: [] }
}

/** Slides: as áreas a desenhar como figura de fundo, da de baixo para a de cima, sem repetir a mesma. */
export function gradientAreas(page: PageContent): Gradient[] {
  const same = (a: Rect, b: Rect) => Math.abs(a.x0 - b.x0) < 0.5 && Math.abs(a.x1 - b.x1) < 0.5 && Math.abs(a.y0 - b.y0) < 0.5 && Math.abs(a.y1 - b.y1) < 0.5
  return page.gradients.filter((area, index) => !page.gradients.slice(index + 1).some((other) => same(area, other)))
}
