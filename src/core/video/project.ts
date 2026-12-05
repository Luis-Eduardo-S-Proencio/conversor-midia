/**
 * Editar vídeo: o projeto (`VideoProject`: os vídeos abertos, os pedaços, os textos, a cor, o enquadramento, as
 * imagens, as legendas, a marca d'água, o som e a divisão em arquivos) e o plano de cada arquivo que sai
 * (`RenderPlan`), que a tela mostra e o Worker grava de uma vez. Funções puras: sem React nem DOM. Os tempos dos
 * pedaços, dos textos, das imagens, das legendas e dos trechos mudos são do original — a fila dos vídeos abertos
 * (core/video/clips) — e vão junto com a imagem quando algo é cortado; os da divisão e do som novo são do vídeo
 * editado.
 */
import { splitPoints, splitProblem, type SplitEdit } from '../audio/edit'
import { addRange, takeRange, tidyRanges, type TimeRange } from '../audio/ranges'
import { appendClipPieces, clipEdges, clipsEdit, clipsInUse, pieceClip, piecesWithinClips, removeClipPieces, sourceDuration, type VideoClip } from './clips'
import { NO_COLOR, SPEEDS, colorMatrix, type ColorEffect } from './effects'
import { PLAIN_FRAME, changesFrame, frameChanges, sanitizeFrame, type VideoFrame } from './frame'
import { sanitizeLook, type VideoLook } from './look'
import { imagesInRanges, subtitlesInRanges, type VideoImage, type VideoMark, type VideoSubtitles } from './overlays'
import { textsInRanges, type VideoText } from './text'
import { HOLD_LIMITS, MAX_REVERSE_SECONDS, editedDuration, isFreeze, pieceLength, pieceOffsets, sourceAt, tidyPieces, type Edit, type Piece } from './timeline'
import { TIME_TOLERANCE } from './trim'

/** O som escolhido para pôr no vídeo (Adicionar ou trocar áudio). Fica só na memória da aba, como o vídeo. */
export interface VideoMusic {
  file: Blob
  name: string
  /** Em segundos. */
  duration: number
  /** Substitui o som do vídeo; falso: mistura com ele. */
  replace: boolean
  /** Volume do som novo, em %, de 5 a 200. */
  volume: number
  /** Volume do som do vídeo ao misturar, em %, de 0 a 200. */
  originalVolume: number
  /** Segundo do vídeo editado em que o som novo começa. */
  start: number
  /** Repete o som novo até o fim do vídeo. */
  loop: boolean
  /** Os últimos 2 s do vídeo baixam o som novo até o silêncio. */
  fadeOut: boolean
}

export interface VideoSound {
  /** Falso: o som do próprio vídeo sai (Remover áudio). */
  keep: boolean
  /** Trechos mudos, em segundos do vídeo original. */
  silences: TimeRange[]
  /** Um bip no lugar do som dos trechos mudos. */
  beep: boolean
  music: VideoMusic | null
}

export interface VideoProject {
  /** Os vídeos abertos, na ordem em que entraram (a fila do original). Só crescem. */
  clips: VideoClip[]
  cut: Edit
  texts: VideoText[]
  nextTextId: number
  color: ColorEffect
  /** Girar e espelhar, recortar e a proporção. */
  frame: VideoFrame
  images: VideoImage[]
  nextImageId: number
  subtitles: VideoSubtitles | null
  /** Marca d'água de texto, no vídeo inteiro. */
  mark: VideoMark | null
  sound: VideoSound
  /** Dividir o vídeo editado em vários arquivos. */
  split: SplitEdit
}

export const ORIGINAL_SOUND: VideoSound = { keep: true, silences: [], beep: false, music: null }

/** Como o Adicionar ou trocar áudio começava. */
export const MUSIC_DEFAULTS = { replace: true, volume: 100, originalVolume: 60, start: 0, loop: true, fadeOut: true } as const

export const MUSIC_LIMITS = { volume: { min: 5, max: 200 }, originalVolume: { min: 0, max: 200 }, maxStart: 36_000 } as const

/** Dividir: como o Dividir vídeo começava (a cada 30 s), sem dividir até a pessoa escolher. */
export const NO_SPLIT: SplitEdit = { mode: 'none', every: 30, points: '' }

