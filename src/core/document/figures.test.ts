import { describe, expect, it } from 'vitest'
import { LOREM, fill, gridRules, lines, page, run } from '../../test/page-builder'
import { belongsTo, findFigures, findLayers, replaceWithFigure } from './figures'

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

describe('findLayers (slides)', () => {
  it('uma forma só, com texto dentro: o texto fica de fora da figura', () => {
    expect(findLayers(page({ drawings: [shape(100, 100, 300, 200)], runs: [run('Etapa', 180, 150)] }))).toMatchObject([{ x0: 98.5, x1: 301.5, keepsText: true }])
  })

  it('desenho de várias partes (um gráfico) leva os rótulos na figura', () => {
    expect(findLayers(page({ drawings: [shape(100, 100, 160, 160), shape(165, 100, 220, 160)], runs: [run('Vendas', 140, 168)] }))).toMatchObject([{ keepsText: false }])
  })

  it('atrás de texto corrido, e do tamanho da página, só o desenho entra', () => {
    expect(findLayers(page({ drawings: [shape(60, 90, 530, 200)], runs: lines(LOREM, 72, 110, 85) }))).toMatchObject([{ keepsText: true }])
    expect(findLayers(page({ drawings: [shape(0, 0, 595, 842)], runs: [run('Título', 200, 400)] }))).toEqual([{ x0: 0, y0: 0, x1: 595, y1: 842, keepsText: true }])
  })

  it('até um desenho pequeno entra; menor que uma letra, não', () => {
    expect(findLayers(page({ drawings: [shape(72, 100, 80, 108)] }))).toHaveLength(1)
    expect(findLayers(page({ drawings: [shape(72, 100, 74, 102)] }))).toEqual([])
  })

  it('desenhos demais saem em uma figura só, sem refazer a página para cada um', () => {
    const icons = Array.from({ length: 60 }, (_, index) => shape(20 + (index % 6) * 90, 20 + Math.floor(index / 6) * 80, 40 + (index % 6) * 90, 40 + Math.floor(index / 6) * 80))
    expect(findLayers(page({ drawings: icons }))).toEqual([{ x0: 0, y0: 0, x1: 595, y1: 842, keepsText: true }])
  })
})

it('no slide, sai só o que é da figura: o fundo maior e o texto por cima ficam', () => {
  const original = page({ drawings: [shape(100, 100, 200, 200)], fills: [fill(0, 0, 595, 300, 'EEEEEE'), fill(120, 120, 180, 180, 'FF0000')], runs: [run('dentro', 120, 150)] })
  const kept = replaceWithFigure(original, { ...shape(98, 98, 202, 202), keepsText: true }, 'figura-1')
  expect(kept.runs).toHaveLength(1)
  expect(kept.fills.map((item) => item.color)).toEqual(['EEEEEE'])
  expect(replaceWithFigure(original, { ...shape(98, 98, 202, 202), keepsText: false }, 'figura-1').runs).toEqual([])
  expect(belongsTo(shape(0, 0, 300, 300), shape(100, 100, 200, 200))).toBe(false)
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
