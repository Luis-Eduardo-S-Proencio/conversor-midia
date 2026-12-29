import { describe, expect, it } from 'vitest'
import type { PageElement } from '../../../core/pdf/edit'
import { resizeItem } from './page-items'
import { SIGNATURE_FONTS, drawTypedSignature, withTypedArt } from './typed-signature'

async function art(font: Parameters<typeof drawTypedSignature>[2]) {
  const drawn = await drawTypedSignature('Ana Souza', '#0b1f66', font)
  if (!drawn) throw new Error('sem desenho')
  return drawn
}

describe('assinatura digitada', () => {
  it('cada letra faz uma imagem própria, com tinta e sem corte nas bordas', async () => {
    const seen = new Set<string>()
    for (const { id } of SIGNATURE_FONTS) {
      const { blob, typed } = await art(id)
      const bitmap = await createImageBitmap(blob)
      expect([bitmap.width, bitmap.height]).toEqual([typed.width, typed.height])
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(bitmap, 0, 0)
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
      let ink = 0
      let edge = 0
      for (let y = 0; y < bitmap.height; y += 1) {
        for (let x = 0; x < bitmap.width; x += 1) {
          if ((data[(y * bitmap.width + x) * 4 + 3] ?? 0) === 0) continue
          ink += 1
          if (x === 0 || y === 0 || x === bitmap.width - 1 || y === bitmap.height - 1) edge += 1
        }
      }
      expect(ink, id).toBeGreaterThan(500)
      expect(edge, id).toBe(0)
      seen.add(`${typed.width}x${typed.height}:${ink}`)
    }
    expect(seen.size).toBe(SIGNATURE_FONTS.length)
  })

  it('trocar a letra mantém o meio, a escala e o quanto a assinatura foi esticada', async () => {
    const first = await art('cursiva')
    const placed: PageElement = { id: 'a', kind: 'image', signature: true, ...first, x: 100, y: 200, width: first.typed.width / 2, height: first.typed.height / 4 }
    const next = await art('convite')
    const changed = withTypedArt(placed, next)
    expect(changed.typed?.font).toBe('convite')
    expect(changed.width).toBeCloseTo(next.typed.width / 2)
    expect(changed.height).toBeCloseTo(next.typed.height / 4)
    expect(changed.x + changed.width / 2).toBeCloseTo(placed.x + placed.width / 2)
    expect(changed.y + changed.height / 2).toBeCloseTo(placed.y + placed.height / 2)
  })
})

describe('esticar a assinatura', () => {
  const ink: PageElement = { id: 'a', kind: 'ink', signature: true, stroke: '#000000', line: 1.6, points: [[[0, 0], [1, 1]]], x: 100, y: 100, width: 100, height: 50 }
  const box = ({ x, y, width, height }: PageElement) => ({ x, y, width, height })

  it('cada lado muda só a medida dele, com o lado oposto parado', () => {
    expect(box(resizeItem(ink, 'e', 40, 30))).toEqual({ x: 100, y: 100, width: 140, height: 50 })
    expect(box(resizeItem(ink, 'w', -40, 30))).toEqual({ x: 60, y: 100, width: 140, height: 50 })
    expect(box(resizeItem(ink, 's', 40, 30))).toEqual({ x: 100, y: 100, width: 100, height: 80 })
    expect(box(resizeItem(ink, 'n', 40, -30))).toEqual({ x: 100, y: 70, width: 100, height: 80 })
  })

  it('o canto mantém a proporção; solto, estica para os dois lados', () => {
    expect(box(resizeItem(ink, 'se', 100, 50))).toEqual({ x: 100, y: 100, width: 200, height: 100 })
    expect(box(resizeItem(ink, 'se', 100, 0))).toEqual({ x: 100, y: 100, width: 100, height: 50 })
    expect(box(resizeItem(ink, 'se', 100, 10, true))).toEqual({ x: 100, y: 100, width: 200, height: 60 })
  })

  it('passar do lado oposto para no tamanho mínimo, sem virar do avesso', () => {
    expect(box(resizeItem(ink, 'w', 500, 0))).toEqual({ x: 194, y: 100, width: 6, height: 50 })
  })
})
