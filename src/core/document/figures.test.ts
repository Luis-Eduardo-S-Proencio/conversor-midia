import { describe, expect, it } from 'vitest'
import { LOREM, gridRules, lines, page, run } from '../../test/page-builder'
import { findFigures, replaceWithFigure } from './figures'

const shape = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 })

describe('findFigures', () => {
  it('desenhos próximos são uma figura só, com os rótulos e as linhas dela', () => {
    const [figure, ...rest] = findFigures(page({ drawings: [shape(100, 100, 160, 160), shape(165, 100, 220, 160)], rules: gridRules([98, 222], [98, 163]), runs: [run('Vendas', 140, 168)] }))
    expect(rest).toEqual([])
    expect(figure?.x0).toBeLessThan(98)
    expect(figure?.x1).toBeGreaterThan(222)
    expect(figure?.y1).toBeGreaterThan(169)
  })

  it('desenhos distantes são figuras separadas', () => {
    expect(findFigures(page({ drawings: [shape(100, 100, 160, 160), shape(100, 400, 180, 460)] }))).toHaveLength(2)
  })

  it('curva em volta de texto corrido é enfeite, não figura', () => {
    expect(findFigures(page({ drawings: [shape(60, 90, 530, 200), shape(60, 90, 530, 120)], runs: lines(LOREM, 72, 110, 85) }))).toEqual([])
  })

  it('ícone minúsculo e fundo da página inteira ficam de fora', () => {
    expect(findFigures(page({ drawings: [shape(72, 100, 80, 108)] }))).toEqual([])
    expect(findFigures(page({ drawings: [shape(0, 0, 595, 842), shape(0, 0, 595, 400)] }))).toEqual([])
  })

  it('página inteira de traços, sem texto corrido (mapa, planta), é uma figura só', () => {
    const strokes = Array.from({ length: 60 }, (_, index) => shape(20 + (index % 10) * 55, 20 + Math.floor(index / 10) * 130, 70 + (index % 10) * 55, 145 + Math.floor(index / 10) * 130))
    expect(findFigures(page({ drawings: strokes, runs: [run('Rua A', 100, 200), run('Rua B', 300, 500)] }))).toHaveLength(1)
    expect(findFigures(page({ drawings: strokes, runs: lines(LOREM, 72, 300, 85) }))).toEqual([])
  })

  it('página sem desenho não tem figura', () => {
    expect(findFigures(page({ runs: lines(LOREM, 72, 100, 85) }))).toEqual([])
  })
})

it('a área vira figura e o que estava dentro sai do texto', () => {
  const original = page({ drawings: [shape(100, 100, 200, 200)], runs: [run('dentro', 120, 150), run('fora', 120, 300)], rules: gridRules([110, 190], [110, 190]) })
  const replaced = replaceWithFigure(original, shape(95, 95, 205, 205), 'figura-1')
  expect(replaced.runs.map((item) => item.text)).toEqual(['fora'])
  expect(replaced.rules).toEqual([])
  expect(replaced.drawings).toEqual([])
  expect(replaced.images).toMatchObject([{ media: 'figura-1', x0: 95, y1: 205 }])
  expect(original.runs).toHaveLength(2)
})
