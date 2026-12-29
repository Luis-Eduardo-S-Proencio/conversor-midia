import { describe, expect, it } from 'vitest'
import type { Pixels } from './filters'
import { applyTone, toneFixFor } from './tone'

/** Um degradê de cinzas de `low` a `high`, com cada canal multiplicado. */
function ramp(low: number, high: number, gains: readonly [number, number, number] = [1, 1, 1]): Pixels {
  const data = new Uint8ClampedArray(100 * 100 * 4)
  for (let pixel = 0; pixel < 10_000; pixel += 1) {
    const light = low + ((pixel % 100) / 99) * (high - low)
    data.set([light * gains[0], light * gains[1], light * gains[2], 255], pixel * 4)
  }
  return { width: 100, height: 100, data }
}

const range = ({ data }: Pixels) => {
  const greens = Array.from({ length: 100 }, (_, x) => data[x * 4 + 1] ?? 0)
  return Math.max(...greens) - Math.min(...greens)
}

describe('corrigir cor e luz', () => {
  it('foto que já está boa não muda', () => {
    expect(toneFixFor(ramp(4, 251))).toBeNull()
  })

  it('foto lavada ganha contraste, no máximo 15%', () => {
    const photo = ramp(60, 190)
    const fix = toneFixFor(photo)
    expect(fix).not.toBeNull()
    const before = range(photo)
    applyTone(photo.data, fix!)
    expect(range(photo)).toBeGreaterThan(before * 1.1)
    expect(range(photo)).toBeLessThanOrEqual(before * 1.16 + 1)
  })

  it('foto escura ganha luz nos tons médios; o preto continua preto', () => {
    const photo = ramp(2, 90)
    applyTone(photo.data, toneFixFor(photo)!)
    expect(photo.data[1]).toBeLessThanOrEqual(6)
    expect(photo.data[50 * 4 + 1]).toBeGreaterThan(55)
  })

  it('cor dominante é reduzida, sem sumir; numa cena de uma cor só, fica como está', () => {
    const warm = ramp(5, 225, [1.1, 1, 0.88])
    const fix = toneFixFor(warm)!
    expect(fix.gains[0]).toBeLessThan(1)
    expect(fix.gains[2]).toBeGreaterThan(1)
    expect(Math.max(...fix.gains.map((gain) => Math.abs(gain - 1)))).toBeLessThanOrEqual(0.1)
    expect(toneFixFor(ramp(4, 251, [1, 0.4, 0.3]))?.gains ?? [1, 1, 1]).toEqual([1, 1, 1])
  })

  it('imagem toda transparente não quebra', () => {
    expect(toneFixFor({ width: 1, height: 1, data: new Uint8ClampedArray(4) })).toBeNull()
  })
})
