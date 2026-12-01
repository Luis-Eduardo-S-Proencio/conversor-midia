import type { PdfElement } from '../../../core/pdf/elements'

let lastId = 0
export const newElementId = () => `elemento-${++lastId}`

const MIN_SIZE = 6

export type Handle = 'nw' | 'ne' | 'sw' | 'se'

/** Muda o tamanho pela alça; imagens e assinaturas mantêm a proporção. */
export function resizeElement(element: PdfElement, handle: Handle, dx: number, dy: number, keepRatio: boolean): PdfElement {
  const left = handle === 'nw' || handle === 'sw'
  const top = handle === 'nw' || handle === 'ne'
  let width = Math.max(MIN_SIZE, element.width + (left ? -dx : dx))
  let height = Math.max(MIN_SIZE, element.height + (top ? -dy : dy))
  if (keepRatio) {
    const ratio = element.width / Math.max(1, element.height)
    if (width / height > ratio) width = height * ratio
    else height = width / ratio
  }
  return { ...element, width, height, x: left ? element.x + element.width - width : element.x, y: top ? element.y + element.height - height : element.y }
}
