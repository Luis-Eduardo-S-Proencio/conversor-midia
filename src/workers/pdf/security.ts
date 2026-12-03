/** Senha, permissões, metadados e reparo. */
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from '@cantoo/pdf-lib'
import { UserError } from '../../core/user-error'
import { PDF_TYPE, loadPdf, readBytes, savePdf } from './load'
import { isPasswordError, runQpdf } from './qpdf'

export interface ProtectInput {
  file: Blob
  /** Senha para abrir; vazia: abre sem senha, só com as permissões. */
  password: string
  owner: string
  print: 'full' | 'low' | 'none'
  modify: 'all' | 'annotate' | 'form' | 'assembly' | 'none'
  extract: boolean
}

const toBlob = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes], { type: PDF_TYPE })

const DAMAGED = 'Não foi possível ler o PDF: o arquivo está danificado ou incompleto.'

export async function protect(input: ProtectInput): Promise<Blob> {
  const bytes = await readBytes(input.file)
  // Senha de dono aleatória quando a pessoa não escolheu uma: a de abrir não dá direito a tirar as restrições.
  const owner = input.owner || Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const result = await runQpdf(bytes, ['--encrypt', input.password, owner, '256', `--print=${input.print}`, `--modify=${input.modify}`, `--extract=${input.extract ? 'y' : 'n'}`, '--'])
  if (!result.output) throw new UserError(isPasswordError(result) ? 'Este PDF já tem senha. Tire a senha antes, em Desbloquear.' : DAMAGED)
  return toBlob(result.output)
}

export async function unlock({ file, password }: { file: Blob; password: string }): Promise<{ blob: Blob; wasProtected: boolean }> {
  const bytes = await readBytes(file)
  const result = await runQpdf(bytes, [...(password === '' ? [] : [`--password=${password}`]), '--decrypt'])
  if (!result.output) {
    if (isPasswordError(result)) throw new UserError(password === '' ? 'Este PDF pede senha para abrir. Digite a senha dele.' : 'A senha não abre este PDF. Confira letras maiúsculas e minúsculas.')
    throw new UserError(DAMAGED)
  }
  const original = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).catch(() => null)
  return { blob: toBlob(result.output), wasProtected: original?.isEncrypted ?? true }
}

export interface PdfMetadata {
  entries: Array<{ key: string; value: string }>
  xmp: boolean
}

const text = (value: unknown) => (value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : null)

function infoDict(doc: PDFDocument): PDFDict | null {
  const info = doc.context.lookup(doc.context.trailerInfo.Info)
  return info instanceof PDFDict ? info : null
}

export async function readMetadata({ file }: { file: Blob }): Promise<PdfMetadata> {
  const doc = await loadPdf(file)
  const entries = (infoDict(doc)?.entries() ?? []).flatMap(([key, value]) => {
    const found = text(doc.context.lookup(value))
    return found === null || found.trim() === '' ? [] : [{ key: key.decodeText(), value: found }]
  })
  return { entries, xmp: doc.catalog.has(PDFName.of('Metadata')) }
}

export interface MetadataInput {
  file: Blob
  mode: 'remove' | 'edit'
  title: string
  author: string
  subject: string
  keywords: string
}

/** Dados que os programas deixam nas páginas e nos objetos. */
const PRIVATE_KEYS = ['Metadata', 'PieceInfo', 'LastModified'].map((key) => PDFName.of(key))

export async function writeMetadata(input: MetadataInput): Promise<Blob> {
  const doc = await loadPdf(input.file)
  if (input.mode === 'edit') {
    doc.setTitle(input.title)
    doc.setAuthor(input.author)
    doc.setSubject(input.subject)
    doc.setKeywords(input.keywords.split(',').map((word) => word.trim()).filter(Boolean))
    // O bloco XMP repetiria os dados antigos.
    doc.catalog.delete(PDFName.of('Metadata'))
    return savePdf(doc)
  }
  doc.context.trailerInfo.Info = undefined
  doc.context.trailerInfo.ID = undefined
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    const dict = object instanceof PDFDict ? object : 'dict' in object && object.dict instanceof PDFDict ? object.dict : null
    if (dict) for (const key of PRIVATE_KEYS) dict.delete(key)
  }
  const saved = await savePdf(doc)
  // O qpdf regrava só o que ainda é usado: o bloco XMP solto sai do arquivo.
  const result = await runQpdf(await readBytes(saved), ['--object-streams=generate'])
  return result.output ? toBlob(result.output) : saved
}

export async function repair({ file }: { file: Blob }): Promise<{ blob: Blob; pages: number; problems: number }> {
  const bytes = await readBytes(file)
  const result = await runQpdf(bytes, ['--object-streams=generate'])
  let output = result.output
  if (!output) {
    if (isPasswordError(result)) throw new UserError('Este PDF pede senha para abrir. Tire a senha antes, em Proteger PDF, em Desbloquear.')
    // Segunda tentativa: outro leitor, que reconstrói a lista de objetos ignorando os quebrados.
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false })
      if (doc.getPageCount() > 0) output = new Uint8Array(await doc.save())
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
    }
  }
  if (!output) throw new UserError('Não foi possível recuperar este PDF: falta a estrutura das páginas. Se você tem outra cópia do arquivo, tente com ela.')
  const doc = await PDFDocument.load(output, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false })
  const pages = doc.getPageCount()
  if (pages === 0) throw new UserError('Não foi possível recuperar nenhuma página deste PDF.')
  return { blob: toBlob(output), pages, problems: result.messages.filter((message) => /warning|error|damaged/i.test(message)).length }
}
