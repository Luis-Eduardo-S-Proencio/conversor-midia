import { describe, expect, it } from 'vitest'
import { applyStep, orientedDimensions, type Orientation, type OrientationStep } from './orientation'
import { CENTERED, NEUTRAL_EDIT, NO_BORDER, NO_WATERMARK, PREVIEW_MAX_PIXELS, contentInOutput, dragInFrame, framePlan, isUntouched, lengthForContent, pointFromOutput, pointInContent, previewScale, previewSourceShare, scalePlan, shareOfContent, turnContent, uncropped, watermarkProblem, type HideRegion, type PhotoContent, type PhotoEdit, type TextElement } from './photo-edit'
import { NEUTRAL_LOOK } from './look'
import { ORIGINAL_SIZE } from './size-edit'

const SOURCE = { width: 400, height: 300 }
const edit = (changes: Partial<PhotoEdit> = {}): PhotoEdit => ({ ...NEUTRAL_EDIT, ...changes })
const region = (changes: Partial<HideRegion> = {}): HideRegion => ({ id: 'a', x: 0.1, y: 0.2, width: 0.3, height: 0.1, mode: 'solid', color: '#000000', ellipse: false, ...changes })
const text = (changes: Partial<TextElement> = {}): TextElement => ({ id: 't', kind: 'text', text: 'OI', x: 0.25, y: 0.5, size: 0.1, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: null, background: null, rotation: 10, opacity: 1, ...changes })

