import { describe, expect, it } from 'vitest'
import {
  canRemoveSelection,
  canSplitAt,
  cutRange,
  duplicatePiece,
  editedDuration,
  editedSpans,
  editedTimeAt,
  freezeAt,
  keepRange,
  movePiece,
  movePieceTo,
  moveSelectionEdge,
  newSpanAt,
  pieceOffsets,
  removeSelection,
  selectPiece,
  selectionLimits,
  setAllSpeeds,
  sharedSpeed,
  sourceSpan,
  sourceTimeAt,
  splitAt,
  thumbnailCell,
  tidyPieces,
  trimLimits,
  trimPiece,
  updatePiece,
  visibleTiles,
  type Edit,
  type Piece,
  type Selection,
} from './timeline'

/** O vídeo inteiro, num pedaço só. */
const initialEdit = (duration: number): Edit => ({ pieces: [{ id: 1, start: 0, end: duration, speed: 1, reverse: false }], nextId: 2 })

/** Vídeo de 10 s dividido em 2, 5 e 8 s: pedaços 0–2, 2–5, 5–8 e 8–10. */
function fourPieces(): Edit {
  let edit = initialEdit(10)
  for (const time of [2, 5, 8]) edit = splitAt(edit, time) ?? edit
  return edit
}

describe('onde entra um texto novo', () => {
  const rounded = ({ start, end }: { start: number; end: number }) => [Math.round(start * 100) / 100, Math.round(end * 100) / 100]
  const place = (edit: Edit, at: number) => rounded(newSpanAt(edit.pieces, at, 3, 1.5))

  it('do ponto da linha em diante; no finalzinho do vídeo, começa antes', () => {
    expect(place(initialEdit(12), 2)).toEqual([2, 5])
    expect(place(initialEdit(12), 10)).toEqual([10, 13]) // 2 s à vista: fica no ponto
    expect(place(initialEdit(12), 11.7)).toEqual([9, 12])
    expect(place(initialEdit(12), 12)).toEqual([9, 12])
    expect(place(initialEdit(2), 1.8)).toEqual([0, 2])
  })

  it('também quando o que vem depois foi excluído', () => {
    const [first] = initialEdit(12).pieces as [Piece]
    expect(place({ pieces: [{ ...first, end: 6 }], nextId: 2 }, 5.8)).toEqual([3, 6])
  })

  it('dura 3 s na tela também com a velocidade mudada e ao contrário', () => {
    const [first] = initialEdit(12).pieces as [Piece]
    expect(place({ pieces: [{ ...first, speed: 2 }], nextId: 2 }, 1)).toEqual([2, 8])
    // Ao contrário, 2 s da barra mostram 10 s do original, e o que toca depois vem antes disso.
    expect(place({ pieces: [{ ...first, reverse: true }], nextId: 2 }, 2)).toEqual([7, 10])
    expect(place({ pieces: [{ ...first, reverse: true }], nextId: 2 }, 11.9)).toEqual([0, 3])
  })
})

const ranges = (edit: Edit) => edit.pieces.map(({ start, end }) => [start, end])

/** Marca o pedaço inteiro da posição pedida. */
const whole = (edit: Edit, index: number): Selection => selectPiece(edit, edit.pieces[index]?.id ?? -1) as Selection

describe('dividir', () => {
  it('divide o pedaço no ponto da linha; os dois continuam encostados', () => {
    expect(ranges(fourPieces())).toEqual([
      [0, 2],
      [2, 5],
      [5, 8],
      [8, 10],
    ])
    expect(new Set(fourPieces().pieces.map((piece) => piece.id)).size).toBe(4)
  })

  it('não divide a menos de 0,1 s de uma ponta (pedaço pequeno demais)', () => {
    const edit = initialEdit(10)
    expect(canSplitAt(edit, 0.05)).toBe(false)
    expect(canSplitAt(edit, 9.95)).toBe(false)
    expect(splitAt(edit, 0.05)).toBeNull()
    expect(canSplitAt(edit, 0.1)).toBe(true)
  })

  it('o ponto é do vídeo editado: depois de excluir, divide no lugar certo do original', () => {
    const withoutSecond = removeSelection(fourPieces(), whole(fourPieces(), 1)) // tira 2–5
    expect(withoutSecond).not.toBeNull()
    // No editado, 3 s caem 1 s depois do começo do pedaço 5–8.
    const split = splitAt(withoutSecond as Edit, 3)
    expect(ranges(split as Edit)).toEqual([
      [0, 2],
      [5, 6],
      [6, 8],
      [8, 10],
    ])
  })
})

