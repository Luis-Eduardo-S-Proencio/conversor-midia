export type ImageFormat = 'jpeg' | 'png' | 'webp'

/** Formatos que as ferramentas abrem. Os que não estão em `ImageFormat` não têm o cabeçalho lido antes de decodificar. */
export type SourceFormat = ImageFormat | 'heic' | 'avif' | 'gif' | 'bmp' | 'tiff'

export interface ImageFormatInfo {
  label: string
  mimeType: string
  extension: string
  /** Aceita o parâmetro de qualidade na codificação. */
  lossy: boolean
  supportsAlpha: boolean
}

export const IMAGE_FORMATS: Record<ImageFormat, ImageFormatInfo> = {
  jpeg: { label: 'JPG', mimeType: 'image/jpeg', extension: 'jpg', lossy: true, supportsAlpha: false },
  png: { label: 'PNG', mimeType: 'image/png', extension: 'png', lossy: false, supportsAlpha: true },
  webp: { label: 'WEBP', mimeType: 'image/webp', extension: 'webp', lossy: true, supportsAlpha: true },
}

/**
 * Formatos que a ferramenta gera: os de imagem que o navegador lê e codifica, mais os que o
 * próprio app escreve a partir dos pixels (`core/image/encode`).
 */
export type OutputFormat = ImageFormat | 'avif' | 'bmp' | 'tiff' | 'ico' | 'pdf'

export const OUTPUT_FORMAT_INFO: Record<OutputFormat, ImageFormatInfo> = {
  ...IMAGE_FORMATS,
  // Gerado por um codificador em WebAssembly, baixado só quando escolhido.
  avif: { label: 'AVIF', mimeType: 'image/avif', extension: 'avif', lossy: true, supportsAlpha: true },
  bmp: { label: 'BMP', mimeType: 'image/bmp', extension: 'bmp', lossy: false, supportsAlpha: false },
  tiff: { label: 'TIFF', mimeType: 'image/tiff', extension: 'tiff', lossy: false, supportsAlpha: true },
  ico: { label: 'ICO', mimeType: 'image/x-icon', extension: 'ico', lossy: false, supportsAlpha: true },
  // A imagem vai dentro do PDF em JPG: tem qualidade e não tem transparência.
  pdf: { label: 'PDF', mimeType: 'application/pdf', extension: 'pdf', lossy: true, supportsAlpha: false },
}

export const OUTPUT_FORMATS: readonly OutputFormat[] = ['jpeg', 'png', 'webp', 'avif', 'bmp', 'tiff', 'ico', 'pdf']

/** Formato de saída pedido no endereço (ex.: "?formato=pdf", vindo do atalho "Imagem para PDF"; "jpg" vale JPEG). */
export function parseOutputFormat(text: string | null): OutputFormat | undefined {
  const name = text === 'jpg' ? 'jpeg' : text
  return OUTPUT_FORMATS.find((format) => format === name)
}

/** Fotos em formato que nem todo programa abre: opacas, saem em JPG. */
const isPhotoFormat = (format: SourceFormat) => format === 'jpeg' || format === 'heic' || format === 'avif'

/**
 * Formato para comprimir: o canvas só tem compressão com perdas em JPG e WEBP. Fotos saem em JPG; PNG, WEBP e os
 * outros sem perdas viram WEBP ou, onde o navegador não o gera e a imagem é opaca, JPG. Com transparência e sem
 * WEBP não há como reduzir sem perdê-la: `null`.
 */
export function compressionFormat(input: SourceFormat, hasAlpha: boolean, canEncodeWebp: boolean): ImageFormat | null {
  if (isPhotoFormat(input) && !hasAlpha) return 'jpeg'
  if (canEncodeWebp) return 'webp'
  return hasAlpha ? null : 'jpeg'
}

/**
 * Formato de saída sugerido: JPG, o mais compatível. Se todas as imagens já forem JPG,
 * WEBP (menor), ou PNG quando o navegador não consegue gerar WEBP.
 */
export function defaultTargetFormat(inputs: readonly SourceFormat[], canEncodeWebp: boolean): ImageFormat {
  const allJpeg = inputs.length > 0 && inputs.every((format) => format === 'jpeg')
  if (!allJpeg) return 'jpeg'
  return canEncodeWebp ? 'webp' : 'png'
}

/**
 * "Formato original": o do arquivo, quando o site o grava; senão PNG (sem perdas ou com transparência) ou JPG (fotos).
 * WEBP, onde o navegador não o gera, também.
 */
export function sameFormat(input: SourceFormat, hasAlpha: boolean, canEncodeWebp: boolean): ImageFormat {
  if (input === 'jpeg' || input === 'png') return input
  if (input === 'webp' && canEncodeWebp) return 'webp'
  if (hasAlpha) return 'png'
  return isPhotoFormat(input) || input === 'webp' ? 'jpeg' : 'png'
}

/** Extensão do arquivo no formato em que ele já está. */
export const sourceExtension = (format: SourceFormat): string => (format === 'jpeg' ? 'jpg' : format === 'tiff' ? 'tif' : format)
