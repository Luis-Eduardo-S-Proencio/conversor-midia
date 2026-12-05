import { describe, expect, it } from 'vitest'
import { appendClipPieces, clipEdges, clipIndexAt, clipsEdit, clipsInUse, pieceClip, piecesWithinClips, removeClipPieces, sourceDuration, type VideoClip } from './clips'

const clip = (id: string, duration: number): VideoClip => ({ id, name: `${id}.mp4`, duration, width: 320, height: 240, hasAudio: true })
const CLIPS = [clip('a', 10), clip('b', 6), clip('c', 4)]
const EDGES = clipEdges(CLIPS)

describe('a fila dos vídeos', () => {
  it('cada vídeo começa onde o anterior termina', () => {
    expect(EDGES).toEqual([0, 10, 16, 20])
    expect(sourceDuration(CLIPS)).toBe(20)
  })

  it('o vídeo de um tempo: na emenda, já o seguinte; no fim, o último', () => {
    expect([0, 9.99, 10, 15, 16, 20, 25].map((time) => clipIndexAt(EDGES, time))).toEqual([0, 0, 1, 1, 2, 2, 2])
  })

  it('o vídeo de um pedaço é o do meio dele; o do quadro parado, o do instante', () => {
    expect(pieceClip(EDGES, { start: 10, end: 16 })).toBe(1)
    expect(pieceClip(EDGES, { start: 9.999, end: 9.999, hold: 2 })).toBe(0)
  })

  it('a edição inicial tem um pedaço por vídeo; os novos entram no fim', () => {
    const edit = clipsEdit(CLIPS.slice(0, 2))
    expect(edit.pieces.map(({ id, start, end }) => [id, start, end])).toEqual([
      [1, 0, 10],
      [2, 10, 16],
    ])
    const added = appendClipPieces(edit, EDGES, 2)
    expect(added.pieces.map(({ id, start, end }) => [id, start, end]).at(-1)).toEqual([3, 16, 20])
    expect(added.nextId).toBe(4)
    expect(clipsInUse(EDGES, added.pieces)).toEqual([0, 1, 2])
  })

  it('tirar um vídeo tira só os pedaços dele; o último não sai', () => {
    const edit = clipsEdit(CLIPS)
    expect(removeClipPieces(edit, EDGES, 1)?.pieces.map((piece) => piece.start)).toEqual([0, 16])
    expect(removeClipPieces(clipsEdit(CLIPS.slice(0, 1)), [0, 10], 0)).toBeNull()
  })

  it('pedaço que passa da emenda não vale', () => {
    expect(piecesWithinClips(EDGES, [{ id: 1, start: 8, end: 12, speed: 1, reverse: false }])).toBe(false)
    expect(piecesWithinClips(EDGES, [{ id: 1, start: 10, end: 16, speed: 1, reverse: false }])).toBe(true)
  })
})
