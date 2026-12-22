/**
 * Documentos do Office 97 a 2003 (DOC, XLS e PPT): cada um é lido e reescrito nas partes XML do formato atual, só na
 * memória. Daí em diante, a conversão é a mesma do DOCX, do XLSX e do PPTX.
 */
import { UserError } from '../../user-error'
import type { Parts, Unpackers } from './bytes'
import { CompoundFile } from './compound'
import { readDoc } from './doc'
import { DAMAGED_LEGACY, LOCKED } from './messages'
import { readPpt } from './ppt'
import { readXls } from './xls'

export { isCompound } from './compound'

export function legacyParts(bytes: Uint8Array, unpack: Unpackers): Parts {
  const file = new CompoundFile(bytes)
  if (file.has('EncryptedPackage')) throw new UserError(LOCKED)
  if (file.has('Workbook') || file.has('Book')) return readXls(file, unpack)
  if (file.has('WordDocument')) return readDoc(file, unpack)
  if (file.has('PowerPoint Document')) return readPpt(file, unpack)
  throw new UserError(DAMAGED_LEGACY)
}
