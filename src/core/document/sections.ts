/** Seções do documento: páginas, colunas, quebras e parágrafos que passam de uma página (ou coluna) para outra. */
import type { Block, ColumnsBlock } from './blocks'
import { emptyParagraph, type BlockContext, type DocBuilder, type FlowState } from './doc-builder'
import { unionOf } from './geometry'
import { placeShapes } from './loose-shapes'
import type { PageLayout } from './layout'
import { sizeKey, type Bounds } from './margins'
import type { DocBlock, Margins, Paragraph, Section, Table, TextProps } from './model'
import { continues, joinBlocks, type ParagraphBlock } from './paragraphs'
import type { PageTags } from './structure'

interface Chunk {
  layout: PageLayout
  page: number
  blocks: Block[]
  columns: ColumnsBlock | null
  first: boolean
  last: boolean
}

/** Separa a página em trechos de largura inteira e trechos em colunas. */
function chunksOf(layout: PageLayout, page: number): Chunk[] {
  const chunks: Chunk[] = []
  let flow: Block[] = []
  const push = (columns: ColumnsBlock | null, blocks: Block[]) => chunks.push({ layout, page, blocks, columns, first: false, last: false })
  for (const block of layout.blocks) {
    if (block.kind !== 'columns') {
      flow.push(block)
      continue
    }
    if (flow.length > 0) push(null, flow)
    flow = []
    push(block, [])
  }
  if (flow.length > 0 || chunks.length === 0) push(null, flow)
  const first = chunks[0]
  const last = chunks.at(-1)
  if (first) first.first = true
  if (last) last.last = true
  return chunks
}

/**
 * Texto em pé (na margem, na lombada) vai para um quadro no mesmo lugar da folha; de cabeça para baixo, vira
 * parágrafo comum. Na diagonal é marca d'água: não entra no texto.
 */
function rotatedParagraphs(layout: PageLayout): Paragraph[] {
  return layout.rotated.flatMap((item): Paragraph[] => {
    if (item.quarterTurns === null || item.text.length < 2) return []
    const paragraph = { ...emptyParagraph('left', 0), children: [{ kind: 'text', text: item.text, props: propsFromStyle(item.style) }] } satisfies Paragraph
    if (item.quarterTurns !== 1 && item.quarterTurns !== 3) return [paragraph]
    const height = item.y1 - item.y0 + item.style.size * 2
    const y = item.quarterTurns === 1 ? item.y0 : item.y0 - item.style.size * 2
    return [{ ...paragraph, frame: { x: item.x0, y: Math.max(0, y), width: item.x1 - item.x0, height, direction: item.quarterTurns === 1 ? 'down' : 'up' } }]
  })
}

const propsFromStyle = (style: { font: string; size: number; bold: boolean; italic: boolean; color: string }): TextProps => ({ ...style })

const contentBottom = (blocks: readonly Block[]) => unionOf(blocks)?.y1 ?? 0

/** Altura do filete das notas (um parágrafo do Word) e a folga antes dele. */
const NOTE_RULE = 16

const lastParagraph = (blocks: readonly Block[]): ParagraphBlock | null => {
  const last = blocks.at(-1)
  return last?.kind === 'paragraph' ? last : null
}

/**
 * Emenda parágrafos cortados pela virada de coluna ou de página. Devolve, para cada lista de blocos que perdeu
 * o primeiro, onde ele terminava: é de lá que se mede o espaço até o seguinte.
 */
