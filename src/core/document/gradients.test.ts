import { describe, expect, it } from 'vitest'
import { page, run } from '../../test/page-builder'
import { gradientAreas, meanColor, settleGradients } from './gradients'

const axial = (...stops: Array<[number, string]>) => ['RadialAxial', 'axial', [0, 0, 1, 1], stops, [0, 0], [0, 1], null, null]
const gradient = (x0: number, y0: number, x1: number, y1: number, color: string | null = 'AABBCC', order = 1) => ({ x0, y0, x1, y1, color, order })

describe('cor média', () => {
  it('cada cor pesa pelo trecho que ocupa', () => {
    expect(meanColor(axial([0, '#000000'], [1, '#ffffff']))).toBe('808080')
    // Quase toda preta, com um fio branco no fim.
    expect(meanColor(axial([0, '#000000'], [0.9, '#000000'], [1, '#ffffff']))).toBe('0D0D0D')
    // Antes da primeira cor e depois da última, a da ponta.
    expect(meanColor(axial([0.4, '#ff0000'], [0.6, '#0000ff']))).toBe('800080')
  })

  it('o que não tem cores para juntar fica sem cor', () => {
    expect(meanColor(['Mesh', 4])).toBeUndefined()
    expect(meanColor(axial())).toBeUndefined()
    expect(meanColor(null)).toBeUndefined()
  })
})

describe('no Word e no Excel', () => {
  it('com texto por cima, vira fundo da cor média; sem texto, desenho; do tamanho da página, sai', () => {
    const settled = settleGradients(page({ runs: [run('Aviso', 80, 120)], gradients: [gradient(72, 100, 300, 140), gradient(72, 300, 200, 360), gradient(0, 0, 595, 842)] }))
    expect(settled.fills).toEqual([{ x0: 72, y0: 100, x1: 300, y1: 140, color: 'AABBCC', order: 1 }])
    expect(settled.drawings).toEqual([{ x0: 72, y0: 300, x1: 200, y1: 360 }])
    expect(settled.gradients).toEqual([])
  })

  it('estampa com texto por cima não pinta nada: a cor seria inventada', () => {
    const settled = settleGradients(page({ runs: [run('Aviso', 80, 120)], gradients: [gradient(72, 100, 300, 140, null)] }))
    expect(settled.fills).toEqual([])
    expect(settled.drawings).toEqual([])
  })
})

it('nos slides, o degradê repetido na mesma área entra uma vez, o de cima', () => {
  expect(gradientAreas(page({ gradients: [gradient(0, 0, 100, 50, 'AAAAAA', 1), gradient(0, 0, 100, 50, 'BBBBBB', 2), gradient(0, 60, 100, 90, 'CCCCCC', 3)] })).map((area) => area.color)).toEqual(['BBBBBB', 'CCCCCC'])
})
