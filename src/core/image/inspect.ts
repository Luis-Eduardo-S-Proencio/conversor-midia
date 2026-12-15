import type { SourceFormat } from './formats'
import { readImageHeader } from './header'
import type { RejectionReason } from './messages'
import { detectImageType } from './signature'

export interface ImageLimits {
  /**
   * Pixels da imagem aberta. Não é um limite de memória (decisão do usuário em 11/12/2026: o aparelho decide até onde
   * vai): acima disso nenhum navegador desenha a imagem (é a área máxima do canvas do Chrome e do Safari, 16384 ×
   * 16384), e um arquivo pequeno com medidas enormes seria uma bomba de pixels.
   */
  maxPixels: number
  /** Até onde ler procurando o cabeçalho; além disso o arquivo é tratado como corrompido. */
  maxHeaderBytes: number
}

export const IMAGE_LIMITS: ImageLimits = {
  maxPixels: 16_384 * 16_384,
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
 * Valida um arquivo antes de decodificá-lo: vazio, formato pelo conteúdo e dimensões do cabeçalho.
 * Lê só o início do arquivo, ampliando a leitura quando o cabeçalho for mais longo.
 */
export async function inspectImageFile(file: Blob, limits: ImageLimits = IMAGE_LIMITS): Promise<Inspection> {
  if (file.size === 0) return reject({ code: 'empty' })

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
