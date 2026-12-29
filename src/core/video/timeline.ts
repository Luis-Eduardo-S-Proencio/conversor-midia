/**
 * Editar vídeo: os pedaços do vídeo editado, na ordem em que tocam. Cada pedaço é um trecho do original (em
 * segundos dele), com a própria velocidade e, se a pessoa quiser, de trás para a frente; ou um quadro parado (o
 * quadro de um momento, por alguns segundos). Aqui ficam as operações da barra (dividir, marcar a parte a tirar e
 * excluí-la, congelar, inverter, mudar a velocidade), a conversão entre o tempo do vídeo editado e o do original e
 * as miniaturas visíveis. Funções puras: sem React nem DOM.
 */
import { MIN_TRIM_SECONDS, TIME_TOLERANCE, type TrimRange } from './trim'

export interface Piece extends TrimRange {
  /** Identifica o pedaço na tela (seleção), mesmo depois de outros saírem. */
  id: number
  /** Uma de `SPEEDS` (core/video/effects): o pedaço anda tantas vezes mais depressa. */
  speed: number
  /** Toca do fim para o começo (imagem e som). */
  reverse: boolean
  /** Quadro parado: o quadro de `start` (igual a `end`) fica na tela por tantos segundos do vídeo editado. */
  hold?: number
}

export interface Edit {
  pieces: Piece[]
  nextId: number
}

/** Quadro parado: de meio segundo a 15 s, 2 s ao congelar. */
export const HOLD_LIMITS = { min: 0.5, max: 15, step: 0.5, initial: 2 } as const

/** O vídeo inteiro, num pedaço só, na velocidade normal. */
export const isFreeze = (piece: Piece): boolean => piece.hold !== undefined

/** Quanto o pedaço dura no vídeo editado. */
export const pieceLength = (piece: Piece): number => piece.hold ?? (piece.end - piece.start) / piece.speed

/** Duração do vídeo editado: a soma dos pedaços. */
export const editedDuration = (pieces: readonly Piece[]) => pieces.reduce((total, piece) => total + pieceLength(piece), 0)

/** Onde cada pedaço começa no vídeo editado. */
export function pieceOffsets(pieces: readonly Piece[]): number[] {
  let offset = 0
  return pieces.map((piece) => {
    const start = offset
    offset += pieceLength(piece)
    return start
  })
}

/** O tempo do original que o pedaço mostra `offset` segundos depois do começo dele (no vídeo editado). */
export function sourceAt(piece: Piece, offset: number): number {
  if (isFreeze(piece)) return piece.start
  const step = Math.min(piece.end - piece.start, Math.max(0, offset) * piece.speed)
  return piece.reverse ? piece.end - step : piece.start + step
}

/** Quantos segundos depois do começo do pedaço (no vídeo editado) ele mostra o tempo do original. */
export function offsetIn(piece: Piece, sourceTime: number): number {
  if (isFreeze(piece)) return 0
  const clamped = Math.min(piece.end, Math.max(piece.start, sourceTime))
  return (piece.reverse ? piece.end - clamped : clamped - piece.start) / piece.speed
}

/**
 * Pedaço e tempo do original para um ponto do vídeo editado. Na emenda, já vale o pedaço seguinte; depois
 * do fim, o fim do último.
 */
export function sourceTimeAt(pieces: readonly Piece[], editedTime: number): { index: number; time: number } {
  const offsets = pieceOffsets(pieces)
  for (let index = pieces.length - 1; index >= 0; index -= 1) {
    const offset = offsets[index] ?? 0
    if (editedTime >= offset || index === 0) return { index, time: sourceAt(pieces[index] as Piece, editedTime - offset) }
  }
  return { index: 0, time: 0 }
}

/**
 * Ponto do vídeo editado para um tempo do original: o primeiro pedaço que o mostra. Num tempo que nenhum pedaço
 * mostra (parte excluída), o começo do primeiro pedaço que vem depois dele no original (ou o fim).
 */
export function editedTimeAt(pieces: readonly Piece[], sourceTime: number): number {
  const offsets = pieceOffsets(pieces)
  const showing = pieces.findIndex((piece) => !isFreeze(piece) && sourceTime >= piece.start && sourceTime <= piece.end)
  if (showing >= 0) return (offsets[showing] ?? 0) + offsetIn(pieces[showing] as Piece, sourceTime)
  const after = pieces.findIndex((piece) => piece.start > sourceTime)
  return after >= 0 ? (offsets[after] ?? 0) : editedDuration(pieces)
}

