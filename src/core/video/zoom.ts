/**
 * Editar vídeo › Zoom: aproximar um trecho por alguns segundos e voltar ao normal. Vale para a imagem do vídeo (com o
 * fundo em volta), não para o que vai por cima (textos, legendas). Os tempos são do original, como os dos textos. A
 * prévia (CSS) e o Worker (canvas) usam a mesma conta. Funções puras.
 */
import type { Dimensions } from '../image/resize'
import type { Matrix } from '../image/orientation'

export interface VideoZoom {
  id: number
  start: number
  end: number
  /** Quantas vezes maior, no meio do trecho. */
  scale: number
  /** A parte ampliada, de 0 (a esquerda ou o alto) a 1. */
  x: number
  y: number
}

export const ZOOM_LIMITS = { minScale: 1.1, maxScale: 4, defaultScale: 1.5, minDuration: 0.5, maxDuration: 60, defaultDuration: 3, max: 50 } as const

/** Entrada e saída, em segundos; num trecho curto, no máximo um terço dele cada uma. */
const RAMP = 0.5

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** O que a imagem tem de zoom num instante; sem zoom, `null`. Com dois ao mesmo tempo, vale o mais novo. */
export function zoomAt(zooms: readonly VideoZoom[], sourceTime: number): Pick<VideoZoom, 'scale' | 'x' | 'y'> | null {
  const zoom = zooms.findLast(({ start, end }) => sourceTime >= start && sourceTime < end)
  if (!zoom) return null
  const ramp = Math.min(RAMP, (zoom.end - zoom.start) / 3)
  const share = clamp(Math.min(sourceTime - zoom.start, zoom.end - sourceTime) / ramp, 0, 1)
  const eased = share * share * (3 - 2 * share)
  return { scale: 1 + (zoom.scale - 1) * eased, x: zoom.x, y: zoom.y }
}

/** O quadro inteiro ampliado, sem deixar borda vazia. */
export const zoomMatrix = ({ scale, x, y }: Pick<VideoZoom, 'scale' | 'x' | 'y'>, { width, height }: Dimensions): Matrix => [scale, 0, 0, scale, -width * (scale - 1) * x, -height * (scale - 1) * y]

/** A imagem ampliada arrastada (em parte do quadro): a parte à mostra anda ao contrário. */
export function dragZoom<Z extends Pick<VideoZoom, 'scale' | 'x' | 'y'>>(zoom: Z, dx: number, dy: number): Z {
  const room = Math.max(0.01, zoom.scale - 1)
  return { ...zoom, x: clamp(zoom.x - dx / room, 0, 1), y: clamp(zoom.y - dy / room, 0, 1) }
}

/** Zoom novo a partir de `start`, no meio do quadro; perto do fim, começa antes para caber. */
export function newZoom(id: number, start: number, duration: number, length: number = ZOOM_LIMITS.defaultDuration): VideoZoom {
  const from = clamp(start, 0, Math.max(0, duration - ZOOM_LIMITS.minDuration))
  return { id, start: from, end: Math.min(duration, from + length), scale: ZOOM_LIMITS.defaultScale, x: 0.5, y: 0.5 }
}

/** Os que aparecem em alguma parte que fica no vídeo. */
export const zoomsInRanges = (zooms: readonly VideoZoom[], ranges: readonly { start: number; end: number }[]) => zooms.filter((zoom) => ranges.some((range) => zoom.start < range.end && zoom.end > range.start))

/** O que o Worker aceita: números de verdade, dentro dos limites e do vídeo. */
export function sanitizeZooms(zooms: readonly VideoZoom[] | undefined, duration: number): VideoZoom[] {
  if (!Array.isArray(zooms)) return []
  return (zooms as readonly VideoZoom[]).slice(0, ZOOM_LIMITS.max).flatMap(({ id, start, end, scale, x, y }) => {
    if (![id, start, end, scale, x, y].every(Number.isFinite)) return []
    const [from, to] = [clamp(start, 0, duration), clamp(end, 0, duration)]
    if (to - from <= 0) return []
    return [{ id, start: from, end: to, scale: clamp(scale, 1, ZOOM_LIMITS.maxScale), x: clamp(x, 0, 1), y: clamp(y, 0, 1) }]
  })
}
