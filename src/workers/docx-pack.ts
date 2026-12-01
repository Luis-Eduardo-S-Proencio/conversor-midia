/** Do documento montado ao arquivo .docx, com as figuras. */
import { docxParts } from '../core/document/docx'
import type { Doc } from '../core/document/model'
import type { MediaStore } from './pdf-images'

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'


/** .docx montado em fluxo: o texto comprimido, as figuras como estão (já vêm comprimidas). */
export async function packDocx(doc: Doc, media: MediaStore, language: string | undefined): Promise<Blob> {
  const { Zip, ZipDeflate, ZipPassThrough, strToU8 } = await import('fflate')
  const parts: Blob[] = []
  let failure: unknown
  const archive = new Zip((error, chunk) => {
    if (error) failure = error
    // O fflate entrega Uint8Array de ArrayBuffer comum; o tipo genérico só não sabe disso.
    else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
  })
  const blobs = doc.images.map((key) => media.get(key))
  const images = blobs.map((blob, index) => ({ path: `media/image${index + 1}.${blob?.type === 'image/jpeg' ? 'jpg' : 'png'}` }))
  for (const part of docxParts(doc, { images, ...(language !== undefined && { language }) })) {
    const file = new ZipDeflate(part.path, { level: 6 })
    archive.add(file)
    file.push(strToU8(part.xml), true)
  }
  for (const [index, blob] of blobs.entries()) {
    const path = images[index]?.path
    if (!blob || path === undefined) continue
    const file = new ZipPassThrough(`word/${path}`)
    archive.add(file)
    file.push(new Uint8Array(await blob.arrayBuffer()), true)
  }
  archive.end()
  if (failure) throw failure
  return new Blob(parts, { type: DOCX_TYPE })
}