/** Partes de no máximo, como no Dividir vídeo. */
export const MAX_VIDEO_PARTS = 60

/** Quanto antes do fim o som novo começa a baixar (Terminar baixando o volume). */
export const MUSIC_FADE_SECONDS = 2

export const startProject = (clips: readonly VideoClip[]): VideoProject => ({
  clips: [...clips],
  cut: clipsEdit(clips),
  texts: [],
  nextTextId: 1,
  color: NO_COLOR,
  frame: PLAIN_FRAME,
  images: [],
  nextImageId: 1,
  subtitles: null,
  mark: null,
  sound: ORIGINAL_SOUND,
  split: NO_SPLIT,
})

/** Onde cada vídeo começa no original, e o fim. */
export const projectEdges = (project: Pick<VideoProject, 'clips'>) => clipEdges(project.clips)

/** Duração do original: os vídeos abertos, um depois do outro. */
export const projectDuration = (project: Pick<VideoProject, 'clips'>) => sourceDuration(project.clips)

/** Algum vídeo aberto tem som. */
export const projectHasAudio = (project: Pick<VideoProject, 'clips'>) => project.clips.some((clip) => clip.hasAudio)

/** Vídeos novos entram no fim, cada um inteiro. */
export function addClips(project: VideoProject, clips: readonly VideoClip[]): VideoProject {
  const all = [...project.clips, ...clips]
  return { ...project, clips: all, cut: appendClipPieces(project.cut, clipEdges(all), project.clips.length) }
}

/** Tira um vídeo da edição (os pedaços dele); `null` quando não sobraria vídeo nenhum. */
export function removeClip(project: VideoProject, index: number): VideoProject | null {
  const cut = removeClipPieces(project.cut, projectEdges(project), index)
  return cut && { ...project, cut }
}

/** Os vídeos que tocam nos pedaços, na ordem em que aparecem. */
export const clipsOf = (project: Pick<VideoProject, 'clips'>, pieces: readonly Piece[]): VideoClip[] =>
  clipsInUse(projectEdges(project), pieces).flatMap((index) => project.clips[index] ?? [])

/** O primeiro vídeo que toca: dá as medidas e o formato do arquivo. */
export const leadClip = (project: Pick<VideoProject, 'clips'>, pieces: readonly Piece[]): VideoClip | undefined => clipsOf(project, pieces)[0] ?? project.clips[0]

/** Algum vídeo dos pedaços tem som. */
export const piecesHaveAudio = (project: Pick<VideoProject, 'clips'>, pieces: readonly Piece[]) => clipsOf(project, pieces).some((clip) => clip.hasAudio)

/** O que falta para dividir o vídeo editado; `null` quando está tudo certo (ou não é para dividir). */
export const videoSplitProblem = (split: SplitEdit, total: number) => splitProblem(split, total, { max: MAX_VIDEO_PARTS, noun: 'o vídeo' })

/* Som */

/** Silencia um trecho do original (os encostados viram um). */
export const addSilence = (sound: VideoSound, range: TimeRange, duration: number): VideoSound => ({ ...sound, silences: addRange(sound.silences, range, duration) })

/** Devolve o som de um trecho. */
export const removeSilence = (sound: VideoSound, range: TimeRange, duration: number): VideoSound => ({ ...sound, silences: takeRange(sound.silences, range, duration) })

/** O som do vídeo toca no resultado (há som, ele não foi tirado nem substituído). */
export const hearsOriginal = (sound: { keep: boolean; music?: { replace: boolean } | null }, hasAudio: boolean) => hasAudio && sound.keep && !(sound.music?.replace ?? false)

/* Plano */

/** Um trecho de um pedaço: o pedaço partido nos pontos `from` e `to` (do vídeo editado), na ordem em que toca. */
export function slicePieces(pieces: readonly Piece[], from: number, to: number): Piece[] {
  const offsets = pieceOffsets(pieces)
  return pieces.flatMap((piece, index) => {
    const offset = offsets[index] ?? 0
    const a = Math.max(0, from - offset)
    const b = Math.min(pieceLength(piece), to - offset)
    if (b - a < 1e-6) return []
    if (isFreeze(piece)) return [{ ...piece, hold: b - a }]
    const [start, end] = [sourceAt(piece, a), sourceAt(piece, b)].toSorted((x, y) => x - y) as [number, number]
    return [{ ...piece, start, end }]
  })
}