describe('plano do arquivo', () => {
  it('sem nada, o arquivo é a foto', () => {
    expect(framePlan(SOURCE, edit())).toEqual({ oriented: SOURCE, crop: { x: 0, y: 0, ...SOURCE }, content: SOURCE, picture: { x: 0, y: 0, ...SOURCE }, border: null, output: SOURCE })
  })

  it('giro, recorte e tamanho, nesta ordem', () => {
    const plan = framePlan(SOURCE, edit({ orientation: { quarterTurns: 1, mirrored: false }, crop: { x: 50, y: 100, width: 200, height: 100 }, size: { ...ORIGINAL_SIZE, mode: 'percent', percent: 50 } }))
    expect(plan.oriented).toEqual({ width: 300, height: 400 })
    expect(plan.content).toEqual({ width: 100, height: 50 })
    // O meio do recorte (150, 150 da foto girada) é o meio do arquivo.
    expect(pointInContent(plan, 0.5, 150 / 400)).toEqual({ x: 50, y: 25 })
  })

  it('moldura cresce para fora; círculo fica com o quadrado do meio', () => {
    expect(framePlan(SOURCE, edit({ border: { ...NO_BORDER, width: 10 } }))).toMatchObject({ output: { width: 460, height: 360 }, border: { line: 30, radius: 0, x: 30, y: 30 } })
    expect(framePlan(SOURCE, edit({ border: { ...NO_BORDER, shape: 'circle', width: 10 } }))).toMatchObject({ output: { width: 360, height: 360 }, border: { line: 30, radius: 150, x: -20, y: 30, inner: { width: 300, height: 300 } } })
    expect(framePlan(SOURCE, edit({ border: { ...NO_BORDER, shape: 'rounded', radius: 10 } }))).toMatchObject({ output: SOURCE, border: { line: 0, radius: 30 } })
  })

  it('o toque na tela volta ao ponto certo da foto, com recorte, tamanho e moldura', () => {
    const plan = framePlan(SOURCE, edit({ crop: { x: 100, y: 50, width: 200, height: 200 }, size: { ...ORIGINAL_SIZE, mode: 'percent', percent: 50 }, border: { ...NO_BORDER, width: 10 } }))
    const inside = pointInContent(plan, 0.4, 0.6)
    const back = pointFromOutput(plan, inside.x + (plan.border?.x ?? 0), inside.y + (plan.border?.y ?? 0))
    expect(back.x).toBeCloseTo(0.4)
    expect(back.y).toBeCloseTo(0.6)
  })

  it('a prévia é o mesmo plano em outra escala', () => {
    const plan = framePlan({ width: 4000, height: 3000 }, edit({ border: { ...NO_BORDER, width: 5 } }))
    const small = scalePlan(plan, 0.25)
    expect(small.content).toEqual({ width: 1000, height: 750 })
    expect(small.output).toEqual({ width: 1076, height: 826 })
    expect(small.crop).toEqual(plan.crop)
    expect(scalePlan(plan, 1)).toBe(plan)
  })

  it('com zoom, a prévia vai até a resolução da foto, sem passar da área que o Safari do iPhone desenha', () => {
    const photo = framePlan({ width: 4000, height: 3000 }, NEUTRAL_EDIT)
    expect(previewScale(photo, 1400)).toBeCloseTo(0.35)
    expect(previewScale(photo, 4000)).toBe(1)
    expect(previewScale(photo, 9000)).toBe(1)
    const large = framePlan({ width: 8000, height: 6000 }, NEUTRAL_EDIT)
    const scale = previewScale(large, 8000)
    expect(8000 * scale * 6000 * scale).toBeLessThanOrEqual(PREVIEW_MAX_PIXELS + 1)
    expect(scale).toBeCloseTo(0.59, 2)
  })

  it('a cópia aberta precisa de mais resolução num recorte pequeno do que na foto inteira', () => {
    const whole = framePlan({ width: 4000, height: 3000 }, NEUTRAL_EDIT)
    expect(previewSourceShare(whole, 0.5)).toBeCloseTo(0.5)
    // Um quarto da largura, mostrado com 1400 px: a foto original inteira teria de estar aberta com 5600 px.
    const cropped = framePlan({ width: 4000, height: 3000 }, edit({ crop: { x: 0, y: 0, width: 1000, height: 750 } }))
    expect(previewSourceShare(cropped, previewScale(cropped, 1400))).toBe(1)
    expect(previewSourceShare(cropped, 0.5)).toBeCloseTo(0.5)
    // Diminuída à metade no Tamanho: a prévia em tamanho cheio do arquivo usa metade da foto.
    const halved = framePlan({ width: 4000, height: 3000 }, edit({ size: { ...ORIGINAL_SIZE, mode: 'percent', percent: 50 } }))
    expect(previewSourceShare(halved, 1)).toBeCloseTo(0.5)
  })

  it('letra nova tem o mesmo tamanho na tela, com a foto inteira ou muito recortada', () => {
    for (const crop of [null, { x: 0, y: 0, width: 40, height: 30 }]) {
      const plan = framePlan(SOURCE, edit({ crop }))
      expect(shareOfContent(plan, lengthForContent(plan, 0.1))).toBeCloseTo(0.1)
    }
  })
})