describe('marcar e excluir', () => {
  it('tocar num pedaço marca ele inteiro; excluir tira o pedaço e o vídeo encurta', () => {
    const edit = fourPieces()
    expect(whole(edit, 2)).toEqual({ id: edit.pieces[2]?.id, start: 5, end: 8 })
    const without = removeSelection(edit, whole(edit, 2)) as Edit
    expect(ranges(without)).toEqual([
      [0, 2],
      [2, 5],
      [8, 10],
    ])
    expect(editedDuration(without.pieces)).toBe(7)
  })

  it('a marca no meio do pedaço tira só aquela parte: o pedaço vira dois, sem precisar dividir', () => {
    const edit = initialEdit(10)
    const marked = { ...whole(edit, 0), start: 3, end: 6 }
    const without = removeSelection(edit, marked) as Edit
    expect(ranges(without)).toEqual([
      [0, 3],
      [6, 10],
    ])
    expect(new Set(without.pieces.map((piece) => piece.id)).size).toBe(2)
    expect(editedDuration(without.pieces)).toBe(7)
  })

  it('a marca encostada numa ponta tira o começo ou o fim do pedaço', () => {
    const edit = initialEdit(10)
    expect(ranges(removeSelection(edit, { ...whole(edit, 0), end: 4 }) as Edit)).toEqual([[4, 10]])
    expect(ranges(removeSelection(edit, { ...whole(edit, 0), start: 7 }) as Edit)).toEqual([[0, 7]])
  })

  it('sobra menor que 0,1 s sai junto com a parte marcada', () => {
    const edit = initialEdit(10)
    expect(ranges(removeSelection(edit, { ...whole(edit, 0), start: 0.05, end: 4 }) as Edit)).toEqual([[4, 10]])
  })

  it('não dá para tirar o vídeo inteiro', () => {
    const edit = initialEdit(10)
    expect(removeSelection(edit, whole(edit, 0))).toBeNull()
    expect(canRemoveSelection(edit, whole(edit, 0))).toBe(false)
    expect(canRemoveSelection(edit, { ...whole(edit, 0), end: 9 })).toBe(true)
    expect(canRemoveSelection(edit, undefined)).toBe(false)
  })
})

describe('alças da marca', () => {
  it('cada ponta anda dentro do pedaço, sem a marca ficar menor que 0,1 s', () => {
    const edit = fourPieces()
    const marked = { ...whole(edit, 1), start: 3, end: 4 } // pedaço 2–5
    expect(selectionLimits(edit, marked, 'start')).toEqual({ min: 2, max: 3.9 })
    expect(selectionLimits(edit, marked, 'end')).toEqual({ min: 3.1, max: 5 })
  })

  it('mover uma ponta respeita os limites e não mexe no vídeo', () => {
    const edit = fourPieces()
    const marked = whole(edit, 1) // 2–5
    expect(moveSelectionEdge(edit, marked, 'start', 3.5)).toMatchObject({ start: 3.5, end: 5 })
    expect(moveSelectionEdge(edit, marked, 'start', 0)).toMatchObject({ start: 2 }) // não sai do pedaço
    expect(moveSelectionEdge(edit, marked, 'end', 2)).toMatchObject({ start: 2, end: 2.1 }) // fica com 0,1 s
    expect(ranges(edit)[1]).toEqual([2, 5])
  })
})

