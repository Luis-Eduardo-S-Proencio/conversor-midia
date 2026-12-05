/**
 * Editar vídeo com vários vídeos (Unir vídeos): o "original" é a fila dos vídeos abertos, um depois do outro, na
 * ordem em que entraram. Os tempos dos pedaços, dos textos, das legendas e dos trechos mudos contam nessa fila; cada
 * pedaço fica dentro de um vídeo só. A fila só cresce: tirar um vídeo tira os pedaços dele, e os tempos dos outros
 * não mudam. Funções puras: sem React nem DOM.
 */
import type { Dimensions } from '../image/resize'
import { isFreeze, type Edit, type Piece } from './timeline'
import { TIME_TOLERANCE } from './trim'

/** Um vídeo aberto no editor. */
export interface VideoClip extends Dimensions {
  /** Identifica o arquivo na página (o vídeo em si fica fora do projeto). */
  id: string
  name: string
  /** Em segundos. */
  duration: number
  hasAudio: boolean
}

/** Vídeos de no máximo, como no Unir vídeos. */
export const MAX_CLIPS = 20

/** Onde cada vídeo começa na fila, e o fim da fila no último item. */
export function clipEdges(clips: readonly Pick<VideoClip, 'duration'>[]): number[] {
  const edges = [0]
  for (const clip of clips) edges.push((edges.at(-1) ?? 0) + clip.duration)
  return edges
}

/** Duração da fila inteira. */
export const sourceDuration = (clips: readonly Pick<VideoClip, 'duration'>[]) => clips.reduce((total, clip) => total + clip.duration, 0)

/** O vídeo de um tempo da fila: na emenda, já vale o que começa ali; depois do fim, o último. */
export function clipIndexAt(edges: readonly number[], time: number): number {
  const count = edges.length - 1
  for (let index = count - 1; index > 0; index -= 1) if (time >= (edges[index] ?? 0) - 1e-9) return index
  return 0
}

/** O vídeo de um pedaço: o do meio dele (um quadro parado, o do instante dele). */
export function pieceClip(edges: readonly number[], piece: Pick<Piece, 'start' | 'end' | 'hold'>): number {
  return clipIndexAt(edges, isFreeze(piece as Piece) ? piece.start : (piece.start + piece.end) / 2)
}

/** Um pedaço para cada vídeo, na ordem da fila, a partir do identificador `nextId`. */
export function clipPieces(edges: readonly number[], from: number, nextId: number): Piece[] {
  const pieces: Piece[] = []
  for (let index = from; index < edges.length - 1; index += 1) {
    pieces.push({ id: nextId + index - from, start: edges[index] ?? 0, end: edges[index + 1] ?? 0, speed: 1, reverse: false })
  }
  return pieces
}

/** A edição inicial de vários vídeos: cada um inteiro, um depois do outro. */
export const clipsEdit = (clips: readonly VideoClip[]): Edit => ({ pieces: clipPieces(clipEdges(clips), 0, 1), nextId: clips.length + 1 })

/** Vídeos novos entram no fim da edição, cada um inteiro. */
export function appendClipPieces(edit: Edit, edges: readonly number[], firstNew: number): Edit {
  const pieces = clipPieces(edges, firstNew, edit.nextId)
  return { pieces: [...edit.pieces, ...pieces], nextId: edit.nextId + pieces.length }
}

/** Tira da edição todos os pedaços de um vídeo; `null` quando não sobraria vídeo nenhum. */
export function removeClipPieces(edit: Edit, edges: readonly number[], index: number): Edit | null {
  const pieces = edit.pieces.filter((piece) => pieceClip(edges, piece) !== index)
  return pieces.some((piece) => !isFreeze(piece)) ? { ...edit, pieces } : null
}

/** Os vídeos que aparecem na edição, na ordem em que aparecem pela primeira vez. */
export function clipsInUse(edges: readonly number[], pieces: readonly Piece[]): number[] {
  return [...new Set(pieces.map((piece) => pieceClip(edges, piece)))]
}

/** Os pedaços cabem cada um num vídeo só, sem passar da emenda. */
export function piecesWithinClips(edges: readonly number[], pieces: readonly Piece[]): boolean {
  return pieces.every((piece) => {
    const index = pieceClip(edges, piece)
    return piece.start >= (edges[index] ?? 0) - TIME_TOLERANCE && piece.end <= (edges[index + 1] ?? 0) + TIME_TOLERANCE
  })
}