/** Os trechos do original que aparecem (um quadro parado mostra um instante). */
const shownRanges = (pieces: readonly Piece[]): TimeRange[] => pieces.map((piece) => (isFreeze(piece) ? { start: piece.start, end: piece.start + 0.001 } : { start: piece.start, end: piece.end }))

/**
 * O que se desenha nos pedaços: os textos, as imagens e as legendas que aparecem neles, a cor (se muda algo) e a
 * marca d'água. Sem nada disso, os quadros não são redesenhados.
 */
export function lookOf(project: Pick<VideoProject, 'texts' | 'color' | 'images' | 'subtitles' | 'mark'>, pieces: readonly Piece[]): VideoLook | undefined {
  const ranges = shownRanges(pieces)
  const texts = textsInRanges(project.texts, ranges)
  const color = colorMatrix(project.color) ? project.color : undefined
  const images = imagesInRanges(project.images, ranges)
  const subtitles = project.subtitles && subtitlesInRanges(project.subtitles, ranges) ? project.subtitles : undefined
  const mark = project.mark?.text.trim() ? project.mark : undefined
  if (texts.length === 0 && !color && images.length === 0 && !subtitles && !mark) return undefined
  return { texts, ...(color && { color }), ...(images.length > 0 && { images }), ...(subtitles && { subtitles }), ...(mark && { mark }) }
}

/** O som novo como o Worker o recebe: volumes em frações e tempos contados no arquivo que sai. */
export interface RenderMusic {
  file: Blob
  replace: boolean
  volume: number
  originalVolume: number
  /** Segundo do arquivo em que o som novo começa (negativo: ele já vinha tocando, na parte anterior). */
  start: number
  loop: boolean
  /** Segundo do arquivo em que o som novo chega ao silêncio, depois de baixar por 2 s; `null` sem isso nesta parte. */
  fadeOutAt: number | null
}

export interface RenderSound {
  keep: boolean
  silences: TimeRange[]
  beep: boolean
  music?: RenderMusic
}

/** Um arquivo que sai: os pedaços, na ordem em que tocam, o que se desenha nos quadros, o enquadramento e o som. */
export interface RenderPlan {
  pieces: Piece[]
  look?: VideoLook
  frame: VideoFrame
  sound: RenderSound
  /** Duração do arquivo, em segundos. */
  duration: number
}

function soundFor(sound: VideoSound, from: number, total: number): RenderSound {
  const { music } = sound
  const base = { keep: sound.keep, silences: sound.silences, beep: sound.beep }
  if (!music) return base
  return {
    ...base,
    music: {
      file: music.file,
      replace: music.replace,
      volume: music.volume / 100,
      originalVolume: music.originalVolume / 100,
      start: music.start - from,
      loop: music.loop,
      fadeOutAt: music.fadeOut ? total - from : null,
    },
  }
}

/**
 * Os arquivos que saem: um só, ou uma parte do vídeo editado para cada arquivo (Dividir em partes). Os pedaços já
 * vêm arrumados: os que só foram divididos voltam a ser um.
 */
export function renderPlans(project: VideoProject): RenderPlan[] {
  const pieces = tidyPieces(project.cut.pieces, projectEdges(project))
  const total = editedDuration(pieces)
  const points = videoSplitProblem(project.split, total) === null ? splitPoints(project.split, total) : []
  const edges = [0, ...points, total]
  return edges.slice(1).map((end, index) => {
    const from = edges[index] ?? 0
    const part = points.length === 0 ? pieces : slicePieces(pieces, from, end)
    const look = lookOf(project, part)
    return { pieces: part, ...(look && { look }), frame: project.frame, sound: soundFor(project.sound, from, total), duration: end - from }
  })
}

/** O som é refeito (trechos mudos ou som novo): a imagem ainda pode ser copiada. */
export const soundIsRedone = (sound: RenderSound, hasAudio: boolean) => Boolean(sound.music) || (hasAudio && sound.keep && sound.silences.length > 0)

/** O arquivo terá som. */
export const hasSoundTrack = (sound: RenderSound, hasAudio: boolean) => Boolean(sound.music) || (hasAudio && sound.keep)

