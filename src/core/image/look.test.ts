import { describe, expect, it } from 'vitest'
import { applyColorMatrix, filterMatrix } from '../video/effects'
import { NEUTRAL_LOOK, isAdjusted, lookMatrix, type PhotoLook } from './look'

const paint = (look: Partial<PhotoLook>, color: [number, number, number]) => {
  const matrix = lookMatrix({ ...NEUTRAL_LOOK, ...look })
  const pixels = new Uint8ClampedArray([...color, 200])
  if (matrix) applyColorMatrix(pixels, matrix)
  return Array.from(pixels)
}

describe('cor da foto', () => {
  it('sem ajuste nem filtro, não há conta a fazer', () => {
    expect(lookMatrix(NEUTRAL_LOOK)).toBeNull()
    expect(lookMatrix({ ...NEUTRAL_LOOK, intensity: 0, filter: 'noir' })).toBeNull()
    expect(isAdjusted(NEUTRAL_LOOK)).toBe(false)
    expect(isAdjusted({ ...NEUTRAL_LOOK, sepia: 10 })).toBe(true)
  })

  it('preto e branco iguala os canais e mantém a luz; a transparência não muda', () => {
    const [r, g, b, a] = paint({ grayscale: 100 }, [208, 32, 32])
    expect([g, b]).toEqual([r, r])
    expect(r).toBe(Math.round(0.2126 * 208 + 0.7152 * 32 + 0.0722 * 32))
    expect(a).toBe(200)
  })

  it('exposição dobra a luz a cada ponto e o preto continua preto', () => {
    expect(paint({ exposure: 50 }, [60, 30, 0])).toEqual([120, 60, 0, 200])
    expect(paint({ exposure: -50 }, [60, 30, 0])).toEqual([30, 15, 0, 200])
  })

  it('brilho soma, contraste afasta do cinza médio, temperatura troca azul por vermelho', () => {
    expect(paint({ brightness: 100 }, [0, 50, 127])).toEqual([128, 178, 255, 200])
    expect(paint({ contrast: 100 }, [128, 178, 78])[1]).toBeGreaterThan(240)
    expect(paint({ contrast: -100 }, [0, 128, 255])).toEqual([128, 128, 128, 200])
    expect(paint({ temperature: 100 }, [100, 100, 100])).toEqual([140, 100, 60, 200])
  })

  it('o filtro é o mesmo do Editar vídeo, com a força pedida', () => {
    expect(lookMatrix({ ...NEUTRAL_LOOK, filter: 'vintage', intensity: 60 })?.map((value) => value.toFixed(6))).toEqual(filterMatrix('vintage', 60).map((value) => value.toFixed(6)))
  })

  it('os ajustes valem por cima do filtro', () => {
    const [r, g, b] = paint({ filter: 'sepia', grayscale: 100 }, [200, 80, 40])
    expect([g, b]).toEqual([r, r])
  })
})
