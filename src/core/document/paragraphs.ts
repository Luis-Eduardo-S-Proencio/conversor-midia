/** Das linhas aos parágrafos: onde um acaba e o outro começa, alinhamento, recuos e marcadores de lista. */
import { lineDirections, mirrorLine, readLine } from './bidi'
import { heaviest, median, weightedMode, type Rect } from './geometry'
import { firstWordWidth, lineSpans, lineText, makeLine, splitSpan, type Line, type Segment, type Span } from './lines'
import { isWeakBullet, parseMarker, type Marker } from './markers'

export type Align = 'left' | 'center' | 'right' | 'both'

/** Esquerda vira direita e vice-versa: o começo de um parágrafo da direita para a esquerda é o lado direito. */
export const swapSides = (align: Align): Align => (align === 'left' ? 'right' : align === 'right' ? 'left' : align)

/** O alinhamento como se vê na página (o do parágrafo da direita para a esquerda conta do começo dele). */
export const pageAlign = (block: { align: Align; rtl?: true }): Align => (block.rtl ? swapSides(block.align) : block.align)

export interface ParagraphBlock extends Rect {
  kind: 'paragraph'
  lines: Line[]
  align: Align
  /** Recuos em relação às bordas da região, em pontos. */
  left: number
  right: number
  /** Recuo só da primeira linha (negativo: a primeira linha sai para a esquerda). */
  firstLine: number
  size: number
  /** Distância entre linhas de base; `null` com uma linha só. */
  leading: number | null
  marker?: ParagraphMarker
  /** A última linha vai até a borda: o texto pode continuar na página seguinte. */
  full: boolean
  /** Elemento do PDF etiquetado a que o parágrafo pertence. */
  tag?: string
  /**
   * Da direita para a esquerda: as linhas estão na ordem de leitura e espelhadas (ver `bidi.ts`), e o
   * alinhamento e os recuos contam do começo delas, à direita na página. O retângulo continua o da página.
   */
  rtl?: true
}

export interface ParagraphMarker extends Marker {
  /** Pedaço de texto do marcador, com a aparência dele. */
  span: Span
}

/** Etiquetas do PDF: o elemento (parágrafo, título) de cada trecho marcado. */
export interface Tags {
  blockOf: (markId: string) => string | undefined
}

export interface FlowContext {
  /** Bordas do texto na região. */
  left: number
  right: number
  /** Até onde as linhas chegam de fato (texto não justificado para antes da borda). */
  reach: number
  tags?: Tags
}

/** Pedaço do começo da linha que é marcador, separado do resto. */
function splitMarker(line: Line): { marker: ParagraphMarker; rest: Line | null } | null {
  const [segment, ...others] = line.segments
  const [span, ...spans] = segment?.spans ?? []
  if (!segment || !span || span.note) return null
  const space = span.text.indexOf(' ')
  const word = space < 0 ? span.text : span.text.slice(0, space)
  const marker = parseMarker(word)
  if (!marker) return null
  const [markerSpan, restSpan] = space < 0 ? [span, null] : splitSpan(span, space)
  if (!markerSpan) return null
  const next = restSpan ?? spans[0] ?? others[0]?.spans[0]
  // "1.Texto" ou "-5": sem vão depois, não é marcador.
  if (next && next.x0 - markerSpan.x1 < span.style.size * 0.12) return null
  const restSpans = restSpan ? [restSpan, ...spans] : spans
  // Um número sozinho na linha é um valor (célula de tabela), não um item.
  if (!next && marker.kind !== 'bullet') return null
  const segments: Segment[] = [...(restSpans.length > 0 ? [segmentOf(segment, restSpans)] : []), ...others]
  return { marker: { ...marker, span: markerSpan }, rest: segments.length > 0 ? makeLine(segments) : null }
}

const segmentOf = (base: Segment, spans: Span[]): Segment => ({
  ...base,
  spans,
  x0: Math.min(...spans.map((span) => span.x0)),
  x1: Math.max(...spans.map((span) => span.x1)),
})