describe('foto dentro da moldura', () => {
  const circle = { ...NO_BORDER, shape: 'circle', width: 10 } as const

  it('no meio e sem zoom, o plano é o de sempre', () => {
    expect(framePlan(SOURCE, edit({ border: circle, framing: CENTERED }))).toEqual(framePlan(SOURCE, { ...edit({ border: circle }), framing: undefined }))
  })

  it('sem moldura, não muda nada', () => {
    expect(framePlan(SOURCE, edit({ framing: { zoom: 2, x: 0, y: 0 } }))).toEqual(framePlan(SOURCE, edit()))
  })

  it('encostada à esquerda, o círculo mostra a esquerda da foto', () => {
    const plan = framePlan(SOURCE, edit({ border: circle, framing: { zoom: 1, x: 0, y: 0.5 } }))
    expect(plan).toMatchObject({ crop: { x: 0, y: 0, width: 300, height: 300 }, content: { width: 300, height: 300 }, picture: { x: 0, y: 0, width: 300, height: 300 }, output: { width: 360, height: 360 } })
  })

  it('ampliada, mostra uma parte menor, do mesmo tamanho no arquivo', () => {
    const plan = framePlan(SOURCE, edit({ border: { ...NO_BORDER, width: 10 }, framing: { zoom: 2, x: 1, y: 1 } }))
    expect(plan).toMatchObject({ crop: { x: 200, y: 150, width: 200, height: 150 }, picture: { x: 0, y: 0, ...SOURCE }, output: { width: 460, height: 360 } })
  })

  it('reduzida, a foto aparece inteira com sobra em volta', () => {
    const plan = framePlan(SOURCE, edit({ border: { ...NO_BORDER, width: 10 }, framing: { zoom: 0.5, x: 0, y: 1 } }))
    expect(plan).toMatchObject({ crop: { x: 0, y: 0, ...SOURCE }, picture: { x: 0, y: 150, width: 200, height: 150 }, content: SOURCE })
  })

  it('arrastar leva a foto com o dedo, nos dois sentidos, até a beirada', () => {
    for (const zoom of [0.5, 2]) {
      const start = { zoom, x: 0.5, y: 0.5 }
      const border = { ...NO_BORDER, width: 10 }
      const plan = framePlan(SOURCE, edit({ border, framing: start }))
      const at = (framing: typeof start) => contentInOutput(framePlan(SOURCE, edit({ border, framing })), pointInContent(framePlan(SOURCE, edit({ border, framing })), 0.5, 0.5).x, 0).x
      expect(at(dragInFrame(plan, start, 40, 0)) - at(start)).toBeCloseTo(40, 0)
      expect(dragInFrame(plan, start, 9999, 0).x).toBe(zoom < 1 ? 1 : 0)
    }
  })
})

describe('girar e espelhar', () => {
  const content: PhotoContent = {
    crop: { x: 10, y: 20, width: 100, height: 50 },
    regions: [region()],
    strength: 50,
    elements: [text(), { id: 's', kind: 'rect', x: 0.3, y: 0.4, width: 0.2, height: 0.1, color: '#ff0000', filled: true, thickness: 0.01, rotation: 30, opacity: 1 }, { id: 'l', kind: 'arrow', x1: 0.1, y1: 0.2, x2: 0.6, y2: 0.7, color: '#ff0000', thickness: 0.01, opacity: 1 }, { id: 'd', kind: 'draw', points: [0.1, 0.2, 0.3, 0.4], color: '#ff0000', thickness: 0.01, opacity: 1 }],
    framing: { zoom: 2, x: 0.2, y: 0.1 },
  }

  it('à direita: recorte, áreas e elementos vão para onde a foto foi', () => {
    const turned = turnContent(content, SOURCE, 'rotate-right')
    // Canto de baixo à esquerda da área (10, 70) vira o de cima à esquerda: (300 − 70, 10).
    expect(turned.crop).toEqual({ x: 230, y: 10, width: 50, height: 100 })
    expect(turned.framing).toEqual({ zoom: 2, x: 0.9, y: 0.2 })
    expect(turned.regions[0]).toMatchObject({ y: 0.1, width: expect.closeTo(0.1), height: expect.closeTo(0.3) })
    expect(turned.regions[0]?.x).toBeCloseTo(0.7)
    expect(turned.elements[0]).toMatchObject({ x: 0.5, y: 0.25, rotation: 10 })
    expect(turned.elements[1]).toMatchObject({ x: 0.6, y: 0.3, width: 0.1, height: 0.2, rotation: 30 })
    expect(turned.elements[2]).toMatchObject({ x1: 0.8, y1: 0.1 })
    expect(turned.elements[3]).toMatchObject({ points: [0.8, 0.1, 0.6, 0.3] })
  })

  it('espelhar inverte o lado, e o texto continua legível', () => {
    const turned = turnContent(content, SOURCE, 'flip-horizontal')
    expect(turned.crop).toEqual({ x: 290, y: 20, width: 100, height: 50 })
    expect(turned.elements[0]).toMatchObject({ x: 0.75, y: 0.5, rotation: 10 })
    expect(turned.elements[1]).toMatchObject({ rotation: -30 })
    expect(turnContent(content, SOURCE, 'flip-vertical').crop).toEqual({ x: 10, y: 230, width: 100, height: 50 })
  })

  it('cada passo e o contrário dele devolvem tudo ao lugar', () => {
    const pairs: Array<[OrientationStep, OrientationStep]> = [['rotate-right', 'rotate-left'], ['rotate-left', 'rotate-right'], ['flip-horizontal', 'flip-horizontal'], ['flip-vertical', 'flip-vertical']]
    for (const [step, back] of pairs) {
      const orientation: Orientation = applyStep({ quarterTurns: 0, mirrored: false }, step)
      const there = turnContent(content, SOURCE, step)
      const again = turnContent(there, orientedDimensions(SOURCE, orientation), back)
      expect(again.crop).toEqual(content.crop)
      expect(again.regions[0]?.x).toBeCloseTo(0.1)
      expect(again.regions[0]?.y).toBeCloseTo(0.2)
      expect(again.elements[1]).toMatchObject({ width: 0.2, height: 0.1, rotation: 30 })
    }
  })
})

