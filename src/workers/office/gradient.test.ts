import { PDFDict, PDFDocument, PDFName, PDFNumber } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { drawGradient } from './gradient'

const SHAPE = { op: 'rect', x: 10, y: 20, width: 100, height: 50 } as const
const STOPS = [
  { at: 0, color: '#ff0000' },
  { at: 1, color: '#0000ff' },
]

async function shadingOf(gradient: Parameters<typeof drawGradient>[3]) {
  const doc = await PDFDocument.create()
  const page = doc.addPage([200, 200])
  drawGradient(doc, page, SHAPE, gradient, 200)
  const saved = await PDFDocument.load(await doc.save())
  const shadings = saved.getPage(0).node.Resources()?.lookup(PDFName.of('Shading'), PDFDict)
  const [name] = shadings?.keys() ?? []
  return { count: shadings?.keys().length ?? 0, dict: name && shadings?.lookup(name, PDFDict) }
}

describe('degradê das formas no PDF', () => {
  it('em linha vira o degradê de eixo do PDF; do centro, o de raio', async () => {
    const straight = await shadingOf({ stops: STOPS, angle: 0 })
    expect(straight.count).toBe(1)
    expect(straight.dict && straight.dict.lookup(PDFName.of('ShadingType'), PDFNumber).asNumber()).toBe(2)
    const round = await shadingOf({ stops: STOPS, angle: 0, from: { x: 0.5, y: 0.5 } })
    expect(round.dict && round.dict.lookup(PDFName.of('ShadingType'), PDFNumber).asNumber()).toBe(3)
  })

  it('cores no mesmo ponto (mudança seca) e fora das pontas continuam válidas', async () => {
    const { count } = await shadingOf({ stops: [{ at: 0.3, color: '#ff0000' }, { at: 0.5, color: '#00ff00' }, { at: 0.5, color: '#0000ff' }], angle: 45 })
    expect(count).toBe(1)
  })
})
