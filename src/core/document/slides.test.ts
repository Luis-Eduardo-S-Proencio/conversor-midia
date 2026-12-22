import { describe, expect, it } from 'vitest'
import { LOREM, fill, gridRules, hRule, image, lines, page, run, vRule } from '../../test/page-builder'
import { layoutPage } from './layout'
import type { Dot, Outline, PageContent, Rule } from './page-content'
import { forLayout, slideFromPage, type SlideItem } from './slides'

/** Slide de 595 × 842 pontos, montado como o Worker monta. */
function slide(content: Partial<PageContent>) {
  const full = page(content)
  return slideFromPage(full, layoutPage(forLayout(full), {}))
}

const only = <K extends SlideItem['kind']>(items: readonly SlideItem[], kind: K) => items.filter((item): item is Extract<SlideItem, { kind: K }> => item.kind === kind)
const textsOf = (items: readonly SlideItem[]) => only(items, 'text').map((item) => item.paragraphs.map((paragraph) => paragraph.runs.map((part) => part.text).join('')).join('/'))

function outlined(x0: number, y0: number, x1: number, y1: number, extra: Partial<Outline> = {}): Rule[] {
  const outline: Outline = { x0, y0, x1, y1, thickness: 2, color: '2F528F', radius: 0, ...extra }
  return gridRules([x0, x1], [y0, y1]).map((rule) => ({ ...rule, thickness: outline.thickness, color: outline.color, outline }))
}

describe('texto', () => {
  it('a primeira linha de base fica onde estava, na conta do PowerPoint para cada fonte', () => {
    const [arial] = only(slide({ runs: [run('Título', 100, 200, { size: 40 })] }).items, 'text')
    expect((arial?.y0 ?? 0) + 40 * 0.97).toBeCloseTo(200)
    const [calibri] = only(slide({ runs: [run('Título', 100, 200, { size: 40, font: 'Calibri' })] }).items, 'text')
    expect((calibri?.y0 ?? 0) + 40 * 0.94).toBeCloseTo(200)
  })

  it('entrelinha do original, em múltiplos da simples; a primeira linha acompanha', () => {
    const [text] = only(slide({ runs: lines(LOREM, 100, 200, 70, { leading: 18 }) }).items, 'text')
    expect(text?.paragraphs[0]?.lineHeight).toBeCloseTo(1.5, 1)
    expect((text?.y0 ?? 0) + 10 * 1.5 * 0.9).toBeCloseTo(200, 0)
  })

  it('sublinhado, tachado, sobrescrito e subscrito', () => {
    const { items } = slide({ runs: [run('sublinhado', 100, 100), run('riscado', 100, 140), run('E=mc', 100, 180), run('2', 120, 176, { size: 6 }), run('H', 100, 220), run('2', 105, 222, { size: 6 }), run('O', 108, 220)], rules: [hRule(100, 150, 101.5), hRule(100, 135, 137)] })
    const runs = only(items, 'text').flatMap((item) => item.paragraphs.flatMap((paragraph) => paragraph.runs))
    expect(runs.find((part) => part.text === 'sublinhado')?.underline).toBe(true)
    expect(runs.find((part) => part.text === 'riscado')?.strike).toBe(true)
    expect(runs.filter((part) => part.vertical).map((part) => [part.text, part.vertical, part.size])).toEqual([['2', 'super', 10], ['2', 'sub', 10]])
    expect(only(items, 'line')).toEqual([])
  })

  it('marcador de verdade: fora do texto, com a cor, o tamanho e o recuo dele', () => {
    const { items } = slide({ runs: [run('•', 100, 100, { color: 'FF0000', size: 8 }), run('Primeiro item da lista', 118, 100), run('•', 100, 130, { color: 'FF0000', size: 8 }), run('Segundo item da lista', 118, 130)] })
    const paragraphs = only(items, 'text').flatMap((item) => item.paragraphs)
    expect(textsOf(items).join()).not.toContain('•')
    expect(paragraphs).toMatchObject([{ bullet: { char: '•', color: 'FF0000', scale: 0.8 }, hanging: 18 }, { bullet: { char: '•' }, hanging: 18 }])
  })

  it('texto em pé: uma caixa girada, com quantas linhas tem', () => {
    const { items } = slide({ rotated: [{ x0: 20, y0: 100, x1: 44, y1: 300, text: 'Eixo vertical', style: { font: 'Arial', size: 10, bold: false, italic: false, color: '000000' }, quarterTurns: 3, lines: 2 }] })
    expect(only(items, 'text')).toMatchObject([{ rotation: 270, lines: 2 }])
  })
})

