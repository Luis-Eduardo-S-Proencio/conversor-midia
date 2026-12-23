import { describe, expect, it } from 'vitest'
import { freeMargin, inkBand, type InkBand } from './free-spot'
import type { TextStamp } from './stamps'

const page = { width: 200, height: 300 }
const measure = (text: string, size: number) => text.length * size * 0.5
const stamp: TextStamp = { pages: [1], items: [{ text: '{pagina}', horizontal: 'center', vertical: 'bottom' }], size: 10, color: '#000000', family: 'sans', bold: false, margin: 28, start: 1, fileName: '', date: '' }

/** Uma faixa branca com retângulos pintados: `[x0, x1, de, até]`, em pontos, a partir da borda. */
function band(...marks: Array<[x0: number, x1: number, from: number, to: number]>): InkBand {
  const [columns, rows, cell] = [100, 40, 2]
  const ink = new Uint8Array(columns * rows)
  for (const [x0, x1, from, to] of marks) for (let row = from / cell; row < to / cell; row += 1) for (let column = x0 / cell; column < x1 / cell; column += 1) ink[row * columns + column] = 1
  return { columns, rows, cell, ink }
}

describe('lugar livre para o número da página', () => {
  it('sem nada no caminho, fica onde a pessoa pediu', () => {
    expect(freeMargin(stamp, 0, page, band(), measure)).toBe(28)
    // Um texto ao lado não atrapalha.
    expect(freeMargin(stamp, 0, page, band([0, 60, 20, 50]), measure)).toBe(28)
  })

  it('em cima de um texto, muda o mínimo para não cobrir', () => {
    const margin = freeMargin(stamp, 0, page, band([80, 120, 26, 36]), measure)
    expect(margin).not.toBeNull()
    expect(margin).not.toBe(28)
    expect(Math.abs((margin ?? 0) - 28)).toBeLessThanOrEqual(16)
  })

  it('nunca encosta na borda nem some para o meio da página: sem lugar, diz que não há', () => {
    expect(freeMargin(stamp, 0, page, band([0, 200, 0, 80]), measure)).toBeNull()
  })

  it('no alto da página, a mesma conta a partir de cima', () => {
    const top: TextStamp = { ...stamp, items: [{ text: '{pagina}', horizontal: 'center', vertical: 'top' }] }
    expect(freeMargin(top, 0, page, band(), measure)).toBe(28)
    expect(freeMargin(top, 0, page, band([80, 120, 26, 36]), measure)).not.toBe(28)
  })
})

describe('a faixa desenhada', () => {
  /** Uma imagem de uma cor só, com um ponto de outra. */
  function pixels(width: number, height: number, paper: number, dots: Array<[x: number, y: number]>) {
    const data = new Uint8ClampedArray(width * height * 4).fill(paper)
    for (const [x, y] of dots) data.set([0, 0, 0, 255], (y * width + x) * 4)
    return data
  }

  it('conta as linhas a partir da borda, no alto ou no pé', () => {
    const image = pixels(8, 8, 255, [[0, 0]])
    expect([...inkBand(image, 8, 8, 1, 'top').ink].indexOf(1)).toBe(0)
    expect([...inkBand(image, 8, 8, 1, 'bottom').ink].indexOf(1)).toBe(12)
  })

  it('papel colorido é fundo, e não conteúdo', () => {
    expect([...inkBand(pixels(8, 8, 180, []), 8, 8, 1, 'top').ink].some(Boolean)).toBe(false)
    expect([...inkBand(pixels(8, 8, 180, [[3, 3]]), 8, 8, 1, 'top').ink].filter(Boolean)).toHaveLength(1)
  })
})
