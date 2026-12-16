import type { BatchLabels } from '../shared/constants'
import type { SaveFormat } from '../shared/save-format'

export const COMPRESS_LABELS: BatchLabels = { action: 'Comprimir', progress: 'Comprimindo', done: 'comprimida', noun: 'Compressão' }

export const COMPRESS_ZIP_NAME = 'imagens-comprimidas.zip'

/** "Equilibrado": arquivo menor, com as mesmas medidas. "Para sites": tamanho e formato certos para páginas, sem metadados. */
export type CompressMode = 'balanced' | 'sites'

export const COMPRESS_MODES: ReadonlyArray<{ value: CompressMode; label: string }> = [
  { value: 'balanced', label: 'Equilibrado' },
  { value: 'sites', label: 'Para sites' },
]

/** Modo pedido no endereço ("?modo=sites", de Otimizar para sites). */
export const parseCompressMode = (text: string | null): CompressMode => (text === 'sites' ? 'sites' : 'balanced')

export type CompressionLevel = 'light' | 'balanced' | 'strong' | 'custom'

/** Níveis em vez de um número: mais fácil de escolher sem conhecer qualidade de JPG. "Livre" mostra o número. */
export const COMPRESSION_LEVELS: Record<CompressionLevel, { label: string; quality: number; hint: string }> = {
  light: { label: 'Leve', quality: 85, hint: 'Redução menor, com diferença quase imperceptível.' },
  balanced: { label: 'Média', quality: 70, hint: 'Bom equilíbrio entre tamanho e qualidade.' },
  strong: { label: 'Forte', quality: 50, hint: 'Arquivo bem menor; a perda de detalhes fica visível ao ampliar.' },
  custom: { label: 'Livre', quality: 70, hint: 'Confira abaixo da foto o tamanho e os detalhes com a qualidade escolhida.' },
}

export const CUSTOM_QUALITY = { min: 10, max: 95 } as const

/** Maior lado, em pixels, por uso; 0 mantém o tamanho. */
export const SITE_SIDES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '1200', label: '1200 px (blog e loja)' },
  { value: '1600', label: '1600 px (página inteira)' },
  { value: '1920', label: '1920 px (tela cheia)' },
  { value: '2560', label: '2560 px (telas grandes)' },
  { value: '0', label: 'Manter o tamanho' },
]

export interface CompressSettings {
  mode: CompressMode
  level: CompressionLevel
  /** Qualidade do nível "Livre". */
  customQuality: number
  /** Para sites: maior lado (0 mantém), formato e qualidade. */
  side: number
  format: SaveFormat
  siteQuality: number
}

export const DEFAULT_COMPRESS: CompressSettings = { mode: 'balanced', level: 'balanced', customQuality: 70, side: 1600, format: 'webp', siteQuality: 80 }

/** A qualidade que vale no modo Equilibrado, de 10 a 100. */
export const balancedQuality = ({ level, customQuality }: Pick<CompressSettings, 'level' | 'customQuality'>): number => (level === 'custom' ? customQuality : COMPRESSION_LEVELS[level].quality)
