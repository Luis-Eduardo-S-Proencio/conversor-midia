/** Montar PDFs a partir de páginas de outros: juntar, dividir, extrair, excluir, reordenar, girar e duplicar. */
import { degrees, type PDFDocument, type PDFPage } from '@cantoo/pdf-lib'
import type { PageRef } from '../../core/pdf/edit'
import type { Loss } from '../../core/pdf/losses'
import type { TaskContext } from '../rpc-host'
import { compose, isSigned, retireSignatures, type ComposeOptions } from './compose'
import { loadPdf, savePdf } from './load'

export type { PageRef }

export interface AssembleInput {
  files: Blob[]
  /** As páginas de cada PDF a gerar. */
  outputs: PageRef[][]
  /** Os arquivos anexados vão junto. Em uma parte do documento (extrair, dividir), não. */
  attachments: boolean
}

export interface AssembleOutput {
  blobs: Blob[]
  /** O que não foi possível levar do original. */
  lost: Loss[]
}

const rotated = (page: PDFPage, extra: number) => page.setRotation(degrees((((page.getRotation().angle + extra) % 360) + 360) % 360))

/** Só giros, com todas as páginas na ordem: mexe no próprio documento, e tudo o mais continua como estava. */
function isRotationOnly(refs: readonly PageRef[], count: number): boolean {
  return refs.length === count && refs.every((ref, index) => ref.file === 0 && ref.page === index)
}

/** As páginas de um PDF já aberto na ordem e no giro pedidos. Só giros mudam o próprio documento; o resto monta um novo. */
export async function arrange(doc: PDFDocument, refs: readonly PageRef[], options: ComposeOptions = { attachments: true }): Promise<{ doc: PDFDocument; lost: Loss[] }> {
  if (!isRotationOnly(refs, doc.getPageCount())) return compose([doc], refs, options)
  for (const [index, ref] of refs.entries()) if (ref.rotation) rotated(doc.getPage(index), ref.rotation)
  return { doc, lost: [] }
}

export async function assemble({ files, outputs, attachments }: AssembleInput, context: TaskContext): Promise<AssembleOutput> {
  const sources: PDFDocument[] = []
  context.step(files.length > 1 ? 'Abrindo os arquivos' : 'Abrindo o PDF')
  for (const [index, file] of files.entries()) {
    sources.push(await loadPdf(file))
    context.progress(((index + 1) / files.length) * 0.4)
  }
  const signed = sources.some(isSigned)
  const lost = new Set<Loss>(signed ? ['signature'] : [])
  const [only] = sources
  context.step('Montando as páginas')
  const blobs: Blob[] = []
  for (const [index, refs] of outputs.entries()) {
    // Um PDF só para um só: a rotação pode mudar o próprio documento, que não será usado de novo.
    const made = sources.length === 1 && only && outputs.length === 1 ? await arrange(only, refs, { attachments }) : await compose(sources, refs, { attachments })
    if (signed) retireSignatures(made.doc)
    for (const loss of made.lost) lost.add(loss)
    if (outputs.length === 1) {
      context.progress(0.7)
      context.step('Gravando o PDF')
    }
    blobs.push(await savePdf(made.doc))
    context.progress(0.4 + ((index + 1) / outputs.length) * 0.6)
  }
  return { blobs, lost: [...lost] }
}