describe('o que muda de verdade', () => {
  it('foto sem edição (ou com o tamanho que já tem) sai igual', () => {
    expect(isUntouched(SOURCE, edit())).toBe(true)
    expect(isUntouched(SOURCE, edit({ crop: { x: 0, y: 0, ...SOURCE } }))).toBe(true)
    expect(isUntouched(SOURCE, edit({ size: { ...ORIGINAL_SIZE, mode: 'pixels', width: '5000' } }))).toBe(true)
    expect(isUntouched(SOURCE, edit({ elements: [text({ text: '  ' })] }))).toBe(true)
    expect(isUntouched(SOURCE, edit({ watermark: { ...NO_WATERMARK, on: true, text: '' } }))).toBe(true)
  })

  it('qualquer edição conta', () => {
    const changes: Array<Partial<PhotoEdit>> = [
      { orientation: { quarterTurns: 2, mirrored: false } },
      { crop: { x: 0, y: 0, width: 399, height: 300 } },
      { size: { ...ORIGINAL_SIZE, mode: 'percent' } },
      { look: { ...NEUTRAL_LOOK, exposure: 1 } },
      { look: { ...NEUTRAL_LOOK, filter: 'noir' } },
      { blur: 1 },
      { regions: [region()] },
      { elements: [text()] },
      { watermark: { ...NO_WATERMARK, on: true } },
      { border: { ...NO_BORDER, width: 1 } },
      { border: { ...NO_BORDER, shape: 'circle' } },
    ]
    for (const change of changes) expect(isUntouched(SOURCE, edit(change)), JSON.stringify(change)).toBe(false)
  })

  it('a marca d’água ligada precisa de texto ou de logo', () => {
    expect(watermarkProblem(NO_WATERMARK)).toBeNull()
    expect(watermarkProblem({ ...NO_WATERMARK, on: true })).toBeNull()
    expect(watermarkProblem({ ...NO_WATERMARK, on: true, text: ' ' })).toBe('Digite o texto da marca d’água.')
    expect(watermarkProblem({ ...NO_WATERMARK, on: true, mark: 'image' })).toBe('Escolha o logotipo da marca d’água.')
  })

  it('recortando, a tela mostra a foto inteira com o resto da edição', () => {
    const whole = uncropped(edit({ crop: { x: 0, y: 0, width: 10, height: 10 }, blur: 20, border: { ...NO_BORDER, width: 5 } }))
    expect(framePlan(SOURCE, whole).output).toEqual(SOURCE)
    expect(whole.blur).toBe(20)
  })
})
