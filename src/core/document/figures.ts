/**
 * Desenhos vetoriais (logotipo, gráfico, esquema): o Word não tem como receber as curvas do PDF, então a área
 * toda vira uma figura, com as letras de dentro. Aqui só se decide quais áreas; quem desenha é o Worker.
 */
import { findCharts } from './charts'
import { areaOf, centerInside, heightOf, overlap, unionOf, widthOf, type Rect } from './geometry'
import { spanRect } from './lines'
import type { PageContent, PlacedImage, TextRun } from './page-content'

/** Distância até a qual dois desenhos são partes do mesmo. */
const NEAR = 9
const MIN_SIDE = 14
/** No slide, até os desenhos pequenos (uma ponta de seta, um ícone) entram. */
const MIN_LAYER = 4
/** Cada desenho custa refazer a página inteira: com mais que isto, todos saem em uma figura só, atrás do texto. */
const MAX_LAYERS = 40
/** Parte da página a partir da qual é fundo decorativo, não figura. */
const MAX_SHARE = 0.6
/** Com tantos traços e sem texto corrido, a página inteira é um desenho (mapa, planta, esquema). */
const FULL_PAGE_DRAWINGS = 30

const grow = (rect: Rect, by: number): Rect => ({ x0: rect.x0 - by, y0: rect.y0 - by, x1: rect.x1 + by, y1: rect.y1 + by })

const meets = (a: Rect, b: Rect) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1

/** Junta retângulos próximos até não haver mais o que juntar. */
function clusters(rects: readonly Rect[]): Array<{ box: Rect; count: number }> {
  let groups = rects.map((rect) => ({ box: { ...rect }, count: 1 }))
  for (let changed = true; changed; ) {
    changed = false
    const next: typeof groups = []
    for (const group of groups) {
      const near = grow(group.box, NEAR)
      const target = next.find((other) => meets(near, other.box))
      if (!target) {
        next.push(group)
        continue
      }
      target.box = unionOf([target.box, group.box]) ?? target.box
      target.count += group.count
      changed = true
    }
    groups = next
  }
  return groups
}

/** Linha comprida: é texto de verdade passando pela área, não legenda de eixo ou nome num quadro. */
const isSentence = (run: TextRun, page: PageContent) => run.text.length > 34 || run.x1 - run.x0 > page.width * 0.38

/** Texto corrido dentro da área: o desenho é enfeite em volta dele. */
function holdsProse(box: Rect, page: PageContent): boolean {
  const inside = page.runs.filter((run) => centerInside(spanRect(run), box))
  const sentences = inside.filter((run) => isSentence(run, page))
  if (sentences.length >= 2) return true
  const covered = inside.reduce((sum, run) => sum + areaOf(spanRect(run)), 0)
  return inside.length > 3 && covered > areaOf(box) * 0.35
}

/** A área cresce com as linhas, os fundos e os rótulos que fazem parte do desenho. */
function extend(box: Rect, page: PageContent): Rect {
  let area = box
  for (let round = 0; round < 4; round += 1) {
    const near = grow(area, 4)
    const parts = [...page.rules, ...page.fills, ...page.drawings, ...page.dots].filter((part) => meets(near, part) && areaOf(part) < page.width * page.height * MAX_SHARE && widthOf(part) < page.width * 0.85)
    const labels = page.runs.filter((run) => !isSentence(run, page) && meets(grow(area, 1), spanRect(run)) && overlapsHalf(spanRect(run), grow(area, 3))).map(spanRect)
    const grown = unionOf([area, ...parts, ...labels]) ?? area
    if (Math.abs(areaOf(grown) - areaOf(area)) < 1) break
    area = grown
  }
  return area
}

const overlapsHalf = (a: Rect, b: Rect) => overlap(a.x0, a.x1, b.x0, b.x1) > widthOf(a) * 0.5 && overlap(a.y0, a.y1, b.y0, b.y1) > heightOf(a) * 0.5

/** Parte da figura: o centro cai dentro dela, e a coisa não é um fundo bem maior que ela. */
export const belongsTo = (rect: Rect, area: Rect) => centerInside(rect, area) && widthOf(rect) <= widthOf(area) * 1.5 && heightOf(rect) <= heightOf(area) * 1.5

/** Uma área a desenhar no slide. */
export interface Layer extends Rect {
  /** O texto de dentro fica de fora da figura e continua editável, por cima dela. */
  keepsText: boolean
}

