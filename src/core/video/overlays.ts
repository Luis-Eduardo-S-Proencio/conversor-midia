/**
 * Editar vídeo: o que vai por cima do quadro além dos textos — a marca d'água de texto, as legendas de um arquivo SRT
 * ou VTT e as imagens (um logo, uma figurinha). As contas e o desenho são os mesmos na prévia e no Worker, como os das
 * ferramentas Marca d'água e Adicionar legendas. Funções puras: o canvas vem de fora.
 */
import type { TimeRange } from '../audio/ranges'
import type { Dimensions } from '../image/resize'
import type { Cue } from './subtitles'
import { TEXT_FONTS, fontOf, type TextCanvas, type TextFontId } from './text'

/** O canvas que desenha por cima: o dos textos e mais o necessário para imagens e tarjas. */
export interface OverlayCanvas extends TextCanvas {
  globalAlpha: number
  fillRect(x: number, y: number, width: number, height: number): void
}

/* Lugar */

export type OverlayPlace = 'bottom-right' | 'bottom-left' | 'bottom-center' | 'middle-center' | 'top-right' | 'top-left' | 'top-center'

export const OVERLAY_PLACES: readonly { value: OverlayPlace; label: string }[] = [
  { value: 'bottom-right', label: 'Embaixo, à direita' },
  { value: 'bottom-left', label: 'Embaixo, à esquerda' },
  { value: 'bottom-center', label: 'Embaixo, no centro' },
  { value: 'middle-center', label: 'No centro' },
  { value: 'top-right', label: 'Em cima, à direita' },
  { value: 'top-left', label: 'Em cima, à esquerda' },
  { value: 'top-center', label: 'Em cima, no centro' },
]

const PLACES = new Set(OVERLAY_PLACES.map((place) => place.value))

/** Canto de cima à esquerda de algo de `size` no lugar pedido, com margem de 3% do lado menor do quadro. */
export function placeAt(place: OverlayPlace, size: Dimensions, frame: Dimensions): { x: number; y: number } {
  const margin = Math.round(Math.min(frame.width, frame.height) * 0.03)
  const [vertical, horizontal] = place.split('-')
  const x = horizontal === 'left' ? margin : horizontal === 'right' ? frame.width - margin - size.width : (frame.width - size.width) / 2
  const y = vertical === 'top' ? margin : vertical === 'bottom' ? frame.height - margin - size.height : (frame.height - size.height) / 2
  return { x, y }
}

/** Cantos por ordem de preferência para o que entra por cima do vídeo. */
const CORNERS: readonly OverlayPlace[] = ['bottom-right', 'top-right', 'top-left', 'bottom-left']

/** O primeiro canto livre: uma imagem e a marca d'água não começam uma sobre a outra. */
export const freeCorner = (taken: readonly OverlayPlace[]): OverlayPlace => CORNERS.find((corner) => !taken.includes(corner)) ?? 'bottom-right'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const HEX = /^#[0-9a-f]{6}$/i
const FONT_IDS = new Set<string>(TEXT_FONTS.map((font) => font.id))
const finite = (...values: unknown[]) => values.every((value) => typeof value === 'number' && Number.isFinite(value))

/* Marca d'água de texto */

export interface VideoMark {
  text: string
  font: TextFontId
  color: string
  /** Largura da marca, em % da largura do quadro (5 a 100). */
  scale: number
  /** Em % (10 a 100). */
  opacity: number
  place: OverlayPlace
}

export const MARK_DEFAULTS: VideoMark = { text: '@seuperfil', font: 'inter', color: '#ffffff', scale: 25, opacity: 80, place: 'bottom-right' }
export const MARK_LIMITS = { maxLength: 60, scale: { min: 5, max: 100 }, opacity: { min: 10, max: 100 } } as const

/** A marca no quadro: a letra que faz o texto ter a largura pedida, e a caixa dela. */
export function markLayout(mark: VideoMark, frame: Dimensions, measure: (text: string, font: string) => number) {
  const face = fontOf(mark.font)
  const css = (size: number) => `${face.weight ?? 700} ${size}px ${face.family}`
  const width = Math.round((frame.width * mark.scale) / 100)
  const size = Math.max(8, (100 * width) / Math.max(1, measure(mark.text, css(100))))
  const box = { width: Math.ceil(width + size * 0.4), height: Math.ceil(size * 1.5) }
  return { font: css(size), size, ...box, ...placeAt(mark.place, box, frame) }
}