describe('tempo editado e tempo do original', () => {
  const edit = removeSelection(fourPieces(), whole(fourPieces(), 1)) as Edit // 0–2, 5–8, 8–10

  it('onde cada pedaço começa no vídeo editado', () => {
    expect(pieceOffsets(edit.pieces)).toEqual([0, 2, 5])
  })

  it('do editado para o original e de volta', () => {
    expect(sourceTimeAt(edit.pieces, 1)).toEqual({ index: 0, time: 1 })
    expect(sourceTimeAt(edit.pieces, 2)).toEqual({ index: 1, time: 5 }) // a emenda já é o pedaço seguinte
    expect(sourceTimeAt(edit.pieces, 6)).toEqual({ index: 2, time: 9 })
    expect(sourceTimeAt(edit.pieces, 7)).toEqual({ index: 2, time: 10 }) // o fim
    expect(editedTimeAt(edit.pieces, 6)).toBe(3)
    expect(editedTimeAt(edit.pieces, 3)).toBe(2) // parte excluída: o começo do pedaço seguinte
    expect(editedTimeAt(edit.pieces, 12)).toBe(7)
  })
})

describe('velocidade', () => {
  it('cada pedaço tem a própria velocidade: o vídeo editado encurta ou alonga', () => {
    let edit = splitAt(initialEdit(10), 4) as Edit // 0–4 e 4–10
    edit = updatePiece(edit, edit.pieces[0]?.id ?? -1, (piece) => ({ ...piece, speed: 2 }))
    expect(editedDuration(edit.pieces)).toBe(8) // 2 s + 6 s
    expect(pieceOffsets(edit.pieces)).toEqual([0, 2])
    expect(sourceTimeAt(edit.pieces, 1)).toEqual({ index: 0, time: 2 })
    expect(editedTimeAt(edit.pieces, 3)).toBe(1.5)
    expect(sharedSpeed(edit.pieces)).toBeNull()
  })

  it('o vídeo todo numa velocidade só', () => {
    const edit = setAllSpeeds(fourPieces(), 0.5)
    expect(sharedSpeed(edit.pieces)).toBe(0.5)
    expect(editedDuration(edit.pieces)).toBe(20)
  })

  it('dividir um pedaço acelerado divide no lugar certo do original', () => {
    const fast = setAllSpeeds(initialEdit(10), 2)
    expect(ranges(splitAt(fast, 2) as Edit)).toEqual([
      [0, 4],
      [4, 10],
    ])
  })
})

describe('ao contrário', () => {
  const reversed = (edit: Edit, index: number) => updatePiece(edit, edit.pieces[index]?.id ?? -1, (piece) => ({ ...piece, reverse: true }))

  it('o pedaço toca do fim para o começo', () => {
    const edit = reversed(initialEdit(10), 0)
    expect(sourceTimeAt(edit.pieces, 0).time).toBe(10)
    expect(sourceTimeAt(edit.pieces, 3).time).toBe(7)
    expect(editedTimeAt(edit.pieces, 7)).toBe(3)
  })

  it('dividir um pedaço invertido: a parte do fim do original toca primeiro', () => {
    const edit = splitAt(reversed(initialEdit(10), 0), 3) as Edit
    expect(ranges(edit)).toEqual([
      [7, 10],
      [0, 7],
    ])
    expect(edit.pieces.every((piece) => piece.reverse)).toBe(true)
  })

  it('excluir no meio de um pedaço invertido mantém a ordem em que tocam', () => {
    const edit = reversed(initialEdit(10), 0)
    const without = removeSelection(edit, { ...whole(edit, 0), start: 3, end: 6 }) as Edit
    expect(ranges(without)).toEqual([
      [6, 10],
      [0, 3],
    ])
  })

  it('onde um trecho do original aparece no editado, num pedaço invertido', () => {
    const edit = reversed(initialEdit(10), 0)
    expect(editedSpans(edit.pieces, { start: 2, end: 4 })).toEqual([{ start: 6, end: 8 }])
  })
})

