import type { ImageKind } from '../../../core/image/analysis'
import { MAX_IMPROVED_LABEL, autoFactor, fitsImproved, isImproveIdle, type ImproveRequest, type ImproveSettings } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import type { TextureChoice } from '../../../core/image/restore'
import type { BatchLabels } from '../shared/constants'
import type { SaveFormat } from '../shared/save-format'

export const IMPROVE_LABELS: BatchLabels = { action: 'Melhorar', progress: 'Melhorando', done: 'melhorada', noun: 'Melhoria' }

export const IMPROVE_ZIP_NAME = 'imagens-melhoradas.zip'

/** Por onde começar: as opções já ajustadas para o que a pessoa procura. */
export type ImproveMode = 'auto' | 'sharpen' | 'denoise' | 'upscale'

export const IMPROVE_MODES: ReadonlyArray<{ value: ImproveMode; label: string }> = [
  { value: 'auto', label: 'Automático' },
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
export const parseImproveMode = (text: string | null): ImproveMode => MODE_IN_ADDRESS.get(text) ?? 'auto'

export type FactorChoice = 'auto' | '1' | '1.5' | '2' | '3' | '4'

export const FACTORS: ReadonlyArray<{ value: FactorChoice; label: string }> = [
  { value: 'auto', label: 'Automático' },
  { value: '1', label: 'Original' },
  { value: '1.5', label: '1,5×' },
  { value: '2', label: '2×' },
  { value: '3', label: '3×' },
  { value: '4', label: '4×' },
]

/** Como melhorar: pelos modelos de inteligência artificial (padrão) ou por cálculo, sem baixar nada. */
export type UpscaleMethod = 'ai' | 'math'

export const UPSCALE_METHODS: ReadonlyArray<{ value: UpscaleMethod; label: string }> = [
  { value: 'ai', label: 'Inteligência artificial' },
  { value: 'math', label: 'Cálculo' },
]

export type KindChoice = 'auto' | ImageKind

export const KINDS: ReadonlyArray<{ value: KindChoice; label: string }> = [
  { value: 'auto', label: 'Automático' },
  { value: 'photo', label: 'Foto' },
  { value: 'drawing', label: 'Desenho ou texto' },
]

export const TEXTURES: ReadonlyArray<{ value: TextureChoice; label: string }> = [
  { value: 'auto', label: 'Automática' },
  { value: 'keep', label: 'Preservar' },
  { value: 'smooth', label: 'Suavizar' },
]

/** As forças do cálculo: medidas na imagem ou escolhidas nos controles. */
export type AdjustChoice = 'auto' | 'manual'

export const ADJUSTS: ReadonlyArray<{ value: AdjustChoice; label: string }> = [
  { value: 'auto', label: 'Automáticos' },
  { value: 'manual', label: 'Manuais' },
]

export interface ImproveOptionValues {
  method: UpscaleMethod
  /** Com a inteligência artificial. */
  kind: KindChoice
  texture: TextureChoice
  /** Nitidez depois do modelo, em porcentagem. */
  extra: number
  /** Corrigir cor e luz: com a inteligência artificial e nos ajustes automáticos do cálculo. */
  tone: boolean
  /** Com o cálculo. */
  adjust: AdjustChoice
  /** Porcentagens. */
  sharpen: number
  radius: number
  denoise: number
  factor: FactorChoice
  crisp: number
  format: SaveFormat
  quality: number
}

const NOTHING: ImproveOptionValues = { method: 'ai', kind: 'auto', texture: 'auto', extra: 0, tone: false, adjust: 'manual', sharpen: 0, radius: 2, denoise: 0, factor: '1', crisp: 40, format: 'same', quality: 95 }

export const DEFAULT_QUALITY = NOTHING.quality

type Preset = Pick<ImproveOptionValues, 'adjust' | 'sharpen' | 'denoise' | 'factor' | 'texture' | 'tone'>

/** O que cada começo liga; o resto fica desligado. Formato e qualidade continuam os escolhidos. */
const PRESETS: Record<ImproveMode, Preset> = {
  auto: { adjust: 'auto', sharpen: 100, denoise: 0, factor: 'auto', texture: 'auto', tone: true },
  sharpen: { adjust: 'manual', sharpen: 100, denoise: 0, factor: '1', texture: 'auto', tone: false },
  denoise: { adjust: 'manual', sharpen: 0, denoise: 50, factor: '1', texture: 'smooth', tone: false },
  upscale: { adjust: 'manual', sharpen: 0, denoise: 0, factor: '2', texture: 'auto', tone: false },
}

export const presetFor = (mode: ImproveMode): Preset => PRESETS[mode]

export const improveDefaults = (mode: ImproveMode): ImproveOptionValues => ({ ...NOTHING, ...PRESETS[mode] })

/** Quantas vezes maior esta imagem sai. */
export const factorFor = (factor: FactorChoice, image: Dimensions): number => (factor === 'auto' ? autoFactor(image) : Number(factor))

/** As forças escolhidas nos controles do cálculo. */
export const improveSettings = ({ sharpen, radius, denoise, factor, crisp }: ImproveOptionValues, image: Dimensions): ImproveSettings => ({
  sharpen: sharpen / 100,
  radius,
  denoise: denoise / 100,
  factor: factorFor(factor, image),
  crisp: crisp / 100,
})

/** O pedido do cálculo: as forças escolhidas ou, no automático, as que o Worker tirar da imagem. */
export const improveRequest = (values: ImproveOptionValues, image: Dimensions): ImproveRequest =>
  values.adjust === 'auto' ? { auto: true, factor: factorFor(values.factor, image), tone: values.tone } : improveSettings(values, image)

/** O que falta para começar. */
export function improveProblem(values: ImproveOptionValues, images: readonly Dimensions[]): string | undefined {
  if (!improvesWithAi(values) && values.adjust === 'manual' && (images.length === 0 || images.every((image) => isImproveIdle(improveSettings(values, image))))) {
    // Sem imagem aberta, o tamanho automático ainda não diz se vai ampliar.
    if (images.length > 0 || isImproveIdle(improveSettings(values, { width: 1, height: 1 }))) return 'Escolha a nitidez, a redução de ruído ou um tamanho maior.'
  }
  if (images.length > 0 && images.every((image) => !fitsImproved(image, factorFor(values.factor, image)))) return `Com este aumento, a imagem ultrapassaria ${MAX_IMPROVED_LABEL}, o máximo que um navegador consegue gerar. Escolha um aumento menor.`
  return undefined
}

/** Pelos modelos, em qualquer tamanho: no original, eles limpam e firmam os contornos, e o resultado é reduzido de volta. */
export const improvesWithAi = ({ method }: Pick<ImproveOptionValues, 'method'>): boolean => method === 'ai'
