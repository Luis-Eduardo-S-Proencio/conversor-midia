/**
 * Editar vídeo › Enquadramento: girar e espelhar, recortar e mudar a proporção do quadro (com o que sobra borrado,
 * numa cor ou cortado). Vale para o vídeo inteiro e para todos os vídeos abertos. As contas servem à prévia (CSS) e
 * ao Worker (canvas): o quadro chega em pé, é girado, recortado e encaixado no quadro do arquivo. Funções puras.
 */
import { UPRIGHT, applyStep, isUpright, orientationMatrix, orientedDimensions, type Matrix, type Orientation, type OrientationStep } from '../image/orientation'
import type { Dimensions } from '../image/resize'
import { encodableSize } from './crop'

export type FrameRatio = 'original' | '16:9' | '9:16' | '1:1' | '4:5'

/** O que sobra quando o vídeo não tem a proporção do quadro: o próprio vídeo borrado, uma cor, ou nada (o vídeo cobre o quadro e perde as pontas). */
export type FrameFill = 'blur' | 'color' | 'cover'

/** A área mantida, em frações do quadro já girado (de 0 a 1). */
export interface FrameCrop {
  x: number
  y: number
  width: number
  height: number
}

export interface VideoFrame {
  orientation: Orientation
  crop: FrameCrop | null
  ratio: FrameRatio
  fill: FrameFill
  /** Cor do fundo, com `fill` "color". */
  color: string
}

/** Como o Mudar proporção começava: fundo borrado, cor preta à mão. */
export const PLAIN_FRAME: VideoFrame = { orientation: UPRIGHT, crop: null, ratio: 'original', fill: 'blur', color: '#000000' }

export const FRAME_RATIOS: readonly { value: FrameRatio; label: string; hint: string }[] = [
  { value: 'original', label: 'Original', hint: 'A do vídeo (com vários, a do primeiro).' },
  { value: '16:9', label: '16:9', hint: 'YouTube e TV.' },
  { value: '9:16', label: '9:16', hint: 'Stories, Reels, TikTok e Shorts.' },
  { value: '1:1', label: '1:1', hint: 'Post quadrado.' },
  { value: '4:5', label: '4:5', hint: 'Post do Instagram.' },
]

export const FRAME_FILLS: readonly { value: FrameFill; label: string }[] = [
  { value: 'blur', label: 'Desfocado' },
  { value: 'color', label: 'Cor' },
  { value: 'cover', label: 'Cortar' },
]

/** Maior lado do quadro numa proporção nova, como no Mudar proporção. */
export const MAX_FRAME_SIDE = 1920

const FULL: FrameCrop = { x: 0, y: 0, width: 1, height: 1 }

/** Largura ÷ altura da proporção; `null` na original. */
export function ratioValue(ratio: FrameRatio): number | null {
  if (ratio === 'original') return null
  const [width = 1, height = 1] = ratio.split(':').map(Number)
  return width / height
}

const isFullCrop = (crop: FrameCrop | null) => !crop || (crop.x <= 1e-6 && crop.y <= 1e-6 && crop.width >= 1 - 1e-6 && crop.height >= 1 - 1e-6)

/** O que muda no quadro: girar ou espelhar, recortar, a proporção. */
export function frameChanges(frame: VideoFrame): ('rotate' | 'crop' | 'ratio')[] {
  const changes: ('rotate' | 'crop' | 'ratio')[] = []
  if (!isUpright(frame.orientation)) changes.push('rotate')
  if (!isFullCrop(frame.crop)) changes.push('crop')
  if (frame.ratio !== 'original') changes.push('ratio')
  return changes
}

/** O quadro muda o vídeo (precisa ser redesenhado). */
export const changesFrame = (frame: VideoFrame) => frameChanges(frame).length > 0

/** Medidas do vídeo girado e recortado (ainda sem a proporção nova). */
export function framedSize(source: Dimensions, frame: Pick<VideoFrame, 'orientation' | 'crop'>): Dimensions {
  const oriented = orientedDimensions(source, frame.orientation)
  const crop = frame.crop ?? FULL
  return { width: oriented.width * crop.width, height: oriented.height * crop.height }
}

const even = (value: number) => Math.max(2, 2 * Math.round(value / 2))

/**
 * Medidas do arquivo, pelo primeiro vídeo que toca. Na proporção original, as dele girado e recortado (pares). Numa
 * proporção nova, como no Mudar proporção: o quadro cresce até caber o vídeo inteiro (ou encolhe até ficar dentro
 * dele, cortando), com no máximo 1920 px no maior lado.
 */