describe('congelar', () => {
  it('no meio de um pedaço, divide e põe o quadro parado entre as partes', () => {
    const result = freezeAt(initialEdit(10), 4, 2)
    expect(result).not.toBeNull()
    const { edit, id } = result as { edit: Edit; id: number }
    expect(edit.pieces.map((piece) => [piece.start, piece.end, piece.hold])).toEqual([
      [0, 4, undefined],
      [4, 4, 2],
      [4, 10, undefined],
    ])
    expect(edit.pieces[1]?.id).toBe(id)
    expect(editedDuration(edit.pieces)).toBe(12)
    expect(sourceTimeAt(edit.pieces, 5)).toEqual({ index: 1, time: 4 })
    expect(editedTimeAt(edit.pieces, 5)).toBe(7) // o tempo vem do pedaço que toca, não do quadro parado
  })

  it('perto de uma ponta, entra na ponta sem dividir', () => {
    const start = freezeAt(initialEdit(10), 0.05) as { edit: Edit }
    expect(start.edit.pieces.map((piece) => piece.hold)).toEqual([2, undefined])
    const end = freezeAt(initialEdit(10), 10) as { edit: Edit }
    expect(end.edit.pieces.map((piece) => piece.hold)).toEqual([undefined, 2])
    expect(end.edit.pieces[1]?.start).toBeCloseTo(9.999, 5)
  })

  it('o quadro parado não se divide, sai inteiro e não basta sozinho', () => {
    const { edit } = freezeAt(initialEdit(10), 4) as { edit: Edit }
    expect(canSplitAt(edit, 5)).toBe(false)
    expect(freezeAt(edit, 5)).toBeNull()
    const without = removeSelection(edit, whole(edit, 1)) as Edit
    expect(ranges(without)).toEqual([
      [0, 4],
      [4, 10],
    ])
    const onlyFreeze = removeSelection(freezeAt(initialEdit(10), 0)?.edit as Edit, { id: 1, start: 0, end: 10 })
    expect(onlyFreeze).toBeNull()
  })

  it('um texto do momento congelado aparece durante toda a parada', () => {
    const { edit } = freezeAt(initialEdit(10), 4) as { edit: Edit }
    expect(editedSpans(edit.pieces, { start: 3, end: 5 })).toEqual([{ start: 3, end: 7 }])
  })
})

describe('arrumar para gravar', () => {
  it('pedaços só divididos voltam a ser um', () => {
    expect(ranges({ pieces: tidyPieces(fourPieces().pieces, 10), nextId: 0 })).toEqual([[0, 10]])
  })

  it('velocidades ou sentidos diferentes não se juntam', () => {
    const edit = splitAt(initialEdit(10), 4) as Edit
    const faster = updatePiece(edit, edit.pieces[1]?.id ?? -1, (piece) => ({ ...piece, speed: 2 }))
    expect(tidyPieces(faster.pieces, 10)).toHaveLength(2)
    const reversed = splitAt(updatePiece(initialEdit(10), 1, (piece) => ({ ...piece, reverse: true })), 3) as Edit
    expect(tidyPieces(reversed.pieces, 10).map(({ start, end }) => [start, end])).toEqual([[0, 10]])
  })

  it('com vários vídeos, a emenda não junta pedaços; as pontas encostam nela', () => {
    const pieces: Piece[] = [
      { id: 1, start: 0, end: 9.998, speed: 1, reverse: false },
      { id: 2, start: 10.002, end: 16, speed: 1, reverse: false },
    ]
    expect(tidyPieces(pieces, [0, 10, 16]).map(({ start, end }) => [start, end])).toEqual([
      [0, 10],
      [10, 16],
    ])
    // O quadro parado perto da emenda continua no vídeo dele.
    const frozen: Piece = { id: 3, start: 9.999, end: 9.999, speed: 1, reverse: false, hold: 2 }
    expect(tidyPieces([frozen, ...pieces], [0, 10, 16])[0]?.start).toBe(9.999)
  })

  it('congelar o começo de um pedaço invertido pega o último quadro dele, não o do vídeo seguinte', () => {
    const edit: Edit = { pieces: [{ id: 1, start: 0, end: 10, speed: 1, reverse: true }, { id: 2, start: 10, end: 16, speed: 1, reverse: false }], nextId: 3 }
    expect(freezeAt(edit, 0)?.edit.pieces[0]?.start).toBeCloseTo(9.999, 5)
  })

  it('mover um pedaço para antes ou depois; na ponta, não', () => {
    const edit = fourPieces()
    expect(ranges(movePiece(edit, edit.pieces[1]?.id ?? -1, -1) as Edit)).toEqual([
      [2, 5],
      [0, 2],
      [5, 8],
      [8, 10],
    ])
    expect(movePiece(edit, edit.pieces[0]?.id ?? -1, -1)).toBeNull()
    expect(movePiece(edit, edit.pieces[3]?.id ?? -1, 1)).toBeNull()
  })

  it('cortes contam: sobra um trecho só', () => {
    const edit = removeSelection(fourPieces(), whole(fourPieces(), 0)) as Edit
    expect(tidyPieces(edit.pieces, 10).map(({ start, end }) => [start, end])).toEqual([[2, 10]])
  })
})

