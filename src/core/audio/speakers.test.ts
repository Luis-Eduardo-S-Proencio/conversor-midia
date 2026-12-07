import { describe, expect, it } from 'vitest'
import { assignSpeakers, clusterVoices, windowTurns, type VoicePrint } from './speakers'

/** Notas de um quadro do pyannote com a classe `best` na frente (0 ninguém, 1 a 3 uma voz, 4 a 6 duas). */
const frame = (best: number) => Array.from({ length: 7 }, (_, option) => (option === best ? 0 : -5))
const scores = (...classes: number[]) => classes.flatMap(frame)

describe('trechos de cada voz num pedaço', () => {
  it('separa as vozes e marca quando falam sozinhas', () => {
    // Quadros de 0,5 s, pedaço começando em 10 s: voz 0, voz 0, as duas, voz 1, ninguém.
    const turns = windowTurns(scores(1, 1, 4, 2, 0), 5, 0.5, 10)
    expect(turns).toEqual([
      { start: 10, end: 11, voice: 0, alone: true },
      { start: 11, end: 11.5, voice: 0, alone: false },
      { start: 11, end: 11.5, voice: 1, alone: false },
      { start: 11.5, end: 12, voice: 1, alone: true },
    ])
  })

  it('fecha o trecho que vai até o fim do pedaço', () => {
    expect(windowTurns(scores(0, 3, 3), 3, 1, 0)).toEqual([{ start: 1, end: 3, voice: 2, alone: true }])
  })

  it('sem ninguém falando, não há trechos', () => {
    expect(windowTurns(scores(0, 0, 0), 3, 1, 0)).toEqual([])
  })
})

/** Um vetor de 8 posições que aponta para a direção `axis`, com um pouco de `noise` noutra. */
function voice(axis: number, noise = 0, noiseAxis = (axis + 4) % 8): Float32Array {
  const vector = new Float32Array(8)
  vector[axis] = 1
  vector[noiseAxis] = (vector[noiseAxis] ?? 0) + noise
  return vector
}

const print = (key: string, vector: Float32Array, at: number, seconds = 2): VoicePrint => ({ key, vector, at, seconds })

describe('juntar as impressões da mesma pessoa', () => {
  it('impressões parecidas são a mesma pessoa, numeradas pela ordem em que aparecem', () => {
    const result = clusterVoices([
      print('b0', voice(1, 0.2), 5),
      print('a0', voice(0, 0.1), 0),
      print('a1', voice(0, 0.3), 10),
      print('b1', voice(1, 0.1), 15),
    ])
    expect(Object.fromEntries(result)).toEqual({ a0: 1, b0: 2, a1: 1, b1: 2 })
  })

  it('uma pessoa só fica uma pessoa só', () => {
    const result = clusterVoices([print('x', voice(2, 0.2), 0), print('y', voice(2, 0.4), 1), print('z', voice(2), 2)])
    expect(new Set(result.values())).toEqual(new Set([1]))
  })

  it('três vozes diferentes são três pessoas', () => {
    const result = clusterVoices([print('a', voice(0), 0), print('b', voice(1), 1), print('c', voice(2), 2), print('d', voice(1, 0.2), 3)])
    expect(Object.fromEntries(result)).toEqual({ a: 1, b: 2, c: 3, d: 2 })
  })

  it('não depende do tamanho do vetor', () => {
    const big = voice(0)
    big[0] = 40
    const result = clusterVoices([print('a', big, 0), print('b', voice(0, 0.1), 1)])
    expect(result.get('a')).toBe(result.get('b'))
  })

  it('sem impressões, ninguém', () => {
    expect(clusterVoices([]).size).toBe(0)
  })
})

describe('quem fala em cada frase', () => {
  const turns = [
    { start: 0, end: 4, speaker: 2 },
    { start: 4, end: 9, speaker: 1 },
    { start: 12, end: 15, speaker: 2 },
  ]

  it('fica a pessoa que mais falou durante a frase, renumerada pela ordem no texto', () => {
    const result = assignSpeakers(
      [
        { start: 0.2, end: 3.8, text: 'a' },
        { start: 3.5, end: 8, text: 'b' },
        { start: 12.5, end: 14, text: 'c' },
      ],
      turns,
    )
    expect(result.map((segment) => segment.speaker)).toEqual([1, 2, 1])
  })

  it('frase sem ninguém debaixo fica com a pessoa mais próxima no tempo', () => {
    const result = assignSpeakers(
      [
        { start: 0, end: 2, text: 'a' },
        { start: 10, end: 10.6, text: 'b' },
        { start: 10.8, end: 11.5, text: 'c' },
      ],
      turns,
    )
    expect(result.map((segment) => segment.speaker)).toEqual([1, 2, 1])
  })

  it('sem trechos de ninguém, o texto fica como estava', () => {
    const segments = [{ start: 0, end: 1, text: 'a' }]
    expect(assignSpeakers(segments, [])).toEqual(segments)
  })
})