const isBold = (line: Line) => {
  const spans = lineSpans(line)
  const letters = spans.reduce((sum, span) => sum + span.text.length, 0)
  const bold = spans.reduce((sum, span) => sum + (span.style.bold ? span.text.length : 0), 0)
  return bold > letters * 0.9
}

const isNeverBold = (line: Line) => lineSpans(line).every((span) => !span.style.bold)

export interface FlowLine {
  line: Line
  marker: ParagraphMarker | null
  /** A linha sem o marcador (a própria, quando não há). */
  body: Line
  /** A distância até a linha de cima é de entrelinha, não de separação entre parágrafos. */
  steady: boolean
  tag?: string
  /** Bloco justificado mais estreito que a região (resumo, citação): até onde vão as linhas dele. */
  inset?: number
}

function describeLine(line: Line, tags: Tags | undefined): FlowLine {
  const split = splitMarker(line)
  const markId = lineSpans(line).find((span) => span.markId !== undefined)?.markId
  const tag = markId === undefined ? undefined : tags?.blockOf(markId)
  return { line, marker: split?.marker ?? null, body: split?.rest ?? line, steady: false, ...(tag !== undefined && { tag }) }
}

/** Distâncias iguais, com a folga do arredondamento. */
const alike = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.05

/**
 * A distância entre as linhas é de entrelinha quando é a comum da região ou quando se repete na linha de cima
 * ou na de baixo: numa página com espaço simples e 1,5 no mesmo tamanho de letra, as duas valem.
 */
function markSteady(items: FlowLine[], leadings: ReadonlyMap<number, number>): FlowLine[] {
  const gaps = items.map((item, index) => {
    const previous = items[index - 1]
    return previous && previous.line.size === item.line.size ? item.line.y - previous.line.y : Number.NaN
  })
  items.forEach((item, index) => {
    const gap = gaps[index] ?? Number.NaN
    const { size } = item.line
    const usual = leadings.get(size)
    if (gap <= (usual ? usual * 1.22 + 0.5 : size * 1.75)) item.steady = true
    else if (gap <= size * 2.4) item.steady = alike(gap, gaps[index - 1] ?? Number.NaN) || alike(gap, gaps[index + 1] ?? Number.NaN)
  })
  return items
}

/**
 * Linhas com marcador e etiqueta. Há PDFs que etiquetam cada linha como um parágrafo: quando as etiquetas
 * separam a maioria das linhas que evidentemente continuam, elas são ignoradas.
 */
function describeLines(lines: readonly Line[], context: FlowContext, leadings: Map<number, number>): FlowLine[] {
  const described = markInsets(markSteady(lines.map((line) => describeLine(line, context.tags)), leadings), context)
  let same = 0
  let apart = 0
  described.forEach((item, index) => {
    const previous = described[index - 1]
    if (!previous || item.marker || previous.tag === undefined || item.tag === undefined || previous.line.size !== item.line.size) return
    if (!item.steady || !wraps(previous, item, context, false)) return
    if (previous.tag === item.tag) same += 1
    else apart += 1
  })
  if (apart < 3 || apart <= same) return described
  for (const item of described) delete item.tag
  return described
}

/** Linha de texto corrido: comprida e de várias palavras. Três rótulos do mesmo tamanho não são um bloco justificado. */
const isProse = (line: Line) => line.x1 - line.x0 >= line.size * 12 && lineText(line).trim().split(/\s+/).length >= 4

