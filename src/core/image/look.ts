/**
 * Cor da foto no Editar imagem: filtro e ajustes viram uma matriz só (a mesma conta do Editar vídeo), aplicada
 * uma vez por pixel. Funções puras: sem React nem DOM.
 */
import { IDENTITY, compose, filterMatrix, saturate, sepia, type ColorMatrix, type FilterId } from '../video/effects'

export interface PhotoAdjustments {
  /** De -100 a 100; 0 não muda. */
  exposure: number
  brightness: number
  contrast: number
  saturation: number
  temperature: number
  /** De 0 a 100. */
  grayscale: number
  sepia: number
}

export type AdjustmentKey = keyof PhotoAdjustments

export const NEUTRAL_ADJUSTMENTS: PhotoAdjustments = { exposure: 0, brightness: 0, contrast: 0, saturation: 0, temperature: 0, grayscale: 0, sepia: 0 }

export interface PhotoLook extends PhotoAdjustments {
  filter: FilterId
  /** Força do filtro, de 0 a 100. */
  intensity: number
}

export const NEUTRAL_LOOK: PhotoLook = { ...NEUTRAL_ADJUSTMENTS, filter: 'original', intensity: 100 }

/** Pontos de luz (EV) com o controle no fim. */
const EXPOSURE_STOPS = 2
/** Quanto o brilho soma e a temperatura desloca no fim do controle, em frações de 0 a 1. */
const BRIGHTNESS_LIFT = 128 / 255
const WARMTH_SHIFT = 40 / 255

const gain = (amount: number): ColorMatrix => [amount, 0, 0, 0, 0, amount, 0, 0, 0, 0, amount, 0]
const shift = (red: number, green: number, blue: number): ColorMatrix => [1, 0, 0, red, 0, 1, 0, green, 0, 0, 1, blue]

/** Afasta (acima de 1) ou aproxima os tons do cinza médio. */
function spread(amount: number): ColorMatrix {
  const offset = 0.5 - 0.5 * amount
  return [amount, 0, 0, offset, 0, amount, 0, offset, 0, 0, amount, offset]
}

const isIdentity = (matrix: ColorMatrix) => matrix.every((value, index) => Math.abs(value - (IDENTITY[index] ?? 0)) < 1e-6)

/** O filtro e, por cima, os ajustes; `null` quando nada muda a cor. */
export function lookMatrix(look: PhotoLook): ColorMatrix | null {
  const { exposure, brightness, contrast, saturation, temperature, grayscale } = look
  const warm = (temperature / 100) * WARMTH_SHIFT
  const lift = (brightness / 100) * BRIGHTNESS_LIFT
  const matrix = [
    filterMatrix(look.filter, look.intensity),
    gain(2 ** ((exposure / 100) * EXPOSURE_STOPS)),
    shift(lift, lift, lift),
    spread(contrast >= 0 ? 1 + (contrast / 100) * 1.5 : 1 + contrast / 100),
    shift(warm, 0, -warm),
    saturate((1 + saturation / 100) * (1 - grayscale / 100)),
    sepia(look.sepia / 100),
  ].reduce(compose, IDENTITY)
  return isIdentity(matrix) ? null : matrix
}

export const isAdjusted = (look: PhotoLook): boolean => Object.keys(NEUTRAL_ADJUSTMENTS).some((key) => look[key as AdjustmentKey] !== 0)
