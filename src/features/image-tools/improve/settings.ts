import { MAX_IMPROVED_LABEL, fitsImproved, isImproveIdle, type ImproveSettings } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import type { BatchLabels } from '../shared/constants'
import type { SaveFormat } from '../shared/save-format'

export const IMPROVE_LABELS: BatchLabels = { action: 'Melhorar', progress: 'Melhorando', done: 'melhorada', noun: 'Melhoria' }

export const IMPROVE_ZIP_NAME = 'imagens-melhoradas.zip'

/** Por onde começar: as opções já ajustadas para o que a pessoa procura. */
export type ImproveMode = 'sharpen' | 'denoise' | 'upscale'

export const IMPROVE_MODES: ReadonlyArray<{ value: ImproveMode; label: string }> = [
  { value: 'sharpen', label: 'Nitidez' },
  { value: 'denoise', label: 'Reduzir ruído' },
  { value: 'upscale', label: 'Ampliar' },
]

const MODE_IN_ADDRESS: ReadonlyMap<string | null, ImproveMode> = new Map([
  ['nitidez', 'sharpen'],
  ['ruido', 'denoise'],
  ['ampliar', 'upscale'],
])

/** Pedido no endereço ("?modo=ampliar", de Ampliar imagem). */
export const parseImproveMode = (text: string | null): ImproveMode => MODE_IN_ADDRESS.get(text) ?? 'sharpen'

export type FactorChoice = '1' | '1.5' | '2' | '3' | '4'

export const FACTORS: ReadonlyArray<{ value: FactorChoice; label: string }> = [
  { value: '1', label: 'Original' },
  { value: '1.5', label: '1,5×' },
  { value: '2', label: '2×' },
  { value: '3', label: '3×' },
  { value: '4', label: '4×' },
]

/** Como ampliar: pelo modelo de inteligência artificial (padrão) ou por cálculo, sem baixar nada. */
export type UpscaleMethod = 'ai' | 'math'

export const UPSCALE_METHODS: ReadonlyArray<{ value: UpscaleMethod; label: string }> = [
  { value: 'ai', label: 'Inteligência artificial' },
  { value: 'math', label: 'Cálculo' },
]

export interface ImproveOptionValues {
  /** Porcentagens. */
  sharpen: number
  radius: number
  denoise: number
  factor: FactorChoice
  method: UpscaleMethod
  crisp: number
  format: SaveFormat
  quality: number
}

const NOTHING: ImproveOptionValues = { sharpen: 0, radius: 2, denoise: 0, factor: '1', method: 'ai', crisp: 40, format: 'same', quality: 92 }

export const DEFAULT_QUALITY = NOTHING.quality

/** O que cada começo liga; o resto fica desligado. Formato e qualidade continuam os escolhidos. */
const PRESETS: Record<ImproveMode, Pick<ImproveOptionValues, 'sharpen' | 'denoise' | 'factor'>> = {
  sharpen: { sharpen: 100, denoise: 0, factor: '1' },
  denoise: { sharpen: 0, denoise: 50, factor: '1' },
  upscale: { sharpen: 0, denoise: 0, factor: '2' },
}

export const presetFor = (mode: ImproveMode): Pick<ImproveOptionValues, 'sharpen' | 'denoise' | 'factor'> => PRESETS[mode]

export const improveDefaults = (mode: ImproveMode): ImproveOptionValues => ({ ...NOTHING, ...PRESETS[mode] })

export const improveSettings = ({ sharpen, radius, denoise, factor, crisp }: ImproveOptionValues): ImproveSettings => ({
  sharpen: sharpen / 100,
  radius,
  denoise: denoise / 100,
  factor: Number(factor),
  crisp: crisp / 100,
})

/** O que falta para começar. */
export function improveProblem(values: ImproveOptionValues, images: readonly Dimensions[]): string | undefined {
  const settings = improveSettings(values)
  if (isImproveIdle(settings)) return 'Escolha a nitidez, a redução de ruído ou um tamanho maior.'
  if (images.length > 0 && images.every((image) => !fitsImproved(image, settings.factor))) return `Com este aumento, a imagem ultrapassaria ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar. Escolha um aumento menor.`
  return undefined
}

/** Ampliar pelo modelo: só quando há aumento. Aí ele também tira o ruído, e o realce do cálculo não vale. */
export const upscalesWithAi = ({ method, factor }: Pick<ImproveOptionValues, 'method' | 'factor'>): boolean => method === 'ai' && factor !== '1'
