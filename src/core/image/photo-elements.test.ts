import { describe, expect, it } from 'vitest'
import { NEUTRAL_EDIT, NO_BORDER, framePlan, type LineElement, type PhotoElement } from './photo-edit'
import { elementBox, elementName, lineFromBox, moveElementTo, moveEnd, moveRegionTo, newLine, newRegionArea, newShape, newText, regionBox, regionFromBox, resizeBox, scaleText, shapeFromBox, type Box } from './photo-elements'

const PLAN = framePlan({ width: 400, height: 200 }, NEUTRAL_EDIT)
const CROPPED = framePlan({ width: 400, height: 200 }, { ...NEUTRAL_EDIT, crop: { x: 200, y: 100, width: 100, height: 100 }, border: { ...NO_BORDER, width: 10 } })

const centerOf = (element: PhotoElement, plan = PLAN) => {
  const { x, y } = elementBox(plan, element)
  return [Math.round(x), Math.round(y)]
}

describe('elementos novos', () => {
  it('entram no meio do que está à mostra, mesmo com recorte e moldura', () => {
    for (const plan of [PLAN, CROPPED]) {
      const middle = [Math.round(plan.output.width / 2), Math.round(plan.output.height / 2)]
      expect(centerOf(newText(plan, 'a'), plan)).toEqual(middle)
      expect(centerOf(newShape(plan, 'a', 'rect', '#ff0000'), plan)).toEqual(middle)
      expect(centerOf(newLine(plan, 'a', 'arrow', '#ff0000'), plan)).toEqual(middle)
    }
    const area = regionBox(CROPPED, newRegionArea(CROPPED))
    expect([area.x, area.y, area.width, area.height].map(Math.round)).toEqual([60, 60, 36, 36])
  })

  it('o segundo texto não cai em cima do primeiro', () => {
    expect(newText(PLAN, 'b', 1).y).toBeGreaterThan(newText(PLAN, 'a').y)
  })
})

describe('mover', () => {
  it('todo tipo de elemento vai com o centro até o ponto', () => {
    const items: PhotoElement[] = [newText(PLAN, 'a'), newShape(PLAN, 'b', 'ellipse', '#ff0000'), newLine(PLAN, 'c', 'line', '#ff0000'), { id: 'd', kind: 'draw', points: [0.1, 0.1, 0.2, 0.3], color: '#ff0000', thickness: 0.01, opacity: 1 }]
    for (const item of items) expect(centerOf(moveElementTo(PLAN, item, { x: 100, y: 50 })), item.kind).toEqual([100, 50])
  })

  it('o centro nunca sai do quadro', () => {
    expect(centerOf(moveElementTo(PLAN, newText(PLAN, 'a'), { x: 9000, y: -50 }))).toEqual([400, 0])
    const moved = moveRegionTo(PLAN, { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, { x: -10, y: 500 })
    expect(moved.x + moved.width / 2).toBeCloseTo(0)
    expect(moved.y + moved.height / 2).toBeCloseTo(1)
  })
})

describe('mudar de tamanho', () => {
  const box: Box = { x: 100, y: 100, width: 80, height: 40, rotation: 0 }

  it('puxar um canto deixa o oposto parado', () => {
    expect(resizeBox(box, 'se', { x: 160, y: 140 })).toMatchObject({ x: 110, y: 110, width: 100, height: 60 })
    expect(resizeBox(box, 'nw', { x: 40, y: 60 })).toMatchObject({ x: 90, y: 90, width: 100, height: 60 })
    expect(resizeBox(box, 'ne', { x: 140, y: 80 })).toMatchObject(box)
  })

  it('com a caixa girada, o canto oposto também fica parado', () => {
    // Girada 90°: o canto "se" da caixa fica embaixo à esquerda na tela, em (80, 140).
    const turned = resizeBox({ ...box, rotation: 90 }, 'se', { x: 70, y: 160 })
    expect(turned.width).toBeCloseTo(100)
    expect(turned.height).toBeCloseTo(50)
    expect([turned.x, turned.y].map(Math.round)).toEqual([95, 110])
  })

  it('passar do canto oposto não inverte nem some com a caixa', () => {
    expect(resizeBox(box, 'se', { x: 0, y: 0 })).toMatchObject({ width: 2, height: 2 })
  })

  it('a forma e a área guardam a caixa nova', () => {
    const shape = shapeFromBox(PLAN, newShape(PLAN, 'a', 'rect', '#ff0000'), box)
    expect(elementBox(PLAN, shape)).toMatchObject({ x: 100, y: 100, rotation: 0 })
    expect(elementBox(PLAN, shape).width).toBeCloseTo(80)
    const area = regionBox(CROPPED, regionFromBox(CROPPED, { x: 60, y: 50, width: 20, height: 10 }))
    expect([area.x, area.y, area.width, area.height].map(Math.round)).toEqual([60, 50, 20, 10])
  })

  it('a letra cresce na proporção em que o canto se afasta, com limite', () => {
    const text = newText(PLAN, 'a')
    expect(scaleText(PLAN, text, { x: 220, y: 100 }, { x: 240, y: 100 }).size).toBeCloseTo(text.size * 2)
    expect(scaleText(PLAN, text, { x: 201, y: 100 }, { x: 400, y: 100 }).size).toBeCloseTo(0.5)
  })

  it('linha: puxar uma ponta, ou mudar comprimento e direção pelos controles', () => {
    const line = newLine(PLAN, 'a', 'arrow', '#ff0000')
    expect(moveEnd(PLAN, line, 2, { x: 400, y: 0 })).toMatchObject({ x1: line.x1, x2: 1, y2: 0 })
    const straight: LineElement = lineFromBox(PLAN, line, { ...elementBox(PLAN, line), width: 100, rotation: 0 })
    expect([straight.x1, straight.y1, straight.x2, straight.y2].map((value) => Number(value.toFixed(3)))).toEqual([0.375, 0.5, 0.625, 0.5])
  })
})

describe('nomes', () => {
  it('dizem o que é; repetidos ganham número', () => {
    const a = newShape(PLAN, 'a', 'rect', '#ff0000')
    const b = newShape(PLAN, 'b', 'rect', '#ff0000')
    const text = { ...newText(PLAN, 'c'), text: 'Duas\nlinhas' }
    expect(elementName(a, [a])).toBe('Retângulo')
    expect(elementName(b, [a, b])).toBe('Retângulo 2')
    expect(elementName(text, [text])).toBe('Texto: Duas linhas')
    expect(elementName({ ...text, text: '' }, [])).toBe('Texto: vazio')
  })
})
