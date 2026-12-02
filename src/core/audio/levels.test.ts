import { describe, expect, it } from 'vitest'
import { toDb } from './dsp'
import { LevelRecorder, averageLevel, keptRanges, normalizeGain, peakBars, silencesIn } from './levels'

const RATE = 48_000
const range = (start: number, end: number) => ({ start, end })
const whole = (seconds: number) => [range(0, seconds)]
const tone = (seconds: number, level = 0.5) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, index) => level * Math.sin((2 * Math.PI * 440 * index) / RATE))
const silence = (seconds: number) => new Float32Array(Math.round(seconds * RATE))

/** Mede os pedaços em blocos, como chegam do arquivo. */
function measure(parts: Float32Array[], block = 4096, channels = 1) {
  const recorder = new LevelRecorder(RATE)
  for (const part of parts) for (let start = 0; start < part.length; start += block) recorder.push(Array.from({ length: channels }, () => part.slice(start, start + block)))
  return recorder.finish()
}

describe('medir o som', () => {
  it('uma janela a cada 20 ms, seja qual for o tamanho dos blocos', () => {
    const levels = measure([tone(1)])
    expect(levels.window).toBeCloseTo(0.02)
    expect(levels.peaks).toHaveLength(50)
    expect(Math.max(...levels.peaks)).toBeCloseTo(0.5, 2)
    expect(measure([tone(1)], 777)).toEqual(levels)
    expect(measure([tone(1)], 4096, 2).energy[10]).toBeCloseTo(levels.energy[10] ?? 0)
  })

  it('passa dos primeiros minutos sem perder a conta', () => {
    const recorder = new LevelRecorder(1000)
    for (let second = 0; second < 200; second += 1) recorder.push([new Float32Array(1000).fill(second / 200)])
    const { peaks } = recorder.finish()
    expect(peaks).toHaveLength(10_000)
    expect(peaks.at(-1)).toBeCloseTo(199 / 200)
  })

  it('as barras da onda mostram o pico de cada parte', () => {
    const bars = peakBars(measure([tone(1, 0.2), silence(1), tone(1, 0.8)]), 0, 3, 3)
    expect([...bars].map((value) => Math.round(value * 10) / 10)).toEqual([0.2, 0, 0.8])
    expect(peakBars(measure([tone(1)]), 0.5, 0.51, 4)).toHaveLength(4)
  })
})

describe('silêncios', () => {
  const levels = measure([tone(1), silence(1), tone(1), silence(0.2), tone(1)])

  it('acha as pausas longas e ignora as curtas', () => {
    const found = silencesIn(levels, whole(4.2), -45, 0.5)
    expect(found).toHaveLength(1)
    expect(found[0]?.start).toBeCloseTo(1, 1)
    expect(found[0]?.end).toBeCloseTo(2, 1)
    expect(silencesIn(levels, whole(4.2), -45, 0.1)).toHaveLength(2)
  })

  it('só olha o que ficou depois dos cortes, em fila', () => {
    // Sem o meio da pausa, sobram 0,4 s dela: não chega ao mínimo.
    expect(silencesIn(levels, [range(0, 1.2), range(1.8, 4.2)], -45, 0.5)).toEqual([])
    // Dois pedaços de pausa encostados pelo corte viram uma pausa só.
    const [joined] = silencesIn(levels, [range(0, 1.4), range(1.5, 4.2)], -45, 0.5)
    expect(joined?.start).toBeCloseTo(1, 1)
    expect(joined?.end).toBeCloseTo(1.9, 1)
  })

  it('o que fica tem uma pequena pausa em volta de cada corte', () => {
    const kept = keptRanges([range(0, 1), range(2, 4), range(5, 6)], 6, 0.2)
    expect(kept.map(({ start, end }) => [start.toFixed(2), end.toFixed(2)])).toEqual([
      ['0.90', '2.10'],
      ['3.90', '5.10'],
    ])
    expect(keptRanges([], 3, 0.2)).toEqual([range(0, 3)])
  })
})

describe('nivelar', () => {
  it('leva a média ao alvo, sem contar as pausas nem o que foi cortado', () => {
    const levels = measure([tone(1, 0.05), silence(5), tone(1, 0.9)])
    const quiet = averageLevel(levels, [range(0, 6)])
    expect(toDb(quiet * normalizeGain(quiet, -16))).toBeCloseTo(-16, 1)
    expect(averageLevel(levels, whole(7))).toBeGreaterThan(quiet * 5)
  })

  it('muda no máximo 20 dB, e som nenhum fica como está', () => {
    expect(toDb(normalizeGain(0.0001, -16))).toBeCloseTo(20)
    expect(normalizeGain(averageLevel(measure([silence(1)]), whole(1)), -16)).toBe(1)
  })
})
