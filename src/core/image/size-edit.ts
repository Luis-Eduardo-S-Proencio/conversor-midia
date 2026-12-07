/**
 * Tamanho da foto no Editar imagem: porcentagem, pixels ou as medidas de uma rede social. Os campos guardam o
 * texto digitado; aqui ele é conferido e vira medidas. Funções puras: sem React nem DOM.
 */
import { centeredAspectCrop, type CropRect } from './crop'
import { IMAGE_LIMITS } from './inspect'
import { MAX_OUTPUT_SIDE, resizedDimensions, type Dimensions, type ResizeRequest } from './resize'
import { socialPreset } from './social'

export type SizeMode = 'original' | 'percent' | 'pixels' | 'social'
export type SizeField = 'width' | 'height'
export type SocialFit = 'cover' | 'contain' | 'blur'

export interface SizeEdit {
  mode: SizeMode
  percent: number
  /** Texto dos campos de pixels, só com algarismos (vazio = não informado). */
  width: string
  height: string
  keepRatio: boolean
  preset: string
  fit: SocialFit
  /** Fundo em volta da foto inteira ("#rrggbb"). */
  color: string
}

export const ORIGINAL_SIZE: SizeEdit = { mode: 'original', percent: 50, width: '', height: '', keepRatio: true, preset: 'ig-post', fit: 'cover', color: '#ffffff' }

/** Só reduz: ampliar é do Melhorar imagem. Passos de 5% facilitam acertar 25%, 50% e 75%. */
export const PERCENT_RANGE = { min: 10, max: 90, step: 5 } as const

export interface SizeError {
  message: string
  fields: readonly SizeField[]
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Onde a foto entra: a parte dela que aparece, o quadro e o lugar da foto nele. */
export interface Placement {
  crop: CropRect
  content: Dimensions
  picture: Rect
}

type PixelResult = { status: 'ok'; request: ResizeRequest } | ({ status: 'missing' | 'wrong' } & SizeError)

const megapixels = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const FIELDS: readonly SizeField[] = ['width', 'height']

/** `undefined`: campo vazio; `null`: valor que não serve. */
function parse(text: string): number | undefined | null {
  if (text === '') return undefined
  const value = /^\d+$/.test(text) ? Number(text) : Number.NaN
  return value >= 1 && value <= MAX_OUTPUT_SIDE ? value : null
}

function pixelRequest(size: SizeEdit): PixelResult {
  const width = parse(size.width)
  const height = parse(size.height)
  if (width === null || height === null) return { status: 'wrong', message: `Use um valor de 1 a ${MAX_OUTPUT_SIDE} px.`, fields: FIELDS.filter((field) => parse(size[field]) === null) }
  const empty = FIELDS.filter((field) => size[field] === '')
  if (size.keepRatio) {
    if (empty.length === 2) return { status: 'missing', message: 'Preencha a largura, a altura ou as duas.', fields: empty }
    return { status: 'ok', request: { mode: 'fit', width, height } }
  }
  if (width === undefined || height === undefined) return { status: 'missing', message: 'Sem manter a proporção, preencha a largura e a altura.', fields: empty }
  if (width * height > IMAGE_LIMITS.maxPixels) {
    const [asked, limit] = [width * height, IMAGE_LIMITS.maxPixels].map((value) => megapixels.format(value / 1_000_000))
    return { status: 'wrong', message: `O resultado teria ${asked} megapixels; o limite é ${limit}. Diminua a largura ou a altura.`, fields: FIELDS }
  }
  return { status: 'ok', request: { mode: 'exact', width, height } }
}

/** Por que o tamanho não serve para exportar; `null` quando serve. */
export function sizeProblem(size: SizeEdit): string | null {
  if (size.mode !== 'pixels') return null
  const result = pixelRequest(size)
  return result.status === 'ok' ? null : result.message
}

/** Valor errado aparece já ao digitar; campo vazio, só ao exportar (a pessoa ainda vai preencher). */
export function sizeError(size: SizeEdit): SizeError | undefined {
  if (size.mode !== 'pixels') return undefined
  const result = pixelRequest(size)
  return result.status === 'wrong' ? result : undefined
}

const whole = (crop: CropRect, content: Dimensions): Placement => ({ crop, content, picture: { x: 0, y: 0, ...content } })

function socialPlacement(crop: CropRect, { preset, fit }: SizeEdit): Placement {
  const { width, height } = socialPreset(preset)
  if (fit === 'cover') {
    const inner = centeredAspectCrop(crop, width / height)
    return whole({ ...inner, x: crop.x + inner.x, y: crop.y + inner.y }, { width, height })
  }
  const scale = Math.min(width / crop.width, height / crop.height)
  const size = { width: Math.max(1, Math.round(crop.width * scale)), height: Math.max(1, Math.round(crop.height * scale)) }
  return { crop, content: { width, height }, picture: { x: Math.round((width - size.width) / 2), y: Math.round((height - size.height) / 2), ...size } }
}

/** Onde a área recortada entra no arquivo. Com campos por acertar, fica do tamanho dela. */
export function placeInSize(crop: CropRect, size: SizeEdit): Placement {
  const area: Dimensions = { width: crop.width, height: crop.height }
  switch (size.mode) {
    case 'original':
      return whole(crop, area)
    case 'percent':
      return whole(crop, resizedDimensions(area, { mode: 'percent', percent: size.percent }))
    case 'pixels': {
      const result = pixelRequest(size)
      return whole(crop, result.status === 'ok' ? resizedDimensions(area, result.request) : area)
    }
    case 'social':
      return socialPlacement(crop, size)
  }
}
