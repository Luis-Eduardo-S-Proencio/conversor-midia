/** Melhorar imagem: o que se pede, as medidas do resultado e de que parte da foto sai cada pedaço dele. Sem canvas. */
import type { ImageFeatures } from './analysis'
import { kindOf } from './analysis'
import { DENOISE_REACH, FLATTEN_REACH, sharpenReach } from './filters'
import { IMAGE_LIMITS } from './inspect'
import type { Dimensions } from './resize'
import type { ToneFix } from './tone'

export interface ImproveSettings {
  /** Quanto ruído tirar, de 0 a 1. */
  denoise: number
  /** Desenhos: diferença de cor que ainda é a mesma área chapada (0 a 255), para limpar a sujeira do JPG. */
  flatten?: number
  /** Quantas vezes maior (1: do mesmo tamanho). */
  factor: number
  /** Realce dos contornos a cada etapa da ampliação, de 0 a 1. */
  crisp: number
  /** Força da nitidez (0: sem). */
  sharpen: number
  /** Largura do contorno realçado pela nitidez, em pixels do resultado. */
  radius: number
  /** O realce não passa dos tons em volta: sem halo. */
  limited?: boolean
  /** Correção de cor e luz, no fim. */
  tone?: ToneFix
}

/** O pedido de quem deixa a ferramenta decidir: as forças saem das medidas da imagem, no Worker. */
export interface AutoImprove {
  auto: true
  factor: number
  /** Corrigir cor e luz, quando a foto precisa. */
  tone: boolean
}

export type ImproveRequest = ImproveSettings | AutoImprove

export const isAuto = (request: ImproveRequest): request is AutoImprove => 'auto' in request

/** Ruído medido que já se vê. Abaixo dele, tirar só custaria textura. */
const VISIBLE_NOISE = 1

/** Diferença de cor da sujeira que o JPG deixa em volta dos traços de um desenho. */
const JPEG_DIRT = 24

/** As forças do cálculo para esta imagem. O filtro mede o desvio em dobro (`measureImage` olha os blocos mais lisos). */
export function autoSettings(features: ImageFeatures, { factor }: AutoImprove, tone: ToneFix | null): ImproveSettings {
  const drawing = kindOf(features) === 'drawing'
  const { noise, stretch } = features
  const denoise = !drawing && noise > VISIBLE_NOISE ? Math.min(0.75, ((2 * noise) / 24) ** (2 / 3)) : 0
  return {
    denoise,
    ...(drawing && { flatten: JPEG_DIRT }),
    factor,
    crisp: drawing ? 0.9 : 0.6,
    // Com ruído, menos: o que sobrou dele voltaria a aparecer.
    sharpen: drawing ? 0.7 : Math.max(0.35, 0.9 - 0.12 * noise),
    // Esticada, a borda ocupa mais pixels.
    radius: Math.min(4, Math.max(1, Math.round((stretch * factor) / 2))),
    limited: true,
    ...(tone && !drawing && { tone }),
  }
}

/** Lado maior a que o tamanho automático chega: boa numa tela 2K e numa impressão pequena. */
const AUTO_SIDE = 2560
const AUTO_FACTORS = [4, 3, 2, 1.5] as const

/** Quanto ampliar quando a pessoa não escolhe: bastante numa imagem pequena, nada numa que já é grande. */
export const autoFactor = ({ width, height }: Dimensions): number => AUTO_FACTORS.find((factor) => Math.max(width, height) * factor <= AUTO_SIDE) ?? 1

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
const reach = ({ denoise, flatten, factor, sharpen, radius }: ImproveSettings): number => (flatten ? FLATTEN_REACH : 0) + (denoise > 0 ? DENOISE_REACH : 0) + (factor > 1 ? 8 : 0) + (sharpen > 0 ? Math.ceil(sharpenReach(radius) / factor) : 0)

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