/**
 * Onde, no vídeo editado, aparece um trecho do original: um intervalo por pedaço que o mostra (um quadro parado
 * dentro do trecho conta inteiro). Em ordem, os encostados juntos.
 */
export function editedSpans(pieces: readonly Piece[], range: TrimRange): TrimRange[] {
  const offsets = pieceOffsets(pieces)
  const spans: TrimRange[] = []
  pieces.forEach((piece, index) => {
    const offset = offsets[index] ?? 0
    if (isFreeze(piece)) {
      if (piece.start >= range.start && piece.start < range.end) spans.push({ start: offset, end: offset + pieceLength(piece) })
      return
    }
    const from = Math.max(piece.start, range.start)
    const to = Math.min(piece.end, range.end)
    if (to - from <= 1e-6) return
    const [a, b] = [offsetIn(piece, from), offsetIn(piece, to)].toSorted((x, y) => x - y) as [number, number]
    spans.push({ start: offset + a, end: offset + b })
  })
  const merged: TrimRange[] = []
  for (const span of spans) {
    const last = merged.at(-1)
    if (last && span.start - last.end < 1e-6) last.end = Math.max(last.end, span.end)
    else merged.push({ ...span })
  }
  return merged
}

/**
 * O trecho do original que um texto novo ocupa: do ponto da linha em diante, por `length` segundos na tela. Perto do
 * fim (do vídeo ou do que ficou dele), onde ele apareceria por menos de `least` segundos, começa antes.
 */
export function newSpanAt(pieces: readonly Piece[], editedTime: number, length: number, least: number): TrimRange {
  const { index, time } = sourceTimeAt(pieces, editedTime)
  const piece = pieces[index]
  if (!piece || isFreeze(piece)) return { start: time, end: time + length }
  const span = length * piece.speed
  // Ao contrário, o que toca depois da linha vem antes dela no original.
  const ahead = piece.reverse ? { start: Math.max(0, time - span), end: time + 0.001 } : { start: time, end: time + span }
  const seen = editedSpans(pieces, ahead).reduce((sum, part) => sum + part.end - part.start, 0)
  if (seen >= least) return ahead
  return piece.reverse ? { start: piece.start, end: piece.start + span } : { start: Math.max(0, piece.end - span), end: piece.end }
}

/** O pedaço que o ponto divide e onde (no original), quando fica ao menos 0,1 s de cada lado. Quadro parado não se divide. */
function splitPoint(edit: Edit, editedTime: number): { index: number; time: number } | null {
  const { index, time } = sourceTimeAt(edit.pieces, editedTime)
  const piece = edit.pieces[index]
  if (!piece || isFreeze(piece)) return null
  const fits = time - piece.start >= MIN_TRIM_SECONDS - TIME_TOLERANCE && piece.end - time >= MIN_TRIM_SECONDS - TIME_TOLERANCE
  return fits ? { index, time } : null
}

export const canSplitAt = (edit: Edit, editedTime: number) => splitPoint(edit, editedTime) !== null

/** As duas partes de um pedaço partido num tempo do original, na ordem em que tocam. */
function halves(piece: Piece, time: number, nextId: number): [Piece, Piece] {
  const early = { ...piece, end: time }
  const late = { ...piece, start: time }
  // Ao contrário, a parte do fim do original toca primeiro.
  return piece.reverse ? [late, { ...early, id: nextId }] : [early, { ...late, id: nextId }]
}

/** Divide o pedaço no ponto do vídeo editado; `null` quando o ponto fica a menos de 0,1 s de uma ponta. */
export function splitAt(edit: Edit, editedTime: number): Edit | null {
  const point = splitPoint(edit, editedTime)
  if (!point) return null
  const pieces = [...edit.pieces]
  pieces.splice(point.index, 1, ...halves(edit.pieces[point.index] as Piece, point.time, edit.nextId))
  return { pieces, nextId: edit.nextId + 1 }
}

export type Edge = 'start' | 'end'

/**
 * A parte marcada para sair, dentro de um pedaço, em tempo do vídeo original. Tocar num pedaço marca
 * ele inteiro; as alças encolhem a marca até cobrir só o que deve sair; "Excluir" tira essa parte.
 */
export interface Selection extends TrimRange {
  /** O pedaço onde a parte está. */
  id: number
}

/** Marca o pedaço inteiro (o primeiro passo ao tocar num pedaço). */
export function selectPiece(edit: Edit, id: number): Selection | undefined {
  const piece = edit.pieces.find((item) => item.id === id)
  return piece ? { id, start: piece.start, end: piece.end } : undefined
}

