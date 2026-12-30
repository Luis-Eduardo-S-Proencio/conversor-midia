import { describe, expect, it } from 'vitest'
import { addFlatGrain } from './background-grain'

const SIDE = 64
type Color = readonly [number, number, number]

/** Um quadrado com a cor de cada ponto. */
function picture(colorAt: (x: number, y: number) => Color): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SIDE * SIDE * 4)
  for (let y = 0; y < SIDE; y += 1) for (let x = 0; x < SIDE; x += 1) data.set([...colorAt(x, y), 255], (y * SIDE + x) * 4)
  return data
}

const inside = (x: number, y: number) => x >= 20 && x < 44 && y >= 20 && y < 44
const changes = (data: Uint8ClampedArray, before: Uint8ClampedArray) => data.reduce((count, value, index) => count + (value === before[index] ? 0 : 1), 0)

describe('grão nas áreas lisas', () => {
  it('fundo de uma cor só e objeto liso ganham grão, pequeno e sempre o mesmo', () => {
    const before = picture((x, y) => (inside(x, y) ? [200, 40, 40] : [59, 130, 246]))
    const [one, two] = [before.slice(), before.slice()]
    expect(addFlatGrain(one, SIDE)).toBe(true)
    addFlatGrain(two, SIDE)
    expect(one).toEqual(two)
    expect(changes(one, before)).toBeGreaterThan(SIDE * SIDE * 2)
    for (let index = 0; index < one.length; index += 1) expect(Math.abs((one[index] ?? 0) - (before[index] ?? 0))).toBeLessThanOrEqual(index % 4 === 3 ? 0 : 32)
  })

  it('o contorno do objeto não é tocado', () => {
    const before = picture((x, y) => (inside(x, y) ? [200, 40, 40] : [59, 130, 246]))
    const data = before.slice()
    addFlatGrain(data, SIDE)
    for (const x of [18, 19, 20, 21]) expect(Array.from(data.subarray((32 * SIDE + x) * 4, (32 * SIDE + x) * 4 + 4))).toEqual(Array.from(before.subarray((32 * SIDE + x) * 4, (32 * SIDE + x) * 4 + 4)))
  })

  it('o objeto pode encostar num lado da imagem', () => {
    expect(addFlatGrain(picture((x, y) => (x >= 20 && x < 44 && y >= 20 ? [200, 40, 40] : [255, 255, 255])), SIDE)).toBe(true)
  })

  it('fundo de estúdio, com um leve degradê do meio para os cantos', () => {
    const studio = (x: number, y: number): Color => {
      const light = 240 - Math.round(Math.hypot(x - 32, y - 32) * 1.1)
      return [light, light, light + 3]
    }
    expect(addFlatGrain(picture((x, y) => (inside(x, y) ? [200, 40, 40] : studio(x, y))), SIDE)).toBe(true)
  })

  it('fotos ficam como estão: céu em degradê e fundo com textura', () => {
    for (const before of [picture((x, y) => [90 + y, 140 + y, 200 + (x >> 4)]), picture((x, y) => [120 + ((x * 7 + y * 13) % 40), 110 + ((x * 5 + y * 3) % 40), 90])]) {
      const data = before.slice()
      expect(addFlatGrain(data, SIDE)).toBe(false)
      expect(changes(data, before)).toBe(0)
    }
  })
})
