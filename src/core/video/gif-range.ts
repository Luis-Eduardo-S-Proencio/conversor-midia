/**
 * O trecho do Criar GIF na tela: durações prontas, mover, puxar as pontas e que parte do vídeo o filme mostra.
 * Funções puras: sem React nem DOM. A conferência dos campos digitados fica em `gif.ts`.
 */
import { MAX_GIF_SECONDS } from './gif'
import { MIN_TRIM_SECONDS, TIME_TOLERANCE, type TrimField, type TrimRange } from './trim'

/** Durações prontas, em segundos. A maior é o máximo do GIF. */
export const GIF_LENGTHS = [2, 3, 5, 10, MAX_GIF_SECONDS] as const

export type GifLength = (typeof GIF_LENGTHS)[number]

/** Com as pontas à mostra, o filme mostra no máximo isto: num vídeo longo, o trecho viraria um risco. */
export const MAX_FILM_SECONDS = 30

/** Com a moldura parada, ela ocupa o meio do filme, com esta sobra de cada lado (fração da largura). */
export const FRAME_MARGIN = 0.2

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Os campos mostram centésimos: guardar o mesmo evita que 15 segundos virem 15,01 ao arredondar as duas pontas. */
const toHundredths = (seconds: number) => Math.round(seconds * 100) / 100

export const rangeLength = ({ start, end }: TrimRange) => end - start

/** O trecho, com a mesma duração, começando em outro ponto. */
export function moveRange(range: TrimRange, start: number, duration: number): TrimRange {
  const length = Math.min(rangeLength(range), duration)
  const from = toHundredths(clamp(start, 0, duration - length))
  return { start: from, end: Math.min(duration, from + length) }
}

/** Uma ponta em outro ponto: não passa do vídeo, da outra ponta nem da duração máxima. */
export function moveEdge(range: TrimRange, edge: TrimField, time: number, duration: number): TrimRange {
  const { start, end } = range
  if (edge === 'start') return { start: toHundredths(clamp(time, Math.max(0, end - MAX_GIF_SECONDS), Math.max(0, end - MIN_TRIM_SECONDS))), end }
  const latest = Math.min(duration, start + MAX_GIF_SECONDS)
  return { start, end: Math.min(latest, toHundredths(clamp(time, start + MIN_TRIM_SECONDS, latest))) }
}

/** O trecho com uma duração pronta: o começo fica, a não ser que ela não caiba até o fim do vídeo. */
export const withLength = (range: TrimRange, length: number, duration: number): TrimRange => moveRange({ start: range.start, end: range.start + length }, range.start, duration)

export const fitsLength = (length: number, duration: number) => length <= duration + TIME_TOLERANCE

/** A duração pronta igual à do trecho, se houver. */
export const lengthOf = (range: TrimRange): GifLength | undefined => GIF_LENGTHS.find((length) => Math.abs(rangeLength(range) - length) <= TIME_TOLERANCE)

/** A parte do vídeo que o filme mostra: o começo (negativo, com a moldura parada no início do vídeo) e quantos segundos. */
export interface FilmView {
  from: number
  span: number
}

/** Moldura parada no meio, com o filme correndo por baixo. */
export function slidingView(range: TrimRange): FilmView {
  const span = rangeLength(range) / (1 - 2 * FRAME_MARGIN)
  return { from: range.start - span * FRAME_MARGIN, span }
}

/** Filme parado, com as pontas à mostra: só anda quando o trecho sairia dele. Longe dali, o trecho fica no meio. */
export function steadyView(from: number, range: TrimRange, duration: number): FilmView {
  const span = Math.min(duration, MAX_FILM_SECONDS)
  const away = range.end <= from || range.start >= from + span
  const middle = (range.start + range.end - span) / 2
  const needed = away ? middle : range.start < from ? range.start : range.end > from + span ? range.end - span : from
  return { from: clamp(needed, 0, duration - span), span }
}

/** Altura das miniaturas geradas: nítidas no filme em telas de alta densidade. */
export const FILM_THUMBNAIL_HEIGHT = 112

/** Lado a lado em uma imagem só, elas não passam da largura que o canvas de todo navegador aceita. */
const MAX_SHEET_WIDTH = 16_000

/**
 * Quantas miniaturas pedir, em ordem: primeiro 8, para o filme aparecer logo, e depois três por segundo, até 80 (ou até
 * onde a imagem delas cabe, em um vídeo muito largo).
 */
export function filmPasses({ duration, width, height }: { duration: number; width: number; height: number }): number[] {
  const fitting = Math.max(1, Math.floor((MAX_SHEET_WIDTH * height) / (FILM_THUMBNAIL_HEIGHT * width)))
  const first = Math.min(8, fitting)
  const all = Math.min(clamp(Math.ceil(duration * 3), 8, 80), fitting)
  return all > first ? [first, all] : [first]
}
