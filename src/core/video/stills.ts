/**
 * Editar vídeo, Exportar quadros e capa: os instantes do vídeo editado que viram imagens (eram Extrair quadros e
 * Criar miniatura). Funções puras: sem React nem DOM.
 */
import { everySeconds, parsePoints, parseSeconds } from './parse-points'

/** Quadros de uma vez, no máximo (o Worker recusa mais). */
export const MAX_STILLS = 300

export type StillFormat = 'jpeg' | 'png'

/** Quais quadros: uma quantidade espalhada, a cada tantos segundos ou nos momentos escritos. */
export interface FramesChoice {
  mode: 'count' | 'every' | 'points'
  count: number
  every: number
  points: string
  format: StillFormat
}

export const FRAMES_DEFAULTS: FramesChoice = { mode: 'count', count: 10, every: 1, points: '', format: 'jpeg' }

export const FRAMES_LIMITS = { count: { min: 1, max: MAX_STILLS }, every: { min: 0.1, max: 600, step: 0.1 } } as const

/** A capa: um momento, o tamanho pelo lado maior (0: o do vídeo) e o formato. */
export interface CoverChoice {
  /** O momento como a pessoa escreveu ("0:05"), no vídeo editado. */
  at: string
  side: 0 | 1280 | 1920
  format: StillFormat
}

export const COVER_SIDES = [0, 1280, 1920] as const

export type StillsResult = { ok: true; times: number[] } | { ok: false; message: string }

/** Os instantes dos quadros, no vídeo editado de `total` segundos. */
export function frameTimes(choice: FramesChoice, total: number): StillsResult {
  if (total <= 0) return { ok: false, message: 'O vídeo editado está vazio.' }
  let times: number[]
  if (choice.mode === 'points') {
    const result = parsePoints(choice.points, total)
    if (!result.ok) return result
    times = result.points
  } else if (choice.mode === 'count') {
    const count = Math.round(choice.count)
    if (!(count >= FRAMES_LIMITS.count.min && count <= FRAMES_LIMITS.count.max)) return { ok: false, message: `Escolha de ${FRAMES_LIMITS.count.min} a ${FRAMES_LIMITS.count.max} quadros.` }
    times = Array.from({ length: count }, (_, index) => ((index + 0.5) * total) / count)
  } else {
    if (!(choice.every >= FRAMES_LIMITS.every.min && choice.every <= FRAMES_LIMITS.every.max)) return { ok: false, message: 'Escolha um intervalo de 0,1 a 600 segundos.' }
    times = [0, ...everySeconds(total, choice.every)]
  }
  return times.length > MAX_STILLS ? { ok: false, message: `O limite é de ${MAX_STILLS} quadros. Aumente o intervalo.` } : { ok: true, times }
}

/** O instante da capa, no vídeo editado de `total` segundos. */
export function coverTime(at: string, total: number): StillsResult {
  const seconds = parseSeconds(at)
  if (seconds === null) return { ok: false, message: 'Informe o momento, como 0:05.' }
  if (seconds > total) return { ok: false, message: 'Esse momento ultrapassa o fim do vídeo.' }
  // O fim exato já não tem quadro: vale o último.
  return { ok: true, times: [Math.max(0, Math.min(seconds, total - 0.001))] }
}

/** "praia-quadro-07.jpg": o número com tantos algarismos quanto o total, como no Extrair quadros. */
export const frameName = (base: string, index: number, count: number, format: StillFormat) => `${base}-quadro-${String(index + 1).padStart(String(count).length, '0')}.${format === 'jpeg' ? 'jpg' : 'png'}`

export const coverName = (base: string, format: StillFormat) => `${base}-miniatura.${format === 'jpeg' ? 'jpg' : 'png'}`
