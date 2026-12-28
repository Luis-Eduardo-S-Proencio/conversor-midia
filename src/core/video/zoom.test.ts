import { describe, expect, it } from 'vitest'
import { dragZoom, newZoom, sanitizeZooms, zoomAt, zoomMatrix, zoomsInRanges, type VideoZoom } from './zoom'

const zoom = (changes: Partial<VideoZoom> = {}): VideoZoom => ({ id: 1, start: 2, end: 6, scale: 2, x: 0.5, y: 0.5, ...changes })

describe('zoom num trecho', () => {
  it('entra aos poucos, fica e volta ao normal', () => {
    const at = (time: number) => zoomAt([zoom()], time)?.scale ?? 1
    expect([at(1.9), at(2), at(2.5), at(4), at(5.5), at(6)]).toEqual([1, 1, 2, 2, 2, 1])
    expect(at(2.25)).toBeCloseTo(1.5)
    expect(at(5.75)).toBeCloseTo(1.5)
  })

  it('num trecho curto, a entrada e a saída cabem nele', () => {
    expect(zoomAt([zoom({ end: 2.6 })], 2.3)?.scale).toBe(2)
  })

  it('nunca deixa borda vazia, em qualquer canto', () => {
    for (const x of [0, 0.3, 1]) {
      const [scale, , , , left] = zoomMatrix({ scale: 2.5, x, y: 0 }, { width: 640, height: 360 })
      expect(left).toBeLessThanOrEqual(0)
      expect(left + 640 * scale).toBeGreaterThanOrEqual(640)
    }
  })

  it('arrastar leva a imagem com o dedo, até a borda', () => {
    const start = zoom()
    const left = (value: VideoZoom) => zoomMatrix(value, { width: 100, height: 100 })[4]
    expect(left(dragZoom(start, 0.1, 0)) - left(start)).toBeCloseTo(10)
    expect(dragZoom(start, 9, -9)).toMatchObject({ x: 0, y: 1 })
  })

  it('novo: perto do fim, cabe no vídeo', () => {
    expect(newZoom(1, 9.9, 10)).toMatchObject({ start: 9.5, end: 10 })
    expect(newZoom(1, 1, 10)).toMatchObject({ start: 1, end: 4 })
  })

  it('o que caiu numa parte excluída não vai para o arquivo', () => {
    expect(zoomsInRanges([zoom()], [{ start: 0, end: 2 }])).toEqual([])
    expect(zoomsInRanges([zoom()], [{ start: 5, end: 8 }])).toHaveLength(1)
  })

  it('o Worker recusa números inválidos e segura os exagerados', () => {
    expect(sanitizeZooms([zoom({ scale: Number.NaN }), zoom({ start: 20, end: 30 }), zoom({ scale: 99, x: -3 })], 10)).toEqual([zoom({ scale: 4, x: 0 })])
    expect(sanitizeZooms(undefined, 10)).toEqual([])
  })
})
