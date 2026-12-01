import type { VideoToolLabels } from '../shared/useVideoTool'

export const COMPRESS_LABELS: VideoToolLabels = {
  action: 'Comprimir',
  progress: 'Comprimindo',
  done: 'comprimido',
  cancelled: 'Compressão cancelada.',
}

const MB = 1024 * 1024

/** Tamanho pedido pela pessoa, em MB ("12,5"); `null` quando não é um número que faça sentido. */
export function parseMegabytes(text: string): number | null {
  if (!/^\d{1,4}(?:[.,]\d{1,2})?$/.test(text.trim())) return null
  const bytes = Math.round(Number(text.trim().replace(',', '.')) * MB)
  return bytes >= MB / 10 && bytes <= 1024 * MB ? bytes : null
}

/** Sufixo do arquivo de saída: "praia.mp4" → "praia-comprimido.mp4". */
export const COMPRESS_SUFFIX = '-comprimido'
