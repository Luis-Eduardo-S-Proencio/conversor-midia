import { formatDimensions } from '../format'
import { UNREADABLE_FILE } from '../local-file'
import { IMAGE_FORMATS, type ImageFormat } from './formats'

/** Por que um arquivo foi recusado antes de qualquer processamento. */
export type RejectionReason =
  | { code: 'empty' }
  | { code: 'unsupported-format'; formatName?: string }
  | { code: 'corrupt' }
  | { code: 'too-many-pixels'; megapixels: number; maxMegapixels: number }

/** Falhas durante a decodificação ou a codificação, devolvidas pelo Worker. */
export const PROCESSING_ERROR_CODES = [
  'decode-failed',
  'tiff-unsupported',
  'photo-too-heavy',
  'read-refused',
  'heic-unavailable',
  'canvas-unavailable',
  'too-large-output',
  'encode-unsupported',
  'encode-failed',
  'avif-failed',
  'worker-failed',
  'unexpected',
] as const

export type ProcessingErrorCode = (typeof PROCESSING_ERROR_CODES)[number]

export const TIFF_UNSUPPORTED = 'Este TIFF usa um modo de cor ou de compressão não suportado. Salve uma cópia em PNG, JPG ou TIFF comum (RGB, sem compressão, LZW ou ZIP).'

export const PHOTO_TOO_HEAVY = 'Esta foto tem mais pixels do que a memória deste aparelho consegue abrir. Feche outros aplicativos e tente novamente, ou use uma foto menor.'

export const HEIC_UNAVAILABLE = 'Não foi possível baixar o leitor de fotos HEIC. Verifique a conexão com a internet e tente novamente.'

/** A foto inteira não coube na memória do aparelho. */
export const reducedNotice = (name: string, width: number, height: number): string =>
  `${name} é grande demais para a memória deste aparelho e foi aberta em tamanho reduzido (${formatDimensions(width, height)}).`

const ACCEPTED_FORMATS = 'Use JPG, PNG, WEBP, HEIC, AVIF, GIF, BMP ou TIFF.'
const megapixelFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

export function rejectionMessage(reason: RejectionReason): string {
  switch (reason.code) {
    case 'empty':
      return 'O arquivo está vazio.'
    case 'unsupported-format':
      return reason.formatName
        ? `${reason.formatName} não é aceito. ${ACCEPTED_FORMATS}`
        : `Não foi possível abrir o arquivo: ele pode estar danificado ou não ser uma imagem. ${ACCEPTED_FORMATS}`
    case 'corrupt':
      return 'Não foi possível ler a imagem. O arquivo pode estar corrompido.'
    case 'too-many-pixels':
      return `A imagem tem ${megapixelFormat.format(reason.megapixels)} megapixels, acima do limite que um navegador consegue abrir (${megapixelFormat.format(reason.maxMegapixels)} megapixels).`
  }
}

/** Aviso para arquivos além do que a ferramenta usa (a colagem, até 9 fotos). */
export function batchLimitMessage(skipped: number, maxFiles: number): string {
  const subject = skipped === 1 ? '1 arquivo não foi incluído' : `${skipped} arquivos não foram incluídos`
  return `${subject}: esta ferramenta processa até ${maxFiles} por vez.`
}

const PROCESSING_MESSAGES: Record<ProcessingErrorCode, string> = {
  'decode-failed': 'Não foi possível ler a imagem. O arquivo pode estar corrompido.',
  'tiff-unsupported': TIFF_UNSUPPORTED,
  'photo-too-heavy': PHOTO_TOO_HEAVY,
  'read-refused': UNREADABLE_FILE,
  'heic-unavailable': HEIC_UNAVAILABLE,
  'too-large-output': 'A imagem ultrapassaria o tamanho máximo que um navegador consegue gerar. Escolha um aumento menor.',
  'canvas-unavailable':
    'Este aparelho não tem memória suficiente para esta imagem. Use um computador ou uma imagem menor.',
  'encode-unsupported': 'Este navegador não consegue gerar esse formato. Escolha outro formato.',
  'encode-failed': 'Não foi possível converter este arquivo. Tente novamente.',
  'avif-failed': 'Não foi possível gerar o AVIF: a memória pode ter sido insuficiente para esta imagem, ou o gerador não carregou. Escolha WEBP.',
  'worker-failed': 'A conversão foi interrompida inesperadamente. Tente novamente.',
  unexpected: 'Ocorreu um erro ao converter este arquivo. Tente novamente.',
}

export function processingErrorMessage(code: ProcessingErrorCode): string {
  return PROCESSING_MESSAGES[code]
}

/** Observação quando um WEBP sai em outro formato porque o navegador (Safari) não gera WEBP. */
export function webpFallbackNote(format: ImageFormat): string {
  return `Este navegador não gera WEBP: a imagem foi salva em ${IMAGE_FORMATS[format].label}.`
}
