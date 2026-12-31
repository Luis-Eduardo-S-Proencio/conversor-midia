/**
 * Editar áudio: o que a pessoa escolheu (`AudioProject`) e o plano de cada arquivo que sai (`TrackPlan`). O plano já
 * diz que partes de cada som ficam, com que volume e em que ordem; ouvir e exportar seguem o mesmo. Funções puras.
 */
import { everySeconds, parsePoints } from '../video/parse-points'
import { fromDb, toDb } from './dsp'
import { averageLevel, keptRanges, normalizeGain, silencesIn, type Levels } from './levels'
import { addRange, outside, queuedAt, slice, takeRange, tidyRanges, totalLength, unqueuedAt, within, type TimeRange } from './ranges'

export interface SplitEdit {
  mode: 'none' | 'every' | 'points' | 'half'
  /** Duração de cada parte, em segundos. */
  every: number
  /** Tempos escritos pela pessoa, contados no resultado. */
  points: string
}

export interface VolumeEdit {
  mode: 'manual' | 'normalize'
  /** Em dB. */
  gain: number
}

export interface SpeedEdit {
  value: number
  keepPitch: boolean
}

export interface SilenceEdit {
  on: boolean
  /** É silêncio abaixo disto, em dB. */
  threshold: number
  /** Pausas a partir de tantos segundos. */
  minimum: number
  /** Quanto deixar de cada pausa, em segundos. */
  pause: number
}

export interface DenoiseEdit {
  on: boolean
  /** De 10 a 100. */
  strength: number
}

export interface AudioProject {
  /** Ordem dos sons; os que não estão aqui vêm depois, na ordem em que abriram. */
  order: readonly string[]
  /** O que sai de cada som, no tempo dele. */
  cuts: Readonly<Record<string, readonly TimeRange[]>>
  /** Vários sons viram um arquivo só, em sequência; senão, um arquivo para cada um. */
  together: boolean
  /** Pausa entre os sons, em segundos. */
  gap: number
  fadeIn: number
  fadeOut: number
  split: SplitEdit
  volume: VolumeEdit
  speed: SpeedEdit
  silence: SilenceEdit
  denoise: DenoiseEdit
}

export const NEUTRAL_PROJECT: AudioProject = {
  order: [],
  cuts: {},
  together: true,
  gap: 0,
  fadeIn: 0,
  fadeOut: 0,
  split: { mode: 'none', every: 60, points: '' },
  volume: { mode: 'manual', gain: 0 },
  speed: { value: 1, keepPitch: true },
  silence: { on: false, threshold: -42, minimum: 0.6, pause: 0.2 },
  denoise: { on: false, strength: 55 },
}

/** Nível comum de músicas e podcasts, para onde "Nivelar" leva a média. */
export const NORMAL_LEVEL = -16

export const MAX_PARTS = 100

/** Um som aberto e o que já se mediu dele. */
export interface SoundInput {
  id: string
  duration: number
  /** Como ele fica antes do volume (já sem ruído, se for o caso); `null` enquanto não foi medido. */
  levels: Levels | null
}

export interface PlannedSound {
  id: string
  /** As partes que ficam, no tempo do som original. */
  pieces: TimeRange[]
  gain: number
}

/** Um arquivo a gravar (antes de dividir). */
export interface TrackPlan {
  sounds: PlannedSound[]
  gap: number
  fadeIn: number
  fadeOut: number
  speed: number
  keepPitch: boolean
  /** Força da redução de ruído, de 0 (desligada) a 1. */
  denoise: number
  /** Duração do resultado, em segundos. */
  duration: number
}

/* O que muda na edição */

export const cutsOf = (project: AudioProject, id: string): readonly TimeRange[] => project.cuts[id] ?? []

const withCuts = (project: AudioProject, id: string, cuts: readonly TimeRange[]): AudioProject => ({ ...project, cuts: { ...project.cuts, [id]: cuts } })

export const cutRange = (project: AudioProject, { id, duration }: Pick<SoundInput, 'id' | 'duration'>, range: TimeRange): AudioProject => withCuts(project, id, addRange(cutsOf(project, id), range, duration))

/** Sai tudo o que está fora do trecho; o que já tinha sido tirado de dentro dele continua fora. */
export function keepRange(project: AudioProject, { id, duration }: Pick<SoundInput, 'id' | 'duration'>, range: TimeRange): AudioProject {
  return withCuts(project, id, tidyRanges([...cutsOf(project, id), ...outside([range], duration)], duration))
}