/** Até onde uma ponta da marca anda: dentro do pedaço, sem a marca ficar menor que 0,1 s. */
export function selectionLimits(edit: Edit, selection: Selection, edge: Edge): { min: number; max: number } {
  const piece = edit.pieces.find((item) => item.id === selection.id)
  if (!piece) return { min: selection.start, max: selection.end }
  const round = (value: number) => Math.round(value * 1000) / 1000
  if (edge === 'start') return { min: piece.start, max: round(selection.end - MIN_TRIM_SECONDS) }
  return { min: round(selection.start + MIN_TRIM_SECONDS), max: piece.end }
}

/** Move uma ponta da marca para o tempo pedido do original, dentro dos limites. */
export function moveSelectionEdge(edit: Edit, selection: Selection, edge: Edge, sourceTime: number): Selection {
  const { min, max } = selectionLimits(edit, selection, edge)
  return { ...selection, [edge]: Math.min(max, Math.max(min, sourceTime)) }
}

/**
 * Tira do vídeo a parte marcada: o pedaço some inteiro, perde uma ponta ou vira dois (antes e depois da
 * parte). Sobra menor que 0,1 s sai junto, em vez de virar um pedaço que ninguém consegue tocar. Um quadro
 * parado sai inteiro. `null` quando não sobraria vídeo nenhum (só quadros parados não contam).
 */
export function removeSelection(edit: Edit, selection: Selection): Edit | null {
  const index = edit.pieces.findIndex((piece) => piece.id === selection.id)
  const piece = edit.pieces[index]
  if (!piece) return null
  const rest: Piece[] = []
  let nextId = edit.nextId
  if (!isFreeze(piece)) {
    const before = selection.start - piece.start >= MIN_TRIM_SECONDS - TIME_TOLERANCE ? { ...piece, end: selection.start } : null
    const after = piece.end - selection.end >= MIN_TRIM_SECONDS - TIME_TOLERANCE ? { ...piece, start: selection.end } : null
    // Na ordem em que tocam: ao contrário, o que vem depois no original toca antes.
    const kept = (piece.reverse ? [after, before] : [before, after]).filter((part): part is Piece => part !== null)
    kept.forEach((part, position) => rest.push(position === 0 ? part : { ...part, id: nextId++ }))
  }
  const pieces = [...edit.pieces]
  pieces.splice(index, 1, ...rest)
  if (!pieces.some((item) => !isFreeze(item))) return null
  return { pieces, nextId }
}

/** Dá para excluir a parte marcada sem apagar o vídeo inteiro. */
export const canRemoveSelection = (edit: Edit, selection: Selection | undefined): boolean =>
  selection !== undefined && removeSelection(edit, selection) !== null

/**
 * Congela o quadro do ponto da linha: um quadro parado entra ali (o pedaço é dividido, se o ponto cai no meio
 * dele). Perto de uma ponta (menos de 0,1 s), entra na ponta. `null` num quadro parado.
 */
export function freezeAt(edit: Edit, editedTime: number, hold: number = HOLD_LIMITS.initial): { edit: Edit; id: number } | null {
  const offsets = pieceOffsets(edit.pieces)
  const { index } = sourceTimeAt(edit.pieces, editedTime)
  const piece = edit.pieces[index]
  if (!piece || isFreeze(piece)) return null
  const local = editedTime - (offsets[index] ?? 0)
  const length = pieceLength(piece)
  const id = edit.nextId
  const frozen = (time: number): Piece => ({ id, start: time, end: time, speed: 1, reverse: false, hold })
  const pieces = [...edit.pieces]
  if (local * piece.speed < MIN_TRIM_SECONDS) {
    // Ao contrário, o primeiro quadro é o do fim do pedaço no original: um pouco antes dele (no fim exato já começa o
    // quadro seguinte, que pode ser de outro vídeo).
    pieces.splice(index, 0, frozen(piece.reverse ? Math.max(piece.start, piece.end - 0.001) : piece.start))
    return { edit: { pieces, nextId: id + 1 }, id }
  }
  if ((length - local) * piece.speed < MIN_TRIM_SECONDS) {
    // O último quadro do pedaço: um pouco antes do fim dele no original (no fim exato já começa o quadro seguinte).
    const last = piece.reverse ? piece.start : Math.max(piece.start, piece.end - 0.001)
    pieces.splice(index + 1, 0, frozen(last))
    return { edit: { pieces, nextId: id + 1 }, id }
  }
  const time = sourceAt(piece, local)
  const [first, second] = halves(piece, time, id + 1)
  pieces.splice(index, 1, first, frozen(time), second)
  return { edit: { pieces, nextId: id + 2 }, id }
}