/** Linhas seguidas que começam e terminam nos mesmos lugares, antes da borda da região: bloco justificado recuado. */
function markInsets(items: FlowLine[], context: FlowContext): FlowLine[] {
  let start = 0
  for (let index = 1; index <= items.length; index += 1) {
    const item = items[index]
    const previous = items[index - 1]
    // A primeira linha pode ter recuo: compara com a segunda.
    const sameStart = item !== undefined && Math.abs(item.line.x0 - (items[start + 1]?.line.x0 ?? item.line.x0)) < 1.5
    if (item && previous && item.steady && sameStart && item.line.size === previous.line.size) continue
    const run = items.slice(start, index)
    const reach = Math.max(...run.map(({ line }) => line.x1))
    // A pontuação pode passar um pouco da borda (margem óptica): conta a borda mais comum.
    const edge = weightedMode(run.map(({ line }) => [line.x1, 1] as const), 1, reach)
    const full = run.filter(({ line }) => Math.abs(line.x1 - edge) < line.size * 0.2 && isProse(line)).length
    if (run.length >= 3 && full >= run.length * 0.5 && context.reach - reach > 6) for (const member of run) member.inset = reach
    start = index
  }
  return items
}

/** Entrelinha mais comum da região, por tamanho de letra. */
function commonLeading(lines: readonly Line[]): Map<number, number> {
  const bySize = new Map<number, Array<readonly [number, number]>>()
  for (let index = 1; index < lines.length; index += 1) {
    const previous = lines[index - 1]
    const line = lines[index]
    if (!previous || !line || previous.size !== line.size) continue
    const gap = line.y - previous.y
    if (gap < line.size * 0.8 || gap > line.size * 2.6) continue
    const list = bySize.get(line.size) ?? []
    list.push([Math.round(gap * 2) / 2, 1])
    bySize.set(line.size, list)
  }
  const result = new Map<number, number>()
  for (const [size, gaps] of bySize) {
    // Entre as frequentes, a menor: os vãos maiores são entre parágrafos.
    const counts = new Map<number, number>()
    for (const [gap] of gaps) counts.set(gap, (counts.get(gap) ?? 0) + 1)
    const frequent = [...counts].filter(([, count]) => count >= Math.max(1, gaps.length * 0.2)).map(([gap]) => gap)
    result.set(size, Math.min(...(frequent.length > 0 ? frequent : [heaviest(gaps, size * 1.2)])))
  }
  return result
}

const isCentered = (line: Line, left: number, right: number) => {
  const before = line.x0 - left
  const after = right - line.x1
  // Em célula estreita, um recuo pequeno já conta.
  return Math.abs(before - after) <= Math.max(2.5, (right - left) * 0.012) && before > Math.min(line.size * 0.9, (right - left) * 0.05)
}

const isRightAligned = (line: Line, left: number, right: number) => Math.abs(right - line.x1) < line.size * 0.35 && line.x0 - left > Math.max(line.size, (right - left) * 0.25)

/**
 * A linha `a` quebrou porque a próxima palavra não cabia? É o que separa uma linha que continua de um fim de
 * parágrafo: se a primeira palavra de `b` coubesse no que sobrou, quem escreveu mudou de linha de propósito.
 */
function wraps(a: FlowLine, b: FlowLine, context: FlowContext, centered: boolean): boolean {
  // Palavra cortada com hífen no fim da linha: continua na de baixo, com ou sem espaço sobrando.
  if (/\p{L}[-\u00ad]$/u.test(lineText(a.line)) && /^\p{Ll}/u.test(lineText(b.line))) return true
  const { left, right } = context
  const reach = a.inset !== undefined && a.inset === b.inset ? a.inset : context.reach
  const size = Math.max(a.line.size, b.line.size)
  const room = centered ? right - left - (a.line.x1 - a.line.x0) : reach - a.line.x1
  return firstWordWidth(b.line) + size * 0.25 > room - size * 0.35
}

interface Building {
  lines: FlowLine[]
  leading: number | null
  /** Começo das linhas depois da primeira. */
  bodyLeft: number | null
}

