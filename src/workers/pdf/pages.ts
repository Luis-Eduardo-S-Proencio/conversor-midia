/** Montar PDFs a partir de páginas de outros: unir, dividir, extrair, excluir, reordenar, girar e duplicar. */
import { PDFDocument, PDFPage, degrees } from '@cantoo/pdf-lib'
import type { TaskContext } from '../rpc-host'
import { hasForm, loadPdf, savePdf } from './load'

export interface PageRef {
  /** Índice do arquivo de origem. */
  file: number
  /** Página na origem, a partir de 0; -1 é uma página em branco. */
  page: number
  /** Giro a mais, em graus (múltiplo de 90). */
  rotation?: number
}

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

export async function assemble({ files, outputs }: AssembleInput, context: TaskContext): Promise<AssembleOutput> {
  const sources: PDFDocument[] = []
  let flattened = false
  for (const [index, file] of files.entries()) {
    sources.push(await loadPdf(file))
    context.progress(((index + 1) / files.length) * 0.4)
  }
  const [only] = sources
  const [first] = outputs
  if (sources.length === 1 && only && outputs.length === 1 && first && isRotationOnly(first, only.getPageCount())) {
    for (const [index, ref] of first.entries()) if (ref.rotation) rotated(only.getPage(index), ref.rotation)
    return { blobs: [await savePdf(only)], flattened }
  }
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

  const blobs: Blob[] = []
  for (const [index, refs] of outputs.entries()) {
    const target = await PDFDocument.create({ updateMetadata: false })
    // Uma cópia por arquivo: fontes e imagens comuns às páginas entram uma vez só.
    const copies = new Map<string, PDFPage>()
    for (const [file, source] of sources.entries()) {
      const pages = [...new Set(refs.filter((ref) => ref.file === file && ref.page >= 0).map((ref) => ref.page))]
      if (pages.length === 0) continue
      const copied = await target.copyPages(source, pages)
      for (const [at, page] of copied.entries()) copies.set(`${file}:${pages[at]}`, page)
    }
    const used = new Set<PDFPage>()
    for (const ref of refs) {
      const copy = copies.get(`${ref.file}:${ref.page}`)
      if (!copy) {
        const previous = target.getPageCount() > 0 ? target.getPage(target.getPageCount() - 1).getSize() : undefined
        target.addPage(previous ? [previous.width, previous.height] : A4)
        continue
      }
      let page = copy
      if (used.has(copy)) {
        // Página repetida: outro objeto de página que aponta para o mesmo conteúdo.
        const leaf = copy.node.clone(target.context)
        page = PDFPage.of(leaf, target.context.register(leaf), target)
        page.setRotation(degrees(copy.getRotation().angle))
      }
      used.add(copy)
      target.addPage(page)
      if (ref.rotation) rotated(page, ref.rotation)
    }
    blobs.push(await savePdf(target))
    context.progress(0.4 + ((index + 1) / outputs.length) * 0.6)
  }
  return { blobs, flattened }
}
