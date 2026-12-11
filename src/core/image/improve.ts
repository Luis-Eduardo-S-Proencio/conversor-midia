/** Melhorar imagem: o que se pede, as medidas do resultado e de que parte da foto sai cada pedaço dele. Sem canvas. */
import { DENOISE_REACH, sharpenReach } from './filters'
import { IMAGE_LIMITS } from './inspect'
import type { Dimensions } from './resize'

export interface ImproveSettings {
  /** Quanto ruído tirar, de 0 a 1. */
  denoise: number
  /** Quantas vezes maior (1: do mesmo tamanho). */
  factor: number
  /** Realce dos contornos a cada etapa da ampliação, de 0 a 1. */
  crisp: number
  /** Força da nitidez (0: sem). */
  sharpen: number
  /** Largura do contorno realçado pela nitidez, em pixels do resultado. */
  radius: number
}

export interface PixelArea {
  x: number
  y: number
  width: number
  height: number
}

/** Acima disto, nenhum navegador desenha o resultado (ver `IMAGE_LIMITS`). */
export const MAX_IMPROVED_PIXELS = IMAGE_LIMITS.maxPixels
/** "268 megapixels", para os avisos. */
export const MAX_IMPROVED_LABEL = `${Math.floor(MAX_IMPROVED_PIXELS / 1_000_000)} megapixels`

/** Nada a fazer: gravar de novo só tiraria qualidade. */
export const isImproveIdle = ({ denoise, factor, sharpen }: ImproveSettings): boolean => denoise <= 0 && factor <= 1 && sharpen <= 0

/** Etapas da ampliação, de até 2 vezes cada: contornos mais firmes que num passo só. */
export function upscaleSteps(factor: number): number[] {
  const steps: number[] = []
  for (let left = factor; left > 1.001; left /= Math.min(2, left)) steps.push(Math.min(2, left))
  return steps
}

/** Medidas do resultado, pela mesma conta das etapas. */
export function improvedSize({ width, height }: Dimensions, factor: number): Dimensions {
  return upscaleSteps(factor).reduce((size, step) => ({ width: Math.round(size.width * step), height: Math.round(size.height * step) }), { width, height })
}

export function fitsImproved(size: Dimensions, factor: number): boolean {
  const { width, height } = improvedSize(size, factor)
  return width * height <= MAX_IMPROVED_PIXELS
}

/** Pixels da foto, em volta de uma parte do resultado, que os filtros olham (com folga para a ampliação). */
const reach = ({ denoise, factor, sharpen, radius }: ImproveSettings): number => (denoise > 0 ? DENOISE_REACH : 0) + (factor > 1 ? 8 : 0) + (sharpen > 0 ? Math.ceil(sharpenReach(radius) / factor) : 0)

const evenDown = (value: number) => value - (value % 2)

/**
 * A parte da foto de que sai a parte \`area\` do resultado, com a folga dos filtros. Em medidas pares (menos na borda):
 * ampliadas 1,5 vez, continuam inteiras, e o pedaço cai no mesmo lugar da imagem inteira.
 */
export function improveSource(size: Dimensions, settings: ImproveSettings, area: PixelArea): PixelArea {
  const margin = reach(settings)
  const start = (at: number) => evenDown(Math.max(0, Math.floor(at / settings.factor) - margin))
  const end = (at: number, limit: number) => Math.min(limit, evenDown(Math.ceil(at / settings.factor) + margin + 1))
  const x = start(area.x)
  const y = start(area.y)
  return { x, y, width: end(area.x + area.width, size.width) - x, height: end(area.y + area.height, size.height) - y }
}
