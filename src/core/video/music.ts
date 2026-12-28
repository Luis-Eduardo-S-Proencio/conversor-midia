/**
 * Editar vídeo: os áudios adicionados, cada um em um trecho do vídeo editado (como os editores profissionais, numa
 * faixa embaixo do vídeo). Os tempos são do vídeo editado: cortar a imagem depois não move o áudio. Funções puras:
 * sem React nem DOM. O Worker usa `musicGain` e `originalGain` para misturar amostra por amostra, e a prévia, para
 * acertar o volume dos players.
 */
import { outside, tidyRanges, within, type TimeRange } from '../audio/ranges'
import { laneRows } from './text'

/** Um áudio adicionado ao vídeo. Fica só na memória da aba, como o vídeo. */
export interface VideoMusic {
  id: number
  file: Blob
  name: string
  /** Duração do arquivo, em segundos. */
  duration: number
  /** Onde o trecho começa e termina, em segundos do vídeo editado. */
  start: number
  end: number
  /** Segundos do começo do arquivo que não tocam. */
  skip: number
  /** Volume do áudio, em %, de 5 a 200. */
  volume: number
  /** Substitui o áudio do vídeo no trecho; falso: mistura com ele. */
  replace: boolean
  /** Volume do áudio do vídeo no trecho, ao misturar, em %, de 0 a 200. */
  originalVolume: number
  /** Repete o arquivo até preencher o trecho. */
  loop: boolean
  /** O volume sobe nos primeiros 2 s do trecho. */
  fadeIn: boolean
  /** O volume baixa até o silêncio nos últimos 2 s do trecho. */
  fadeOut: boolean
}

/** Como um áudio novo começa: misturado, para o som do vídeo não sumir sem a pessoa pedir. */
export const MUSIC_DEFAULTS = { replace: false, volume: 100, originalVolume: 60, skip: 0, loop: true, fadeIn: false, fadeOut: true } as const

export const MUSIC_LIMITS = {
  volume: { min: 5, max: 200 },
  originalVolume: { min: 0, max: 200 },
  /** O ponto mais distante (10 h), para o trecho e para o começo do arquivo. */
  maxTime: 36_000,
  /** Áudios por vídeo. Cada arquivo só é aberto quando o trecho dele chega. */
  maxCount: 50,
  /** O trecho mais curto, em segundos. */
  minLength: 0.1,
} as const

/** Quanto tempo o volume leva para subir no começo do trecho e para baixar no fim. */
export const MUSIC_FADE_SECONDS = 2

/** Abaixo disso, o arquivo é curto demais para repetir (som vazio não se repete para sempre). */
const MIN_LOOP = 0.05

/** Quanto do arquivo toca, depois de pular o começo. */
export const musicMaterial = (music: Pick<VideoMusic, 'duration' | 'skip'>) => Math.max(0, music.duration - music.skip)

/** Onde o áudio realmente termina: sem repetir, o arquivo pode acabar antes do fim do trecho. */
export function musicEnd(music: Pick<VideoMusic, 'start' | 'end' | 'duration' | 'skip' | 'loop'>): number {
  const material = musicMaterial(music)
  return music.loop && material > MIN_LOOP ? music.end : Math.min(music.end, music.start + material)
}

/**
 * Um áudio novo no ponto `at` do vídeo editado (de `total` segundos): repetindo, vai até o fim do vídeo; sem
 * repetir, até o fim do arquivo. No fim do vídeo, o trecho começa no início (não haveria onde tocar).
 */
export function newMusic(id: number, file: Blob, name: string, duration: number, at: number, total: number): VideoMusic {
  const start = at > total - MUSIC_LIMITS.minLength ? 0 : Math.max(0, at)
  const base = { id, file, name, duration, ...MUSIC_DEFAULTS, start, end: total }
  return { ...base, end: Math.max(start + MUSIC_LIMITS.minLength, musicEnd(base)) }
}

/** Os limites de uma ponta do trecho, em um vídeo editado de `total` segundos. */
export function musicEdgeLimits(music: VideoMusic, edge: 'start' | 'end', total: number): { min: number; max: number } {
  if (edge === 'start') return { min: 0, max: Math.max(0, music.end - MUSIC_LIMITS.minLength) }
  const longest = music.loop && musicMaterial(music) > MIN_LOOP ? total : Math.min(total, music.start + musicMaterial(music))
  return { min: Math.min(music.start + MUSIC_LIMITS.minLength, total), max: Math.max(music.start + MUSIC_LIMITS.minLength, longest) }
}

