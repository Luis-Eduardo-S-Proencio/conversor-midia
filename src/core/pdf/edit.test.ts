import { describe, expect, it } from 'vitest'
import { duplicatePage, editInput, formChanged, insertBlank, lineBetween, lineDirection, lineEnds, moveElement, moveLineEnd, movePage, pageSize, pointLine, projectChanged, projectProblem, removePage, samePages, startPages, turnElement, turnPage, type EditPage, type LineDirection, type PageElement, type PdfProject } from './edit'
import { NO_STAMPS } from './stamps'

const SOURCES = [
  { width: 600, height: 800 },
  { width: 800, height: 600 },
]
const size = SOURCES[0] ?? { width: 0, height: 0 }

const rect: PageElement = { id: 'r', kind: 'rect', x: 0, y: 0, width: 100, height: 50, stroke: '#000000', fill: null, line: 2 }
const text: PageElement = { id: 't', kind: 'text', x: 0, y: 0, width: 100, height: 50, text: 'Oi', size: 14, color: '#000000', family: 'sans', bold: false, italic: false }

const pageWith = (elements: PageElement[], changes: Partial<EditPage> = {}): EditPage => ({ id: 'p', source: 0, rotation: 0, elements, ...changes })
const project = (pages: EditPage[], changes: Partial<PdfProject> = {}): PdfProject => ({ pages, form: { values: {}, flatten: false }, stamps: NO_STAMPS, ...changes })

describe('páginas do Editar PDF', () => {
  it('começam as do arquivo, na ordem, cada uma com identificador próprio', () => {
    const pages = startPages(3)
    expect(pages.map((page) => page.source)).toEqual([0, 1, 2])
    expect(new Set(pages.map((page) => page.id)).size).toBe(3)
  })

  it('medidas como sai: girada de lado troca largura e altura', () => {
    expect(pageSize(pageWith([]), SOURCES)).toEqual({ width: 600, height: 800 })
    expect(pageSize(pageWith([], { rotation: 90 }), SOURCES)).toEqual({ width: 800, height: 600 })
    expect(pageSize(pageWith([], { source: -1, blank: { width: 300, height: 400 } }), SOURCES)).toEqual({ width: 300, height: 400 })
  })

  it('mudar de lugar, duplicar (com cópias do que está nela), excluir (a última fica) e pôr página em branco', () => {
    const pages = startPages(3).map((page, index) => (index === 0 ? { ...page, elements: [rect] } : page))
    const [a, b, c] = pages.map((page) => page.id)
    expect(movePage(pages, c ?? '', 0).map((page) => page.id)).toEqual([c, a, b])
    const copied = duplicatePage(pages, a ?? '')
    expect(copied.map((page) => page.source)).toEqual([0, 0, 1, 2])
    expect(copied[1]?.id).not.toBe(a)
    expect(copied[1]?.elements[0]).toEqual({ ...rect, id: expect.not.stringMatching(/^r$/) })
    expect(removePage(removePage(removePage(pages, a ?? ''), b ?? ''), c ?? '')).toHaveLength(1)
    const turned = pages.map((page) => (page.id === b ? { ...page, rotation: 90 } : page))
    const withBlank = insertBlank(turned, b ?? '', SOURCES)
    expect(withBlank[2]).toMatchObject({ source: -1, blank: { width: 600, height: 800 }, elements: [] })
  })
})