describe('miniaturas da barra', () => {
  it('cada tempo do original usa a miniatura do seu pedaço do vídeo', () => {
    expect(thumbnailCell(0, 10, 10)).toBe(0)
    expect(thumbnailCell(9.99, 10, 10)).toBe(9)
    expect(thumbnailCell(10, 10, 10)).toBe(9)
    expect(thumbnailCell(5, 10, 20)).toBe(10)
  })

  it('só as miniaturas visíveis, presas ao pedaço, com o tempo do original de cada uma', () => {
    const edit = removeSelection(fourPieces(), whole(fourPieces(), 1)) as Edit // 0–2, 5–8, 8–10
    // 10 px por segundo, miniaturas de 10 px (1 s); janela de 15 a 45 px do vídeo editado (1,5 a 4,5 s).
    const tiles = visibleTiles(edit.pieces, 10, 10, 15, 45)
    expect(tiles.map((tile) => [tile.piece, tile.left, tile.source])).toEqual([
      [0, 10, 1],
      [1, 0, 5],
      [1, 10, 6],
      [1, 20, 7],
    ])
  })
})

describe('ordem e cópia das partes', () => {
  it('leva a parte para qualquer posição, com a mesma identidade', () => {
    expect(movePieceTo(fourPieces(), 1, 3)?.pieces.map(({ start }) => start)).toEqual([2, 5, 8, 0])
    expect(movePieceTo(fourPieces(), 1, 0)).toBeNull()
    expect(movePieceTo(fourPieces(), 1, 99)?.pieces.at(-1)?.id).toBe(1)
  })

  it('a cópia entra logo depois, com identidade própria', () => {
    const edit = fourPieces()
    const result = duplicatePiece(edit, 1)
    expect(result?.edit.pieces.map(({ start }) => start)).toEqual([0, 0, 2, 5, 8])
    expect(result?.id).toBe(edit.nextId)
    expect(new Set(result?.edit.pieces.map(({ id }) => id)).size).toBe(5)
  })
})