/** Desenha a marca. `blur` é a escala da sombra (o canvas da prévia é menor que o quadro do arquivo). */
export function drawMark(context: OverlayCanvas, mark: VideoMark, layout: ReturnType<typeof markLayout>, blur = 1) {
  context.save()
  context.globalAlpha = mark.opacity / 100
  context.font = layout.font
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.shadowColor = 'rgb(0 0 0 / 0.5)'
  context.shadowBlur = layout.size * 0.12 * blur
  context.shadowOffsetX = 0
  context.shadowOffsetY = 0
  context.fillStyle = mark.color
  context.fillText(mark.text, layout.x + layout.width / 2, layout.y + layout.height / 2)
  context.restore()
}

export function sanitizeMark(mark: VideoMark | undefined): VideoMark | undefined {
  if (!mark || typeof mark !== 'object' || typeof mark.text !== 'string') return undefined
  const text = mark.text.slice(0, MARK_LIMITS.maxLength)
  if (!text.trim() || !FONT_IDS.has(mark.font) || !HEX.test(mark.color) || !PLACES.has(mark.place) || !finite(mark.scale, mark.opacity)) return undefined
  return { text, font: mark.font, color: mark.color, place: mark.place, scale: clamp(mark.scale, MARK_LIMITS.scale.min, MARK_LIMITS.scale.max), opacity: clamp(mark.opacity, MARK_LIMITS.opacity.min, MARK_LIMITS.opacity.max) }
}

/* Legendas */

export interface VideoSubtitles {
  /** Nome do arquivo de legenda. */
  name: string
  /** Em segundos do vídeo original, como os textos: cortar uma parte tira as legendas dela. */
  cues: Cue[]
  /** Segundos a mais (ou a menos) em todas. */
  shift: number
  /** Tamanho da letra, em % do lado menor do quadro (3 a 14). */
  size: number
  font: TextFontId
  color: string
  background: 'none' | 'box'
  position: 'bottom' | 'top'
}

export const SUBTITLE_DEFAULTS = { shift: 0, size: 6, font: 'inter', color: '#ffffff', background: 'none', position: 'bottom' } as const satisfies Omit<VideoSubtitles, 'name' | 'cues'>
export const SUBTITLE_LIMITS = { shift: 600, size: { min: 3, max: 14, step: 0.5 }, maxCues: 5000, maxLength: 500 } as const

/** As legendas que aparecem num instante do original. */
export function cuesAt(subtitles: Pick<VideoSubtitles, 'cues' | 'shift'>, sourceTime: number): Cue[] {
  const at = sourceTime - subtitles.shift
  return subtitles.cues.filter((cue) => at >= cue.start && at < cue.end)
}

/** Alguma legenda aparece num dos trechos (do original). */
export const subtitlesInRanges = (subtitles: Pick<VideoSubtitles, 'cues' | 'shift'>, ranges: readonly TimeRange[]) =>
  subtitles.cues.some((cue) => ranges.some((range) => cue.start + subtitles.shift < range.end && cue.end + subtitles.shift > range.start))

function wrapLines(context: OverlayCanvas, text: string, limit: number): string[] {
  return text.split('\n').flatMap((line) => {
    const out: string[] = []
    let current = ''
    for (const word of line.split(' ')) {
      const next = current === '' ? word : `${current} ${word}`
      if (current !== '' && context.measureText(next).width > limit) {
        out.push(current)
        current = word
      } else current = next
    }
    return [...out, current]
  })
}