function startsNew(current: Building, next: FlowLine, context: FlowContext): boolean {
  const last = current.lines.at(-1)
  const first = current.lines[0]
  if (!last || !first) return true
  const { line } = next
  const size = Math.max(last.line.size, line.size)
  const gap = line.y - last.line.y
  if (gap <= 0) return true
  if (hasLeader(last.line)) return true

  if (current.leading === null ? !next.steady : gap > current.leading * 1.22 + 0.5) return true
  if (gap > size * 3) return true
  if (Math.abs(last.line.size - line.size) > size * 0.12) return true

  const sameInset = last.inset !== undefined && last.inset === next.inset
  const centeredBoth = !sameInset && isCentered(last.line, context.left, context.right) && isCentered(line, context.left, context.right)
  const wrapped = wraps(last, next, context, centeredBoth)
  if (next.marker && !(wrapped && isContinuationMarker(current, next))) return true

  if (first.tag !== undefined && next.tag !== undefined) {
    if (first.tag !== next.tag) return true
    // Mesmo elemento: continua, a não ser que o vão ou o recuo digam o contrário (etiqueta de página inteira).
    if (wrapped) return false
  }
  if (!wrapped) return true
  if (looksLikeList(last, next, context)) return true
  if (isBold(last.line) && current.lines.every((item) => isBold(item.line)) && isNeverBold(line)) return true

  // Linhas com tabulação são avulsas; só continuam quando a de baixo segue a coluna do último trecho.
  const lastSegment = last.body.segments.at(-1)
  if (last.body.segments.length > 1) return Math.abs(line.x0 - (lastSegment?.x0 ?? 0)) > 2 || line.segments.length > 1
  if (line.segments.length > 1) return true
  if (centeredBoth) return false

  const tolerance = size * 0.7
  if (current.bodyLeft !== null) return Math.abs(line.x0 - current.bodyLeft) > tolerance
  if (first.marker) return line.x0 - first.body.x0 > tolerance
  // Segunda linha mais à direita que a primeira: é a primeira linha (recuada) de outro parágrafo.
  return line.x0 - first.line.x0 > tolerance && !(isRightAligned(last.line, context.left, context.right) && isRightAligned(line, context.left, context.right))
}

/** Palavra de ligação no fim da linha: a frase continua. */
const CONNECTIVE = /(?:^|\s)(?:de|da|do|das|dos|e|a|o|as|os|em|no|na|nos|nas|para|por|pelo|pela|com|sem|que|ou|um|uma|ao|à|às|aos|the|of|and|to|in|for|with)$/i

/**
 * Coluna estreita de texto não justificado: a linha mais comprida parece "cheia" mesmo numa lista de itens
 * curtos (endereço, idiomas). Maiúscula depois de linha sem pontuação separa.
 */
