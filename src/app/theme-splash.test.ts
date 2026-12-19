import { describe, expect, it } from 'vitest'
import { blob } from './theme-splash'

/** Sorteio repetível, para uma falha poder ser vista de novo. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

/** Os pontos por onde a borda da mancha passa (o primeiro contorno do desenho), medidos nas curvas. */
function edgePoints(path: string): Array<[number, number]> {
  const [outline = ''] = path.split('Z')
  const [start = '', ...curves] = outline.slice(1).split('C')
  let from = start.split(' ').map(Number)
  return curves.flatMap((curve) => {
    const [ax = 0, ay = 0, bx = 0, by = 0, x = 0, y = 0] = curve.split(' ').map(Number)
    const [sx = 0, sy = 0] = from
    from = [x, y]
    return [0.25, 0.5, 0.75, 1].map((t): [number, number] => {
      const mix = (p0: number, p1: number, p2: number, p3: number) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
      return [mix(sx, ax, bx, x), mix(sy, ay, by, y)]
    })
  })
}

describe('blob', () => {
  it('cobre tudo até "inside" e não passa de "outside", qualquer que seja o sorteio', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { path, inside, outside } = blob(seeded(seed))
      expect(path).not.toMatch(/NaN|Infinity/)
      const radii = edgePoints(path).map(([x, y]) => Math.hypot(x, y))
      expect(radii.length).toBe(480)
      expect(Math.min(...radii), `semente ${seed}`).toBeGreaterThanOrEqual(inside)
      expect(Math.max(...radii), `semente ${seed}`).toBeLessThanOrEqual(outside)
      // A folha é dividida pelo mais longe que a mancha chega: com pontas enormes, ela teria de crescer demais.
      expect(outside / inside).toBeLessThan(2)
    }
  })
})
