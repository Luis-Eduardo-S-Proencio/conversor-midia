import { describe, expect, it } from 'vitest'
import { NEUTRAL_EDIT, NO_BORDER, framePlan, type LineElement, type PhotoElement } from './photo-edit'
import { ANGLE_STEP, alignElements, angleTo, boxBounds, boxCorner, duplicateElement, elementBox, elementName, guidesFor, lineEnd, lineFromBox, moveElementTo, moveElementsBy, moveEnd, moveLayer, moveRegionTo, newLine, newRegionArea, newShape, newText, normalizeAngle, regionBox, regionFromBox, resizeBox, scaleText, shapeFromBox, snapToGuides, turnBy, type Box } from './photo-elements'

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

  it('o canto de uma caixa, girada ou não, onde a alça fica', () => {
    expect(boxCorner(box, 'se')).toEqual({ x: 140, y: 120 })
    expect(boxCorner(box, 'nw')).toEqual({ x: 60, y: 80 })
    // Girada 90°: o canto "se" fica embaixo à esquerda.
    const turned = boxCorner({ ...box, rotation: 90 }, 'se')
    expect([turned.x, turned.y].map(Math.round)).toEqual([80, 140])
  })

  it('linha: a ponta pega fora do centro anda o que o ponteiro andou (sem pular para baixo dele)', () => {
    const line = newLine(PLAN, 'a', 'arrow', '#ff0000')
    const tip = lineEnd(PLAN, line, 2)
    expect([tip.x, tip.y].map(Math.round)).toEqual([280, 80])
    // Pegou 12 px ao lado da ponta e andou 30 px: a ponta anda 30 px, não 42.
    const grip = { x: tip.x - (tip.x + 12), y: tip.y - (tip.y + 12) }
    const moved = lineEnd(PLAN, moveEnd(PLAN, line, 2, { x: tip.x + 12 + 30 + grip.x, y: tip.y + 12 + grip.y }), 2)
    expect([moved.x, moved.y].map(Math.round)).toEqual([310, 80])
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
    // Mudar a ordem das camadas não troca os números.
    expect(elementName(b, [b, a])).toBe('Retângulo 2')
    const tenth = newShape(PLAN, 'elemento-10', 'rect', '#ff0000')
    expect(elementName(tenth, [tenth, { ...a, id: 'elemento-9' }])).toBe('Retângulo 2')
  })
})

describe('girar pela alça', () => {
  const around = (degrees: number) => {
    const angle = ((degrees - 90) * Math.PI) / 180
    return { x: Math.cos(angle) * 100, y: Math.sin(angle) * 100 }
  }
  const CENTER = { x: 0, y: 0 }

  it('a alça em cima é 0°; à direita, 90°; embaixo, 180°; à esquerda, −90°', () => {
    expect(angleTo(CENTER, { x: 0, y: -50 })).toBe(0)
    expect(angleTo(CENTER, { x: 50, y: 0 })).toBe(90)
    expect(angleTo(CENTER, { x: 0, y: 50 })).toBe(180)
    expect(angleTo(CENTER, { x: -50, y: 0 })).toBe(-90)
  })

  it('perto de um ângulo reto, gruda nele; fora disso, de grau em grau', () => {
    expect(angleTo(CENTER, around(3))).toBe(0)
    expect(angleTo(CENTER, around(-87))).toBe(-90)
    expect(angleTo(CENTER, around(37.4))).toBe(37)
  })

  it('com Shift, de 15 em 15 graus', () => {
    expect(ANGLE_STEP).toBe(15)
    expect(angleTo(CENTER, around(22), true)).toBe(15)
    expect(angleTo(CENTER, around(-53), true)).toBe(-60)
  })

  it('pegar a alça fora do meio dela não gira: conta só o quanto o ponteiro girou em volta do centro', () => {
    // A alça está em cima (0°); o ponteiro a pegou 15° à direita e andou até 45°: o elemento gira 30°.
    expect(turnBy(CENTER, around(15), around(45), 0)).toBe(30)
    // Parado onde pegou, nada muda, mesmo com o elemento já girado.
    expect(turnBy(CENTER, around(-70), around(-70), 37)).toBe(37)
    // Continua grudando nos ângulos retos e, com Shift, de 15 em 15.
    expect(turnBy(CENTER, around(10), around(97), 0)).toBe(90)
    expect(turnBy(CENTER, around(10), around(31), 0, true)).toBe(15)
    // Passar de 180 dá a volta.
    expect(turnBy(CENTER, around(0), around(30), 170)).toBe(-160)
  })

  it('qualquer giro vira um ângulo de −180 a 180, sem −0', () => {
    expect(normalizeAngle(540)).toBe(180)
    expect(normalizeAngle(-180)).toBe(180)
    expect(normalizeAngle(190)).toBe(-170)
    expect(Object.is(normalizeAngle(-360), 0)).toBe(true)
  })
})