function looksLikeList(previous: FlowLine, next: FlowLine, context: FlowContext): boolean {
  if (context.right - context.left > previous.line.size * 22) return false
  if (Math.abs(context.reach - previous.line.x1) < 0.5 && Math.abs(context.reach - next.line.x1) < 0.5) return false
  const text = lineText(previous.line).trimEnd()
  return /^[\p{Lu}\d(]/u.test(lineText(next.line)) && !/[.!?:;,–—-]$/.test(text) && !CONNECTIVE.test(text)
}

/** "a", "o" e traços no começo de uma linha que continua não são marcadores. */
function isContinuationMarker(current: Building, next: FlowLine): boolean {
  const first = current.lines[0]
  if (!next.marker || !first) return false
  // Alinhado aos marcadores (ou ao começo) da lista: é item novo.
  if (first.marker && Math.abs(next.line.x0 - first.line.x0) < next.line.size * 0.5) return false
  if (next.marker.kind === 'bullet') return isWeakBullet(next.marker.text)
  return current.bodyLeft !== null ? Math.abs(next.line.x0 - current.bodyLeft) < next.line.size * 0.5 : Math.abs(next.line.x0 - first.line.x0) < next.line.size * 0.5
}

function finish(building: Building, context: FlowContext, justified: boolean): ParagraphBlock {
  const { lines } = building
  const { left, right } = context
  const inset = lines.every((item) => item.inset !== undefined) ? firstInset(lines) : undefined
  const reach = inset ?? context.reach
  const all = lines.map((item) => item.line)
  const [first, ...rest] = all
  const firstItem = lines[0]
  if (!first || !firstItem) throw new Error('Parágrafo sem linhas')
  const x0 = Math.min(...all.map((line) => line.x0))
  const x1 = Math.max(...all.map((line) => line.x1))
  const last = all.at(-1) ?? first
  const size = heaviest(all.flatMap((line) => lineSpans(line).map((span) => [span.style.size, span.text.length] as const)), first.size)
  const tolerance = size * 0.4

  let align: Align = 'left'
  const simple = all.every((line) => line.segments.length === 1) && !firstItem.marker
  if (inset !== undefined && all.length > 1) align = 'both'
  else if (simple && all.every((line) => isCentered(line, left, right))) align = 'center'
  else if (simple && all.every((line) => isRightAligned(line, left, right))) align = 'right'
  else if (simple && all.length > 1 && isCenteredTogether(all)) align = 'center'
  else if (all.length > 1) {
    const wrapped = all.slice(0, -1)
    if (justified && wrapped.every((line) => Math.abs(line.x1 - reach) <= tolerance)) align = 'both'
    // Só este parágrafo é justificado, numa página que não é: todas as linhas dele param no mesmo ponto da borda.
    else if (wrapped.length > 1 && wrapped.every((line) => Math.abs(line.x1 - reach) <= size * 0.08 && isProse(line))) align = 'both'
  } else if (justified && Math.abs(first.x0 - left) < size * 4 && !firstItem.marker && simple) align = 'both'

  const bodyLines = rest.length > 0 ? rest : []
  const bodyLeft = bodyLines.length > 0 ? median(bodyLines.map((line) => line.x0)) : firstItem.marker ? firstItem.body.x0 : first.x0
  const indent = align === 'center' || align === 'right' ? 0 : Math.abs(bodyLeft - left) < size * 0.25 ? 0 : bodyLeft - left
  let firstLine = align === 'center' || align === 'right' ? 0 : first.x0 - bodyLeft
  if (Math.abs(firstLine) < size * 0.25) firstLine = 0

  const gaps = all.slice(1).map((line, index) => line.y - (all[index]?.y ?? line.y))
  // Recuo à direita: só quando o bloco inteiro para bem antes da borda (citação recuada dos dois lados).
  const remaining = right - (inset ?? x1)
  const rightIndent = inset !== undefined || (all.length > 2 && indent > size && remaining > size * 1.5 && align !== 'center' && align !== 'right') ? Math.max(0, remaining) : 0

  return {
    kind: 'paragraph',
    lines: all,
    align,
    left: indent,
    // Texto que passa bastante da borda precisa de mais espaço, senão quebraria no Word.
    right: rightIndent > 0 || x1 <= right + size * 0.6 ? rightIndent : right - x1 - 1,
    firstLine,
    size,
    leading: gaps.length > 0 ? median(gaps) : null,
    x0,
    x1,
    y0: first.y0,
    y1: last.y1,
    full: reach - last.x1 < size * 6,
    ...(firstItem.marker && { marker: firstItem.marker }),
    ...(firstItem.tag !== undefined && { tag: firstItem.tag }),
  }
}

const firstInset = (lines: readonly FlowLine[]) => lines[0]?.inset

/** Linhas de larguras diferentes com o mesmo centro (fora do centro da região: numa coluna, numa caixa). */
function isCenteredTogether(lines: readonly Line[]): boolean {
  const centers = lines.map((line) => (line.x0 + line.x1) / 2)
  const size = lines[0]?.size ?? 10
  const spread = Math.max(...centers) - Math.min(...centers)
  const lefts = lines.map((line) => line.x0)
  return spread < size * 0.3 && Math.max(...lefts) - Math.min(...lefts) > size
}

/** A maior parte das linhas termina na borda direita: o texto é justificado. */
function isJustified(lines: readonly Line[], right: number): boolean {
  if (lines.length < 3) return false
  const reach = lines.filter((line) => Math.abs(right - line.x1) < Math.max(1.2, line.size * 0.2)).length
  return reach >= 2 && reach >= lines.length * 0.35
}

/** Pontilhado que leva ao número da página, num sumário. */
export const LEADER = /\s*(?:[.·…_]\s?){5,}\s*/

const hasLeader = (line: Line) => LEADER.test(lineText(line))

/**
 * Agrupa linhas seguidas (sem tabelas nem figuras no meio) em parágrafos. As linhas da direita para a
 * esquerda vão juntas, espelhadas em volta do meio da região, e voltam marcadas (`rtl`).
 */
export function buildParagraphs(lines: readonly Line[], context: FlowContext): ParagraphBlock[] {
  const directions = lineDirections(lines)
  if (!directions.includes(true)) return buildFlow(lines.map(readLine), context)
  const blocks: ParagraphBlock[] = []
  let start = 0
  for (let index = 1; index <= lines.length; index += 1) {
    if (index < lines.length && directions[index] === directions[start]) continue
    const group = lines.slice(start, index)
    blocks.push(...(directions[start] ? buildMirrored(group, context) : buildFlow(group.map(readLine), context)))
    start = index
  }
  return blocks
}

function buildMirrored(lines: readonly Line[], context: FlowContext): ParagraphBlock[] {
  const axis = context.left + context.right
  const mirrored = lines.map((line) => mirrorLine(line, axis))
  // Até onde as linhas chegam, do lado em que terminam (o esquerdo, na página), como em `reachOf`.
  const reach = lines.length < 4 ? context.right : Math.min(context.right, Math.max(...mirrored.map((line) => line.x1)))
  return buildFlow(mirrored, { ...context, reach }).map((block) => ({ ...block, rtl: true, x0: axis - block.x1, x1: axis - block.x0 }))
}

function buildFlow(lines: readonly Line[], context: FlowContext): ParagraphBlock[] {
  const leadings = commonLeading(lines)
  const justified = isJustified(lines, context.reach)
  const blocks: ParagraphBlock[] = []
  let current: Building | null = null
  for (const next of describeLines(lines, context, leadings)) {
    const { line } = next
    if (current && !startsNew(current, next, context)) {
      const last: FlowLine | undefined = current.lines.at(-1)
      const gap = last ? line.y - last.line.y : 0
      current.leading ??= gap
      current.bodyLeft ??= line.x0
      current.lines.push(next)
      continue
    }
    if (current) blocks.push(finish(current, context, justified))
    current = { lines: [next], leading: null, bodyLeft: null }
  }
  if (current) blocks.push(finish(current, context, justified))
  return blocks
}

const ENDS_SENTENCE = /[.!?:;…]["”’)\]]?$/

/** O parágrafo `next` (no alto da página ou coluna) continua `previous` (no pé da anterior)? */
export function continues(previous: ParagraphBlock, next: ParagraphBlock): boolean {
  if (previous.rtl !== next.rtl) return false
  if (next.marker || next.firstLine > next.size * 0.5) return false
  if (previous.size !== next.size || !previous.full) return false
  if (previous.align !== next.align && previous.lines.length > 1 && next.lines.length > 1) return false
  if (previous.align === 'center' || previous.align === 'right') return false
  if (previous.tag !== undefined && previous.tag === next.tag) return true
  if (Math.abs(previous.left - next.left) > next.size * 0.7) return false
  const text = paragraphText(previous).trimEnd()
  const start = paragraphText(next)
  if (/^\p{Ll}/u.test(start)) return !/[!?:]$/.test(text)
  return !ENDS_SENTENCE.test(text)
}

export function joinBlocks(previous: ParagraphBlock, next: ParagraphBlock): void {
  previous.lines.push(...next.lines)
  previous.leading ??= next.leading
  previous.full = next.full
  previous.y1 = Math.max(previous.y1, next.y1)
  if (previous.align === 'left' && next.align === 'both') previous.align = 'both'
}

/** Texto do parágrafo numa linha só (para comparar e conferir). */
export const paragraphText = (block: ParagraphBlock): string => block.lines.map(lineText).join(' ')