export const restoreRange = (project: AudioProject, { id, duration }: Pick<SoundInput, 'id' | 'duration'>, range: TimeRange): AudioProject => withCuts(project, id, takeRange(cutsOf(project, id), range, duration))

/** Os identificadores na ordem da edição. */
export function inOrder(project: Pick<AudioProject, 'order'>, ids: readonly string[]): string[] {
  const known = project.order.filter((id) => ids.includes(id))
  return [...known, ...ids.filter((id) => !known.includes(id))]
}

export function moveSound(project: AudioProject, ids: readonly string[], id: string, step: -1 | 1): AudioProject {
  const order = inOrder(project, ids)
  const from = order.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= order.length) return project
  return { ...project, order: order.toSpliced(from, 1).toSpliced(to, 0, id) }
}

/* O plano */

/** Quantas pausas há e quanto de som sai com elas. */
export interface SilenceSummary {
  count: number
  removed: number
}

/** Um som como vai ficar, com o que a tela conta dele. */
export interface SoundSummary extends PlannedSound {
  silence: SilenceSummary
  /** Quantos dB faltam para o nível comum quando o limite do Nivelar não deixa chegar nele; 0 quando chega. */
  missing: number
}

function planSound(project: AudioProject, sound: SoundInput): SoundSummary {
  const { silence, volume } = project
  const afterCuts = outside(cutsOf(project, sound.id), sound.duration)
  const total = totalLength(afterCuts)
  let pieces = afterCuts
  let count = 0
  if (silence.on && sound.levels) {
    const silences = silencesIn(sound.levels, afterCuts, silence.threshold, silence.minimum)
    count = silences.length
    pieces = keptRanges(silences, total, silence.pause).flatMap(({ start, end }) => slice(afterCuts, start, end))
  }
  const average = volume.mode === 'normalize' && sound.levels ? averageLevel(sound.levels, pieces) : 0
  const gain = volume.mode === 'manual' ? fromDb(volume.gain) : normalizeGain(average, NORMAL_LEVEL)
  const short = average === 0 ? 0 : NORMAL_LEVEL - toDb(average * gain)
  return { id: sound.id, pieces, gain, missing: short > 0.05 ? short : 0, silence: { count, removed: total - totalLength(pieces) } }
}

export interface AudioPlan {
  /** Um arquivo, com os sons em sequência, ou um por som. Sem nada a gravar, vazio. */
  tracks: TrackPlan[]
  /** O que acontece com cada som. */
  sounds: Record<string, SoundSummary>
}

/** Os arquivos que saem, com os sons já na ordem. */
export function planAudio(project: AudioProject, sounds: readonly SoundInput[]): AudioPlan {
  const planned = sounds.map((sound) => planSound(project, sound))
  const track = (group: readonly PlannedSound[]): TrackPlan => {
    const { gap, fadeIn, fadeOut, speed, denoise } = project
    const heard = group.filter(({ pieces }) => pieces.length > 0).map(({ id, pieces, gain }) => ({ id, pieces, gain }))
    const duration = heard.reduce((sum, { pieces }) => sum + totalLength(pieces) / speed.value, 0) + gap * Math.max(0, heard.length - 1)
    return { sounds: heard, gap, fadeIn: Math.min(fadeIn, duration / 2), fadeOut: Math.min(fadeOut, duration / 2), speed: speed.value, keepPitch: speed.keepPitch, denoise: denoise.on ? denoise.strength / 100 : 0, duration }
  }
  const tracks = project.together ? [track(planned)] : planned.map((sound) => track([sound]))
  return { tracks: tracks.filter(({ sounds: heard }) => heard.length > 0), sounds: Object.fromEntries(planned.map((sound) => [sound.id, sound])) }
}

/** O que sai de um som por ser silêncio (sem o que a pessoa cortou), no tempo dele. */
export function silentParts(project: AudioProject, { id, duration }: Pick<SoundInput, 'id' | 'duration'>, pieces: readonly TimeRange[]): TimeRange[] {
  return cutsOf(project, id).reduce((ranges, cut) => takeRange(ranges, cut, duration), outside(pieces, duration))
}

