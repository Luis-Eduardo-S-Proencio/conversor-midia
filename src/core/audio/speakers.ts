/**
 * Separar quem fala, sem os modelos: o pyannote diz, em cada pedaço de 10 s, quais vozes (até 3, numeradas só dentro
 * do pedaço) falam em cada instante; o WeSpeaker dá uma "impressão" de cada voz em cada pedaço; aqui as impressões
 * parecidas viram a mesma pessoa no áudio inteiro, e cada frase do texto ganha a pessoa que mais falou durante ela.
 * Funções puras, sem DOM.
 */
import type { Segment } from './transcript'

/** O pyannote ouve 10 s por vez. */
export const SEGMENT_WINDOW_SECONDS = 10

/** As 7 classes do pyannote segmentation 3.0: ninguém, uma das 3 vozes ou duas delas ao mesmo tempo. */
const CLASS_VOICES: ReadonlyArray<readonly number[]> = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]]

/** Onde uma voz do pedaço fala, em segundos do áudio inteiro. */
export interface LocalTurn {
  start: number
  end: number
  /** A voz dentro do pedaço (0, 1 ou 2). */
  voice: number
  /** Só ela falando (sem outra junto): o trecho bom para tirar a impressão da voz. */
  alone: boolean
}

/**
 * Os trechos de cada voz num pedaço, a partir das notas do pyannote (`scores`: quadros × 7, em sequência), com a
 * duração de cada quadro e onde o pedaço começa. A classe mais provável de cada quadro decide quem fala nele.
 */
export function windowTurns(scores: ArrayLike<number>, frames: number, frameSeconds: number, offset: number): LocalTurn[] {
  const classes = CLASS_VOICES.length
  const turns: LocalTurn[] = []
  const open = new Map<string, LocalTurn>()
  for (let frame = 0; frame <= frames; frame += 1) {
    let best = 0
    if (frame < frames) for (let option = 1; option < classes; option += 1) if ((scores[frame * classes + option] ?? -Infinity) > (scores[frame * classes + best] ?? -Infinity)) best = option
    const voices = frame < frames ? (CLASS_VOICES[best] ?? []) : []
    const active = new Set(voices.map((voice) => `${voice}:${voices.length === 1}`))
    for (const [key, turn] of open) {
      if (active.has(key)) continue
      turn.end = offset + frame * frameSeconds
      turns.push(turn)
      open.delete(key)
    }
    for (const voice of voices) {
      const key = `${voice}:${voices.length === 1}`
      if (!open.has(key)) open.set(key, { start: offset + frame * frameSeconds, end: 0, voice, alone: voices.length === 1 })
    }
  }
  return turns.sort((a, b) => a.start - b.start)
}

/** A impressão de uma voz num pedaço (`key`: pedaço e voz), com quanto tempo ela falou sozinha e quando apareceu. */
export interface VoicePrint {
  key: string
  vector: Float32Array
  seconds: number
  at: number
}

function normalized(vector: Float32Array): Float32Array {
  let sum = 0
  for (const value of vector) sum += value * value
  const length = Math.sqrt(sum) || 1
  return vector.map((value) => value / length)
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let index = 0; index < a.length; index += 1) sum += (a[index] ?? 0) * (b[index] ?? 0)
  return sum
}

/**
 * Semelhança (cosseno) a partir da qual duas impressões são da mesma pessoa. Medido em 07/12/2026 com o WeSpeaker:
 * a mesma voz deu de 0,76 a 0,90; vozes diferentes, de 0,21 a 0,33. Na dúvida, é melhor separar uma pessoa em duas
 * que juntar duas numa só.
 */
export const SAME_VOICE = 0.5
const REFINE_ROUNDS = 3

/** O centro de cada grupo: a média das impressões, pesada pelo tempo de fala, normalizada. */
function centroids(prints: readonly VoicePrint[], groups: readonly number[], count: number): Float32Array[] {
  const size = prints[0]?.vector.length ?? 0
  const sums = Array.from({ length: count }, () => new Float32Array(size))
  for (const [index, print] of prints.entries()) {
    const sum = sums[groups[index] ?? 0]
    if (!sum) continue
    for (let at = 0; at < size; at += 1) sum[at] = (sum[at] ?? 0) + (print.vector[at] ?? 0) * print.seconds
  }
  return sums.map(normalized)
}