/**
 * Como o arquivo é gravado. `copy`: um trecho só, na velocidade normal, sem nada desenhado nem enquadramento: a
 * imagem e o som são copiados (quando o começo cai num quadro-chave; senão, a imagem é refeita). `copy-video`: o
 * mesmo, com o som refeito (mudo em trechos ou com o som novo). `draw`: o mesmo trecho com algo desenhado (textos,
 * cor, imagens, legendas, marca) ou enquadrado (girado, recortado, noutra proporção) e o som como está: a imagem é
 * refeita e o som, copiado (como no corte de antes; assim funciona também onde o navegador não gera o som, como o
 * AAC no Firefox). `encode`: todo o resto (vários pedaços ou vídeos), refeito de uma vez.
 */
export type SaveMode = 'copy' | 'copy-video' | 'draw' | 'encode'

export function saveMode(plan: Pick<RenderPlan, 'pieces' | 'look' | 'frame' | 'sound'>, hasAudio: boolean): SaveMode {
  const [only] = plan.pieces
  const single = plan.pieces.length === 1 && only !== undefined && !isFreeze(only) && only.speed === 1 && !only.reverse
  if (!single) return 'encode'
  const redone = soundIsRedone(plan.sound, hasAudio)
  if (plan.look || changesFrame(plan.frame)) return redone ? 'encode' : 'draw'
  return redone ? 'copy-video' : 'copy'
}

/* O que mudou */

export type ProjectChange =
  | 'cut'
  | 'join'
  | 'speed'
  | 'reverse'
  | 'freeze'
  | 'text'
  | 'color'
  | 'rotate'
  | 'crop'
  | 'ratio'
  | 'images'
  | 'subtitles'
  | 'mark'
  | 'mute'
  | 'music'
  | 'silence'

/** O que a pessoa mudou no vídeo (a divisão em arquivos fica de fora). */
export function projectChanges(project: VideoProject): ProjectChange[] {
  const edges = projectEdges(project)
  const duration = edges.at(-1) ?? 0
  const pieces = tidyPieces(project.cut.pieces, edges)
  const moving = pieces.filter((piece) => !isFreeze(piece))
  const covered = tidyRanges(moving, duration)
  const changes: ProjectChange[] = []
  const whole = covered.length === 1 && (covered[0]?.start ?? 1) <= TIME_TOLERANCE && (covered[0]?.end ?? 0) >= duration - TIME_TOLERANCE
  // Pedaços do mesmo vídeo fora da ordem dele (a ordem dos vídeos é do Unir).
  const reordered = moving.some((piece, index) => moving.slice(0, index).some((before) => pieceClip(edges, before) === pieceClip(edges, piece) && before.start > piece.start + TIME_TOLERANCE))
  if (!whole || reordered) changes.push('cut')
  if (clipsInUse(edges, pieces).length > 1) changes.push('join')
  if (moving.some((piece) => piece.speed !== 1)) changes.push('speed')
  if (moving.some((piece) => piece.reverse)) changes.push('reverse')
  if (pieces.some(isFreeze)) changes.push('freeze')
  const look = lookOf(project, pieces)
  if (look && look.texts.length > 0) changes.push('text')
  if (look?.color) changes.push('color')
  changes.push(...frameChanges(project.frame))
  if (look?.images) changes.push('images')
  if (look?.subtitles) changes.push('subtitles')
  if (look?.mark) changes.push('mark')
  const hasAudio = piecesHaveAudio(project, pieces)
  const { sound } = project
  if (sound.music) changes.push('music')
  else if (hasAudio && !sound.keep) changes.push('mute')
  if (hasAudio && sound.keep && !sound.music?.replace && sound.silences.length > 0) changes.push('silence')
  return changes
}

/** Nada a exportar: o vídeo como era, sem divisão em arquivos. */
export const isUntouched = (project: VideoProject) => project.split.mode === 'none' && projectChanges(project).length === 0

/** Nome que conta o que mudou, como as ferramentas que o editor reuniu ("-invertido", "-sem-audio"); várias coisas, "-editado". */
const SUFFIXES: Partial<Record<ProjectChange, string>> = {
  join: '-unido',
  speed: '-velocidade',
  reverse: '-invertido',
  freeze: '-congelado',
  rotate: '-girado',
  crop: '-recortado',
  ratio: '-proporcao',
  subtitles: '-legendado',
  mark: '-marca',
  mute: '-sem-audio',
  music: '-com-audio',
  silence: '-silenciado',
}

