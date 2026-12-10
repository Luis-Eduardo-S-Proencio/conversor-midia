/**
 * Marca d'água do Editar imagem: medidas e lugar de cada carimbo no quadro (a foto sem a moldura), iguais na prévia
 * da tela e no arquivo do Worker. Funções puras: quem desenha mede o texto (ou lê o logo) e passa a proporção dele.
 */
import type { WatermarkEdit } from './photo-edit'
import type { Dimensions } from './resize'

export interface Point {
  x: number
  y: number
}

/** Distância mínima até a borda, em parte do lado menor do quadro. */
export const WATERMARK_MARGIN = 0.03

export interface Stamp {
  /** O carimbo sem a inclinação, em pixels do quadro. */
  width: number
  height: number
  /** A caixa em volta dele já inclinado. */
  boxWidth: number
  boxHeight: number
}

type StampEdit = Pick<WatermarkEdit, 'scale' | 'keepRatio' | 'stretch' | 'rotation'>

/** `natural`: altura ÷ largura do texto medido ou do logo, sem esticar. */
export function stampSize(area: Dimensions, edit: StampEdit, natural: number): Stamp {
  const width = Math.max(1, (area.width * edit.scale) / 100)
  const height = Math.max(1, width * natural * (edit.keepRatio ? 1 : edit.stretch / 100))
  const angle = (edit.rotation * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
  return { width, height, boxWidth: cos * width + sin * height, boxHeight: sin * width + cos * height }
}

const marginOf = (area: Dimensions) => Math.min(area.width, area.height) * WATERMARK_MARGIN

/** O espaço livre numa direção: de onde o centro pode ir até onde pode ir. `null` quando o carimbo não cabe. */
function track(size: number, box: number, margin: number): { start: number; room: number } | null {
  const room = size - margin * 2 - box
  return room > 0 ? { start: margin + box / 2, room } : null
}

/** Centro do carimbo posto uma vez só (`x` e `y` de 0 a 100 no espaço livre). Maior que o quadro, fica no meio. */
export function stampCenter(area: Dimensions, place: Pick<WatermarkEdit, 'x' | 'y'>, stamp: Stamp): Point {
  const margin = marginOf(area)
  const along = (size: number, box: number, share: number) => {
    const free = track(size, box, margin)
    return free ? free.start + (Math.min(100, Math.max(0, share)) / 100) * free.room : size / 2
  }
  return { x: along(area.width, stamp.boxWidth, place.x), y: along(area.height, stamp.boxHeight, place.y) }
}

/** O inverso, ao arrastar: o centro pedido vira `x` e `y`, sem sair do espaço livre. */
export function placeFromCenter(area: Dimensions, stamp: Stamp, center: Point): Pick<WatermarkEdit, 'x' | 'y'> {
  const margin = marginOf(area)
  const share = (size: number, box: number, at: number) => {
    const free = track(size, box, margin)
    return free ? Math.min(100, Math.max(0, ((at - free.start) / free.room) * 100)) : 50
  }
  return { x: share(area.width, stamp.boxWidth, center.x), y: share(area.height, stamp.boxHeight, center.y) }
}

/** Repetida pela foto toda: fileiras desencontradas, com folga entre os carimbos. */
export function tileCenters(area: Dimensions, stamp: Stamp): Point[] {
  const centers: Point[] = []
  const { boxWidth, boxHeight } = stamp
  for (let row = 0, y = boxHeight * 0.8; y < area.height + boxHeight; row += 1, y += boxHeight * 1.8) {
    for (let x = row % 2 === 0 ? boxWidth * 0.7 : 0; x < area.width + boxWidth; x += boxWidth * 1.4) centers.push({ x, y })
  }
  return centers
}

/** Os atalhos de lugar (`x`, `y`) e o nome de cada um. */
export const WATERMARK_PLACES: ReadonlyArray<{ x: number; y: number; label: string }> = [
  { x: 0, y: 0, label: 'Em cima, à esquerda' },
  { x: 50, y: 0, label: 'Em cima, no centro' },
  { x: 100, y: 0, label: 'Em cima, à direita' },
  { x: 0, y: 50, label: 'No meio, à esquerda' },
  { x: 50, y: 50, label: 'No centro' },
  { x: 100, y: 50, label: 'No meio, à direita' },
  { x: 0, y: 100, label: 'Embaixo, à esquerda' },
  { x: 50, y: 100, label: 'Embaixo, no centro' },
  { x: 100, y: 100, label: 'Embaixo, à direita' },
]