/** Muda um pedaço (velocidade, ao contrário, tempo parado), sem mexer nos outros. */
export function updatePiece(edit: Edit, id: number, change: (piece: Piece) => Piece): Edit {
  return { ...edit, pieces: edit.pieces.map((piece) => (piece.id === id ? change(piece) : piece)) }
}

/** A mesma velocidade em todos os pedaços (o quadro parado não tem velocidade). */
export const setAllSpeeds = (edit: Edit, speed: number): Edit => ({ ...edit, pieces: edit.pieces.map((piece) => (isFreeze(piece) ? piece : { ...piece, speed })) })

/** A velocidade comum a todos os pedaços, ou `null` quando há mais de uma. */
export function sharedSpeed(pieces: readonly Piece[]): number | null {
  const speeds = new Set(pieces.filter((piece) => !isFreeze(piece)).map((piece) => piece.speed))
  return speeds.size === 1 ? ([...speeds][0] ?? 1) : null
}

export const clampHold = (hold: number) => Math.min(HOLD_LIMITS.max, Math.max(HOLD_LIMITS.min, hold))

/** Leva o pedaço marcado uma posição para antes (-1) ou para depois (1); `null` na ponta. */
export function movePiece(edit: Edit, id: number, direction: -1 | 1): Edit | null {
  const index = edit.pieces.findIndex((piece) => piece.id === id)
  const other = index + direction
  if (index < 0 || other < 0 || other >= edit.pieces.length) return null
  const pieces = [...edit.pieces]
  ;[pieces[index], pieces[other]] = [pieces[other] as Piece, pieces[index] as Piece]
  return { ...edit, pieces }
}

/** Leva o pedaço para a posição `to` da lista; `null` quando ele já está lá. */
export function movePieceTo(edit: Edit, id: number, to: number): Edit | null {
  const from = edit.pieces.findIndex((piece) => piece.id === id)
  const target = Math.min(edit.pieces.length - 1, Math.max(0, to))
  if (from < 0 || from === target) return null
  const pieces = [...edit.pieces]
  pieces.splice(target, 0, ...pieces.splice(from, 1))
  return { ...edit, pieces }
}

/** Uma cópia do pedaço, logo depois dele. */
export function duplicatePiece(edit: Edit, id: number): { edit: Edit; id: number } | null {
  const index = edit.pieces.findIndex((piece) => piece.id === id)
  const piece = edit.pieces[index]
  if (!piece) return null
  return { edit: { pieces: edit.pieces.toSpliced(index + 1, 0, { ...piece, id: edit.nextId }), nextId: edit.nextId + 1 }, id: edit.nextId }
}

/* No celular: as pontas da parte encurtam e devolvem, e o corte é uma faixa do vídeo editado */

/** A parte mais curta que as pontas e o corte deixam, em segundos do vídeo editado. */
export const MIN_PART_SECONDS = 0.3

/** Quanto do vídeo editado a parte tinha antes de cada ponta (o que dá para devolver) e quanto dá para tirar. */
function pieceRoom(piece: Piece, edges: readonly number[], side: Edge): { back: number; cut: number } {
  const length = pieceLength(piece)
  const cut = Math.max(0, length - MIN_PART_SECONDS)
  if (isFreeze(piece)) return { back: HOLD_LIMITS.max - length, cut: Math.max(0, length - HOLD_LIMITS.min) }
  const middle = (piece.start + piece.end) / 2
  const from = edges.findLast((edge) => edge <= middle) ?? 0
  const to = edges.find((edge) => edge > middle) ?? piece.end
  // Ao contrário, o começo na tela é o fim no original.
  const atStart = (side === 'start') !== piece.reverse
  return { back: Math.max(0, (atStart ? piece.start - from : to - piece.end) / piece.speed), cut }
}

/**
 * Puxa uma ponta da parte por `delta` segundos do vídeo editado (positivo: para a direita): encolher tira do vídeo,
 * e esticar devolve o que tinha saído, até a ponta do vídeo original. `edges` é onde cada vídeo começa e o fim.
 */
