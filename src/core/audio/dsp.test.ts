import { describe, expect, it } from 'vitest'
import { Denoiser, NoiseProfile, Resampler, fft, toDb, toStereo } from './dsp'

const RATE = 48_000
const tone = (seconds: number, frequency = 440, level = 0.5) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, index) => level * Math.sin((2 * Math.PI * frequency * index) / RATE))
/** Ruído repetível, sem depender do acaso. */
function noise(seconds: number, level: number): Float32Array {
  let seed = 12345
  return Float32Array.from({ length: Math.round(seconds * RATE) }, () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return level * ((seed / 2147483648) * 2 - 1)
  })
}
const rms = (data: Float32Array, from = 0, to = data.length) => Math.sqrt(data.subarray(from, to).reduce((sum, value) => sum + value * value, 0) / Math.max(1, to - from))
function* blocks(data: Float32Array, size = 4096) {
  for (let start = 0; start < data.length; start += size) yield data.slice(start, start + size)
}

describe('fft', () => {
  it('ida e volta devolve o mesmo sinal, e o tom aparece na faixa certa', () => {
    const size = 1024
    const signal = Float32Array.from({ length: size }, (_, index) => Math.sin((2 * Math.PI * 32 * index) / size))
    const re = signal.slice()
    const im = new Float32Array(size)
    fft(re, im)
    expect(Math.hypot(re[32] ?? 0, im[32] ?? 0)).toBeCloseTo(size / 2, 0)
    fft(re, im, true)
    for (let index = 0; index < size; index += 1) expect(re[index]).toBeCloseTo(signal[index] ?? 0, 4)
  })
})

describe('taxa de amostragem', () => {
  it.each([44_100, 22_050, 16_000])('de 48 kHz para %i Hz: duração e tom certos', (rate) => {
    const resampler = new Resampler(1, RATE, rate)
    const parts: Float32Array[] = []
    for (const block of blocks(tone(1))) parts.push(resampler.push([block])[0] as Float32Array)
    parts.push(resampler.push([new Float32Array(0)], true)[0] as Float32Array)
    const out = Float32Array.from(parts.flatMap((part) => Array.from(part)))
    expect(Math.abs(out.length - rate)).toBeLessThan(10)
    let crossings = 0
    for (let index = 1; index < out.length; index += 1) if ((out[index - 1] ?? 0) < 0 && (out[index] ?? 0) >= 0) crossings += 1
    expect(Math.abs(crossings - 440)).toBeLessThan(4)
  })

  it('o som não depende de como foi dividido em blocos', () => {
    const run = (size: number) => {
      const resampler = new Resampler(1, RATE, 16_000)
      const parts = [...blocks(tone(0.5), size)].map((block) => resampler.push([block])[0] as Float32Array)
      return Float32Array.from([...parts, resampler.push([new Float32Array(0)], true)[0] as Float32Array].flatMap((part) => Array.from(part)))
    }
    const whole = run(RATE)
    const split = run(1001)
    expect(split.length).toBe(whole.length)
    expect(Math.max(...split.map((value, index) => Math.abs(value - (whole[index] ?? 0))))).toBeLessThan(1e-5)
  })

  /** Um tom passado de uma taxa a outra: o nível em que saiu e tudo o que não é o tom (sujeira), em dB sobre o original. */
  function quality(from: number, to: number, frequency: number) {
    const input = Float32Array.from({ length: Math.round(from) }, (_, index) => 0.5 * Math.sin((2 * Math.PI * frequency * index) / from))
    const resampler = new Resampler(1, from, to)
    const parts = [...blocks(input)].map((block) => resampler.push([block])[0] as Float32Array)
    const out = Float32Array.from([...parts, resampler.push([new Float32Array(0)], true)[0] as Float32Array].flatMap((part) => Array.from(part))).subarray(to * 0.2, to * 0.8)
    const angle = (index: number) => (2 * Math.PI * frequency * index) / to
    let sine = 0
    let cosine = 0
    for (const [index, value] of out.entries()) {
      sine += (2 * value * Math.sin(angle(index))) / out.length
      cosine += (2 * value * Math.cos(angle(index))) / out.length
    }
    const rest = out.map((value, index) => value - sine * Math.sin(angle(index)) - cosine * Math.cos(angle(index)))
    return { level: toDb(Math.hypot(sine, cosine) / 0.5), dirt: toDb(rms(rest) / (0.5 / Math.SQRT2)), total: toDb(rms(out) / (0.5 / Math.SQRT2)) }
  }

  it.each([
    [44_100, 48_000, 1000],
    [44_100, 48_000, 10_000],
    [44_100, 48_000, 15_000],
    [44_100, 48_000, 18_000],
    [48_000, 44_100, 15_000],
    [96_000, 44_100, 15_000],
    [48_000 * 1.05, 48_000, 10_000],
  ])('de %d para %d Hz, um tom de %d Hz sai limpo e no mesmo volume', (from, to, frequency) => {
    const { level, dirt } = quality(from, to, frequency)
    expect(Math.abs(level)).toBeLessThan(0.5)
    expect(dirt).toBeLessThan(-60)
  })

  it.each([
    [96_000, 44_100, 30_000],
    [48_000, 16_000, 12_000],
  ])('de %d para %d Hz, o que não cabe na taxa nova (%d Hz) sai, em vez de virar outro som', (from, to, frequency) => {
    expect(quality(from, to, frequency).total).toBeLessThan(-60)
  })
})

