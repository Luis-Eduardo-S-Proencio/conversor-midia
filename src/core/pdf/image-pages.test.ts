import { describe, expect, it } from 'vitest'
import { MAX_PAGE_SIDE, PAGE_SIZES, planImagePages, type ImagePagesOptions } from './image-pages'

const OPTIONS: ImagePagesOptions = { size: 'a4', orientation: 'auto', margin: 0, fit: 'contain', perPage: 1, gap: 0, numbers: false }
const WIDE = { width: 4000, height: 3000 }
const TALL = { width: 3000, height: 4000 }
const [A4_SHORT, A4_LONG] = PAGE_SIZES.a4

describe('uma imagem por página', () => {
  it('automática: a página acompanha a imagem; inteira e no meio', () => {
    const [wide, tall] = planImagePages([WIDE, TALL], OPTIONS)
    expect([wide?.width, wide?.height]).toEqual([A4_LONG, A4_SHORT])
    expect([tall?.width, tall?.height]).toEqual([A4_SHORT, A4_LONG])
    const image = tall?.images[0]?.image
    expect(image?.width).toBeCloseTo(A4_SHORT)
    expect(image?.y).toBeCloseTo((A4_LONG - (image?.height ?? 0)) / 2)
  })

  it('posição escolhida vale para todas; a margem fica livre dos quatro lados', () => {
    const [page] = planImagePages([WIDE], { ...OPTIONS, orientation: 'portrait', margin: 36 })
    expect([page?.width, page?.height]).toEqual([A4_SHORT, A4_LONG])
    const image = page?.images[0]?.image
    expect(image?.x).toBeCloseTo(36)
    expect(image?.width).toBeCloseTo(A4_SHORT - 72)
  })

  it('preencher cobre o espaço todo, centrada; o que passa é cortado pela célula', () => {
    const [page] = planImagePages([WIDE], { ...OPTIONS, orientation: 'portrait', fit: 'cover' })
    const placed = page?.images[0]
    expect(placed?.image.height).toBeCloseTo(A4_LONG)
    expect(placed?.image.width).toBeGreaterThan(A4_SHORT)
    expect((placed?.image.x ?? 0) + (placed?.image.width ?? 0) / 2).toBeCloseTo(A4_SHORT / 2)
    expect(placed?.cell).toEqual({ x: 0, y: 0, width: A4_SHORT, height: A4_LONG })
  })

  it('do tamanho da imagem: 96 por polegada, com a margem em volta, sem passar do que os leitores abrem', () => {
    const [page] = planImagePages([{ width: 800, height: 600 }], { ...OPTIONS, size: 'image', margin: 10 })
    expect([page?.width, page?.height]).toEqual([620, 470])
    const [huge] = planImagePages([{ width: 40_000, height: 1000 }], { ...OPTIONS, size: 'image' })
    expect(huge?.width).toBeLessThanOrEqual(MAX_PAGE_SIDE)
  })
})

describe('várias por página', () => {
  it('quatro numa grade de 2 × 2, com o espaço entre elas; a sobra fica na última página', () => {
    const pages = planImagePages(Array.from({ length: 6 }, () => WIDE), { ...OPTIONS, perPage: 4, gap: 12, margin: 20 })
    expect(pages.map((page) => page.images.length)).toEqual([4, 2])
    const [a, b, c] = pages[0]?.images ?? []
    expect(b?.cell.x).toBeCloseTo((a?.cell.x ?? 0) + (a?.cell.width ?? 0) + 12)
    expect(c?.cell.y).toBeCloseTo((a?.cell.y ?? 0) + (a?.cell.height ?? 0) + 12)
    expect(pages[1]?.images.map(({ index }) => index)).toEqual([4, 5])
  })

  it('duas deitadas ficam uma sobre a outra em pé; duas em pé, lado a lado deitadas', () => {
    const [wide] = planImagePages([WIDE, WIDE], { ...OPTIONS, perPage: 2 })
    expect(wide?.height).toBe(A4_LONG)
    const [tall] = planImagePages([TALL, TALL], { ...OPTIONS, perPage: 2 })
    expect(tall?.width).toBe(A4_LONG)
    expect(tall?.images[1]?.cell.x).toBeGreaterThan(0)
  })

  it('nenhuma imagem sai da página nem passa da margem', () => {
    for (const perPage of [2, 4, 6, 9] as const) {
      for (const size of ['a5', 'a4', 'a3', 'letter', 'legal'] as const) {
        for (const page of planImagePages([WIDE, TALL, WIDE, TALL, WIDE, TALL, WIDE, TALL, WIDE], { ...OPTIONS, size, perPage, margin: 72, gap: 36, numbers: true })) {
          for (const { image } of page.images) {
            expect(image.x).toBeGreaterThanOrEqual(72 - 1e-6)
            expect(image.y).toBeGreaterThanOrEqual(72 - 1e-6)
            expect(image.x + image.width).toBeLessThanOrEqual(page.width - 72 + 1e-6)
            expect(image.y + image.height).toBeLessThanOrEqual((page.number?.top ?? 0) + 1e-6)
          }
        }
      }
    }
  })
})

describe('números das páginas', () => {
  it('cada página ganha o seu, e a faixa dele fica livre embaixo', () => {
    const pages = planImagePages([WIDE, WIDE, WIDE], { ...OPTIONS, orientation: 'landscape', numbers: true })
    expect(pages.map((page) => page.number?.value)).toEqual([1, 2, 3])
    const [page] = pages
    const image = page?.images[0]?.image
    expect((image?.y ?? 0) + (image?.height ?? 0)).toBeLessThanOrEqual((page?.number?.top ?? 0) + 1e-6)
    expect(page?.number?.baseline).toBeLessThan(A4_SHORT)
    expect(planImagePages([WIDE], OPTIONS)[0]?.number).toBeNull()
  })

  it('dá para ler em qualquer página: a letra acompanha o tamanho dela, da figura pequena à foto de 12 megapixels', () => {
    const phone = { width: 2448, height: 3264 }
    for (const [image, size] of [[phone, 'image'], [WIDE, 'image'], [phone, 'a4'], [phone, 'a5'], [phone, 'a3'], [{ width: 120, height: 90 }, 'image'], [{ width: 20_000, height: 15_000 }, 'image']] as const) {
      const [page] = planImagePages([image], { ...OPTIONS, size, margin: 12, numbers: true })
      if (!page?.number) throw new Error('sem número')
      const { size: letter, top, baseline } = page.number
      expect(letter / Math.min(page.width, page.height), size).toBeGreaterThan(0.02)
      expect(letter, size).toBeGreaterThanOrEqual(10)
      // Inteiro entre a imagem e a margem de baixo.
      expect(baseline - letter * 0.72, size).toBeGreaterThan(top)
      expect(baseline, size).toBeLessThan(page.height - 12)
      expect(Math.max(page.width, page.height), size).toBeLessThanOrEqual(MAX_PAGE_SIDE + 1e-6)
    }
  })
})