/** Muda uma ponta do trecho, dentro dos limites. */
export function setMusicEdge(music: VideoMusic, edge: 'start' | 'end', value: number, total: number): VideoMusic {
  const { min, max } = musicEdgeLimits(music, edge, total)
  return { ...music, [edge]: Math.min(max, Math.max(min, value)) }
}

/** Leva o trecho inteiro para começar em `start`, sem mudar a duração (cabendo no vídeo). */
export function moveMusic(music: VideoMusic, start: number, total: number): VideoMusic {
  const length = music.end - music.start
  const at = Math.min(Math.max(0, total - length), Math.max(0, start))
  return { ...music, start: at, end: at + length }
}

/** Sem repetir, o trecho não passa do fim do arquivo; o começo pulado não passa do fim do arquivo. */
export function fitMusic(music: VideoMusic): VideoMusic {
  const skip = Math.min(Math.max(0, music.skip), Math.max(0, music.duration - MUSIC_LIMITS.minLength))
  const fitted = { ...music, skip }
  return { ...fitted, end: Math.max(music.start + MUSIC_LIMITS.minLength, musicEnd(fitted)) }
}

/** A linha de cada áudio na faixa (na ordem da lista): os que se sobrepõem ficam um embaixo do outro. */
export function musicRows(list: readonly Pick<VideoMusic, 'start' | 'end'>[]): number[] {
  const order = list.map((_, index) => index).toSorted((a, b) => (list[a]?.start ?? 0) - (list[b]?.start ?? 0))
  const rows = laneRows(order.flatMap((index) => list[index] ?? []))
  const result = list.map(() => 0)
  for (const [position, index] of order.entries()) result[index] = rows[position] ?? 0
  return result
}

/* Mistura */

/** O áudio como o Worker o recebe: volumes em frações e tempos contados no arquivo que sai. */
export interface RenderMusic {
  file: Blob
  /** Onde o trecho começa e termina, em segundos do arquivo (negativo: já vinha tocando, na parte anterior). */
  start: number
  end: number
  skip: number
  loop: boolean
  volume: number
  replace: boolean
  originalVolume: number
  fadeIn: boolean
  fadeOut: boolean
}

/** Um áudio como ele toca no vídeo editado (de `total` segundos): o trecho real, volumes em frações. */
export const musicTiming = (music: VideoMusic, total: number): RenderMusic => ({
  file: music.file,
  start: music.start,
  end: Math.min(musicEnd(music), total),
  skip: music.skip,
  loop: music.loop && musicMaterial(music) > MIN_LOOP,
  volume: music.volume / 100,
  replace: music.replace,
  originalVolume: music.originalVolume / 100,
  fadeIn: music.fadeIn,
  fadeOut: music.fadeOut,
})

/** Os áudios que tocam na parte de `from` a `to` do vídeo editado (de `total` segundos), em tempos da parte. */
export function musicForPart(list: readonly VideoMusic[], from: number, to: number, total: number): RenderMusic[] {
  return list.flatMap((music) => {
    const timing = musicTiming(music, total)
    if (timing.end - timing.start < 1e-6 || timing.end <= from || timing.start >= to) return []
    return [{ ...timing, start: timing.start - from, end: timing.end - from }]
  })
}

/** O ponto do arquivo que toca no segundo `time` (da parte); `null` fora do trecho. */
export function musicPosition(music: Pick<RenderMusic, 'start' | 'end' | 'skip' | 'loop'>, duration: number, time: number): number | null {
  if (time < music.start || time >= music.end) return null
  const local = time - music.start
  const material = Math.max(0, duration - music.skip)
  if (music.loop && material > MIN_LOOP) return music.skip + (local % material)
  return local < material ? music.skip + local : null
}

/** O volume do áudio no segundo `time`: o escolhido, subindo no começo e baixando no fim do trecho; 0 fora dele. */
export function musicGain(music: Pick<RenderMusic, 'start' | 'end' | 'volume' | 'fadeIn' | 'fadeOut'>, time: number): number {
  if (time < music.start || time >= music.end) return 0
  // Em um trecho curto, a subida e a descida dividem o tempo.
  const fade = Math.min(MUSIC_FADE_SECONDS, (music.end - music.start) / (music.fadeIn && music.fadeOut ? 2 : 1))
  let gain = music.volume
  if (music.fadeIn && fade > 0) gain *= Math.min(1, (time - music.start) / fade)
  if (music.fadeOut && fade > 0) gain *= Math.min(1, (music.end - time) / fade)
  return gain
}

/**
 * O volume do áudio do vídeo no segundo `time`: 1 fora dos trechos; em um trecho, o escolhido nele (0 quando o
 * áudio substitui o do vídeo). Com vários trechos ao mesmo tempo, vale o menor.
 */