/**
 * Agrupa as impressões: cada uma entra no grupo mais parecido (ou abre outro), os centros são refeitos e cada
 * impressão revista, e grupos que ficaram parecidos se juntam. Devolve, para cada `key`, a pessoa (1, 2…), numerada
 * pela ordem em que aparece.
 */
export function clusterVoices(input: readonly VoicePrint[], threshold = SAME_VOICE): Map<string, number> {
  const prints = [...input].sort((a, b) => a.at - b.at).map((print) => ({ ...print, vector: normalized(print.vector) }))
  const groups: number[] = []
  const sums: Float32Array[] = []
  const centers: Float32Array[] = []
  for (const print of prints) {
    let best = -1
    let bestScore = -Infinity
    for (const [index, center] of centers.entries()) {
      const score = dot(print.vector, center)
      if (score > bestScore) [best, bestScore] = [index, score]
    }
    if (best < 0 || bestScore < threshold) {
      best = centers.length
      sums.push(new Float32Array(print.vector.length))
      centers.push(print.vector)
    }
    groups.push(best)
    const sum = sums[best]
    if (!sum) continue
    for (let at = 0; at < sum.length; at += 1) sum[at] = (sum[at] ?? 0) + (print.vector[at] ?? 0) * print.seconds
    centers[best] = normalized(sum)
  }
  let current = centers
  for (let round = 0; round < REFINE_ROUNDS; round += 1) {
    // Grupos parecidos viram um só.
    for (let a = 0; a < current.length; a += 1) {
      for (let b = a + 1; b < current.length; b += 1) {
        const first = current[a]
        const second = current[b]
        if (!first || !second || dot(first, second) < threshold) continue
        for (const [index, group] of groups.entries()) if (group === b) groups[index] = a
      }
    }
    current = centroids(prints, groups, current.length)
    // Cada impressão vai para o centro mais parecido entre os grupos que sobraram.
    const used = [...new Set(groups)]
    for (const [index, print] of prints.entries()) {
      let best = groups[index] ?? 0
      let bestScore = -Infinity
      for (const candidate of used) {
        const score = dot(print.vector, current[candidate] ?? print.vector)
        if (score > bestScore) [best, bestScore] = [candidate, score]
      }
      groups[index] = best
    }
    current = centroids(prints, groups, current.length)
  }
  const order = new Map<number, number>()
  const result = new Map<string, number>()
  for (const [index, print] of prints.entries()) {
    const group = groups[index] ?? 0
    if (!order.has(group)) order.set(group, order.size + 1)
    result.set(print.key, order.get(group) ?? 1)
  }
  return result
}

/** Onde cada pessoa fala no áudio inteiro. */
export interface SpeakerTurn {
  start: number
  end: number
  speaker: number
}

/**
 * Cada frase ganha a pessoa que mais falou durante ela; sem ninguém debaixo dela, a mais próxima no tempo. As pessoas
 * são renumeradas pela ordem em que aparecem no texto ("Pessoa 1" é quem fala primeiro).
 */
export function assignSpeakers(segments: readonly Segment[], turns: readonly SpeakerTurn[]): Segment[] {
  if (turns.length === 0) return [...segments]
  const chosen = segments.map((segment) => {
    const time = new Map<number, number>()
    for (const turn of turns) {
      const overlap = Math.min(segment.end, turn.end) - Math.max(segment.start, turn.start)
      if (overlap > 0) time.set(turn.speaker, (time.get(turn.speaker) ?? 0) + overlap)
    }
    if (time.size > 0) return [...time.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1
    const middle = (segment.start + segment.end) / 2
    const distance = (turn: SpeakerTurn) => Math.max(0, turn.start - middle, middle - turn.end)
    return [...turns].sort((a, b) => distance(a) - distance(b))[0]?.speaker ?? 1
  })
  const order = new Map<number, number>()
  for (const speaker of chosen) if (!order.has(speaker)) order.set(speaker, order.size + 1)
  return segments.map((segment, index) => ({ ...segment, speaker: order.get(chosen[index] ?? 1) ?? 1 }))
}
