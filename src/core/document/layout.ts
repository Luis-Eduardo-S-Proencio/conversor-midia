/**
 * Monta a estrutura da página: tabelas, colunas, parágrafos, figuras e filetes, na ordem de leitura.
 * Trabalha com o que `read-page` encontrou; nada aqui depende do pdf.js.
 */
import { rectOf, type Block, type Flow, type ImageBlock, type Items, type ShapeBlock } from './blocks'
import { joinMarkers, withDrawnBullets } from './bullets'
import { findBand, findTightTable, type Band } from './columns'
import { areaOf, centerInside, intersectionArea, overlap, weightedMode, type Rect } from './geometry'
import { findGrids, type Grid } from './grid'
import { applyLinks, applyUnderlines, attachScripts, buildLines, buildSegments, mergeRules, spanRect, type Line, type Segment, type Span } from './lines'
import { looseShapes } from './loose-shapes'
import type { NoteArea } from './notes'
import type { PageContent, PlacedImage, RotatedText, Rule } from './page-content'
import { buildParagraphs, continues, joinBlocks, type Tags } from './paragraphs'
import { applyShades, findBoxes } from './shading'
import { EDGE_RULE, buildOpenTable, buildTable, findSignatures } from './tables'

export interface LayoutOptions {
  /** Bordas do texto na página (margens), quando já se conhecem as do documento. */
  left?: number
  right?: number
  reach?: number
  tags?: Tags
}

export interface PageLayout {
  width: number
  height: number
  blocks: Block[]
  /** Formas atrás do texto, da de baixo para a de cima. */
  shapes: ShapeBlock[]
  /** Filetes que viraram sublinhado ou tachado: já estão no texto. */
  textRules: Rule[]
  /** Texto girado: não entra nas linhas. */
  rotated: RotatedText[]
  /** Página que é só uma imagem (escaneada, sem reconhecimento de texto). */
  scanned: boolean
  /** Notas de rodapé, que não estão nos blocos: ocupam o pé da página. */
  notes?: NoteArea
}

interface Context {
  page: PageContent
  tags: Tags | undefined
  /** Colunas só na página: dentro de célula, o que houver vira tabela sem bordas. */
  allowColumns: boolean
  /** Na página: até onde as linhas do documento chegam. */
  reach?: number
  depth: number
}

const MAX_DEPTH = 6

/* Preparação */

/** Imagem que ocupa quase a página toda. */
const coversPage = (image: Rect, page: { width: number; height: number }) => areaOf(image) >= page.width * page.height * 0.7

/** Moldura em volta do conteúdo inteiro: não é tabela. */
const isFrame = (grid: Grid, page: PageContent) => grid.cells.length === 1 && areaOf(grid) > page.width * page.height * 0.45

const isEmpty = (grid: Grid, spans: readonly Span[], images: readonly PlacedImage[]) =>
  !spans.some((span) => centerInside(spanRect(span), grid)) && !images.some((image) => centerInside(image, grid))

/** O grid (de dentro para fora) em que está o retângulo. */
function splitByGrids(items: Items): { outer: Items; inside: Map<Grid, Items> } {
  const grids = items.grids.toSorted((a, b) => areaOf(b) - areaOf(a))
  const top: Grid[] = []
  const inside = new Map<Grid, Items>()
  const outer: Items = { spans: [], grids: top, images: [], rules: [] }
  const holder = (rect: Rect) => top.find((grid) => centerInside(rect, grid, 1))
  const place = (rect: Rect): Items => {
    const grid = holder(rect)
    return (grid && inside.get(grid)) ?? outer
  }
  for (const grid of grids) {
    const parent = holder(grid)
    if (parent) inside.get(parent)?.grids.push(grid)
    else {
      top.push(grid)
      inside.set(grid, { spans: [], grids: [], images: [], rules: [] })
    }
  }
  for (const span of items.spans) place(spanRect(span)).spans.push(span)
  for (const image of items.images) place(image).images.push(image)
  for (const rule of items.rules) place(rule).rules.push(rule)
  return { outer, inside }
}

/* Fluxo */

const toFlow = (segment: Segment): Flow => ({ x0: segment.x0, x1: segment.x1, y0: segment.y0, y1: segment.y1, segment })

