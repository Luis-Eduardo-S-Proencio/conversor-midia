import { describe, expect, it } from 'vitest'
import { SPEECH_PAD, SpeechTimeline, VAD_FRAME_SECONDS } from './speech-activity'

/** Alimenta a linha do tempo com trechos de chance constante: [segundos, chance]. */
function timeline(...parts: Array<[number, number]>): SpeechTimeline {
  const result = new SpeechTimeline()
  for (const [seconds, chance] of parts) for (let frame = 0; frame < Math.round(seconds / VAD_FRAME_SECONDS); frame += 1) result.push(chance)
  return result
}

const near = (value: number) => expect.closeTo(value, 1)

describe('linha do tempo da fala', () => {
  it('um trecho de fala, com a folga nas pontas', () => {
    const speech = timeline([1, 0], [1, 0.9], [1, 0])
    const [region, ...rest] = speech.regions()
    expect(rest).toEqual([])
    expect(region?.start).toBeCloseTo(1 - SPEECH_PAD, 1)
    expect(region?.end).toBeCloseTo(2 + SPEECH_PAD, 1)
  })

  it('estalo curto não é fala', () => {
    expect(timeline([1, 0], [0.1, 0.95], [1, 0]).regions()).toEqual([])
  })

  it('entre 0,35 e 0,5 a fala continua; abaixo de 0,35 por pouco tempo, também', () => {
    const speech = timeline([1, 0.9], [1, 0.4], [0.064, 0.1], [1, 0.9], [1, 0])
    expect(speech.regions()).toEqual([{ start: 0, end: near(3.064 + SPEECH_PAD) }])
  })

  it('pausa curta junta as falas; pausa longa as separa', () => {
    expect(timeline([1, 0.9], [0.2, 0], [1, 0.9], [1, 0]).regions()).toHaveLength(1)
    expect(timeline([1, 0.9], [0.8, 0], [1, 0.9], [1, 0]).regions()).toHaveLength(2)
  })

  it('a fala que ainda não acabou já conta, até onde o som chegou', () => {
    const speech = timeline([1, 0], [2, 0.9])
    expect(speech.regions()).toEqual([{ start: near(1 - SPEECH_PAD), end: near(3) }])
    expect(speech.seconds).toBeCloseTo(3, 1)
  })

  it('música e barulho (chance baixa o tempo todo) não viram fala', () => {
    expect(timeline([30, 0.2]).regions()).toEqual([])
  })

  it('próxima fala: o começo dela, o próprio ponto se já é fala, ou nada', () => {
    const speech = timeline([5, 0], [2, 0.9], [5, 0], [2, 0.9], [1, 0])
    expect(speech.nextSpeech(0, 30)).toBeCloseTo(5 - SPEECH_PAD, 1)
    expect(speech.nextSpeech(6, 30)).toBe(6)
    expect(speech.nextSpeech(8, 30)).toBeCloseTo(12 - SPEECH_PAD, 1)
    expect(speech.nextSpeech(0, 4)).toBeNull()
    expect(speech.nextSpeech(15, 30)).toBeNull()
  })

  it('quanto de um intervalo é fala', () => {
    const speech = timeline([5, 0], [2, 0.9], [5, 0])
    expect(speech.speechIn(0, 4)).toBe(0)
    expect(speech.speechIn(5, 6)).toBeCloseTo(1, 1)
    expect(speech.speechIn(0, 20)).toBeCloseTo(2 + 2 * SPEECH_PAD, 1)
  })
})
