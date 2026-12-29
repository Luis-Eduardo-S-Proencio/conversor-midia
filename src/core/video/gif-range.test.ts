import { describe, expect, it } from 'vitest'
import { MAX_GIF_SECONDS, validateGifRange } from './gif'
import { GIF_LENGTHS, MAX_FILM_SECONDS, filmPasses, fitsLength, lengthOf, moveEdge, moveRange, rangeLength, slidingView, steadyView, withLength } from './gif-range'
import { fieldsOfRange } from './trim'

const range = (start: number, end: number) => ({ start, end })

describe('trecho do GIF', () => {
  it('mover mantém a duração e para nas pontas do vídeo', () => {
    expect(moveRange(range(2, 7), 4, 20)).toEqual(range(4, 9))
    expect(moveRange(range(2, 7), -3, 20)).toEqual(range(0, 5))
    expect(moveRange(range(2, 7), 18, 20)).toEqual(range(15, 20))
    expect(moveRange(range(0, 4.013), 2, 4.013)).toEqual(range(0, 4.013))
  })

  it('puxar uma ponta não cruza a outra, não sai do vídeo e não passa do máximo', () => {
    expect(moveEdge(range(4, 9), 'start', 6.5, 60)).toEqual(range(6.5, 9))
    expect(moveEdge(range(4, 9), 'start', 12, 60)).toEqual(range(8.9, 9))
    expect(moveEdge(range(4, 9), 'end', 1, 60)).toEqual(range(4, 4.1))
    expect(moveEdge(range(4, 9), 'end', 50, 60)).toEqual(range(4, 19))
    expect(moveEdge(range(20, 30), 'start', 0, 60)).toEqual(range(15, 30))
    expect(moveEdge(range(4, 9), 'end', 50, 12.345)).toEqual(range(4, 12.345))
  })

  it('duração pronta mantém o começo, ou recua quando não cabe até o fim', () => {
    expect(withLength(range(4, 9), 3, 20)).toEqual(range(4, 7))
    expect(withLength(range(18, 20), 10, 20)).toEqual(range(10, 20))
    expect(lengthOf(range(1.2, 6.2))).toBe(5)
    expect(lengthOf(range(1.2, 6.3))).toBeUndefined()
    expect(fitsLength(5, 4.9)).toBe(false)
    expect(fitsLength(5, 4.999)).toBe(true)
  })

  it('qualquer ponto com a duração máxima continua válido depois de virar texto e voltar', () => {
    for (let start = 0; start < 5; start += 0.0137) {
      const moved = withLength(range(start, start + 1), MAX_GIF_SECONDS, 40)
      expect(validateGifRange(fieldsOfRange(moved), 40).ok, String(start)).toBe(true)
    }
  })
})

describe('o que o filme mostra', () => {
  it('com a moldura parada, o trecho ocupa sempre o mesmo lugar', () => {
    for (const length of GIF_LENGTHS) {
      const shown = range(7, 7 + length)
      const { from, span } = slidingView(shown)
      expect((shown.start - from) / span).toBeCloseTo(0.2)
      expect((shown.end - from) / span).toBeCloseTo(0.8)
    }
  })

  it('vídeo curto aparece inteiro; no longo, o filme acompanha o trecho', () => {
    expect(steadyView(0, range(4, 9), 16.8)).toEqual({ from: 0, span: 16.8 })
    const inside = steadyView(100, range(110, 120), 600)
    expect(inside).toEqual({ from: 100, span: MAX_FILM_SECONDS })
    expect(steadyView(100, range(125, 135), 600).from).toBe(105)
    expect(steadyView(100, range(97, 102), 600).from).toBe(97)
    expect(steadyView(100, range(40, 45), 600).from).toBe(27.5) // longe dali: o trecho fica no meio
    expect(steadyView(0, range(595, 600), 600).from).toBe(570)
    expect(rangeLength(range(0, MAX_GIF_SECONDS))).toBeLessThan(MAX_FILM_SECONDS)
  })

  it('miniaturas: poucas primeiro, depois todas, sem passar da largura do canvas', () => {
    const passes = (duration: number, width = 1920, height = 1080) => filmPasses({ duration, width, height })
    expect(passes(1)).toEqual([8])
    expect(passes(10)).toEqual([8, 30])
    expect(passes(600)).toEqual([8, 80])
    expect(passes(600, 1080, 1920)).toEqual([8, 80])
    expect(passes(600, 3440, 1440)).toEqual([8, 59])
  })
})
