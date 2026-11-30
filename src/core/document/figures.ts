/**
 * Desenhos vetoriais (logotipo, gráfico, esquema): o Word não tem como receber as curvas do PDF, então a área
 * toda vira uma figura, com as letras de dentro. Aqui só se decide quais áreas; quem desenha é o Worker.
 */
import { areaOf, centerInside, heightOf, overlap, unionOf, widthOf, type Rect } from './geometry'
import { spanRect } from './lines'
import type { PageContent, PlacedImage, TextRun } from './page-content'

/** Distância até a qual dois desenhos são partes do mesmo. */
const NEAR = 9
const MIN_SIDE = 14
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

/** Áreas da página que devem virar figura. */
export function findFigures(page: PageContent): Rect[] {
  if (page.drawings.length === 0) return []
  const figures: Rect[] = []
  for (const { box, count } of clusters(page.drawings)) {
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

/** A página com a área trocada pela figura pronta: o que estava dentro sai do texto. */
export function replaceWithFigure(page: PageContent, area: Rect, media: string): PageContent {
  const outside = (rect: Rect) => !centerInside(rect, area)
  const figure: PlacedImage = { ...area, source: { kind: 'object', id: '' }, media, quarterTurns: 0, mirrored: false }
  return {
    ...page,
    runs: page.runs.filter((run) => outside(spanRect(run))),
    hiddenRuns: page.hiddenRuns.filter((run) => outside(spanRect(run))),
    rotated: page.rotated.filter(outside),
    rules: page.rules.filter(outside),
    fills: page.fills.filter(outside),
    images: [...page.images.filter(outside), figure],
    dots: page.dots.filter(outside),
    drawings: page.drawings.filter(outside),
  }
}
