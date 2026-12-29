import { describe, expect, it } from 'vitest'
import { DRAWING_MODEL, MODEL_FOR, MODEL_SCALE, PHOTO_MODEL, UPSCALE_MODELS, placeInResult, upscaleMinutes, upscaleTiles } from './upscale-model'

describe('Melhorar com IA: os modelos', () => {
  it('revisão fixa, um arquivo com tamanho e impressão digital, pasta com o começo da revisão', () => {
    for (const pack of UPSCALE_MODELS) {
      expect(pack.revision).toMatch(/^[0-9a-f]{40}$/)
      expect(pack.id.endsWith(pack.revision.slice(0, 8))).toBe(true)
    }
    expect(DRAWING_MODEL.files).toEqual([{ path: 'model.onnx', bytes: 2_492_908, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }])
    expect(MODEL_FOR).toEqual({ photo: PHOTO_MODEL, drawing: DRAWING_MODEL })
    expect(PHOTO_MODEL.files).toEqual([{ path: 'realesr-general-x4v3.onnx', bytes: 4_866_396, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }])
    expect(MODEL_SCALE).toBe(4)
  })
})

describe('Ampliar com IA: pedaços da foto', () => {
  it('cobrem a foto inteira, sem sobrar nem repetir pixel', () => {
    const [width, height] = [500, 301]
    const tiles = upscaleTiles(width, height, 192, 16)
    const covered = new Uint8Array(width * height)
    for (const { core } of tiles) for (let y = core.y; y < core.y + core.height; y += 1) for (let x = core.x; x < core.x + core.width; x += 1) covered[y * width + x] = (covered[y * width + x] ?? 0) + 1
    expect(covered.every((count) => count === 1)).toBe(true)
    expect(tiles).toHaveLength(3 * 2)
  })

  it('cada um lê a borda em volta, sem passar da foto', () => {
    const tiles = upscaleTiles(500, 301, 192, 16)
    expect(tiles[0]).toEqual({ core: { x: 0, y: 0, width: 192, height: 192 }, read: { x: 0, y: 0, width: 208, height: 208 } })
    expect(tiles[1]).toEqual({ core: { x: 192, y: 0, width: 192, height: 192 }, read: { x: 176, y: 0, width: 224, height: 208 } })
    expect(tiles.at(-1)).toEqual({ core: { x: 384, y: 192, width: 116, height: 109 }, read: { x: 368, y: 176, width: 132, height: 125 } })
  })

  it('foto menor que um pedaço: um só, a foto inteira', () => {
    expect(upscaleTiles(40, 30)).toEqual([{ core: { x: 0, y: 0, width: 40, height: 30 }, read: { x: 0, y: 0, width: 40, height: 30 } }])
  })

  it('no resultado, pedaços vizinhos se encostam em qualquer aumento', () => {
    for (const factor of [1.5, 2, 3, 4]) {
      const tiles = upscaleTiles(333, 257, 100, 8)
      const total = Math.round(333 * factor)
      const rows = new Map<number, number>()
      for (const { core } of tiles) {
        const place = placeInResult(core, factor)
        if (core.x === 0) expect(place.x).toBe(0)
        rows.set(place.y, (rows.get(place.y) ?? 0) + place.width)
      }
      for (const width of rows.values()) expect(width).toBe(total)
    }
    expect(placeInResult({ x: 100, y: 0, width: 100, height: 57 }, 1.5)).toEqual({ x: 150, y: 0, width: 150, height: 86 })
  })

  it('tempo estimado: 40 s por megapixel no processador e 15 s na placa de vídeo, em minutos inteiros e nunca zero', () => {
    expect(upscaleMinutes({ width: 4000, height: 3000 }, 'cpu')).toBe(8)
    expect(upscaleMinutes({ width: 3000, height: 2000 }, 'cpu')).toBe(4)
    expect(upscaleMinutes({ width: 4000, height: 3000 }, 'gpu')).toBe(3)
    expect(upscaleMinutes({ width: 4000, height: 3000 }, 'cpu', 'drawing')).toBe(4)
    expect(upscaleMinutes({ width: 100, height: 100 }, 'cpu')).toBe(1)
    expect(upscaleMinutes({ width: 100, height: 100 }, 'gpu')).toBe(1)
  })
})