/** Nada muda: o arquivo que sairia seria o mesmo som, gravado de novo. */
export function isUntouched(project: AudioProject, sounds: readonly Pick<SoundInput, 'id'>[]): boolean {
  const { fadeIn, fadeOut, split, volume, speed, silence, denoise, together } = project
  const joined = together && sounds.length > 1
  return !joined && sounds.every(({ id }) => cutsOf(project, id).length === 0) && fadeIn === 0 && fadeOut === 0 && split.mode === 'none' && volume.mode === 'manual' && volume.gain === 0 && speed.value === 1 && !silence.on && !denoise.on
}

/* Tempos: o do resultado e o de cada som */

export interface SoundTime {
  id: string
  /** No tempo do som original. */
  time: number
}

/** Onde, no resultado, começa cada som. */
export function soundStarts({ sounds, gap, speed }: TrackPlan): number[] {
  let at = 0
  return sounds.map(({ pieces }) => {
    const start = at
    at += totalLength(pieces) / speed + gap
    return start
  })
}

/** O que toca num ponto do resultado. Na pausa entre dois sons, o fim do primeiro. */
export function toSource(track: TrackPlan, time: number): SoundTime | null {
  const starts = soundStarts(track)
  const index = Math.max(0, starts.findLastIndex((start) => start <= time))
  const sound = track.sounds[index]
  if (!sound) return null
  const queued = Math.max(0, time - (starts[index] ?? 0)) * track.speed
  return { id: sound.id, time: unqueuedAt(sound.pieces, queued) }
}

/** Em que ponto do resultado toca uma posição de um som; no que foi tirado, o que vem logo depois. */
export function toResult(track: TrackPlan, { id, time }: SoundTime): number {
  const index = track.sounds.findIndex((sound) => sound.id === id)
  const sound = track.sounds[index]
  if (!sound) return 0
  return (soundStarts(track)[index] ?? 0) + queuedAt(sound.pieces, time) / track.speed
}

export interface TrackStep {
  /** Silêncio antes deste som, em segundos. */
  wait: number
  sound: PlannedSound
}

/** O que falta tocar a partir de um ponto do resultado. */
export function trackFrom(track: TrackPlan, from: number): TrackStep[] {
  const starts = soundStarts(track)
  return track.sounds.flatMap((sound, index) => {
    const start = starts[index] ?? 0
    const pieces = from <= start ? sound.pieces : slice(sound.pieces, (from - start) * track.speed, Number.POSITIVE_INFINITY)
    if (pieces.length === 0) return []
    // A pausa antes do primeiro som não existe; a dos outros pode já ter passado em parte.
    const wait = index === 0 ? 0 : Math.max(0, Math.min(track.gap, start - from))
    return [{ wait, sound: { ...sound, pieces } }]
  })
}

/** Só um trecho de um som, como ele vai ficar: para ouvir o que foi marcado. */
export function excerpt(track: TrackPlan, id: string, range: TimeRange): TrackPlan {
  const sounds = track.sounds.filter((sound) => sound.id === id).map((sound) => ({ ...sound, pieces: within(sound.pieces, range) }))
  const duration = sounds.reduce((sum, { pieces }) => sum + totalLength(pieces) / track.speed, 0)
  return { ...track, sounds: duration > 0 ? sounds : [], fadeIn: 0, fadeOut: 0, gap: 0, duration }
}

/* Dividir */

/** Onde o resultado se divide, em segundos dele. */
export function splitPoints({ mode, every, points }: SplitEdit, duration: number): number[] {
  if (mode === 'none') return []
  if (mode === 'half') return [duration / 2]
  if (mode === 'every') return everySeconds(duration, every)
  const result = parsePoints(points, duration)
  return result.ok ? result.points.filter((point) => point > 0.05 && point < duration - 0.05) : []
}

/**
 * O que falta para dividir; `null` quando está tudo certo (ou não é para dividir). O Editar vídeo usa a mesma regra,
 * com o próprio limite e o próprio nome (`max`, `noun`).
 */
export function splitProblem(split: SplitEdit, duration: number, { max = MAX_PARTS, noun = 'o áudio' }: { max?: number; noun?: string } = {}): string | null {
  if (split.mode === 'none') return null
  if (split.mode === 'points') {
    const result = parsePoints(split.points, duration)
    if (!result.ok) return result.message
  }
  const parts = splitPoints(split, duration).length + 1
  if (parts > max) return `São mais de ${max} partes: aumente a duração de cada uma.`
  return parts < 2 ? `Com essa duração, ${noun} não se divide.` : null
}
