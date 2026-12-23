/** Senha, permissões e reparo. */
import { PDFDocument } from '@cantoo/pdf-lib'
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

/**
 * O qpdf desta compilação não abre um PDF de índice quebrado (lista de objetos fora do lugar, final cortado), que os
 * leitores e as outras ferramentas abrem: aí o arquivo é regravado antes, com um índice novo (`rebuilt`).
 */
export async function protect(input: ProtectInput): Promise<{ blob: Blob; rebuilt: boolean }> {
  const bytes = await readBytes(input.file)
  // Senha de dono aleatória quando a pessoa não escolheu uma: a de abrir não dá direito a tirar as restrições.
  const owner = input.owner || Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('')
  // Com nome (`--user-password=`), a senha que começa com "-" ou "@" não passa por opção nem por arquivo de argumentos.
  const args = ['--encrypt', `--user-password=${input.password}`, `--owner-password=${owner}`, '--bits=256', `--print=${input.print}`, `--modify=${input.modify}`, `--extract=${input.extract ? 'y' : 'n'}`, '--']
  const result = await runQpdf(bytes, args)
  if (result.output) return { blob: toBlob(result.output), rebuilt: false }
  if (isPasswordError(result)) throw new UserError('Este PDF já está protegido por senha. Remova a senha antes, em Desbloquear.')
  const rebuilt = await runQpdf(await readBytes(await savePdf(await loadPdf(input.file))), args)
  if (!rebuilt.output) throw new UserError(DAMAGED)
  return { blob: toBlob(rebuilt.output), rebuilt: true }
}

/** Até 23/12/2026, os campos de senha do Proteger PDF cortavam em 120 caracteres sem avisar: esses arquivos ainda precisam abrir. */
const OLD_PASSWORD_LENGTH = 120

export async function unlock({ file, password }: { file: Blob; password: string }): Promise<{ blob: Blob; wasProtected: boolean }> {
  const bytes = await readBytes(file)
  const decrypt = (value: string) => runQpdf(bytes, [...(value === '' ? [] : [`--password=${value}`]), '--decrypt'])
  let result = await decrypt(password)
  if (password.length > OLD_PASSWORD_LENGTH && isPasswordError(result)) result = await decrypt(password.slice(0, OLD_PASSWORD_LENGTH))
  if (!result.output) {
    if (isPasswordError(result)) throw new UserError(password === '' ? 'Este PDF está protegido por senha. Digite a senha.' : 'Senha incorreta para este PDF. Confira as letras maiúsculas e minúsculas.')
    throw new UserError(DAMAGED)
  }
  const original = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).catch(() => null)
  return { blob: toBlob(result.output), wasProtected: original?.isEncrypted ?? true }
}

/** Todo PDF termina com a marca `%%EOF` (às vezes com sobras depois): sem ela, o final do arquivo se perdeu. */
const hasEnding = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes.subarray(-2048)).includes('%%EOF')

export async function repair({ file }: { file: Blob }): Promise<{ blob: Blob; pages: number; damaged: boolean; cut: boolean }> {
  const bytes = await readBytes(file)
  const result = await runQpdf(bytes, ['--object-streams=generate'])
  let output = result.output
  if (!output) {
    if (isPasswordError(result)) throw new UserError('Este PDF está protegido por senha. Remova a senha antes, em Proteger PDF, na opção Desbloquear.')
    // Segunda tentativa: outro leitor, que reconstrói a lista de objetos ignorando os quebrados.
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false, updateMetadata: false })
      if (doc.getPageCount() > 0) output = new Uint8Array(await doc.save())
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
    }
  }
  if (!output) throw new UserError('Não foi possível recuperar este PDF: a estrutura das páginas está ausente. Se tiver outra cópia do arquivo, tente com ela.')
  const doc = await PDFDocument.load(output, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false })
  const pages = doc.getPageCount()
  if (pages === 0) throw new UserError('Não foi possível recuperar nenhuma página deste PDF.')
  // Sem `result.output`, o arquivo só abriu pela segunda tentativa: tinha defeito, mesmo que o qpdf não o descreva.
  const damaged = !result.output || result.code !== 0 || result.messages.some((message) => /warning|error|damaged/i.test(message))
  return { blob: toBlob(output), pages, damaged, cut: damaged && !hasEnding(bytes) }
}