/** Uma forma só: o preenchimento e o contorno dela têm as mesmas medidas. */
const isOneShape = (parts: readonly Rect[], area: Rect) => parts.every((part) => widthOf(part) > widthOf(area) * 0.85 && heightOf(part) > heightOf(area) * 0.85)

/**
 * Áreas que viram figura no slide. Lá a figura é transparente e o texto fica por cima dela, então nada precisa
 * ser descartado: em forma com texto dentro e em desenho atrás de texto corrido, só o texto sai da figura.
 */
export function findLayers(page: PageContent): Layer[] {
  if (page.drawings.length === 0) return []
  const layers = clusters(page.drawings).flatMap(({ box, count }): Layer[] => {
    if (Math.max(widthOf(box), heightOf(box)) < MIN_LAYER) return []
    const area = extend(box, page)
    const large = areaOf(area) > page.width * page.height * MAX_SHARE && count < FULL_PAGE_DRAWINGS
    if (large || holdsProse(area, page)) return [{ ...clampTo(grow(box, 1.5), page), keepsText: true }]
    const parts = [...page.drawings, ...page.fills, ...page.images].filter((part) => centerInside(part, area))
    return [{ ...clampTo(grow(area, 1.5), page), keepsText: isOneShape(parts, area) }]
  })
  if (layers.length > MAX_LAYERS) return [{ x0: 0, y0: 0, x1: page.width, y1: page.height, keepsText: true }]
  // Uma figura dentro de outra sairia duas vezes: fica a maior.
  return layers.filter((layer, index) => !layers.some((other, at) => at !== index && belongsTo(layer, other) && (areaOf(other) > areaOf(layer) || at < index)))
}

/** Áreas da página que devem virar figura. */
export function findFigures(page: PageContent): Rect[] {
  const drawings = [...page.drawings, ...findCharts(page)]
  if (drawings.length === 0) return []
  const figures: Rect[] = []
  for (const { box, count } of clusters(drawings)) {
    if (widthOf(box) < MIN_SIDE || heightOf(box) < MIN_SIDE) continue
    // Uma forma só, pequena: enfeite (ícone de lista, canto).
    if (count < 2 && areaOf(box) < 900) continue
    if (holdsProse(box, page)) continue
    const limit = count >= FULL_PAGE_DRAWINGS ? Number.POSITIVE_INFINITY : page.width * page.height * MAX_SHARE
    const area = extend(box, page)
    if (areaOf(area) <= limit && !holdsProse(area, page)) figures.push(area)
    else if (areaOf(box) <= limit) figures.push(box)
  }
  // Áreas que se tocam depois de crescer são a mesma figura.
  return clusters(figures)
    .map(({ box }) => clampTo(grow(box, 1.5), page))
    .filter((box) => !holdsProse(box, page))
}

const clampTo = (box: Rect, page: PageContent): Rect => ({ x0: Math.max(0, box.x0), y0: Math.max(0, box.y0), x1: Math.min(page.width, box.x1), y1: Math.min(page.height, box.y1) })

/** A página com a área trocada pela figura pronta: o que estava dentro sai do texto (menos o que `keepsText` mantém). */
export function replaceWithFigure(page: PageContent, { x0, y0, x1, y1, keepsText }: Rect & { keepsText?: boolean }, media: string): PageContent {
  const area = { x0, y0, x1, y1 }
  // Só a figura do slide é desenhada sem o que não é dela: nas outras, sai o que tem o centro na área.
  const outside = (rect: Rect) => !(keepsText === undefined ? centerInside(rect, area) : belongsTo(rect, area))
  const isKept = (rect: Rect) => keepsText === true || outside(rect)
  const figure: PlacedImage = { ...area, source: { kind: 'object', id: '' }, media, quarterTurns: 0, mirrored: false }
  return {
    ...page,
    runs: page.runs.filter((run) => isKept(spanRect(run))),
    hiddenRuns: page.hiddenRuns.filter((run) => isKept(spanRect(run))),
    rotated: page.rotated.filter(isKept),
    rules: page.rules.filter(outside),
    fills: page.fills.filter(outside),
    images: [...page.images.filter(outside), figure],
    dots: page.dots.filter(outside),
    drawings: page.drawings.filter(outside),
  }
}
