import { parseSizeDestination, type SizeDestinationId } from '../../../app/destinations'
import type { VideoToolLabels } from '../shared/useVideoTool'

/**
 * Como comprimir. "Nível": Leve, Média ou Forte. "Até X MB": cabe no limite de um destino ou num tamanho escrito.
 * "Resolução": era a ferramenta Mudar resolução. "Avançado": era FPS e bitrate.
 */
export type CompressMode = 'level' | 'size' | 'resolution' | 'advanced'

export const COMPRESS_MODES: ReadonlyArray<{ value: CompressMode; label: string }> = [
  { value: 'level', label: 'Nível' },
  { value: 'size', label: 'Até X MB' },
  { value: 'resolution', label: 'Resolução' },
  { value: 'advanced', label: 'Avançado' },
]

/** O que cada modo faz, embaixo da escolha (as duas últimas eram a descrição das ferramentas de antes). */
export const MODE_HINTS: Record<CompressMode, string> = {
  level: 'Quanto mais forte o nível, menor o arquivo e maior a perda de detalhes.',
  size: 'A resolução e a qualidade são ajustadas para o arquivo caber no limite.',
  resolution: 'Reduza a resolução do vídeo para 1080p, 720p, 480p ou 360p.',
  advanced: 'Defina a taxa de quadros e a taxa de bits do vídeo.',
}

/** Limite escolhido no modo "Até X MB": um destino ou um tamanho escrito pela pessoa. */
export type SizeChoice = SizeDestinationId | 'custom'

const ADDRESS_MODES: Partial<Record<string, CompressMode>> = { nivel: 'level', tamanho: 'size', resolucao: 'resolution', avancado: 'advanced' }

/**
 * Modo pedido no endereço: Mudar resolução abre com ?modo=resolucao e FPS e bitrate com ?modo=avancado; um atalho
 * com destino (?destino=whatsapp) abre em "Até X MB". Sem pedido, "Nível".
 */
export function parseCompressAddress(params: URLSearchParams): { mode: CompressMode; size: SizeChoice } {
  const destination = parseSizeDestination(params.get('destino'))
  const asked = ADDRESS_MODES[params.get('modo') ?? '']
  return { mode: asked ?? (destination ? 'size' : 'level'), size: destination ?? 'whatsapp' }
}

export const COMPRESS_LABELS: VideoToolLabels = {
  action: 'Comprimir',
  progress: 'Comprimindo',
  done: 'comprimido',
  cancelled: 'Compressão cancelada.',
}

/** Os de Mudar resolução, a ferramenta que virou o modo. */
export const RESOLUTION_LABELS: VideoToolLabels = {
  action: 'Alterar resolução',
  purpose: 'alterar a resolução',
  progress: 'Redimensionando',
  done: 'redimensionado',
  cancelled: 'Alteração de resolução cancelada.',
}

/** Os de FPS e bitrate, a ferramenta que virou o modo Avançado. */
export const ADVANCED_LABELS: VideoToolLabels = {
  action: 'Aplicar',
  progress: 'Recodificando',
  done: 'recodificado',
  cancelled: 'Processamento cancelado.',
  purpose: 'alterar a taxa de quadros e a taxa de bits',
}

export const MODE_LABELS: Record<CompressMode, VideoToolLabels> = {
  level: COMPRESS_LABELS,
  size: COMPRESS_LABELS,
  resolution: RESOLUTION_LABELS,
  advanced: ADVANCED_LABELS,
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

/** Sufixo do modo Avançado, o mesmo da ferramenta FPS e bitrate: "praia.mp4" → "praia-fps.mp4". */
export const ADVANCED_SUFFIX = '-fps'

/** Por que só dá para diminuir: a pessoa pode achar que aumentar a resolução melhora o vídeo. */
export const ONLY_DOWNSCALE =
  'Só é possível reduzir a resolução. Aumentá-la não melhora a qualidade: não cria detalhes que o vídeo não tem e apenas deixa o arquivo maior. Por isso, as resoluções iguais ou superiores à do vídeo ficam indisponíveis.'
