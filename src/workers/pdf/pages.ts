/** Montar PDFs a partir de páginas de outros: unir, dividir, extrair, excluir, reordenar, girar e duplicar. */
import { PDFArray, PDFDocument, PDFName, PDFPage, degrees } from '@cantoo/pdf-lib'
import type { PageRef } from '../../core/pdf/edit'
import type { TaskContext } from '../rpc-host'
import { hasForm, loadPdf, savePdf } from './load'

export type { PageRef }

export interface AssembleInput {
  files: Blob[]
  /** As páginas de cada PDF a gerar. */
  outputs: PageRef[][]
}

export interface AssembleOutput {
  blobs: Blob[]
  /** Formulários viraram texto fixo: campos não passam de um PDF para outro. */
  flattened: boolean
}

const A4: [number, number] = [595.28, 841.89]

const rotated = (page: PDFPage, extra: number) => page.setRotation(degrees((((page.getRotation().angle + extra) % 360) + 360) % 360))

/** Só giros, com todas as páginas na ordem: mexe no próprio documento e preserva formulários, marcadores e links. */
function isRotationOnly(refs: readonly PageRef[], count: number): boolean {
  return refs.length === count && refs.every((ref, index) => ref.file === 0 && ref.page === index)
}

/** Formulários viram texto fixo antes de copiar páginas: os campos não passam de um PDF para outro. */
function flattenForms(sources: readonly PDFDocument[]): boolean {
  let flattened = false
  for (const source of sources) {
    if (!hasForm(source)) continue
    try {
      source.getForm().flatten()
      flattened = true
    } catch (error) {
      // Campo sem aparência: a página é copiada como está.
      if (import.meta.env.DEV) console.warn(error)
    }
  }
  return flattened
}

/**
 * Página repetida: outro objeto de página que aponta para o mesmo conteúdo, com listas próprias de conteúdo e de
 * anotações. Sem elas, o que se desenha ou comenta numa cópia apareceria nas duas. O giro é o do arquivo: a primeira
 * cópia já pode ter recebido o pedido para ela.
 */
function repeatPage(copy: PDFPage, rotation: number, target: PDFDocument): PDFPage {
  const leaf = copy.node.clone(target.context)
  for (const key of ['Contents', 'Annots']) {
    // Um conteúdo só (não lista) já vira uma lista própria de cada página ao desenhar.
    const list = target.context.lookup(copy.node.get(PDFName.of(key)))
    if (list instanceof PDFArray) leaf.set(PDFName.of(key), list.clone(target.context))
  }
  const page = PDFPage.of(leaf, target.context.register(leaf), target)
  page.setRotation(degrees(rotation))
  return page
}

/** Um PDF novo com as páginas pedidas, na ordem. */
async function build(sources: readonly PDFDocument[], refs: readonly PageRef[]): Promise<PDFDocument> {
  const target = await PDFDocument.create({ updateMetadata: false })
  // Uma cópia por arquivo: fontes e imagens comuns às páginas entram uma vez só.
  const copies = new Map<string, PDFPage>()
  const fileRotation = new Map<PDFPage, number>()
  for (const [file, source] of sources.entries()) {
    const pages = [...new Set(refs.filter((ref) => ref.file === file && ref.page >= 0).map((ref) => ref.page))]
    if (pages.length === 0) continue
    const copied = await target.copyPages(source, pages)
    for (const [at, page] of copied.entries()) {
      copies.set(`${file}:${pages[at]}`, page)
      fileRotation.set(page, page.getRotation().angle)
    }
  }
  const used = new Set<PDFPage>()
  for (const ref of refs) {
    const copy = copies.get(`${ref.file}:${ref.page}`)
    let page: PDFPage
    if (!copy) {
      const previous = target.getPageCount() > 0 ? target.getPage(target.getPageCount() - 1).getSize() : undefined
      page = target.addPage(ref.size ?? (previous ? [previous.width, previous.height] : A4))
    } else {
      page = used.has(copy) ? repeatPage(copy, fileRotation.get(copy) ?? 0, target) : copy
      used.add(copy)
      target.addPage(page)
    }
    if (ref.rotation) rotated(page, ref.rotation)
  }
  return target
}

/**
 * As páginas de um PDF já aberto na ordem e no giro pedidos. Só giros mudam o próprio documento; o resto monta um
 * novo, e o formulário vira texto fixo.
 */
export async function arrange(doc: PDFDocument, refs: readonly PageRef[]): Promise<{ doc: PDFDocument; flattened: boolean }> {
  if (isRotationOnly(refs, doc.getPageCount())) {
    for (const [index, ref] of refs.entries()) if (ref.rotation) rotated(doc.getPage(index), ref.rotation)
    return { doc, flattened: false }
  }
  const flattened = flattenForms([doc])
  return { doc: await build([doc], refs), flattened }
}

export async function assemble({ files, outputs }: AssembleInput, context: TaskContext): Promise<AssembleOutput> {
  const sources: PDFDocument[] = []
  context.step(files.length > 1 ? 'Abrindo os arquivos' : 'Abrindo o PDF')
  for (const [index, file] of files.entries()) {
    sources.push(await loadPdf(file))
    context.progress(((index + 1) / files.length) * 0.4)
  }
  const [only] = sources
  const [first] = outputs
  context.step('Montando as páginas')
  if (sources.length === 1 && only && outputs.length === 1 && first) {
    const { doc, flattened } = await arrange(only, first)
    context.progress(0.7)
    context.step('Gravando o PDF')
    return { blobs: [await savePdf(doc)], flattened }
  }
  const flattened = flattenForms(sources)
  const blobs: Blob[] = []
  for (const [index, refs] of outputs.entries()) {
    blobs.push(await savePdf(await build(sources, refs)))
    context.progress(0.4 + ((index + 1) / outputs.length) * 0.6)
  }
  return { blobs, flattened }
}
