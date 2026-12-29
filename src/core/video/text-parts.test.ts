import { describe, expect, it } from 'vitest'
import { newText, type VideoText } from './text'
import { keepTextTimes, movedTexts, textPart, textSpan } from './text-parts'
import { movePieceTo, type Edit } from './timeline'

/** Três partes de um vídeo de 12 s: 0–4, 4–8 e 8–12. */
const parts: Edit = { pieces: [0, 4, 8].map((start, index) => ({ id: index + 1, start, end: start + 4, speed: 1, reverse: false })), nextId: 4 }
const text = (id: number, start: number, end: number): VideoText => ({ ...newText(id, start, 12, `Texto ${id}`), start, end })
/** A parte 1 vai para o fim: 4–8, 8–12, 0–4. */
const turned = (movePieceTo(parts, 1, 2) as Edit).pieces

describe('de que parte é o texto', () => {
  it('a que mais o mostra; em quase todo o vídeo, nenhuma', () => {
    expect(textPart(parts.pieces, text(1, 0.5, 3))).toBe(0)
    expect(textPart(parts.pieces, text(1, 3.5, 6))).toBe(1)
    expect(textPart(parts.pieces, text(1, 0, 12))).toBeNull()
    expect(textPart([parts.pieces[0]!], text(1, 5, 7))).toBeNull()
  })
})

describe('a ordem mudou', () => {
  it('sem fazer nada, o texto vai junto com a parte dele', () => {
    expect(textSpan(turned, text(1, 0.5, 3))).toEqual({ start: 8.5, end: 11 })
  })

  it('só pergunta sobre os textos que mudam de momento', () => {
    const swapped = (movePieceTo(parts, 3, 1) as Edit).pieces
    const list = [text(1, 0.5, 3), text(2, 5, 7), text(3, 0, 12)]
    expect(movedTexts(list, parts.pieces, swapped).map(({ id }) => id)).toEqual([2])
    expect(movedTexts(list, parts.pieces, parts.pieces)).toEqual([])
  })

  it('Não levar: fica no mesmo momento do vídeo editado, com a mesma duração', () => {
    const [first, across, everywhere] = keepTextTimes([text(1, 0.5, 3), text(2, 3, 5), text(3, 0, 12)], parts.pieces, turned)
    expect(textSpan(turned, first!)).toEqual({ start: 0.5, end: 3 })
    // Era 3–5, em cima da emenda; as partes ali continuam na ordem do original (4–8 e 8–12), então cabe igual.
    expect(textSpan(turned, across!)).toEqual({ start: 3, end: 5 })
    expect(everywhere).toMatchObject({ start: 0, end: 12 })
  })

  it('numa emenda fora da ordem do original, fica inteiro dentro de uma das partes', () => {
    const [last] = keepTextTimes([text(1, 7, 9)], parts.pieces, turned)
    const span = textSpan(turned, last!)
    expect(span!.end - span!.start).toBeCloseTo(2)
    expect(Math.abs(span!.start - 7)).toBeLessThanOrEqual(1)
  })
})