export function trimPiece(edit: Edit, edges: readonly number[], id: number, side: Edge, delta: number): Edit {
  return updatePiece(edit, id, (piece) => {
    const { back, cut } = pieceRoom(piece, edges, side)
    // Quanto a parte encolhe (negativo: cresce).
    const shrink = Math.min(cut, Math.max(-back, side === 'start' ? delta : -delta))
    if (isFreeze(piece)) return { ...piece, hold: pieceLength(piece) - shrink }
    const step = shrink * piece.speed
    return (side === 'start') !== piece.reverse ? { ...piece, start: piece.start + step } : { ...piece, end: piece.end - step }
  })
}

/** Os limites da ponta para o teclado e o leitor de tela: a duração que a parte pode ter. */
export function trimLimits(piece: Piece, edges: readonly number[], side: Edge): { min: number; max: number } {
  const { back, cut } = pieceRoom(piece, edges, side)
  const length = pieceLength(piece)
  return { min: length - cut, max: length + back }
}

/** Os pedaços entre dois pontos do vídeo editado; o que sobraria com menos de 0,1 s sai junto. */
function piecesBetween(pieces: readonly Piece[], from: number, to: number): Piece[] {
  const offsets = pieceOffsets(pieces)
  return pieces.flatMap((piece, index) => {
    const offset = offsets[index] ?? 0
    const a = Math.max(0, from - offset)
    const b = Math.min(pieceLength(piece), to - offset)
    if (b - a >= pieceLength(piece) - TIME_TOLERANCE) return [piece]
    if ((b - a) * piece.speed < MIN_TRIM_SECONDS - TIME_TOLERANCE) return []
    if (isFreeze(piece)) return [{ ...piece, hold: b - a }]
    const [start, end] = [sourceAt(piece, a), sourceAt(piece, b)].toSorted((x, y) => x - y) as [number, number]
    return [{ ...piece, start, end }]
  })
}

/** O pedaço partido em dois ficaria com o mesmo identificador: a segunda metade ganha outro. */
function freshIds(pieces: readonly Piece[], nextId: number): Edit {
  const seen = new Set<number>()
  let next = nextId
  const fresh = pieces.map((piece) => {
    const id = seen.has(piece.id) ? next++ : piece.id
    seen.add(id)
    return { ...piece, id }
  })
  return { pieces: fresh, nextId: next }
}

const somethingMoves = (pieces: readonly Piece[]) => pieces.some((piece) => !isFreeze(piece))

/** Tira do vídeo editado a faixa de `from` a `to`, que pode passar por várias partes; `null` se não sobrar vídeo. */
export function cutRange(edit: Edit, from: number, to: number): Edit | null {
  const pieces = [...piecesBetween(edit.pieces, 0, from), ...piecesBetween(edit.pieces, to, editedDuration(edit.pieces))]
  return somethingMoves(pieces) ? freshIds(pieces, edit.nextId) : null
}

/** Deixa só a faixa de `from` a `to` do vídeo editado. */
export function keepRange(edit: Edit, from: number, to: number): Edit | null {
  const pieces = piecesBetween(edit.pieces, from, to)
  return somethingMoves(pieces) ? freshIds(pieces, edit.nextId) : null
}

/**
 * O trecho do original que aparece de `from` a `to` no vídeo editado: é assim que um texto, guardado no tempo do
 * original, vai para onde o dedo o levou. Quando as partes ali não seguem a ordem do original, nenhum trecho único
 * serve: vale a parte que mais cobre a faixa e, com `keepLength`, o texto fica com a mesma duração dentro dela.
 */
export function sourceSpan(pieces: readonly Piece[], from: number, to: number, keepLength = false): TrimRange {
  const offsets = pieceOffsets(pieces)
  const covered = pieces.flatMap((piece, index) => {
    const offset = offsets[index] ?? 0
    const a = Math.max(from, offset)
    const b = Math.min(to, offset + pieceLength(piece))
    return b - a > 1e-6 ? [{ piece, offset, a, b }] : []
  })
  const range = (part: { piece: Piece; offset: number }, a: number, b: number): TrimRange => {
    const [start, end] = [sourceAt(part.piece, a - part.offset), sourceAt(part.piece, b - part.offset)].toSorted((x, y) => x - y) as [number, number]
    // Um quadro parado é um instante: o trecho só precisa conter ele.
    return { start, end: Math.max(end, start + 0.001) }
  }
  const [first] = covered
  const last = covered.at(-1)
  if (!first || !last) {
    const { time } = sourceTimeAt(pieces, from)
    return { start: time, end: time + 0.001 }
  }
  const head = range(first, first.a, first.b)
  const tail = range(last, last.a, last.b)
  const whole = { start: Math.min(head.start, tail.start), end: Math.max(head.end, tail.end) }
  const [span, ...others] = editedSpans(pieces, whole)
  if (span && others.length === 0 && Math.abs(span.start - first.a) < 0.01 && Math.abs(span.end - last.b) < 0.01) return whole
  const best = covered.reduce((a, b) => (Number(isFreeze(a.piece)) - Number(isFreeze(b.piece)) || b.b - b.a - (a.b - a.a) > 1e-6 ? b : a))
  if (!keepLength) return range(best, best.a, best.b)
  const length = Math.min(to - from, pieceLength(best.piece))
  const start = Math.min(best.offset + pieceLength(best.piece) - length, Math.max(best.offset, from))
  return range(best, start, start + length)
}

