import { clipIndexAt } from '../../../core/video/clips'
import { thumbnailCell } from '../../../core/video/timeline'

/** Miniaturas lado a lado numa imagem só, com as medidas de cada uma. */
export interface Thumbnails {
  url: string
  count: number
  width: number
  height: number
}

/** As miniaturas de cada vídeo aberto (as que já ficaram prontas) e onde cada um começa na fila. */
export interface ThumbnailSet {
  sheets: ReadonlyArray<Thumbnails | undefined>
  edges: readonly number[]
}

/** A miniatura que mostra um instante da fila: a imagem do vídeo dele e a posição nela. */
export function thumbnailAt({ sheets, edges }: ThumbnailSet, sourceTime: number): { sheet: Thumbnails; cell: number } | null {
  const index = clipIndexAt(edges, sourceTime)
  const sheet = sheets[index]
  const start = edges[index] ?? 0
  const end = edges[index + 1] ?? start
  if (!sheet || end <= start) return null
  return { sheet, cell: thumbnailCell(sourceTime - start, end - start, sheet.count) }
}

/** A primeira imagem de miniaturas pronta: as medidas da faixa vêm dela. */
export const firstSheet = (set: ThumbnailSet | undefined) => set?.sheets.find((sheet) => sheet !== undefined)

/** O que sai da exportação: o vídeo, quadros soltos (era Extrair quadros) ou a capa (era Criar miniatura). */
export type ExportTarget = 'video' | 'frames' | 'cover'

/** `?saida=` no endereço: os endereços antigos de Extrair quadros e Criar miniatura abrem na saída deles. */
export const TARGET_QUERIES: Record<string, ExportTarget> = { quadros: 'frames', capa: 'cover' }

/** Altura da barra de miniaturas na tela, em pixels. */
export const STRIP_HEIGHT = 56

/** Miniaturas geradas com o dobro da altura exibida: nítidas em telas de alta densidade. */
export const THUMBNAIL_HEIGHT = STRIP_HEIGHT * 2

/** Uma miniatura por segundo, de 8 a 120: num vídeo longo, cada uma vale para um trecho maior. */
export const thumbnailCount = (duration: number) => Math.min(120, Math.max(8, Math.ceil(duration)))

/** Níveis de zoom da barra, em pixels por segundo do vídeo. */
export const ZOOM_LEVELS = [2, 4, 8, 16, 32, 64, 128, 256] as const

/** Zoom inicial: o maior em que o vídeo inteiro cabe na largura da barra (ou o menor, num vídeo muito longo). */
export function initialZoom(duration: number, width: number): number {
  const fitting = ZOOM_LEVELS.filter((level) => level * duration <= width)
  return fitting.at(-1) ?? ZOOM_LEVELS[0]
}

/** Intervalo entre as marcas de tempo da régua: o menor que deixa ao menos 64 px entre elas. */
export function rulerStep(pixelsPerSecond: number): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800]
  return steps.find((step) => step * pixelsPerSecond >= 64) ?? 3600
}

/** Passo das setas na barra e nas pontas: 0,1 s; com Shift, 1 s. */
export const keyStep = (shift: boolean) => (shift ? 1 : 0.1)