function layoutItems(items: Items, rect: Rect, context: Context): Block[] {
  if (context.depth > MAX_DEPTH) return []
  const { outer, inside } = splitByGrids(items)
  const flow: Flow[] = joinMarkers(buildSegments(outer.spans)).map(toFlow)
  for (const [grid, content] of inside) {
    const table = buildTable(grid, content, context.page.fills, (inner, area) => layoutItems(inner, area, insideCell(context)))
    flow.push({ x0: table.x0, x1: table.x1, y0: table.y0, y1: table.y1, table })
  }
  for (const image of outer.images) flow.push({ x0: image.x0, x1: image.x1, y0: image.y0, y1: image.y1, image })
  for (const rule of outer.rules) if (rule.horizontal) flow.push({ x0: rule.x0, x1: rule.x1, y0: rule.y0, y1: rule.y1, rule })
  return layoutFlow(flow, rect, context)
}

function layoutFlow(flow: Flow[], rect: Rect, context: Context): Block[] {
  const boxes = flow.filter((box) => !box.rule)
  const rules = flow.filter((box) => box.rule)
  const band = context.depth <= MAX_DEPTH ? (findBand(boxes) ?? (context.allowColumns ? findTightTable(boxes) : null)) : null
  if (!band) return stack(flow, rect, context)

  const own = rules.filter((box) => box.y0 >= band.y0 - EDGE_RULE && box.y0 <= band.y1 + EDGE_RULE)
  const apart = rules.filter((box) => !own.includes(box))
  const before = apart.filter((box) => box.y0 < band.y0)
  const after = apart.filter((box) => box.y0 >= band.y0)
  const above = layoutFlow([...band.above, ...before], { ...rect, y1: band.y0 }, deeper(context))
  const below = layoutFlow([...band.below, ...after], { ...rect, y0: band.y1 }, deeper(context))
  const middle = layoutBand(band, own, rect, context)
  // O texto que contorna uma figura continua embaixo dela.
  const last = middle.at(-1)
  const [next] = below
  if (middle[0]?.kind === 'image' && last?.kind === 'paragraph' && next?.kind === 'paragraph' && next.y0 - last.y1 < next.size && continues(last, next)) {
    joinBlocks(last, next)
    below.shift()
  }
  return [...above, ...middle, ...below]
}

const deeper = (context: Context): Context => ({ ...context, depth: context.depth + 1 })

const insideColumn = (context: Context): Context => {
  const inner = deeper(context)
  delete inner.reach
  return inner
}

const insideCell = (context: Context): Context => ({ ...insideColumn(context), allowColumns: false })

function layoutBand(band: Band<Flow>, rules: Flow[], rect: Rect, context: Context): Block[] {
  if (band.kind === 'table') {
    const open = buildOpenTable(band, rules.flatMap((box) => (box.rule ? [box.rule] : [])), context.page.fills, (inner, area) => layoutFlow(inner, area, insideCell(context)))
    if (open) {
      const spare = rules.filter((box) => box.rule && !open.used.has(box.rule)).map((box) => toBlock(box, rect, []))
      return [...spare.filter((block) => block.y0 < open.table.y0), open.table, ...spare.filter((block) => block.y0 >= open.table.y0)]
    }
  }
  const middle = (band.gapLeft + band.gapRight) / 2
  const leftRect = { x0: rect.x0, x1: columnEdge(band.left) ?? band.gapLeft, y0: band.y0, y1: band.y1 }
  const rightRect = { x0: band.gapRight, x1: columnEdge(band.right) ?? rect.x1, y0: band.y0, y1: band.y1 }
  const inner = insideColumn(context)
  const leftItems = [...band.left, ...rules.filter((box) => (box.x0 + box.x1) / 2 < middle)]
  const rightItems = [...band.right, ...rules.filter((box) => (box.x0 + box.x1) / 2 >= middle)]

  // Só figura de um lado: ela flutua e o texto a contorna.
  for (const [side, text, textRect] of [
    [band.left, rightItems, rightRect],
    [band.right, leftItems, leftRect],
  ] as const) {
    const [only] = side
    if (side.length === 1 && only?.image) {
      const wraps = text.some((box) => box.segment)
      const image: ImageBlock = { kind: 'image', ...rectOf(only), image: only.image, placement: wraps ? 'beside' : 'fixed', align: side === band.left ? 'left' : 'right' }
      const others = layoutFlow([...text], textRect, inner)
      return [image, ...(wraps ? others : others.map(inPlace))]
    }
  }

  // Um lado sem texto e quase nada no outro: são peças soltas (um slide, um cartaz), e não colunas de texto.
  const texts = [band.left, band.right].map((side) => side.filter((box) => box.segment).length)
  if (Math.min(...texts) === 0 && Math.max(...texts) < 4) return stack([...leftItems, ...rightItems], rect, context)

  const left = layoutFlow(leftItems, leftRect, inner)
  const right = layoutFlow(rightItems, rightRect, inner)
  if (!context.allowColumns) return [...left, ...right]
  // Três colunas ou mais: a divisão de um lado que ocupa a faixa toda entra como mais uma coluna.
  const flatten = (blocks: Block[], own: Rect): Array<Rect & { blocks: Block[] }> => {
    const [single] = blocks
    if (blocks.length === 1 && single?.kind === 'columns') return single.columns
    return [{ ...own, blocks }]
  }
  return [{ kind: 'columns', x0: rect.x0, x1: rect.x1, y0: band.y0, y1: band.y1, columns: [...flatten(left, leftRect), ...flatten(right, rightRect)] }]
}