export function originalGain(list: readonly Pick<RenderMusic, 'start' | 'end' | 'replace' | 'originalVolume'>[], time: number): number {
  let gain = 1
  let inside = false
  for (const music of list) {
    if (time < music.start || time >= music.end) continue
    const own = music.replace ? 0 : music.originalVolume
    gain = inside ? Math.min(gain, own) : own
    inside = true
  }
  return gain
}

/** Os trechos em que o áudio do vídeo é substituído, arrumados. */
export const replacedRanges = (list: readonly Pick<RenderMusic, 'start' | 'end' | 'replace'>[], total: number): TimeRange[] =>
  tidyRanges(
    list.filter((music) => music.replace).map(({ start, end }) => ({ start: Math.max(0, start), end: Math.min(total, end) })),
    total,
  )

/** Os áudios substituem o do vídeo do começo ao fim (então ele não precisa ser lido). */
export function replacesAll(list: readonly Pick<RenderMusic, 'start' | 'end' | 'replace'>[], total: number): boolean {
  const ranges = replacedRanges(list, total)
  const [only] = ranges
  return ranges.length === 1 && only !== undefined && only.start <= 1e-3 && only.end >= total - 1e-3
}

/* A faixa "Áudio do vídeo" na linha do tempo */

/** O que acontece com o áudio do vídeo em um trecho: removido, silenciado, substituído ou misturado com outro áudio. */
export type OriginalSoundState = 'removed' | 'silenced' | 'replaced' | 'mixed'

export interface OriginalSoundSpan extends TimeRange {
  state: OriginalSoundState
}

/** A parte de `ranges` fora de `taken`. */
const without = (ranges: readonly TimeRange[], taken: readonly TimeRange[], total: number) => outside(taken, total).flatMap((free) => within(ranges, free))

/**
 * Os trechos em que o áudio do vídeo não toca como está, no vídeo editado (de `total` segundos), em ordem. Cada
 * ponto fica com o estado mais forte: silenciado (`silenced`, já em tempo do vídeo editado) vale mais que
 * substituído, que vale mais que misturado. Sem o áudio do vídeo (`keep` falso), ele todo é removido.
 */
export function originalSoundSpans(keep: boolean, silenced: readonly TimeRange[], list: readonly VideoMusic[], total: number): OriginalSoundSpan[] {
  if (total <= 0) return []
  if (!keep) return [{ start: 0, end: total, state: 'removed' }]
  const timings = list.map((music) => musicTiming(music, total))
  const quiet = tidyRanges(silenced, total)
  const replaced = without(replacedRanges(timings, total), quiet, total)
  const mixedAll = tidyRanges(timings.filter((music) => !music.replace).map(({ start, end }) => ({ start, end })), total)
  const mixed = without(mixedAll, [...quiet, ...replaced], total)
  const tagged = (ranges: readonly TimeRange[], state: OriginalSoundState) => ranges.map(({ start, end }) => ({ start, end, state }))
  return [...tagged(quiet, 'silenced'), ...tagged(replaced, 'replaced'), ...tagged(mixed, 'mixed')].toSorted((a, b) => a.start - b.start)
}

/* Validação no Worker: o pedido vem de outra thread */

const finite = (...values: unknown[]) => values.every((value) => typeof value === 'number' && Number.isFinite(value))

/** Os áudios válidos; `null` com qualquer coisa fora do lugar. */
export function sanitizeMusic(list: readonly RenderMusic[]): RenderMusic[] | null {
  if (!Array.isArray(list) || list.length > MUSIC_LIMITS.maxCount) return null
  const valid = list.every(
    (music) =>
      typeof music === 'object' &&
      music !== null &&
      music.file instanceof Blob &&
      finite(music.start, music.end, music.skip, music.volume, music.originalVolume) &&
      Math.abs(music.start) <= MUSIC_LIMITS.maxTime &&
      Math.abs(music.end) <= MUSIC_LIMITS.maxTime &&
      music.end > music.start &&
      music.skip >= 0 &&
      music.skip <= MUSIC_LIMITS.maxTime &&
      music.volume >= 0 &&
      music.volume <= 2 &&
      music.originalVolume >= 0 &&
      music.originalVolume <= 2 &&
      typeof music.replace === 'boolean' &&
      typeof music.loop === 'boolean' &&
      typeof music.fadeIn === 'boolean' &&
      typeof music.fadeOut === 'boolean',
  )
  return valid ? list.map((music) => ({ ...music })) : null
}
