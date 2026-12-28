import { describe, expect, it } from 'vitest'
import { applyCutout, applyKeep, coverageAt, cutoutGuide, guideSize, type SubjectMask } from './cutout'
import type { Pixels } from './filters'

const RED = [220, 30, 40] as const
const GREEN = [40, 200, 60] as const

/** Máscara de 64 × 64: objeto à esquerda de `edge` (em pontos da máscara), com uma rampa de 4 pontos. */
function halfMask(edge: number): SubjectMask {
  const side = 64
  const data = new Uint8Array(side * side)
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) data[y * side + x] = Math.round(Math.min(1, Math.max(0, (edge - x) / 4 + 0.5)) * 255)
  return { data, side }
}

/**
 * Foto com o objeto vermelho à esquerda e o fundo verde à direita, misturados no contorno na mesma proporção que a
 * máscara diz (como a câmera mistura as cores num pixel que pega os dois).
 */
function photo(width: number, height: number, mask: SubjectMask): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = coverageAt(mask, width, height, x, y)
      const at = (y * width + x) * 4
      for (let channel = 0; channel < 3; channel += 1) data[at + channel] = a * (RED[channel] ?? 0) + (1 - a) * (GREEN[channel] ?? 0)
      data[at + 3] = 255
    }
  }
  return { width, height, data }
}

describe('recorte pela máscara do modelo', () => {
  it('a máscara cobre a foto esticada, sem degraus, e tira o véu fraco e os furinhos', () => {
    const side = 4
    const mask: SubjectMask = { side, data: Uint8Array.from([0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255]) }
    // Foto 8 × 2: cada ponto da máscara vale 2 pixels na largura.
    expect(coverageAt(mask, 8, 2, 0, 0)).toBe(0)
    expect(coverageAt(mask, 8, 2, 7, 1)).toBe(1)
    const ramp = [2, 3, 4, 5].map((x) => coverageAt(mask, 8, 2, x, 0))
    for (const [index, value] of ramp.entries()) if (index > 0) expect(value).toBeGreaterThan(ramp[index - 1] ?? 1)
    const faint: SubjectMask = { side: 1, data: Uint8Array.from([8]) }
    expect(coverageAt(faint, 10, 10, 5, 5)).toBe(0)
    const almost: SubjectMask = { side: 1, data: Uint8Array.from([250]) }
    expect(coverageAt(almost, 10, 10, 5, 5)).toBe(1)
  })

  it('a cópia reduzida tem até 1024 px no lado maior', () => {
    expect(guideSize(4000, 3000)).toEqual({ width: 1024, height: 768 })
    expect(guideSize(600, 400)).toEqual({ width: 600, height: 400 })
  })

  it('o fundo fica transparente, o objeto fica como era, e o contorno perde o verde (sem halo)', () => {
    const [width, height] = [256, 64]
    const mask = halfMask(32)
    const pixels = photo(width, height, mask)
    const guide = cutoutGuide(pixels, mask, 1)
    const band = { width, height, data: pixels.data.slice() }
    const removed = applyCutout(band, 0, height, mask, guide)
    expect(removed / (width * height)).toBeCloseTo(0.5, 1)

    const at = (x: number) => Array.from(band.data.subarray((32 * width + x) * 4, (32 * width + x) * 4 + 4))
    expect(at(10)).toEqual([...RED, 255])
    expect(at(250)[3]).toBe(0)
    // Cada pixel do contorno: meio transparente, com a cor do objeto (o verde da mistura saiu).
    let edge = 0
    for (let x = 0; x < width; x += 1) {
      const [r = 0, g = 0, b = 0, a = 0] = at(x)
      if (a === 0 || a === 255) continue
      edge += 1
      expect(Math.abs(r - RED[0]), `x = ${x}`).toBeLessThan(25)
      expect(Math.abs(g - RED[1]), `x = ${x}`).toBeLessThan(25)
      expect(Math.abs(b - RED[2]), `x = ${x}`).toBeLessThan(25)
    }
    expect(edge).toBeGreaterThan(4)
  })

  it('em faixas, sai igual à foto inteira de uma vez', () => {
    const [width, height] = [96, 90]
    const mask = halfMask(30)
    const pixels = photo(width, height, mask)
    const guide = cutoutGuide(guideCopy(pixels), mask, 0.5)
    const whole = { width, height, data: pixels.data.slice() }
    applyCutout(whole, 0, height, mask, guide)
    const banded = pixels.data.slice()
    for (let top = 0; top < height; top += 32) {
      const rows = Math.min(32, height - top)
      const band = { width, height: rows, data: banded.slice(top * width * 4, (top + rows) * width * 4) }
      applyCutout(band, top, height, mask, guide)
      banded.set(band.data, top * width * 4)
    }
    expect(banded).toEqual(whole.data)
  })
})

/** Metade das medidas, pela média de cada 2 × 2 (o Worker reduz pelo canvas). */
function guideCopy({ width, height, data }: Pixels): Pixels {
  const [w, h] = [width / 2, height / 2]
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1)
      for (let channel = 0; channel < 4; channel += 1) {
        let sum = 0
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ] as const)
          sum += data[((2 * y + dy) * width + 2 * x + dx) * 4 + channel] ?? 0
        out[(y * w + x) * 4 + channel] = sum / 4
      }
  return { width: w, height: h, data: out }
}

describe('borracha', () => {
  it('apaga só o que foi marcado, sem mexer nas cores', () => {
    // Máscara 2 × 2: a metade da direita foi apagada.
    const keep = { data: new Uint8Array([255, 0, 255, 0]), side: 2 }
    const band = { width: 8, height: 2, data: new Uint8ClampedArray(8 * 2 * 4).fill(200) }
    applyKeep(band, 0, 2, keep)
    expect([...band.data.slice(0, 4)]).toEqual([200, 200, 200, 200])
    expect([...band.data.slice(7 * 4, 8 * 4)]).toEqual([200, 200, 200, 0])
  })
})
