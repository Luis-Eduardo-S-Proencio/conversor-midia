import { describe, expect, it } from 'vitest'
import { LOREM, fill, gridRules, image, lines, page, run } from '../../test/page-builder'
import { assemble } from './assemble'
import type { ShapeBlock } from './blocks'
import { layoutPage } from './layout'
import { placeShapes } from './loose-shapes'
import type { Doc, Inline } from './model'
import type { Outline, PageContent, Rule } from './page-content'

const LEFT = 72
const RIGHT = 522
const body = (y: number, text = LOREM) => lines(text, LEFT, y, 90, { justify: true })
const shapesOf = (content: Partial<PageContent>) => layoutPage(page(content), { left: LEFT, right: RIGHT, reach: RIGHT }).shapes

/** Retângulo contornado, como a leitura da página o entrega: quatro linhas da mesma forma. */
function outlined(x0: number, y0: number, x1: number, y1: number, extra: Partial<Outline> = {}): Rule[] {
  const outline: Outline = { x0, y0, x1, y1, thickness: 1, color: '2F528F', radius: 0, ...extra }
  return gridRules([x0, x1], [y0, y1]).map((rule) => ({ ...rule, thickness: outline.thickness, color: outline.color, outline }))
}

const inlinesOf = (doc: Doc): Inline[] => doc.sections.flatMap((section) => section.blocks).flatMap((block) => (block.kind === 'paragraph' ? block.children : []))

describe('formas soltas', () => {
  it('quadrados coloridos entre os textos continuam na página, no lugar e na ordem deles', () => {
    const squares = [fill(72, 200, 172, 260, '4472C4', 1), fill(200, 200, 300, 260, 'ED7D31', 2)]
    expect(shapesOf({ runs: [...body(100), ...body(300)], fills: squares })).toMatchObject([
      { kind: 'shape', x0: 72, x1: 172, y0: 200, y1: 260, fill: '4472C4' },
      { x0: 200, x1: 300, fill: 'ED7D31' },
    ])
  })

  it('o contorno do próprio retângulo vai junto, com os cantos arredondados', () => {
    const [shape, ...rest] = shapesOf({ runs: body(100), fills: [fill(100, 300, 300, 380, 'DDEBF7')], rules: outlined(100, 300, 300, 380, { thickness: 2, radius: 12 }) })
    expect(rest).toEqual([])
    expect(shape).toMatchObject({ fill: 'DDEBF7', line: { color: '2F528F', thickness: 2 }, radius: 12 })
  })

  it('fundo de célula e de texto, branco e risquinho não viram forma', () => {
    const table = { rules: gridRules([72, 200, 400], [100, 120, 140]), fills: [fill(72, 100, 400, 120, 'D9E2F3')], runs: [run('Item', 80, 114), run('Valor', 210, 114), run('Um', 80, 134), run('2', 210, 134)] }
    expect(shapesOf(table)).toEqual([])
    expect(shapesOf({ runs: [run('marcado', 72, 100), ...body(200)], fills: [fill(72, 90, 107, 103, 'FFFF00')] })).toEqual([])
    expect(shapesOf({ runs: body(100), fills: [fill(100, 300, 300, 380, 'FFFFFF'), fill(100, 400, 103, 403, 'FF0000')] })).toEqual([])
  })

  it('fundo atrás de uma foto não aparece: fica só a foto', () => {
    expect(shapesOf({ runs: body(100), images: [image(100, 300, 300, 400)], fills: [fill(100, 300, 300, 400, '000000')] })).toEqual([])
  })

  it('moldura da página é forma, e o texto de dentro continua texto', () => {
    const { blocks, shapes } = layoutPage(page({ runs: body(100), rules: outlined(30, 30, 565, 812) }), { left: LEFT, right: RIGHT, reach: RIGHT })
    expect(shapes).toMatchObject([{ x0: 30, x1: 565, y0: 30, y1: 812, line: { color: '2F528F' } }])
    expect(shapes[0]?.fill).toBeUndefined()
    expect(blocks.some((block) => block.kind === 'table')).toBe(false)
  })

  it('formas demais: ficam as maiores', () => {
    const small = Array.from({ length: 200 }, (_, index) => fill(72 + (index % 20) * 20, 300 + Math.floor(index / 20) * 20, 82 + (index % 20) * 20, 310 + Math.floor(index / 20) * 20, 'FF0000', index))
    const shapes = shapesOf({ runs: body(100), fills: [...small, fill(72, 600, 400, 700, '00FF00', 999)] })
    expect(shapes).toHaveLength(120)
    expect(shapes).toContainEqual(expect.objectContaining({ fill: '00FF00' }))
  })
})

it('no documento, a forma fica atrás do texto, presa ao parágrafo da altura dela', () => {
  const { doc } = assemble([page({ runs: [...body(100, `Antes. ${LOREM}`), ...body(300, `Depois. ${LOREM}`)], fills: [fill(100, 200, 200, 260, '4472C4')] })])
  const inlines = inlinesOf(doc)
  const at = inlines.findIndex((inline) => inline.kind === 'shape')
  expect(inlines[at]).toMatchObject({ kind: 'shape', width: 100, height: 60, fill: '4472C4', float: { x: 100, y: 200, behind: true } })
  expect(inlines.slice(at + 1).find((inline) => inline.kind === 'text')).toMatchObject({ text: expect.stringContaining('Depois.') as unknown })
})

it('placeShapes: antes do primeiro bloco que vem abaixo do alto dela, e no fim se não houver', () => {
  const shape = (y0: number): ShapeBlock => ({ kind: 'shape', x0: 0, x1: 10, y0, y1: y0 + 10, radius: 0, fill: 'FF0000' })
  const { blocks } = layoutPage(page({ runs: [...body(100), ...body(300)] }), { left: LEFT, right: RIGHT, reach: RIGHT })
  placeShapes(blocks, [shape(200), shape(700)])
  expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'shape', 'paragraph', 'shape'])
})
