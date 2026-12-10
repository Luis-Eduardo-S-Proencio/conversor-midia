import { describe, expect, it } from 'vitest'
import { NO_WATERMARK } from './photo-edit'
import { WATERMARK_PLACES, placeFromCenter, stampCenter, stampSize, tileCenters } from './watermark'

const AREA = { width: 1000, height: 500 }
// Margem: 3% do lado menor = 15 px. Carimbo de 20% da largura e um quarto de alto: 200 × 50.
const STAMP = stampSize(AREA, { ...NO_WATERMARK, scale: 20 }, 0.25)

describe('tamanho do carimbo', () => {
  it('largura pela parte do quadro; altura pela proporção natural, ou esticada quando não mantém', () => {
    expect(STAMP).toEqual({ width: 200, height: 50, boxWidth: 200, boxHeight: 50 })
    const free = stampSize(AREA, { ...NO_WATERMARK, scale: 20, keepRatio: false, stretch: 200 }, 0.25)
    expect([free.width, free.height]).toEqual([200, 100])
    // Manter a proporção ignora o esticado guardado.
    expect(stampSize(AREA, { ...NO_WATERMARK, scale: 20, keepRatio: true, stretch: 300 }, 0.25).height).toBe(50)
  })

  it('a caixa em volta acompanha a inclinação', () => {
    const turned = stampSize(AREA, { ...NO_WATERMARK, scale: 20, rotation: 90 }, 0.25)
    expect(turned.boxWidth).toBeCloseTo(50)
    expect(turned.boxHeight).toBeCloseTo(200)
    const diagonal = stampSize(AREA, { ...NO_WATERMARK, scale: 20, rotation: -45 }, 0.25)
    expect(diagonal.boxWidth).toBeCloseTo(250 / Math.SQRT2)
  })
})

describe('lugar', () => {
  it('0 e 100 encostam na margem; 50 é o meio', () => {
    expect(stampCenter(AREA, { x: 0, y: 0 }, STAMP)).toEqual({ x: 115, y: 40 })
    expect(stampCenter(AREA, { x: 100, y: 100 }, STAMP)).toEqual({ x: 885, y: 460 })
    expect(stampCenter(AREA, { x: 50, y: 50 }, STAMP)).toEqual({ x: 500, y: 250 })
  })

  it('arrastar devolve o lugar de onde o centro foi solto, sem sair do espaço livre', () => {
    for (const place of [{ x: 0, y: 0 }, { x: 37.5, y: 80 }, { x: 100, y: 12 }]) {
      const back = placeFromCenter(AREA, STAMP, stampCenter(AREA, place, STAMP))
      expect(back.x).toBeCloseTo(place.x)
      expect(back.y).toBeCloseTo(place.y)
    }
    expect(placeFromCenter(AREA, STAMP, { x: -300, y: 9000 })).toEqual({ x: 0, y: 100 })
  })

  it('carimbo maior que o quadro fica no meio, e arrastar não o tira de lá', () => {
    const huge = stampSize(AREA, { ...NO_WATERMARK, scale: 100 }, 1)
    expect(stampCenter(AREA, { x: 0, y: 0 }, huge).y).toBe(250)
    expect(placeFromCenter(AREA, huge, { x: 500, y: 10 }).y).toBe(50)
  })

  it('os nove atalhos são lugares diferentes, com nomes diferentes', () => {
    expect(new Set(WATERMARK_PLACES.map(({ x, y }) => `${x},${y}`)).size).toBe(9)
    expect(new Set(WATERMARK_PLACES.map(({ label }) => label)).size).toBe(9)
  })
})

describe('repetida pela foto toda', () => {
  it('fileiras desencontradas que cobrem o quadro até as bordas', () => {
    const centers = tileCenters(AREA, STAMP)
    const rows = [...new Set(centers.map(({ y }) => y))]
    expect(rows.length).toBeGreaterThan(2)
    const first = (y: number) => Math.min(...centers.filter((center) => center.y === y).map(({ x }) => x))
    expect(first(rows[0] ?? 0)).not.toBe(first(rows[1] ?? 0))
    expect(Math.max(...centers.map(({ x }) => x))).toBeGreaterThanOrEqual(AREA.width - STAMP.boxWidth)
    expect(Math.max(...rows)).toBeGreaterThanOrEqual(AREA.height - STAMP.boxHeight)
  })
})
