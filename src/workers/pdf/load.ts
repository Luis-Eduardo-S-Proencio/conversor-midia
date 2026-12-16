import { PDFDocument, PDFName, PDFDict } from '@cantoo/pdf-lib'
import { UserError } from '../../core/user-error'
import { runQpdf } from './qpdf'

export const PDF_TYPE = 'application/pdf'

const DAMAGED = 'Não foi possível ler o PDF: o arquivo está danificado ou incompleto. A ferramenta Reparar PDF pode ajudar.'
const LOCKED = 'Este PDF está protegido (com senha ou com restrições de edição). Se você tem autorização, remova a proteção em Proteger PDF, na opção Desbloquear, e abra a cópia desbloqueada.'

export const readBytes = async (file: Blob) => new Uint8Array(await file.arrayBuffer())

function tryLoad(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false })
}

/** Abre para alterar. PDF protegido é recusado; o de índice quebrado passa antes pelo reparo do qpdf. */
export async function loadPdf(file: Blob): Promise<PDFDocument> {
  const bytes = await readBytes(file)
  let doc: PDFDocument | null = null
  try {
    doc = await tryLoad(bytes)
    if (doc.isEncrypted) throw new UserError(LOCKED)
    if (doc.getPageCount() > 0) return doc
  } catch (error) {
    if (error instanceof UserError) throw error
    if (import.meta.env.DEV) console.warn(error)
  }
  const repaired = await runQpdf(bytes, [])
  if (!repaired.output) throw new UserError(DAMAGED)
  try {
    doc = await tryLoad(repaired.output)
  } catch {
    throw new UserError(DAMAGED)
  }
  if (doc.isEncrypted) throw new UserError(LOCKED)
  if (doc.getPageCount() === 0) throw new UserError('Este PDF não tem páginas.')
  return doc
}

export async function savePdf(doc: PDFDocument): Promise<Blob> {
  const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false })
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: PDF_TYPE })
}

export const hasForm = (doc: PDFDocument): boolean => {
  const form = doc.catalog.lookup(PDFName.of('AcroForm'))
  return form instanceof PDFDict && doc.getForm().getFields().length > 0
}
