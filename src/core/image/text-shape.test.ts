import { afterEach, describe, expect, it } from 'vitest'
import type { TextElement } from './photo-edit'
import { framePlan, NEUTRAL_EDIT, textBox } from './photo-edit'
import { canvasFont, layoutText, lineShare, measuredText, setTextMeasure, shownText, type TextShape } from './text-shape'
import { PHOTO_TEXT_STYLES, styleOfText, withStyle } from './text-styles'

/** Cada letra com meia altura de largura; "AV" encaixa um pouco. */
const measure = (text: string, font: string) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1])
  return size * (0.5 * text.length - 0.1 * (text.split('AV').length - 1))
}
const shape = (changes: Partial<TextShape> = {}): TextShape => ({ text: 'ABCD', font: 'inter', bold: true, align: 'center', ...changes })

afterEach(() => setTextMeasure(null))

describe('fonte do texto', () => {
  it('negrito e itálico valem em qualquer letra', () => {
    expect(canvasFont(shape(), 40)).toMatch(/^800 40px "Inter/)
    expect(canvasFont(shape({ bold: false, italic: true }), 40)).toMatch(/^italic 500 40px "Inter/)
    expect(canvasFont(shape({ font: 'cursiva' }), 40)).toMatch(/^700 40px "Dancing/)
    expect(canvasFont(shape({ font: 'cursiva', bold: false }), 40)).toMatch(/^400 40px "Dancing/)
  })
  it('maiúsculas só na aparência, com os acentos', () => {
    expect(shownText({ text: 'amanhã, às três', upper: true })).toBe('AMANHÃ, ÀS TRÊS')
  })
})

describe('onde as letras caem', () => {
  it('sem espaço nem curva, a linha inteira é um pedaço no meio', () => {
    const { pieces, width, height } = layoutText(shape({ text: 'ABCD\nAB' }), 100, measure)
    expect(pieces.map(({ text, x, y }) => ({ text, x, y }))).toEqual([
      { text: 'ABCD', x: 0, y: -60 },
      { text: 'AB', x: 0, y: 60 },
    ])
    expect({ width, height }).toEqual({ width: 200, height: 240 })
  })
  it('alinhadas à esquerda e à direita pela linha mais larga', () => {
    expect(layoutText(shape({ text: 'ABCD\nAB', align: 'left' }), 100, measure).pieces[1]?.x).toBe(-50)
    expect(layoutText(shape({ text: 'ABCD\nAB', align: 'right' }), 100, measure).pieces[1]?.x).toBe(50)
  })
  it('espaço entre as letras: uma por uma, sem sobra depois da última', () => {
    const { pieces, width } = layoutText(shape({ spacing: 0.2 }), 100, measure)
    expect(pieces.map(({ x }) => Math.round(x))).toEqual([-105, -35, 35, 105])
    expect(Math.round(width)).toBe(260)
  })
  it('o par que se encaixa continua encaixado', () => {
    const [a, v] = layoutText(shape({ text: 'AV', curve: 0, spacing: 0.0001 }), 100, measure).pieces
    expect((v?.x ?? 0) - (a?.x ?? 0)).toBeCloseTo(40, 0)
  })
  it('emoji composto não se parte', () => {
    expect(layoutText(shape({ text: '👨‍👩‍👧A', spacing: 0.1 }), 100, measure).pieces.map(({ text }) => text)).toEqual(['👨‍👩‍👧', 'A'])
  })
  it('altura da linha', () => {
    expect(layoutText(shape({ text: 'A\nB', leading: 2 }), 100, measure)).toMatchObject({ height: 400, pieces: [{ y: -100 }, { y: 100 }] })
  })
})

describe('curva', () => {
  it('para cima, o meio fica mais alto que as pontas, e as letras acompanham o arco', () => {
    const { pieces, width, height } = layoutText(shape({ curve: 0.3 }), 100, measure)
    const [first, second, third, last] = pieces
    expect(second?.y).toBeLessThan(first?.y ?? 0)
    expect(first?.angle).toBeCloseTo(-(last?.angle ?? 0))
    expect(first?.angle).toBeLessThan(0)
    expect(third?.x).toBeCloseTo(-(second?.x ?? 0))
    expect(width).toBeLessThan(200 + 60)
    expect(height).toBeGreaterThan(120)
  })
  it('para baixo é o espelho', () => {
    const up = layoutText(shape({ curve: 0.3 }), 100, measure).pieces
    const down = layoutText(shape({ curve: -0.3 }), 100, measure).pieces
    for (const [index, piece] of up.entries()) {
      expect(down[index]?.x).toBeCloseTo(piece.x)
      expect(down[index]?.y).toBeCloseTo(-piece.y)
      expect(down[index]?.angle).toBeCloseTo(-piece.angle)
    }
  })
  it('no máximo, sem número inválido, com várias linhas', () => {
    for (const curve of [-1, 1]) {
      for (const piece of layoutText(shape({ text: 'AB\nCDEFGH\n', curve }), 100, measure).pieces) expect([piece.x, piece.y, piece.angle, piece.radius].every(Number.isFinite)).toBe(true)
    }
  })
  it('o sublinhado encurta por dentro do arco e alonga por fora', () => {
    const [up] = layoutText(shape({ curve: 0.3 }), 100, measure).pieces
    const [down] = layoutText(shape({ curve: -0.3 }), 100, measure).pieces
    expect(up && lineShare(up, 42)).toBeLessThan(1)
    expect(down && lineShare(down, 42)).toBeGreaterThan(1)
  })
})

const element: TextElement = { id: 'a', kind: 'text', text: 'ABCD', x: 0.5, y: 0.5, size: 0.1, color: '#ff0000', font: 'inter', bold: true, align: 'center', outline: null, background: null, rotation: 30, opacity: 0.5 }

it('a caixa de pegar vem da medida da fonte, e da estimativa sem ela', () => {
  const plan = framePlan({ width: 1000, height: 1000 }, NEUTRAL_EDIT)
  const guess = textBox(plan, element)
  expect(measuredText(element, 100)).toBeNull()
  setTextMeasure(measure)
  expect(textBox(plan, element).width).toBeCloseTo(230)
  expect(textBox(plan, { ...element, spacing: 0.5 }).width).toBeGreaterThan(guess.width)
})

describe('estilos prontos', () => {
  it('são 14, com nomes distintos, e cada um é reconhecido depois de aplicado', () => {
    expect(new Set(PHOTO_TEXT_STYLES.map(({ name }) => name)).size).toBe(14)
    for (const style of PHOTO_TEXT_STYLES) expect(styleOfText(withStyle(element, style))?.id).toBe(style.id)
  })
  it('trocar de estilo apaga o anterior e não mexe no texto, no lugar nem no tamanho', () => {
    const [plain, , , , neon] = PHOTO_TEXT_STYLES
    if (!plain || !neon) throw new Error('sem estilos')
    const arched = PHOTO_TEXT_STYLES.at(-1)
    const next = withStyle(withStyle(withStyle(element, neon), arched ?? neon), plain)
    expect(next).toMatchObject({ text: 'ABCD', x: 0.5, size: 0.1, rotation: 30, opacity: 0.5, font: 'inter', outline: null })
    expect(next.curve).toBeUndefined()
  })
  it('ajustado depois, deixa de ser o estilo', () => {
    const [plain] = PHOTO_TEXT_STYLES
    if (plain) expect(styleOfText({ ...withStyle(element, plain), italic: true })).toBeUndefined()
  })
})
