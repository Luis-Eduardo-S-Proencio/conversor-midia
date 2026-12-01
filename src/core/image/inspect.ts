import type { SourceFormat } from './formats'
import { readImageHeader } from './header'
import type { RejectionReason } from './messages'
import { detectImageType } from './signature'

export interface ImageLimits {
  maxFileBytes: number
  maxPixels: number
  maxFiles: number
  /** Até onde ler procurando o cabeçalho; além disso o arquivo é tratado como corrompido. */
  maxHeaderBytes: number
}

/** Limites aprovados para a primeira versão; revisar após medir em celulares. */
export const IMAGE_LIMITS: ImageLimits = {
  maxFileBytes: 50 * 1024 * 1024,
  maxPixels: 50_000_000,
  maxFiles: 20,
  maxHeaderBytes: 4 * 1024 * 1024,
}

export interface InspectedImage {
  format: SourceFormat
  width: number
  height: number
  hasAlpha: boolean
  animated: boolean
  /** Qualidade estimada do JPG (1 a 100); ausente nos outros formatos ou sem tabela de quantização. */
  jpegQuality?: number
  /** Páginas do TIFF, quando há mais de uma: só a primeira é usada. */
  pages?: number
}

export type Inspection = { ok: true; image: InspectedImage } | { ok: false; reason: RejectionReason }

/** O arquivo cabe nos limites, antes de qualquer leitura? */
export function checkBytes(size: number, limits: ImageLimits = IMAGE_LIMITS): RejectionReason | undefined {
  if (size === 0) return { code: 'empty' }
  return size > limits.maxFileBytes ? { code: 'too-large', maxBytes: limits.maxFileBytes } : undefined
}

export function checkPixels(width: number, height: number, limits: ImageLimits = IMAGE_LIMITS): RejectionReason | undefined {
  const pixels = width * height
  return pixels > limits.maxPixels ? { code: 'too-many-pixels', megapixels: pixels / 1_000_000, maxMegapixels: limits.maxPixels / 1_000_000 } : undefined
}

const INITIAL_READ_BYTES = 64 * 1024

const reject = (reason: RejectionReason): Inspection => ({ ok: false, reason })

async function readStart(file: Blob, length: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, length).arrayBuffer())
}

/**
 * Valida um arquivo antes de decodificá-lo: tamanho, formato pelo conteúdo e dimensões do cabeçalho.
 * Lê só o início do arquivo, ampliando a leitura quando o cabeçalho for mais longo.
 */
export async function inspectImageFile(file: Blob, limits: ImageLimits = IMAGE_LIMITS): Promise<Inspection> {
  const tooBig = checkBytes(file.size, limits)
  if (tooBig) return reject(tooBig)

  let length = Math.min(file.size, INITIAL_READ_BYTES, limits.maxHeaderBytes)
  let bytes = await readStart(file, length)

  const detected = detectImageType(bytes)
  if (detected.kind === 'unsupported') return reject({ code: 'unsupported-format', formatName: detected.name })
  if (detected.kind === 'unknown') return reject({ code: 'unsupported-format' })

  for (;;) {
    const result = readImageHeader(bytes, detected.format, file.size)
    if (result.status === 'invalid') return reject({ code: 'corrupt' })

    if (result.status === 'ok') {
      const { width, height, hasAlpha, animated, jpegQuality } = result.header
      const tooMany = checkPixels(width, height, limits)
      if (tooMany) return reject(tooMany)
      return { ok: true, image: { format: detected.format, width, height, hasAlpha, animated, ...(jpegQuality !== undefined && { jpegQuality }) } }
    }

    if (result.bytes > limits.maxHeaderBytes || length >= file.size) return reject({ code: 'corrupt' })
    length = Math.min(file.size, limits.maxHeaderBytes, Math.max(result.bytes, length * 2))
    bytes = await readStart(file, length)
  }
}