/** Sem texto para contornar as figuras lado a lado: cada uma fica no lugar dela, sem descer para baixo da outra. */
const inPlace = (block: Block): Block => (block.kind === 'image' && block.placement !== 'behind' ? { ...block, placement: 'fixed' } : block)

/** Outra figura ou tabela na mesma altura, ao lado. */
const isAbreast = (a: Flow, b: Flow) =>
  a !== b && !a.rule && !b.rule && (a.x1 <= b.x0 + 2 || a.x0 >= b.x1 - 2) && overlap(a.y0, a.y1, b.y0, b.y1) > Math.min(a.y1 - a.y0, b.y1 - b.y0) * 0.4

/** Borda direita do texto justificado da coluna: uma figura ou linha que passa dela não a muda. */
function columnEdge(boxes: readonly Flow[]): number | undefined {
  const rights = boxes.flatMap((box) => (box.segment ? [box.x1] : []))
  if (rights.length < 6) return undefined
  const edge = weightedMode(rights.map((x) => [x, 1] as const), 1, 0)
  return rights.filter((x) => Math.abs(x - edge) < 1.5).length >= rights.length * 0.4 ? edge : undefined
}

/** Sem colunas: linhas, tabelas, figuras e filetes empilhados de cima para baixo. */
function stack(flow: Flow[], rect: Rect, context: Context): Block[] {
  const signatures = findSignatures(flow, (inner, area) => layoutFlow(inner, area, insideCell(context)))
  const taken = new Set(signatures.flatMap((signature) => signature.boxes))
  const segments = flow.flatMap((box) => (box.segment && !taken.has(box) ? [box.segment] : []))
  const lines = buildLines(segments)
  const flowContext = { left: rect.x0, right: rect.x1, reach: reachOf(lines, rect, context), ...(context.tags && { tags: context.tags }) }
  const others: Flow[] = [
    ...flow.filter((box) => !box.segment && !taken.has(box)),
    ...signatures.map(({ table }): Flow => ({ ...rectOf(table), table })),
  ].toSorted((a, b) => a.y0 - b.y0)

  const blocks: Block[] = []
  let pending: Line[] = []
  const flush = () => {
    if (pending.length > 0) blocks.push(...buildParagraphs(pending, flowContext))
    pending = []
  }
  let index = 0
  for (const other of others) {
    // O que tem a base acima do bloco vem antes dele.
    const limit = other.rule ? other.y0 : other.y0 + Math.min(8, (other.y1 - other.y0) / 2)
    while (index < lines.length && (lines[index]?.y ?? 0) <= limit) {
      const line = lines[index]
      if (line) pending.push(line)
      index += 1
    }
    flush()
    const block = toBlock(other, rect, lines)
    blocks.push(others.some((box) => isAbreast(box, other)) ? inPlace(block) : block)
  }
  pending.push(...lines.slice(index))
  flush()
  return blocks
}