/**
 * Os pedaços como vão para o arquivo: dentro dos vídeos, com os que só foram divididos (encostados, na mesma
 * velocidade e no mesmo sentido) juntos de novo. `edges` é a duração do vídeo ou, com vários, onde cada um começa
 * e onde o último termina (core/video/clips): as pontas encostam nas emendas, e pedaços de vídeos diferentes nunca
 * viram um.
 */
export function tidyPieces(pieces: readonly Piece[], edges: number | readonly number[]): Piece[] {
  const marks = typeof edges === 'number' ? [0, edges] : edges
  const duration = marks.at(-1) ?? 0
  const clamp = (time: number) => Math.min(Math.max(0, time), duration)
  const snap = (time: number) => marks.find((mark) => Math.abs(mark - time) <= TIME_TOLERANCE) ?? clamp(time)
  // A emenda entre dois vídeos não junta pedaços.
  const seam = (time: number) => marks.slice(1, -1).some((mark) => Math.abs(mark - time) <= TIME_TOLERANCE)
  const result: Piece[] = []
  for (const piece of pieces) {
    // O quadro parado fica no instante dele: perto de uma emenda, ele é do vídeo de antes ou do de depois.
    const start = isFreeze(piece) ? clamp(piece.start) : snap(piece.start)
    const current = { ...piece, start, end: isFreeze(piece) ? start : snap(piece.end) }
    const last = result.at(-1)
    const continues =
      last &&
      !isFreeze(last) &&
      !isFreeze(current) &&
      last.speed === current.speed &&
      last.reverse === current.reverse &&
      (current.reverse ? Math.abs(last.start - current.end) <= TIME_TOLERANCE && !seam(last.start) : Math.abs(current.start - last.end) <= TIME_TOLERANCE && !seam(last.end))
    if (continues && last) {
      if (current.reverse) last.start = current.start
      else last.end = current.end
    } else result.push(current)
  }
  return result
}

/* Miniaturas da barra */

/** Qual das `count` miniaturas (espalhadas por igual pelo vídeo) mostra o tempo pedido. */
export const thumbnailCell = (sourceTime: number, duration: number, count: number) =>
  Math.min(count - 1, Math.max(0, Math.floor((sourceTime / duration) * count)))

export interface Tile {
  /** Posição do pedaço na lista. */
  piece: number
  /** Distância, em pixels, do começo do pedaço até a miniatura. */
  left: number
  /** Tempo do original no começo da miniatura. */
  source: number
}

/**
 * Miniaturas a desenhar na janela visível da barra (de `viewStart` a `viewEnd`, em pixels do vídeo editado),
 * cada uma presa ao seu pedaço. Só as visíveis: num vídeo longo com zoom, a barra inteira teria milhares.
 */
export function visibleTiles(pieces: readonly Piece[], pixelsPerSecond: number, tileWidth: number, viewStart: number, viewEnd: number): Tile[] {
  const tiles: Tile[] = []
  const offsets = pieceOffsets(pieces)
  pieces.forEach((piece, index) => {
    const pieceLeft = (offsets[index] ?? 0) * pixelsPerSecond
    const pieceWidth = pieceLength(piece) * pixelsPerSecond
    if (pieceLeft + pieceWidth <= viewStart || pieceLeft >= viewEnd) return
    const first = Math.max(0, Math.floor((viewStart - pieceLeft) / tileWidth))
    for (let left = first * tileWidth; left < pieceWidth && pieceLeft + left < viewEnd; left += tileWidth) {
      tiles.push({ piece: index, left, source: sourceAt(piece, left / pixelsPerSecond) })
    }
  })
  return tiles
}