describe('guias de alinhamento', () => {
  it('o centro gruda na guia mais próxima, só dentro da tolerância', () => {
    const guides = { x: [100, 103], y: [50] }
    expect(snapToGuides({ x: 102.4, y: 52 }, guides, 3)).toEqual({ point: { x: 103, y: 50 }, x: 103, y: 50 })
    expect(snapToGuides({ x: 90, y: 60 }, guides, 3)).toEqual({ point: { x: 90, y: 60 }, x: null, y: null })
  })

  it('o meio do quadro e o centro dos outros elementos, menos o que está sendo arrastado', () => {
    const a = moveElementTo(PLAN, newShape(PLAN, 'a', 'rect', '#ff0000'), { x: 100, y: 50 })
    const b = newText(PLAN, 'b')
    const guides = guidesFor(PLAN, [a, b], 'b')
    expect(guides.x.map(Math.round)).toEqual([200, 100])
    expect(guides.y.map(Math.round)).toEqual([100, 50])
  })
})

describe('duplicar e camadas', () => {
  it('a cópia é igual, um pouco abaixo e à direita, com outro nome e destravada', () => {
    const original = { ...newShape(PLAN, 'a', 'ellipse', '#00ff00'), locked: true }
    const copy = duplicateElement(PLAN, original, 'b')
    expect(copy).toMatchObject({ id: 'b', kind: 'ellipse', color: '#00ff00', locked: false })
    expect(centerOf(copy)).toEqual([208, 108])
    expect(elementBox(PLAN, copy).width).toBeCloseTo(elementBox(PLAN, original).width)
  })

  it('para a frente e para trás andam um lugar; topo e fundo vão até a ponta', () => {
    const items = ['a', 'b', 'c'].map((id) => ({ id }))
    const order = (id: string, move: Parameters<typeof moveLayer>[2]) => moveLayer(items, id, move).map((item) => item.id).join('')
    expect(order('b', 'forward')).toBe('acb')
    expect(order('b', 'backward')).toBe('bac')
    expect(order('a', 'front')).toBe('bca')
    expect(order('c', 'back')).toBe('cab')
    expect(order('c', 'forward')).toBe('abc')
    expect(order('a', 'backward')).toBe('abc')
    expect(order('x', 'front')).toBe('abc')
  })
})

describe('vários de uma vez', () => {
  const at = (id: string, x: number, y: number, rotation = 0): PhotoElement => moveElementTo(PLAN, { ...newShape(PLAN, id, 'rect', '#ff0000'), rotation }, { x, y })
  const sides = (element: PhotoElement | undefined) => {
    if (!element) throw new Error('sem elemento')
    const { left, right, top, bottom } = boxBounds(elementBox(PLAN, element))
    return { left: Math.round(left), right: Math.round(right), top: Math.round(top), bottom: Math.round(bottom) }
  }

  it('mover juntos: todos andam o mesmo tanto', () => {
    const [a, b] = moveElementsBy(PLAN, [at('a', 100, 50), at('b', 300, 150)], 20, -10)
    expect(elementBox(PLAN, a as PhotoElement)).toMatchObject({ x: 120, y: 40 })
    expect(elementBox(PLAN, b as PhotoElement)).toMatchObject({ x: 320, y: 140 })
  })

  it('a caixa girada ocupa outro retângulo em pé', () => {
    expect(boxBounds({ x: 100, y: 100, width: 80, height: 20, rotation: 90 })).toEqual({ left: 90, right: 110, top: 60, bottom: 140 })
    const diagonal = boxBounds({ x: 0, y: 0, width: 10, height: 10, rotation: 45 })
    expect(diagonal.right).toBeCloseTo(Math.SQRT2 * 5)
  })

  it('um só vai às pontas e ao meio da foto', () => {
    const one = [at('a', 120, 70)]
    expect(sides(alignElements(PLAN, one, 'left')[0]).left).toBe(0)
    expect(sides(alignElements(PLAN, one, 'right')[0]).right).toBe(400)
    expect(sides(alignElements(PLAN, one, 'top')[0]).top).toBe(0)
    expect(sides(alignElements(PLAN, one, 'bottom')[0]).bottom).toBe(200)
    const centered = alignElements(PLAN, one, 'center')[0]
    expect(Math.round(elementBox(PLAN, centered as PhotoElement).x)).toBe(200)
    expect(Math.round(elementBox(PLAN, alignElements(PLAN, one, 'middle')[0] as PhotoElement).y)).toBe(100)
  })

  it('vários se alinham entre eles, contando o giro; o travado fica e conta', () => {
    const items = [at('a', 100, 60), at('b', 250, 120, 90), { ...at('c', 320, 150), locked: true }]
    const before = items.map(sides)
    const left = alignElements(PLAN, items, 'left')
    const leftmost = Math.min(...before.map((side) => side.left))
    expect(left.slice(0, 2).map((item) => sides(item).left)).toEqual([leftmost, leftmost])
    expect(left[2]).toBe(items[2])
    const bottom = alignElements(PLAN, items, 'bottom')
    const lowest = Math.max(...before.map((side) => side.bottom))
    expect(bottom.slice(0, 2).map((item) => sides(item).bottom)).toEqual([lowest, lowest])
    // No meio do conjunto, na vertical: os centros ficam na mesma altura.
    const middle = alignElements(PLAN, items, 'middle').slice(0, 2).map((item) => Math.round(elementBox(PLAN, item).y))
    expect(middle[0]).toBe(middle[1])
  })
})