describe('girar a página leva junto o que está nela', () => {
  it('formas giram com a página', () => {
    expect(turnElement(rect, size, true)).toMatchObject({ x: 750, y: 0, width: 50, height: 100 })
    expect(turnElement(rect, size, false)).toMatchObject({ x: 0, y: 500, width: 50, height: 100 })
  })

  it('texto só muda de lugar e continua em pé', () => {
    expect(turnElement(text, size, true)).toMatchObject({ x: 725, y: 25, width: 100, height: 50 })
  })

  it('linha e seta: as pontas vão para o lugar certo, com a seta na mesma ponta', () => {
    const arrow: PageElement = { id: 'a', kind: 'arrow', ...lineBetween([0, 0], [100, 50]), stroke: '#000000', line: 2 }
    const turned = turnElement(arrow, size, true)
    expect(lineEnds(turned as Extract<PageElement, { kind: 'arrow' }>)).toEqual([
      [800, 0],
      [750, 100],
    ])
  })

  it('linha e seta: a direção escolhida põe a seta no canto certo, na mesma caixa', () => {
    const box = { x: 10, y: 20, width: 100, height: 50 }
    const tip = (direction: LineDirection) => lineEnds({ ...box, ...pointLine(direction) })[1]
    expect(tip('ne')).toEqual([110, 20])
    expect(tip('se')).toEqual([110, 70])
    expect(tip('sw')).toEqual([10, 70])
    expect(tip('nw')).toEqual([10, 20])
    for (const direction of ['ne', 'se', 'sw', 'nw'] as const) expect(lineDirection(pointLine(direction))).toBe(direction)
    // A que se arrasta de baixo para cima e para a esquerda é a mesma "nw".
    expect(lineDirection(lineBetween([110, 70], [10, 20]))).toBe('nw')
  })

  it('linha e seta: mover uma ponta por cima da outra só vira a direção, e a seta continua na mesma ponta', () => {
    const arrow = { ...lineBetween([200, 400], [380, 330]), id: 'a', kind: 'arrow' as const, stroke: '#000000', line: 2 }
    // A ponta da seta passa para trás da cauda: a caixa não prende em tamanho mínimo.
    expect(lineEnds(moveLineEnd(arrow, 1, [120, 460], size))).toEqual([
      [200, 400],
      [120, 460],
    ])
    // A cauda passa para o outro lado da ponta.
    expect(lineEnds(moveLineEnd(arrow, 0, [450, 300], size))).toEqual([
      [450, 300],
      [380, 330],
    ])
    // Em cima da outra: uma seta de comprimento zero, sem erro; deitada: altura zero.
    expect(lineEnds(moveLineEnd(arrow, 1, [200, 400], size))).toEqual([
      [200, 400],
      [200, 400],
    ])
    expect(moveLineEnd(arrow, 1, [420, 400], size)).toMatchObject({ height: 0, width: 220 })
    // Fora da página, a ponta para na beirada.
    expect(lineEnds(moveLineEnd(arrow, 1, [-50, 900], size))[1]).toEqual([0, 800])
  })

  it('mover: o meio do item fica na página, mesmo arrastado para longe', () => {
    expect(moveElement(rect, 30, 20, size)).toMatchObject({ x: 30, y: 20, width: 100, height: 50 })
    expect(moveElement(rect, -500, -500, size)).toMatchObject({ x: -50, y: -25 })
    expect(moveElement(rect, 5000, 5000, size)).toMatchObject({ x: 550, y: 775 })
  })

  it('desenho: os pontos giram dentro da caixa', () => {
    const ink: PageElement = { id: 'i', kind: 'ink', x: 0, y: 0, width: 100, height: 50, stroke: '#000000', line: 2, points: [[[0, 0], [1, 1]]] }
    expect(turnElement(ink, size, true)).toMatchObject({ points: [[[1, 0], [0, 1]]] })
  })

  it('girar e desgirar volta ao mesmo lugar', () => {
    const page = pageWith([rect, text])
    const back = turnPage(turnPage(page, 90, SOURCES), -90, SOURCES)
    expect(back.rotation).toBe(0)
    expect(back.elements).toEqual([rect, text])
    expect(turnPage(page, 180, SOURCES).rotation).toBe(180)
    expect(turnPage(page, -90, SOURCES).rotation).toBe(270)
  })
})

describe('o que vai para o Worker', () => {
  it('sem mudança nenhuma, não há o que exportar', () => {
    const pages = startPages(2)
    expect(samePages(pages, 2)).toBe(true)
    expect(projectChanged(project(pages), 2, {})).toBe(false)
  })

  it('o formulário guarda só o que a pessoa mudou', () => {
    expect(formChanged({ values: { nome: 'Ana' }, flatten: false }, { nome: 'Ana' })).toBe(false)
    expect(formChanged({ values: { nome: 'Bia' }, flatten: false }, { nome: 'Ana' })).toBe(true)
    expect(formChanged({ values: {}, flatten: true }, {})).toBe(true)
  })

  it('páginas iguais às do arquivo: o Worker não remonta nada', () => {
    const input = editInput(new Blob(), project(startPages(2)), 2, {}, { fileName: 'a', date: 'b' })
    expect(input).toMatchObject({ pages: null, elements: [], form: null, stamps: { numbers: null, header: null, watermark: null } })
  })

  it('páginas mudadas: a lista nova, com giro e página em branco; cada item com a página do resultado', () => {
    const pages = startPages(2)
    const [first, second] = pages
    if (!first || !second) throw new Error('sem páginas')
    const edited = [{ ...second, rotation: 90, elements: [rect] }, { ...first, source: -1, blank: { width: 300, height: 400 } }]
    const input = editInput(new Blob(), project(edited, { form: { values: { nome: 'Ana' }, flatten: false }, stamps: { ...NO_STAMPS, numbers: { ...NO_STAMPS.numbers, on: true } } }), 2, {}, { fileName: 'a', date: 'b' })
    expect(input.pages).toEqual([
      { file: 0, page: 1, rotation: 90 },
      { file: 0, page: -1, size: [300, 400] },
    ])
    expect(input.elements).toEqual([{ ...rect, page: 0 }])
    expect(input.form).toEqual({ values: { nome: 'Ana' }, flatten: false })
    expect(input.stamps.numbers?.pages).toEqual([1, 2])
  })

  it('marca mal preenchida impede de exportar', () => {
    expect(projectProblem(project(startPages(1), { stamps: { ...NO_STAMPS, header: { ...NO_STAMPS.header, on: true } } }))).toBe('Cabeçalho e rodapé: escreva pelo menos um texto.')
  })
})