/** Até onde as linhas chegam: na página, o que vale no documento; em coluna ou célula, o que se vê nelas. */
function reachOf(lines: readonly Line[], rect: Rect, context: Context): number {
  if (context.reach !== undefined && rect.x1 >= context.reach) return context.reach
  return lines.length < 4 ? rect.x1 : Math.min(rect.x1, Math.max(...lines.map((line) => line.x1)))
}

function toBlock(box: Flow, rect: Rect, lines: readonly Line[]): Block {
  if (box.table) return box.table
  if (box.rule) return { kind: 'rule', ...rectOf(box), border: { color: box.rule.color, thickness: box.rule.thickness } }
  const image = box.image
  if (!image) throw new Error('Bloco desconhecido')
  const center = (image.x0 + image.x1) / 2
  const middle = (rect.x0 + rect.x1) / 2
  const free = rect.x1 - rect.x0 - (image.x1 - image.x0)
  // Nem no meio nem encostada à direita: fica à esquerda, com o recuo exato.
  const slack = Math.max(6, free * 0.04)
  const align = Math.abs(center - middle) < slack ? 'center' : rect.x1 - image.x1 < slack ? 'right' : 'left'
  const beside = lines.some((line) => line.y > image.y0 + line.size * 0.5 && line.y < image.y1 && (line.x1 <= image.x0 + 2 || line.x0 >= image.x1 - 2))
  const covered = lines.reduce((sum, line) => sum + intersectionArea(line, image), 0)
  const placement = covered > areaOf(image) * 0.04 ? 'behind' : beside ? 'beside' : 'inline'
  return { kind: 'image', ...rectOf(image), image, placement, align }
}

/* Página */

/** Bordas do texto da página: onde as linhas começam e até onde chegam. */
function pageBounds(content: PageContent): { left: number; right: number } | null {
  const runs = content.runs.length > 0 ? content.runs : content.hiddenRuns
  if (runs.length === 0) return null
  return { left: Math.min(...runs.map((run) => run.x0)), right: Math.max(...runs.map((run) => run.x1)) }
}

/** Estrutura de uma página. */
export function layoutPage(page: PageContent, options: LayoutOptions = {}): PageLayout {
  const hiddenLetters = page.hiddenRuns.reduce((sum, run) => sum + run.text.length, 0)
  const letters = page.runs.reduce((sum, run) => sum + run.text.length, 0)
  // Página escaneada com reconhecimento de texto: vale o texto escondido, e a foto da página sai.
  const recognized = hiddenLetters > 20 && letters < hiddenLetters * 0.2
  const runs: Span[] = recognized ? [...page.runs, ...page.hiddenRuns] : page.runs
  const images = recognized ? page.images.filter((image) => !coversPage(image, page)) : page.images

  const { grids, rules: loose } = findGrids(page.rules)
  const kept = grids.filter((grid) => !isFrame(grid, page) && !isEmpty(grid, runs, images))
  const frames = grids.filter((grid) => !kept.includes(grid))
  const merged = mergeRules(loose)
  const underlined = applyUnderlines(withDrawnBullets(attachScripts(runs), page.dots), merged)
  const linked = applyLinks(underlined.spans, page.links)
  kept.push(...findBoxes(page, kept, linked))
  const spans = applyShades(linked, page.fills, page, kept)

  const bounds = pageBounds(page)
  const rect = { x0: options.left ?? bounds?.left ?? 0, x1: options.right ?? bounds?.right ?? page.width, y0: 0, y1: page.height }
  const reach = options.reach ?? options.right ?? bounds?.right
  const context: Context = { page, tags: options.tags, allowColumns: true, depth: 0, ...(reach !== undefined && { reach }) }
  const background = images.filter((image) => coversPage(image, page) && spans.length > 0)
  const blocks = layoutItems({ spans, grids: kept, images: images.filter((image) => !background.includes(image)), rules: underlined.rules }, rect, context)
  const behind = background.map((image): ImageBlock => ({ kind: 'image', ...rectOf(image), image, placement: 'behind', align: 'left' }))
  return {
    width: page.width,
    height: page.height,
    blocks: [...behind, ...blocks],
    shapes: looseShapes(page, blocks, spans, frames, background),
    textRules: merged.filter((rule) => !underlined.rules.includes(rule)),
    rotated: page.rotated,
    scanned: letters + hiddenLetters === 0 && images.some((image) => areaOf(image) > page.width * page.height * 0.4),
  }
}