export function outputSize(first: Dimensions, frame: VideoFrame): Dimensions {
  const content = framedSize(first, frame)
  const ratio = ratioValue(frame.ratio)
  if (ratio === null) return encodableSize({ width: Math.max(2, Math.round(content.width)), height: Math.max(2, Math.round(content.height)) })
  const source = content.width / content.height
  const width = frame.fill === 'cover' ? (source > ratio ? content.height * ratio : content.width) : source > ratio ? content.width : content.height * ratio
  const height = width / ratio
  const limit = Math.min(1, MAX_FRAME_SIDE / Math.max(width, height))
  return { width: even(width * limit), height: even(height * limit) }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Onde o vídeo (girado e recortado, nas medidas `content`) fica no quadro do arquivo: centrado, inteiro ("contain")
 * ou cobrindo tudo ("cover"). Com quase a mesma proporção (menos de 1% de diferença, como ao arredondar para lados
 * pares), ele estica um nada e cobre o quadro, sem fresta.
 */
export function contentBox(content: Dimensions, output: Dimensions, fit: 'contain' | 'cover'): Box {
  if (Math.abs(content.width / content.height / (output.width / output.height) - 1) < 0.01) return { x: 0, y: 0, ...output }
  const scale = (fit === 'cover' ? Math.max : Math.min)(output.width / content.width, output.height / content.height)
  const width = content.width * scale
  const height = content.height * scale
  return { x: (output.width - width) / 2, y: (output.height - height) / 2, width, height }
}

/** O vídeo deixa sobras no quadro (aparece o fundo). */
export const leavesRoom = (box: Box, output: Dimensions) => box.x > 0.5 || box.y > 0.5 || box.width < output.width - 1 || box.height < output.height - 1

/**
 * A matriz que leva o quadro em pé (`source`, como o vídeo aparece) a ocupar uma caixa de `size` com o canto em
 * (0, 0): gira e espelha, recorta e escala. No canvas, `transform(...matrix)` antes de desenhar o quadro em (0, 0)
 * nas medidas dele; na prévia, a mesma matriz em CSS, com origem no canto.
 */
export function frameMatrix(source: Dimensions, frame: Pick<VideoFrame, 'orientation' | 'crop'>, size: Dimensions): Matrix {
  const [a, b, c, d, e, f] = orientationMatrix(frame.orientation, source)
  const oriented = orientedDimensions(source, frame.orientation)
  const crop = frame.crop ?? FULL
  const cropX = crop.x * oriented.width
  const cropY = crop.y * oriented.height
  const sx = size.width / Math.max(1e-6, crop.width * oriented.width)
  const sy = size.height / Math.max(1e-6, crop.height * oriented.height)
  return [a * sx, b * sy, c * sx, d * sy, (e - cropX) * sx, (f - cropY) * sy]
}

/** Gira ou espelha o quadro: a área recortada vai junto (continua cobrindo a mesma parte do vídeo). */
export function turnFrame(frame: VideoFrame, step: OrientationStep): VideoFrame {
  const crop = frame.crop
  let next: FrameCrop | null = crop
  if (crop) {
    const { x, y, width, height } = crop
    if (step === 'rotate-right') next = { x: 1 - (y + height), y: x, width: height, height: width }
    else if (step === 'rotate-left') next = { x: y, y: 1 - (x + width), width: height, height: width }
    else if (step === 'flip-horizontal') next = { x: 1 - (x + width), y, width, height }
    else next = { x, y: 1 - (y + height), width, height }
  }
  return { ...frame, orientation: applyStep(frame.orientation, step), crop: next }
}

/* A área recortada em pixels do primeiro vídeo (os campos do Recortar) */

export interface PixelCrop {
  x: number
  y: number
  width: number
  height: number
}

/** A área em pixels do quadro girado de `size`. */
export function cropPixels(crop: FrameCrop | null, size: Dimensions): PixelCrop {
  const area = crop ?? FULL
  const x = Math.round(area.x * size.width)
  const y = Math.round(area.y * size.height)
  return { x, y, width: Math.round((area.x + area.width) * size.width) - x, height: Math.round((area.y + area.height) * size.height) - y }
}

/** A área em frações; o quadro inteiro vira `null` (sem recorte). */
export function cropFraction(crop: PixelCrop, size: Dimensions): FrameCrop | null {
  if (crop.x <= 0 && crop.y <= 0 && crop.width >= size.width && crop.height >= size.height) return null
  return { x: crop.x / size.width, y: crop.y / size.height, width: crop.width / size.width, height: crop.height / size.height }
}

/* Validação no Worker */

const HEX = /^#[0-9a-f]{6}$/i

/** O quadro como o Worker aceita; `null` com algo fora do lugar. */
export function sanitizeFrame(frame: VideoFrame | undefined): VideoFrame | null {
  if (frame === undefined) return PLAIN_FRAME
  if (typeof frame !== 'object' || frame === null) return null
  const { orientation, crop, ratio, fill, color } = frame
  const orientationOk = typeof orientation === 'object' && orientation !== null && [0, 1, 2, 3].includes(orientation.quarterTurns) && typeof orientation.mirrored === 'boolean'
  const ratioOk = FRAME_RATIOS.some((option) => option.value === ratio)
  const fillOk = FRAME_FILLS.some((option) => option.value === fill)
  if (!orientationOk || !ratioOk || !fillOk || typeof color !== 'string' || !HEX.test(color)) return null
  if (crop !== null) {
    const values = [crop?.x, crop?.y, crop?.width, crop?.height]
    const valid =
      values.every((value) => typeof value === 'number' && Number.isFinite(value)) &&
      crop.x >= 0 &&
      crop.y >= 0 &&
      crop.width > 0.001 &&
      crop.height > 0.001 &&
      crop.x + crop.width <= 1 + 1e-6 &&
      crop.y + crop.height <= 1 + 1e-6
    if (!valid) return null
  }
  return { orientation: { quarterTurns: orientation.quarterTurns, mirrored: orientation.mirrored }, crop: crop && { x: crop.x, y: crop.y, width: crop.width, height: crop.height }, ratio, fill, color }
}
