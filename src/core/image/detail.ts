/** O detalhe em tamanho real: que parte do resultado aparece na comparação e como ela anda. */
import type { Dimensions } from './resize'
import type { PixelArea } from './improve'

export interface DetailView extends Dimensions {
  /** Centro do detalhe, em frações da imagem. */
  x: number
  y: number
}

export const DETAIL_CENTER = { x: 0.5, y: 0.5 } as const

const along = (center: number, room: number, length: number): number => Math.min(length - room, Math.max(0, Math.round(center * length - room / 2)))

/** A parte do resultado mostrada, em pixels inteiros, sempre dentro dele. */
export function detailArea(size: Dimensions, view: DetailView): PixelArea {
  const width = Math.max(1, Math.min(size.width, Math.round(view.width)))
  const height = Math.max(1, Math.min(size.height, Math.round(view.height)))
  return { x: along(view.x, width, size.width), y: along(view.y, height, size.height), width, height }
}

/** O centro levado para dentro dos limites: arrastar além da borda não guarda sobra para a volta. */
export function clampCenter(center: { x: number; y: number }, size: Dimensions, room: Dimensions): { x: number; y: number } {
  const clamp = (value: number, share: number) => (share >= 1 ? 0.5 : Math.min(1 - share / 2, Math.max(share / 2, value)))
  return { x: clamp(center.x, room.width / size.width), y: clamp(center.y, room.height / size.height) }
}