export function outputSuffix(changes: readonly ProjectChange[]): string {
  const [only] = changes
  return (changes.length === 1 && only && SUFFIXES[only]) || '-editado'
}

/* Validação no Worker: o pedido vem de outra thread */

const MAX_PIECES = 500
const MAX_SILENCES = 500
const finite = (...values: unknown[]) => values.every((value) => typeof value === 'number' && Number.isFinite(value))

/**
 * Pedaços válidos para o original de `edges` (a duração, ou onde cada vídeo começa e o fim), cada um dentro de um
 * vídeo só; `null` com qualquer coisa fora do lugar.
 */
export function sanitizePieces(pieces: readonly Piece[], edges: number | readonly number[]): Piece[] | null {
  const marks = typeof edges === 'number' ? [0, edges] : edges
  const duration = marks.at(-1) ?? 0
  if (!Array.isArray(pieces) || pieces.length === 0 || pieces.length > MAX_PIECES) return null
  const result: Piece[] = []
  for (const [index, piece] of pieces.entries()) {
    if (!finite(piece.start, piece.end) || piece.start < 0 || piece.end > duration + TIME_TOLERANCE || piece.end < piece.start) return null
    const end = Math.min(piece.end, duration)
    if (piece.hold !== undefined) {
      if (!finite(piece.hold) || piece.hold <= 0 || piece.hold > HOLD_LIMITS.max + TIME_TOLERANCE) return null
      result.push({ id: index, start: piece.start, end: piece.start, speed: 1, reverse: false, hold: piece.hold })
      continue
    }
    if (!(SPEEDS as readonly number[]).includes(piece.speed) || typeof piece.reverse !== 'boolean' || end - piece.start < 0.01) return null
    if (piece.reverse && end - piece.start > MAX_REVERSE_SECONDS + TIME_TOLERANCE) return null
    result.push({ id: index, start: piece.start, end, speed: piece.speed, reverse: piece.reverse })
  }
  return result.some((piece) => !isFreeze(piece)) && piecesWithinClips(marks, result) ? result : null
}

/** Som válido; `null` com qualquer coisa fora do lugar. */
export function sanitizeSound(sound: RenderSound, duration: number): RenderSound | null {
  if (typeof sound !== 'object' || sound === null || typeof sound.keep !== 'boolean' || typeof sound.beep !== 'boolean') return null
  if (!Array.isArray(sound.silences) || sound.silences.length > MAX_SILENCES || !sound.silences.every((range) => finite(range.start, range.end))) return null
  const silences = tidyRanges(sound.silences, duration)
  const { music } = sound
  if (!music) return { keep: sound.keep, silences, beep: sound.beep }
  const valid =
    music.file instanceof Blob &&
    finite(music.volume, music.originalVolume, music.start) &&
    music.volume >= 0 &&
    music.volume <= 2 &&
    music.originalVolume >= 0 &&
    music.originalVolume <= 2 &&
    Math.abs(music.start) <= MUSIC_LIMITS.maxStart &&
    typeof music.replace === 'boolean' &&
    typeof music.loop === 'boolean' &&
    (music.fadeOutAt === null || finite(music.fadeOutAt))
  return valid ? { keep: sound.keep, silences, beep: sound.beep, music } : null
}

export type PlanRequest = Pick<RenderPlan, 'pieces' | 'look' | 'sound'> & { frame?: VideoFrame }

/** O plano inteiro como o Worker aceita, para o original de `edges` (como em `sanitizePieces`). */
export function sanitizePlan(plan: PlanRequest, edges: number | readonly number[]): Pick<RenderPlan, 'pieces' | 'look' | 'frame' | 'sound'> | null {
  const duration = typeof edges === 'number' ? edges : (edges.at(-1) ?? 0)
  const pieces = sanitizePieces(plan.pieces, edges)
  const sound = pieces && sanitizeSound(plan.sound, duration)
  const frame = sanitizeFrame(plan.frame)
  if (!pieces || !sound || !frame) return null
  const look = sanitizeLook(plan.look, duration)
  return { pieces, ...(look && { look }), frame, sound }
}
