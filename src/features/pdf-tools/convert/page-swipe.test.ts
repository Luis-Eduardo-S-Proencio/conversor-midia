import { describe, expect, it } from 'vitest'
import { swipeOffset, swipeStep } from './page-swipe'

const WIDTH = 340
const middle = { previous: true, next: true }

describe('swipeStep: para que página o dedo leva', () => {
  it('para a esquerda, a próxima; para a direita, a anterior', () => {
    expect(swipeStep({ offset: -150, speed: 0, width: WIDTH }, middle)).toBe(1)
    expect(swipeStep({ offset: 150, speed: 0, width: WIDTH }, middle)).toBe(-1)
  })

  it('arrastar pouco e devagar volta à mesma página', () => {
    expect(swipeStep({ offset: -40, speed: -0.05, width: WIDTH }, middle)).toBe(0)
    expect(swipeStep({ offset: 0, speed: 0, width: WIDTH }, middle)).toBe(0)
  })

  it('um toque rápido e curto também passa a página', () => {
    expect(swipeStep({ offset: -40, speed: -0.8, width: WIDTH }, middle)).toBe(1)
    expect(swipeStep({ offset: 40, speed: 0.8, width: WIDTH }, middle)).toBe(-1)
  })

  it('quem volta o dedo antes de soltar desiste, mesmo depois de ter ido longe', () => {
    expect(swipeStep({ offset: -150, speed: 0.8, width: WIDTH }, middle)).toBe(0)
  })

  it('na primeira e na última página, não passa do fim', () => {
    expect(swipeStep({ offset: 200, speed: 1, width: WIDTH }, { previous: false, next: true })).toBe(0)
    expect(swipeStep({ offset: -200, speed: -1, width: WIDTH }, { previous: true, next: false })).toBe(0)
  })
})

describe('swipeOffset: quanto a página anda', () => {
  it('acompanha o dedo quando há página daquele lado', () => {
    expect(swipeOffset(-120, middle)).toBe(-120)
    expect(swipeOffset(120, middle)).toBe(120)
  })

  it('sem página daquele lado, resiste', () => {
    expect(Math.abs(swipeOffset(120, { previous: false, next: true }))).toBeLessThan(40)
    expect(Math.abs(swipeOffset(-120, { previous: true, next: false }))).toBeLessThan(40)
  })
})
