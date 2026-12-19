import { describe, expect, it } from 'vitest'
import { inkFrames, type InkArea } from './theme-ink'

const area = (x: number, y: number, width: number, height: number): InkArea => ({
  x,
  y,
  width,
  height,
  radius: Math.hypot(Math.max(x, width - x), Math.max(y, height - y)),
})

/** Sorteio repetível, para uma falha poder ser vista de novo. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

const pathOf = (frame: Keyframe | undefined) => /path\("(.+)"\)/.exec(String(frame?.['clipPath']))?.[1] ?? ''
const commands = (path: string) => path.replace(/[^A-Z]/g, '')
const context = new OffscreenCanvas(1, 1).getContext('2d')

const covers = (path: string, x: number, y: number) => context?.isPointInPath(new Path2D(path), x, y)

describe('inkFrames', () => {
  it('os quadros têm os mesmos comandos, na mesma ordem: o navegador consegue passar de um ao outro', () => {
    const layers = inkFrames(area(950, 30, 1280, 800), seeded(1))
    expect(layers).toHaveLength(3)
    for (const frames of layers) {
      const first = commands(pathOf(frames[0]))
      expect(first.length).toBeGreaterThan(100)
      for (const frame of frames) {
        expect(commands(pathOf(frame))).toBe(first)
        expect(String(frame['clipPath'])).not.toMatch(/NaN|Infinity/)
        expect(CSS.supports('clip-path', String(frame['clipPath']))).toBe(true)
      }
    }
  })

  it('no fim, as três camadas cobrem a tela inteira, saia a tinta de onde sair', () => {
    const screens = [area(950, 30, 1280, 800), area(330, 25, 390, 844), area(0, 0, 1920, 1080), area(90, 260, 360, 780)]
    for (const [index, screen] of screens.entries()) {
      for (let seed = 1; seed <= 25; seed++) {
        for (const frames of inkFrames(screen, seeded(seed * 100 + index))) {
          const last = pathOf(frames.at(-1))
          for (const x of [0.5, screen.width / 2, screen.width - 0.5]) {
            for (const y of [0.5, screen.height / 2, screen.height - 0.5]) expect(covers(last, x, y), `semente ${seed}, ponto ${x} ${y}`).toBe(true)
          }
        }
      }
    }
  })

  it('no meio, a cor vai na frente do tema novo', () => {
    const screen = area(640, 400, 1280, 800)
    const [outer, , inner] = inkFrames(screen, seeded(7)).map((frames) => pathOf(frames[6]))
    let color = 0
    let theme = 0
    for (let x = 5; x < screen.width; x += 10) {
      for (let y = 5; y < screen.height; y += 10) {
        if (covers(outer ?? '', x, y)) color++
        if (covers(inner ?? '', x, y)) theme++
      }
    }
    expect(theme).toBeGreaterThan(0)
    expect(color).toBeGreaterThan(theme * 1.1)
  })
})
