/**
 * Um lugar livre para o número da página. A faixa da borda é desenhada e reduzida a uma grade de quadradinhos com e
 * sem tinta; onde o número cairia sobre o conteúdo, ele chega mais perto ou mais longe da borda até caber.
 */
import { textRuns, type Measure, type Size, type TextStamp } from './stamps'

/** A faixa junto à borda, em quadradinhos: 1 onde há algo desenhado. A linha 0 é a que encosta na borda. */
export interface InkBand {
  columns: number
  rows: number
  /** Lado do quadradinho, em pontos. */
  cell: number
  ink: Uint8Array
}

/** Distância mínima da borda: menos do que isto, muitas impressoras cortam. */
const MIN_MARGIN = 10
/** Até onde o número pode se afastar da borda, além da distância pedida. */
const MAX_SHIFT = 24
const STEP = 2
/** Folga em volta do número. */
const PAD = 1.5

/** Altura da faixa que interessa para este carimbo. */
export const bandDepth = (stamp: Pick<TextStamp, 'margin' | 'size'>): number => stamp.margin + MAX_SHIFT + stamp.size * 1.3 + PAD

/** Da imagem da faixa (RGBA, com a linha 0 no alto) à grade. O fundo é a cor que mais aparece: papel colorido não é conteúdo. */
export function inkBand(pixels: Uint8ClampedArray, width: number, height: number, scale: number, edge: 'top' | 'bottom', cell = 2): InkBand {
  const counts = new Map<number, number>()
  let background = 0
  let most = 0
  for (let at = 0; at < pixels.length; at += 4) {
    // Em 16 tons por cor: o ruído de um papel escaneado conta como um fundo só.
    const key = (((pixels[at] ?? 0) >> 4) << 8) | (((pixels[at + 1] ?? 0) >> 4) << 4) | ((pixels[at + 2] ?? 0) >> 4)
    const count = (counts.get(key) ?? 0) + 1
    counts.set(key, count)
    if (count > most) {
      most = count
      background = at
    }
  }
  const [r = 255, g = 255, b = 255] = pixels.slice(background, background + 3)
  const side = cell * scale
  const columns = Math.max(1, Math.ceil(width / side))
  const rows = Math.max(1, Math.ceil(height / side))
  const ink = new Uint8Array(columns * rows)
  for (let y = 0; y < height; y += 1) {
    const row = Math.min(rows - 1, Math.floor((edge === 'top' ? y : height - 1 - y) / side))
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4
      if (Math.max(Math.abs((pixels[at] ?? 0) - r), Math.abs((pixels[at + 1] ?? 0) - g), Math.abs((pixels[at + 2] ?? 0) - b)) > 48) ink[row * columns + Math.min(columns - 1, Math.floor(x / side))] = 1
    }
  }
  return { columns, rows, cell, ink }
}

/** Há algo desenhado neste retângulo? `from` e `to` são distâncias da borda, em pontos. */
function occupied({ columns, rows, cell, ink }: InkBand, x0: number, x1: number, from: number, to: number): boolean {
  for (let row = Math.max(0, Math.floor(from / cell)); row <= Math.min(rows - 1, Math.floor(to / cell)); row += 1) {
    for (let column = Math.max(0, Math.floor(x0 / cell)); column <= Math.min(columns - 1, Math.floor(x1 / cell)); column += 1) if (ink[row * columns + column]) return true
  }
  return false
}

/** A distância da borda em que o número da `index`-ésima página cabe sem cobrir nada, a mais próxima da pedida; `null` se não há. */
export function freeMargin(stamp: TextStamp, index: number, page: Size, band: InkBand, measure: Measure): number | null {
  const fits = (margin: number) =>
    textRuns({ ...stamp, margin, margins: undefined }, index, page, measure).every((run) => {
      const width = measure(run.text, stamp.size)
      const [low, high] = [run.y - stamp.size * 0.22 - PAD, run.y + stamp.size * 0.76 + PAD]
      const top = stamp.items[0]?.vertical === 'top'
      return !occupied(band, run.x - PAD, run.x + width + PAD, top ? page.height - high : low, top ? page.height - low : high)
    })
  if (fits(stamp.margin)) return stamp.margin
  for (let shift = STEP; shift <= Math.max(MAX_SHIFT, stamp.margin - MIN_MARGIN); shift += STEP) {
    if (stamp.margin - shift >= MIN_MARGIN && fits(stamp.margin - shift)) return stamp.margin - shift
    if (shift <= MAX_SHIFT && fits(stamp.margin + shift)) return stamp.margin + shift
  }
  return null
}