describe('de vários canais para dois', () => {
  const planes = (...values: number[]) => values.map((value) => Float32Array.of(value))
  /** O peso de costume do centro e dos traseiros (−3 dB). */
  const HALF_POWER = Math.SQRT1_2
  const mixed = (...values: number[]) => toStereo(planes(...values)).map((plane) => plane[0] ?? Number.NaN)
  const expectMix = (values: number[], left: number, right: number) => {
    const [a, b] = mixed(...values)
    expect(a).toBeCloseTo(left, 5)
    expect(b).toBeCloseTo(right, 5)
  }

  it('5.1: o centro (a voz dos filmes) vai para os dois lados, e cada traseiro para o seu', () => {
    expectMix([0, 0, 0.4, 0, 0, 0], 0.4 * HALF_POWER, 0.4 * HALF_POWER)
    expectMix([0, 0, 0, 0, 0.4, 0], 0.4 * HALF_POWER, 0)
    expectMix([0, 0, 0, 0, 0, 0.4], 0, 0.4 * HALF_POWER)
    expectMix([0.3, 0.2, 0, 0, 0, 0], 0.3, 0.2)
  })

  it('3 canais, quatro (sem centro), 5.0, 6.1 e 7.1', () => {
    expectMix([0, 0, 0.4], 0.4 * HALF_POWER, 0.4 * HALF_POWER)
    expectMix([0, 0, 0.4, 0], 0.4 * HALF_POWER, 0)
    expectMix([0, 0, 0, 0, 0.4], 0, 0.4 * HALF_POWER)
    expectMix([0, 0, 0, 0, 0, 0.4, 0], 0.4 * HALF_POWER, 0)
    expectMix([0, 0, 0, 0, 0, 0, 0.4, 0], 0.4 * HALF_POWER, 0)
  })

  it('todos altos ao mesmo tempo: a soma não passa do máximo', () => {
    for (const value of mixed(0.9, 0.9, 0.9, 0.9, 0.9, 0.9)) expect(value).toBeLessThanOrEqual(1)
  })

  it('mono e estéreo passam como estão', () => {
    const stereo = planes(0.95, -0.95)
    expect(toStereo(stereo)).toBe(stereo)
  })
})

describe('reduzir ruído', () => {
  it('abaixa o chiado, mantém o tom e devolve a mesma quantidade de amostras', () => {
    const hiss = noise(3, 0.02)
    const sound = new Float32Array(hiss.length)
    sound.set(tone(1, 440, 0.4), RATE)
    const mixed = sound.map((value, index) => value + (hiss[index] ?? 0))
    const profile = new NoiseProfile()
    for (const block of blocks(mixed)) profile.push([block])
    const denoiser = new Denoiser(1, profile.finish(), 0.7)
    const parts: Float32Array[] = []
    for (const block of blocks(mixed)) parts.push(denoiser.push([block])[0] as Float32Array)
    parts.push(denoiser.push([new Float32Array(0)], true)[0] as Float32Array)
    const out = Float32Array.from(parts.flatMap((part) => Array.from(part)))
    expect(out.length).toBe(mixed.length)
    // No trecho só de chiado, pelo menos 12 dB a menos; no do tom, quase o mesmo nível.
    expect(toDb(rms(out, RATE * 0.3, RATE * 0.8)) - toDb(rms(mixed, RATE * 0.3, RATE * 0.8))).toBeLessThan(-12)
    expect(Math.abs(toDb(rms(out, RATE * 1.3, RATE * 1.8)) - toDb(rms(sound, RATE * 1.3, RATE * 1.8)))).toBeLessThan(1)
  })
})
