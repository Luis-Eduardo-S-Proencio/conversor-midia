/** Do conteúdo das páginas ao documento: margens, títulos, listas, seções, cabeçalho e rodapé. */
import { DocBuilder } from './doc-builder'
import { extractFurniture, furnitureExtent } from './furniture'
import { unionOf } from './geometry'
import { placeShapes } from './loose-shapes'
import { layoutPage, type PageLayout } from './layout'
import { marginsFor, sizeKey, textBounds, type Bounds } from './margins'
import type { Doc, DocBlock, Margins, NoteList } from './model'
import { extractNotes, noteNumbering } from './notes'
import { settleLists } from './numbering'
import type { NoteKind, PageContent } from './page-content'
import { buildSections } from './sections'
import type { PageTags } from './structure'

export interface AssembleResult {
  doc: Doc
  /** Páginas que são só imagem, sem texto para editar. */
  scannedPages: number
  /** Páginas com desenhos (curvas) que não entram no documento. */
  drawingPages: number
  /** Letras de texto encontradas. */
  letters: number
}

/** Documento inteiro, a partir do conteúdo de cada página (já com as figuras prontas em `media`). */
export function assemble(pages: readonly PageContent[], pageTags: ReadonlyArray<PageTags | undefined> = []): AssembleResult {
  // Antes do cabeçalho e do rodapé: o filete das notas, igual em toda página, passaria por enfeite do rodapé.
  const noted = extractNotes(pages)
  const furniture = extractFurniture(noted.pages)
  const groups = new Map<string, PageContent[]>()
  for (const page of furniture.pages) {
    const key = sizeKey(page)
    groups.set(key, [...(groups.get(key) ?? []), page])
  }
  const bounds = new Map([...groups].map(([key, group]) => [key, textBounds(group, group[0]?.width ?? 0)]))
  const boundsOf = (page: { width: number; height: number }): Bounds => bounds.get(sizeKey(page)) ?? { left: 72, right: page.width - 72, reach: page.width - 72 }

  const layouts = furniture.pages.map((page, index) => {
    const tags = pageTags[index]
    const notes = noted.areas[index]
    return { ...layoutPage(page, { ...boundsOf(page), ...(tags && { tags }) }), ...(notes && { notes }) }
  })
  const builder = new DocBuilder(layouts)
  const margins = new Map([...groups.keys()].map((key) => [key, marginsFor(key, layouts, boundsOf, furniture)]))
  const marginsOf = (layout: PageLayout): Margins => margins.get(sizeKey(layout)) ?? { top: 72, right: 72, bottom: 72, left: 72, header: 36, footer: 36 }

  const sections = buildSections(layouts, builder, marginsOf, boundsOf, pageTags)
  const zone = (content: PageContent | null): DocBlock[] => {
    if (!content) return []
    const layout = layoutPage(content, boundsOf(content))
    placeShapes(layout.blocks, layout.shapes)
    const extent = furnitureExtent(content)
    return builder.blocks(layout.blocks, { x0: boundsOf(content).left, x1: boundsOf(content).right, y0: 0, y1: content.height }, { bottom: extent?.y0 ?? 0 }, { tags: undefined, furniture: true }, false)
  }
  const notesOf = (kind: NoteKind): NoteList => {
    const own = noted.notes.filter((note) => note.kind === kind)
    return {
      numbering: noteNumbering(own.map((note) => note.mark)),
      notes: own.map(({ id, content }) => {
        const bounds = boundsOf(content)
        const { blocks } = layoutPage(content, bounds)
        const built = builder.blocks(blocks, { x0: bounds.left, x1: bounds.right, y0: 0, y1: content.height }, { bottom: content.height }, { tags: undefined, furniture: true, singleLine: 1 }, false)
        return { id, content: built }
      }),
    }
  }
  const header = zone(furniture.header)
  const footer = zone(furniture.footer)
  const doc: Doc = {
    base: builder.baseProps,
    sections,
    header,
    footer,
    plainFirstPage: furniture.plainFirstPage,
    lists: [],
    footnotes: notesOf('footnote'),
    endnotes: notesOf('endnote'),
    images: builder.images,
  }
  doc.lists = settleLists(doc, builder.lists)
  return {
    doc,
    scannedPages: layouts.filter((layout) => layout.scanned).length,
    drawingPages: furniture.pages.filter((page) => hasDrawing(page)).length,
    letters: pages.reduce((sum, page) => sum + [...page.runs, ...page.hiddenRuns].reduce((letters, run) => letters + run.text.length, 0), 0),
  }
}

/** Desenho de verdade (gráfico, logotipo), não um cantinho arredondado ou marcador. */
function hasDrawing(page: PageContent): boolean {
  const area = unionOf(page.drawings)
  return page.drawings.length >= 3 && area !== null && area.x1 - area.x0 > 24 && area.y1 - area.y0 > 24
}