function joinAcross(chunks: readonly Chunk[]): Map<readonly Block[], number> {
  const joined = new Map<readonly Block[], number>()
  const join = (before: Block[] | undefined, after: Block[] | undefined) => {
    const previous = before && lastParagraph(before)
    const next = after?.[0]
    if (!previous || !after || next?.kind !== 'paragraph' || !continues(previous, next)) return
    const { y1 } = next
    joinBlocks(previous, next)
    after.shift()
    joined.set(after, y1)
  }
  const containers = ({ columns, blocks }: Chunk): Block[][] => (columns ? columns.columns.map((column) => column.blocks) : [blocks])
  chunks.forEach((chunk, index) => {
    const own = containers(chunk)
    // Entre páginas: o fim da anterior continua no começo desta. Na mesma página, só de coluna para coluna.
    const previous = chunks[index - 1]
    if (previous && chunk.first) join(containers(previous).at(-1), own[0])
    own.forEach((blocks, at) => join(own[at - 1], blocks))
  })
  return joined
}

/** Documento em seções, na ordem das páginas. */
export function buildSections(
  layouts: readonly PageLayout[],
  builder: DocBuilder,
  marginsOf: (layout: PageLayout) => Margins,
  boundsOf: (page: { width: number; height: number }) => Bounds,
  pageTags: ReadonlyArray<PageTags | undefined>,
): Section[] {
  const sections: Section[] = []
  const chunks = layouts.flatMap(chunksOf)
  // Até onde o texto pode ir na página: a margem, ou o ponto mais baixo a que ele chega.
  const bottoms = new Map<string, number>()
  for (const layout of layouts) {
    const known = bottoms.get(sizeKey(layout)) ?? layout.height - marginsOf(layout).bottom
    bottoms.set(sizeKey(layout), Math.max(known, contentBottom(layout.blocks), layout.notes?.y1 ?? 0))
  }
  const joined = joinAcross(chunks)
  layouts.forEach((layout, page) => {
    const own = chunks.filter((chunk) => chunk.page === page)
    for (const shape of layout.shapes) {
      const chunk = own.find(({ blocks, columns }) => (columns?.y1 ?? contentBottom(blocks)) > shape.y0) ?? own.at(-1)
      placeShapes(chunk?.columns?.columns[0]?.blocks ?? chunk?.blocks ?? [], [shape])
    }
  })

  let state: FlowState = { bottom: 0 }
  chunks.forEach((chunk, index) => {
    const { layout, columns } = chunk
    const margins = marginsOf(layout)
    const bounds = boundsOf(layout)
    const rect = { x0: bounds.left, x1: bounds.right, y0: 0, y1: layout.height }
    const context: BlockContext = { tags: pageTags[chunk.page], furniture: false }
    const current = sections.at(-1)
    const previous = chunks[index - 1]
    const newPage = chunk.first && index > 0
    const sameSize = current !== undefined && Math.abs(current.width - layout.width) < 1 && Math.abs(current.height - layout.height) < 1
    if (chunk.first) state = { bottom: joined.get(chunk.blocks) ?? margins.top }

    const widths = columns ? sectionColumns(columns) : []
    const sameColumns = current !== undefined && current.columns.length === widths.length && current.columns.every((column, at) => Math.abs(column.width - (widths[at]?.width ?? 0)) < 12)
    const breaks = newPage && previous !== undefined && needsPageBreak(previous, chunk, bottoms.get(sizeKey(previous.layout)) ?? 0)

    let section = current
    if (!section || !sameSize || !sameColumns) {
      section = {
        width: layout.width,
        height: layout.height,
        margins,
        start: !section || !sameSize || (newPage && (breaks || columns !== null)) ? 'page' : 'continuous',
        columns: widths,
        blocks: [],
      }
      sections.push(section)
    } else if (breaks) addBreak(section.blocks, 'page')

    // O quadro fica preso à página do parágrafo em que está: entra no começo dela.
    if (chunk.first) section.blocks.push(...rotatedParagraphs(layout))

    if (!columns) {
      const added = builder.blocks(chunk.blocks, rect, state, context, false)
      append(section.blocks, breaks && section === current ? withTopSpace(added) : added)
    } else {
      const limit = bottoms.get(sizeKey(layout)) ?? 0
      columns.columns.forEach((column, at) => {
        const before = columns.columns[at - 1]
        // Coluna cheia até o pé da página: o texto passa sozinho para a seguinte.
        const natural = before !== undefined && chunk.last && contentBottom(before.blocks) > limit - 40
        if (before !== undefined && !natural) addBreak(section.blocks, 'column')
        section.blocks.push(...builder.blocks(column.blocks, column, { bottom: joined.get(column.blocks) ?? (at === 0 ? Math.min(state.bottom, columns.y0) : columns.y0) }, context, false))
      })
      state.bottom = columns.y1
    }
  })
  for (const section of sections) if (section.blocks.length === 0) section.blocks.push(emptyParagraph('left', 0))
  return sections
}