describe('formas e linhas', () => {
  it('retângulo com o contorno dele: uma forma só, com os cantos arredondados', () => {
    const { items } = slide({ fills: [{ ...fill(100, 100, 300, 160, '4472C4'), radius: 9 }], rules: outlined(100, 100, 300, 160, { radius: 10 }), runs: [run('Etapa 1', 180, 135)] })
    expect(only(items, 'shape')).toMatchObject([{ geometry: 'rect', color: '4472C4', radius: 10, line: { color: '2F528F', thickness: 2 } }])
    expect(only(items, 'line')).toEqual([])
    expect(only(items, 'table')).toEqual([])
    expect(textsOf(items)).toEqual(['Etapa 1'])
  })

  it('contorno sem preenchimento também é forma', () => {
    const [shape] = only(slide({ rules: outlined(100, 100, 300, 160) }).items, 'shape')
    expect(shape).toMatchObject({ line: { color: '2F528F' } })
    expect(shape?.color).toBeUndefined()
  })

  it('o branco só conta por cima de outra cor: sozinho, é o papel', () => {
    expect(only(slide({ fills: [fill(100, 100, 300, 160, 'FFFFFF')] }).items, 'shape')).toEqual([])
    expect(only(slide({ fills: [fill(100, 100, 300, 160, '000000', 1), fill(120, 110, 280, 150, 'FFFFFF', 2)] }).items, 'shape').map((item) => item.color)).toEqual(['000000', 'FFFFFF'])
  })

  it('a ordem de pintura do PDF vale entre fundos e figuras', () => {
    const { items } = slide({ fills: [fill(50, 50, 400, 400, 'DDDDDD', 1), fill(100, 300, 200, 350, 'FF0000', 5)], images: [{ ...image(100, 100, 300, 320), order: 3 }] })
    expect(items.map((item) => (item.kind === 'shape' ? item.color : item.kind))).toEqual(['DDDDDD', 'image', 'FF0000'])
  })

  it('triângulo na ponta da linha é a seta dela, e a linha vai até o bico', () => {
    const arrow = (x0: number, y0: number, x1: number, y1: number): Dot => ({ x0, y0, x1, y1, color: 'FF0000', shape: 'arrow' })
    const { items } = slide({ rules: [hRule(100, 200, 150, 2, 'FF0000'), vRule(300, 200, 300, 2, 'FF0000')], dots: [arrow(198, 145, 208, 155), arrow(295, 192, 305, 202)] })
    expect(only(items, 'line')).toMatchObject([{ x0: 100, x1: 208, arrows: { start: false, end: true } }, { y0: 192, y1: 300, arrows: { start: true, end: false } }])
    expect(only(items, 'shape')).toEqual([])
  })

  it('bolinha solta é um círculo; a que é marcador de lista não aparece duas vezes', () => {
    const dot = (x0: number, y0: number): Dot => ({ x0, y0, x1: x0 + 6, y1: y0 + 6, color: '00AA00', shape: 'round' })
    const { items } = slide({ dots: [dot(400, 400), dot(100, 94)], runs: [run('Item da lista', 118, 100)] })
    expect(only(items, 'shape')).toMatchObject([{ geometry: 'ellipse', x0: 400, color: '00AA00' }])
  })
})

describe('fundo do slide', () => {
  it('cor da página inteira vai para o fundo, e não fica solta em cima', () => {
    const { background, items } = slide({ fills: [fill(0, 0, 595, 842, '1F3864')], runs: [run('Capa', 200, 400, { color: 'FFFFFF' })] })
    expect(background).toEqual({ color: '1F3864' })
    expect(only(items, 'shape')).toEqual([])
    expect(textsOf(items)).toEqual(['Capa'])
  })

  it('degradê da página inteira é a figura do fundo; o de um pedaço fica no lugar dele, atrás do texto', () => {
    const backdrop = { ...image(0, 0, 595, 842, 'degrade'), order: 0, backdrop: true as const }
    const panel = { ...image(100, 100, 300, 200, 'painel'), order: 2, backdrop: true as const }
    const { background, items } = slide({ images: [backdrop, panel], runs: [run('No painel', 120, 150)] })
    expect(background).toEqual({ media: 'degrade' })
    expect(items.map((item) => (item.kind === 'image' ? item.media : item.kind))).toEqual(['painel', 'text'])
  })
})

describe('tabelas', () => {
  const xs = [100, 200, 300]
  const table = { rules: gridRules(xs, [100, 130, 160]).map((rule) => ({ ...rule, color: '4472C4', thickness: 1 })), runs: [run('Item', 106, 120), run('Valor', 206, 120), run('Um', 106, 150), run('2', 206, 150)] }

  it('bordas com a cor e a espessura do original, e o texto na altura em que estava', () => {
    const { items } = slide(table)
    const [found] = only(items, 'table')
    expect(found).toMatchObject({ widths: [100, 100], heights: [30, 30] })
    expect(found?.cells).toHaveLength(4)
    expect(found?.cells[0]?.borders).toMatchObject({ top: { color: '4472C4', thickness: 1 }, left: { color: '4472C4' } })
    expect(found?.cells[0]?.padding.left).toBeCloseTo(6, 0)
    expect(only(items, 'line')).toEqual([])
    expect(only(items, 'text')).toEqual([])
  })

  it('célula sem texto não some, e o fundo dela é o da célula', () => {
    const [found] = only(slide({ ...table, runs: table.runs.slice(0, 3), fills: [fill(100, 100, 300, 130, '4472C4')] }).items, 'table')
    expect(found?.cells).toHaveLength(4)
    expect(found?.cells.map((cell) => cell.shade)).toEqual(['4472C4', '4472C4', undefined, undefined])
  })
})