/** Desenha as legendas do instante, centradas embaixo (ou em cima), com contorno ou tarja. */
export function drawSubtitles(context: OverlayCanvas, subtitles: VideoSubtitles, cues: readonly Cue[], frame: Dimensions) {
  if (cues.length === 0) return
  const { width, height } = frame
  const face = fontOf(subtitles.font)
  const letter = Math.max(10, (Math.min(width, height) * subtitles.size) / 100)
  context.save()
  context.font = `${face.weight ?? 600} ${letter}px ${face.family}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const lines = cues.flatMap((cue) => wrapLines(context, cue.text, width * 0.9))
  const step = letter * 1.3
  const margin = height * 0.06
  const top = subtitles.position === 'top' ? margin + step / 2 : height - margin - step * (lines.length - 0.5)
  for (const [index, line] of lines.entries()) {
    const y = top + index * step
    if (subtitles.background === 'box') {
      const box = context.measureText(line).width + letter * 0.7
      context.fillStyle = 'rgb(0 0 0 / 0.65)'
      context.fillRect((width - box) / 2, y - step / 2, box, step)
    } else {
      context.strokeStyle = '#000000'
      context.lineWidth = letter * 0.16
      context.lineJoin = 'round'
      context.strokeText(line, width / 2, y)
    }
    context.fillStyle = subtitles.color
    context.fillText(line, width / 2, y)
  }
  context.restore()
}

export function sanitizeSubtitles(subtitles: VideoSubtitles | undefined): VideoSubtitles | undefined {
  if (!subtitles || typeof subtitles !== 'object' || !Array.isArray(subtitles.cues)) return undefined
  const { shift, size, font, color, background, position } = subtitles
  if (!finite(shift, size) || !FONT_IDS.has(font) || !HEX.test(color) || !['none', 'box'].includes(background) || !['bottom', 'top'].includes(position)) return undefined
  const cues = subtitles.cues.slice(0, SUBTITLE_LIMITS.maxCues).flatMap((cue) => {
    if (!finite(cue?.start, cue?.end) || cue.end <= cue.start || typeof cue.text !== 'string' || !cue.text.trim()) return []
    return [{ start: cue.start, end: cue.end, text: cue.text.slice(0, SUBTITLE_LIMITS.maxLength) }]
  })
  if (cues.length === 0) return undefined
  return {
    name: typeof subtitles.name === 'string' ? subtitles.name.slice(0, 200) : '',
    cues,
    shift: clamp(shift, -SUBTITLE_LIMITS.shift, SUBTITLE_LIMITS.shift),
    size: clamp(size, SUBTITLE_LIMITS.size.min, SUBTITLE_LIMITS.size.max),
    font,
    color,
    background,
    position,
  }
}

/* Imagens */

export interface VideoImage {
  id: number
  file: Blob
  name: string
  /** Medidas da imagem, em pixels. */
  width: number
  height: number
  /** Largura, em % da largura do quadro (5 a 100). */
  scale: number
  /** Em % (10 a 100). */
  opacity: number
  place: OverlayPlace
  /** Quando aparece, em segundos do vídeo original; `null`: o vídeo todo. */
  range: TimeRange | null
}

export const IMAGE_DEFAULTS = { scale: 25, opacity: 100, place: 'bottom-right' } as const satisfies Pick<VideoImage, 'scale' | 'opacity' | 'place'>
export const IMAGE_LIMITS = { maxImages: 10, scale: { min: 5, max: 100 }, opacity: { min: 10, max: 100 } } as const

/** A imagem aparece num instante do original. */
export const imageShownAt = (image: Pick<VideoImage, 'range'>, sourceTime: number) => !image.range || (sourceTime >= image.range.start && sourceTime < image.range.end)

/** Onde a imagem fica no quadro. */
export function imageBox(image: Pick<VideoImage, 'width' | 'height' | 'scale' | 'place'>, frame: Dimensions) {
  const width = Math.max(1, Math.round((frame.width * image.scale) / 100))
  const height = Math.max(1, Math.round((width * image.height) / Math.max(1, image.width)))
  return { width, height, ...placeAt(image.place, { width, height }, frame) }
}

/** Desenha a imagem (já decodificada) no lugar dela. */
export function drawImage<T>(context: OverlayCanvas & { drawImage(image: T, x: number, y: number, width: number, height: number): void }, bitmap: T, image: VideoImage, frame: Dimensions) {
  const box = imageBox(image, frame)
  context.save()
  context.globalAlpha = image.opacity / 100
  context.drawImage(bitmap, box.x, box.y, box.width, box.height)
  context.restore()
}

export function sanitizeImages(images: readonly VideoImage[] | undefined, duration: number): VideoImage[] {
  if (!Array.isArray(images)) return []
  return images.slice(0, IMAGE_LIMITS.maxImages).flatMap((image) => {
    if (!(image?.file instanceof Blob) || !Number.isInteger(image.id) || !finite(image.width, image.height, image.scale, image.opacity) || image.width < 1 || image.height < 1 || !PLACES.has(image.place)) return []
    let range: TimeRange | null = null
    if (image.range !== null) {
      if (!finite(image.range?.start, image.range?.end)) return []
      range = { start: clamp(image.range.start, 0, duration), end: clamp(image.range.end, 0, duration) }
      if (range.end - range.start <= 0) return []
    }
    return [{ ...image, name: String(image.name).slice(0, 200), scale: clamp(image.scale, IMAGE_LIMITS.scale.min, IMAGE_LIMITS.scale.max), opacity: clamp(image.opacity, IMAGE_LIMITS.opacity.min, IMAGE_LIMITS.opacity.max), range }]
  })
}

/** As imagens que aparecem em algum dos trechos (do original). */
export const imagesInRanges = (images: readonly VideoImage[], ranges: readonly TimeRange[]) =>
  images.filter((image) => !image.range || ranges.some((range) => image.range && image.range.start < range.end && image.range.end > range.start))