function sectionColumns(block: ColumnsBlock): Section['columns'] {
  return block.columns.map((column, index) => {
    const next = block.columns[index + 1]
    const gap = next ? next.x0 - column.x1 : 0
    // Vão largo (coluna de linhas curtas): parte dele fica com a coluna, para o texto não quebrar no Word.
    const extra = gap > 30 ? gap - 24 : 0
    return { width: column.x1 - column.x0 + extra, gap: gap - extra }
  })
}

const sameWidths = (a: Table, b: Table) => a.widths.length === b.widths.length && a.widths.every((width, index) => Math.abs(width - (b.widths[index] ?? 0)) < 3)

/**
 * Junta os blocos da página aos anteriores. Tabela que continua na página seguinte fica encostada, e o Word a
 * trata como uma só; se as colunas são outras, um parágrafo mínimo as separa.
 */
function append(blocks: DocBlock[], added: readonly DocBlock[]): void {
  const last = blocks.at(-1)
  const [first] = added
  if (last?.kind === 'table' && first?.kind === 'table' && !sameWidths(last, first)) blocks.push(emptyParagraph('left', 1))
  blocks.push(...added)
}

/** Espaço no alto da página a partir do qual ele faz falta. */
const TOP_SPACE = 18

/** Depois de uma quebra de página (a de seção, não), o Word ignora o espaço antes do parágrafo: uma linha vazia o ocupa. */
function withTopSpace(blocks: DocBlock[]): DocBlock[] {
  const [first, ...rest] = blocks
  if (first?.kind !== 'paragraph' || first.before < TOP_SPACE) return blocks
  // A linha que já era só espaço (antes de uma tabela) ganha a altura, sem outra embaixo dela.
  if (first.children.length === 0 && !first.rule) return [{ ...first, height: first.before + 1, before: 0 }, ...rest]
  return [{ ...emptyParagraph('left', 0), height: first.before }, { ...first, before: 0 }, ...rest]
}

/** Começo forçado de página: quando sobrou espaço na anterior, a quebra foi de propósito. */
function needsPageBreak(previous: Chunk, next: Chunk, limit: number): boolean {
  // Figura que flutua não ocupa lugar no texto do Word: sem a quebra, a página seguinte subiria para baixo dela.
  const bottom = contentBottom(previous.layout.blocks.filter((block) => block.kind !== 'image' || (block.placement !== 'beside' && block.placement !== 'fixed')))
  const top = next.layout.blocks[0]
  if (top?.kind === 'image' && top.placement === 'behind') return true
  if (previous.layout.blocks.length === 0 || next.layout.blocks.length === 0) return true
  // O texto da página acaba onde começam as notas dela.
  const { notes } = previous.layout
  const room = (notes ? notes.y0 - NOTE_RULE : limit) - bottom
  const height = top ? Math.min(top.y1 - top.y0, 60) : 0
  return room > Math.max(40, height + 24)
}

/** Quebra no começo do próximo bloco: fica num parágrafo próprio, no fim do anterior. */
function addBreak(blocks: DocBlock[], type: 'page' | 'column'): void {
  const last = blocks.at(-1)
  if (last?.kind === 'paragraph' && last.children.length > 0 && !last.rule) {
    last.children.push({ kind: 'break', type })
    return
  }
  blocks.push({ ...emptyParagraph('left', 0), children: [{ kind: 'break', type }] })
}