describe('as pontas da parte', () => {
  const edges = [0, 10]

  it('encolhem e devolvem o que saiu, até a ponta do vídeo', () => {
    const edit = initialEdit(10)
    const shorter = trimPiece(edit, edges, 1, 'start', 3)
    expect(ranges(shorter)).toEqual([[3, 10]])
    expect(ranges(trimPiece(shorter, edges, 1, 'start', -2))).toEqual([[1, 10]])
    expect(ranges(trimPiece(shorter, edges, 1, 'start', -50))).toEqual([[0, 10]])
    expect(ranges(trimPiece(edit, edges, 1, 'end', -4))).toEqual([[0, 6]])
    expect(editedDuration(trimPiece(edit, edges, 1, 'end', -50).pieces)).toBeCloseTo(0.3)
  })

  it('não passam para o vídeo vizinho', () => {
    const edit: Edit = { pieces: [{ id: 1, start: 5, end: 7, speed: 1, reverse: false }], nextId: 2 }
    expect(ranges(trimPiece(edit, [0, 4, 10], 1, 'start', -9))).toEqual([[4, 7]])
    expect(ranges(trimPiece(edit, [0, 4, 8], 1, 'end', 9))).toEqual([[5, 8]])
  })

  it('contam na velocidade e no sentido da parte; no quadro parado, mudam o tempo parado', () => {
    const fast: Edit = { pieces: [{ id: 1, start: 0, end: 10, speed: 2, reverse: false }], nextId: 2 }
    expect(ranges(trimPiece(fast, edges, 1, 'start', 1))).toEqual([[2, 10]])
    const back: Edit = { pieces: [{ id: 1, start: 0, end: 10, speed: 1, reverse: true }], nextId: 2 }
    expect(ranges(trimPiece(back, edges, 1, 'start', 1))).toEqual([[0, 9]])
    const frozen: Edit = { pieces: [{ id: 1, start: 4, end: 4, speed: 1, reverse: false, hold: 2 }], nextId: 2 }
    expect(trimPiece(frozen, edges, 1, 'end', 1).pieces[0]?.hold).toBe(3)
    expect(trimPiece(frozen, edges, 1, 'end', -9).pieces[0]?.hold).toBe(0.5)
    expect(trimLimits(fast.pieces[0]!, edges, 'end')).toEqual({ min: expect.closeTo(0.3), max: 5 })
  })
})

describe('cortar uma faixa do vídeo editado', () => {
  it('tira do meio de uma parte, e as metades ganham identidades diferentes', () => {
    const cut = cutRange(initialEdit(10), 3, 6)
    expect(cut && ranges(cut)).toEqual([[0, 3], [6, 10]])
    expect(new Set(cut?.pieces.map(({ id }) => id)).size).toBe(2)
  })

  it('passa por várias partes e, de novo, no que sobrou', () => {
    const once = cutRange(fourPieces(), 1, 6) as Edit
    expect(ranges(once)).toEqual([[0, 1], [6, 8], [8, 10]])
    expect(ranges(cutRange(once, 0.5, 2) as Edit)).toEqual([[0, 0.5], [7, 8], [8, 10]])
  })

  it('sobra curta demais sai junto; tirar tudo não pode', () => {
    expect(ranges(cutRange(initialEdit(10), 0.05, 4) as Edit)).toEqual([[4, 10]])
    expect(cutRange(initialEdit(10), 0, 10)).toBeNull()
  })

  it('ficar só com a faixa, inclusive ao contrário', () => {
    expect(ranges(keepRange(fourPieces(), 1, 6) as Edit)).toEqual([[1, 2], [2, 5], [5, 6]])
    const back: Edit = { pieces: [{ id: 1, start: 0, end: 10, speed: 1, reverse: true }], nextId: 2 }
    expect(ranges(keepRange(back, 1, 3) as Edit)).toEqual([[7, 9]])
  })
})

describe('de volta ao tempo do original', () => {
  it('o trecho que aparece na faixa pedida, também por cima de um corte', () => {
    expect(sourceSpan(initialEdit(10).pieces, 2, 5)).toEqual({ start: 2, end: 5 })
    const cut = cutRange(initialEdit(10), 3, 6) as Edit
    const span = sourceSpan(cut.pieces, 2, 5)
    expect(span).toEqual({ start: 2, end: 8 })
    expect(editedSpans(cut.pieces, span)).toEqual([{ start: 2, end: 5 }])
  })

  it('partes fora de ordem: fica na que mais cobre a faixa', () => {
    const moved = movePieceTo(fourPieces(), 1, 3) as Edit // 2–5, 5–8, 8–10, 0–2
    expect(sourceSpan(moved.pieces, 7, 9.5)).toEqual({ start: 0, end: 1.5 })
    expect(sourceSpan(moved.pieces, 7.5, 9, true)).toEqual({ start: 0, end: 1.5 })
  })

  it('acompanha a velocidade e o sentido', () => {
    const fast: Edit = { pieces: [{ id: 1, start: 0, end: 10, speed: 2, reverse: true }], nextId: 2 }
    expect(sourceSpan(fast.pieces, 1, 2)).toEqual({ start: 6, end: 8 })
  })
})
