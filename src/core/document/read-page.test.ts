import { describe, expect, it } from 'vitest'
import type { PageContent } from './page-content'
import { imageOrientation, readPage, type OperatorTable, type PdfFont } from './read-page'

// Operadores com números quaisquer: quem os dá é o pdf.js.
const NAMES = [
  'save', 'restore', 'transform', 'setLineWidth', 'setGState', 'beginText', 'setCharSpacing', 'setWordSpacing', 'setHScale', 'setLeading', 'setFont',
  'setTextRenderingMode', 'setTextRise', 'moveText', 'setLeadingMoveText', 'setTextMatrix', 'nextLine', 'showText', 'showSpacedText', 'nextLineShowText',
  'nextLineSetSpacingShowText', 'setStrokeColorN', 'setFillColorN', 'setStrokeRGBColor', 'setFillRGBColor', 'setStrokeTransparent', 'setFillTransparent',
  'beginMarkedContent', 'beginMarkedContentProps', 'endMarkedContent', 'paintFormXObjectBegin', 'paintFormXObjectEnd', 'beginGroup', 'endGroup',
  'beginAnnotation', 'endAnnotation', 'paintImageMaskXObject', 'paintImageMaskXObjectGroup', 'paintImageMaskXObjectRepeat', 'paintImageXObject',
  'paintInlineImageXObject', 'paintInlineImageXObjectGroup', 'paintImageXObjectRepeat', 'paintSolidColorImageMask', 'shadingFill', 'constructPath',
  'stroke', 'closeStroke', 'fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke',
] as const
const OPS = Object.fromEntries(NAMES.map((name, index) => [name, index + 1])) as unknown as OperatorTable

const FONT: PdfFont = { name: 'ABCDEF+ArialMT', bold: false, italic: false, serif: false, monospace: false, widthScale: 0.001, vertical: false }
const BOLD: PdfFont = { ...FONT, name: 'ABCDEF+Arial-BoldMT' }

/** Letras de meio quadratim. */
const glyphs = (text: string) => Array.from(text, (unicode) => ({ unicode, width: 500 }))

type Op = readonly [name: (typeof NAMES)[number], ...args: unknown[]]

/** Folha de 200 × 100 pontos. */
function read(ops: readonly Op[], hiddenLayer?: string): PageContent {
  return readPage({
    operators: OPS,
    fnArray: ops.map(([name]) => OPS[name]),
    argsArray: ops.map(([, ...args]) => args),
    viewport: [1, 0, 0, -1, 0, 100],
    width: 200,
    height: 100,
    font: (id) => (id === 'negrito' ? BOLD : FONT),
    isVisible: (properties) => properties !== hiddenLayer,
    links: [],
  }).content
}

/** Escreve um texto em (x, y), com y contado de baixo para cima como no PDF. */
const write = (text: string, x: number, y: number, font = 'normal', size = 10): Op[] => [['beginText'], ['setFont', font, size], ['setTextMatrix', [1, 0, 0, 1, x, y]], ['showText', glyphs(text)]]

const texts = (content: PageContent) => content.runs.map((run) => run.text)

describe('texto', () => {
  it('posição (y para baixo), largura, fonte e tamanho', () => {
    const [run] = read(write('Olá', 20, 80)).runs
    expect(run).toMatchObject({ text: 'Olá', x0: 20, x1: 35, y: 20, style: { font: 'Arial', size: 10, bold: false, italic: false, color: '000000' } })
    expect(run?.xs).toEqual([20, 25, 30])
  })

  it('o tamanho na página considera a escala da matriz', () => {
    const [run] = read([['save'], ['transform', 2, 0, 0, 2, 0, 0], ...write('A', 5, 10), ['restore']]).runs
    expect(run).toMatchObject({ x0: 10, y: 80, style: { size: 20 } })
  })

  it('negrito pela fonte e cor do preenchimento', () => {
    const content = read([['setFillRGBColor', '#cc0000'], ...write('forte', 0, 50, 'negrito')])
    expect(content.runs[0]?.style).toMatchObject({ bold: true, color: 'CC0000' })
  })

  it('espaço escrito e vão sem espaço separam palavras; vão grande separa pedaços', () => {
    const spaced = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [1, 0, 0, 1, 0, 50]], ['showText', [...glyphs('um dois'), -300, ...glyphs('tres'), -2000, ...glyphs('quatro')]]])
    expect(texts(spaced)).toEqual(['um dois tres', 'quatro'])
  })

  it('ajuste fino entre letras (kerning) não vira espaço', () => {
    expect(texts(read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [1, 0, 0, 1, 0, 50]], ['showText', [...glyphs('A'), 80, ...glyphs('V'), -60, ...glyphs('A')]]]))).toEqual(['AVA'])
  })

  it('linhas pelo moveText e pelo nextLine', () => {
    const content = read([['beginText'], ['setFont', 'normal', 10], ['setLeading', 12], ['moveText', 10, 90], ['showText', glyphs('um')], ['nextLine'], ['showText', glyphs('dois')], ['moveText', 5, -20], ['showText', glyphs('tres')]])
    expect(content.runs.map((run) => [run.text, run.x0, Math.round(run.y)])).toEqual([['um', 10, 10], ['dois', 10, 22], ['tres', 15, 42]])
  })

  it('ligaduras viram letras e caracteres de controle saem', () => {
    const content = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [1, 0, 0, 1, 0, 50]], ['showText', [...glyphs('con'), { unicode: 'ﬁ', width: 500 }, { unicode: '\u0002', width: 0 }, ...glyphs('rma')]]])
    expect(texts(content)).toEqual(['confirma'])
    expect(content.runs[0]?.xs).toHaveLength('confirma'.length)
  })

  it('acento escrito por cima da letra (LaTeX antigo) forma uma letra só, antes ou depois dela', () => {
    const accentFirst = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [1, 0, 0, 1, 0, 50]], ['showText', [...glyphs('n'), { unicode: '˜', width: 500 }, 500, ...glyphs('ao')]]])
    expect(texts(accentFirst)).toEqual(['não'])
    const cedilla = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [1, 0, 0, 1, 0, 50]], ['showText', [...glyphs('c'), 500, { unicode: '¸', width: 500 }, ...glyphs('a')]]])
    expect(texts(cedilla)).toEqual(['ça'])
  })

  it('til e circunflexo soltos continuam como estão', () => {
    expect(texts(read(write('a~b', 0, 50)))).toEqual(['a~b'])
  })

  it('negrito falso: a mesma letra duas vezes, um pouco deslocada', () => {
    const content = read([...write('T', 10, 50), ...write('T', 10.3, 50)])
    expect(content.runs).toHaveLength(1)
    expect(content.runs[0]).toMatchObject({ text: 'T', style: { bold: true } })
  })

  it('texto sem tinta fica separado (reconhecimento de página escaneada)', () => {
    const content = read([['setTextRenderingMode', 3], ...write('oculto', 0, 50)])
    expect(content.runs).toEqual([])
    expect(content.hiddenRuns.map((run) => run.text)).toEqual(['oculto'])
  })

  it('texto em pé fica fora das linhas, com a direção dele', () => {
    const content = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [0, 1, -1, 0, 20, 10]], ['showText', glyphs('margem')]])
    expect(content.runs).toEqual([])
    expect(content.rotated).toMatchObject([{ text: 'margem', quarterTurns: 3 }])
  })

  it('na diagonal é marca d’água', () => {
    const content = read([['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [0.7, 0.7, -0.7, 0.7, 20, 10]], ['showText', glyphs('CÓPIA')]])
    expect(content.rotated).toMatchObject([{ text: 'CÓPIA', quarterTurns: null }])
  })

  it('fora da folha não entra', () => {
    expect(read(write('corte', 300, 50)).runs).toEqual([])
  })

  it('camada escondida não entra; a visível, sim', () => {
    const layer: Op[] = [['beginMarkedContentProps', 'OC', 'rascunho'], ...write('escondido', 0, 50), ['endMarkedContent'], ...write('visível', 0, 30)]
    expect(texts(read(layer, 'rascunho'))).toEqual(['visível'])
    expect(texts(read(layer))).toEqual(['escondido', 'visível'])
  })

  it('etiquetas: trecho marcado e enfeite da página', () => {
    const content = read([['beginMarkedContentProps', 'P', 7], ...write('texto', 0, 50), ['endMarkedContent'], ['beginMarkedContent', 'Artifact'], ...write('rodapé', 0, 10), ['endMarkedContent']])
    expect(content.runs).toMatchObject([{ text: 'texto', markId: 'mc7', artifact: false }, { text: 'rodapé', artifact: true }])
  })

  it('o que é desenhado como máscara de transparência não aparece', () => {
    expect(read([['beginGroup', { smask: { subtype: 'Alpha' } }], ...write('máscara', 0, 50), ['endGroup']]).runs).toEqual([])
    expect(texts(read([['beginGroup', { smask: null }], ...write('grupo', 0, 50), ['endGroup']]))).toEqual(['grupo'])
  })

  it('campos preenchidos de formulário usam o lugar da anotação', () => {
    const content = read([['beginAnnotation', 'a1', [10, 10, 50, 30], [1, 0, 0, 1, 10, 10], [1, 0, 0, 1, 0, 0], false], ...write('Maria', 2, 5), ['endAnnotation'], ...write('fora', 0, 80)])
    expect(content.runs.map((run) => [run.text, run.x0, run.y])).toEqual([['Maria', 12, 85], ['fora', 0, 20]])
  })
})

describe('linhas, fundos e desenhos', () => {
  const path = (op: 'fill' | 'stroke' | 'eoFill', data: number[]): Op => ['constructPath', OPS[op], [Float32Array.from(data)], new Float32Array(4)]
  const box = (x0: number, y0: number, x1: number, y1: number) => [0, x0, y0, 1, x1, y0, 1, x1, y1, 1, x0, y1, 4]

  it('traço reto é linha, com a grossura dele', () => {
    const { rules } = read([['setLineWidth', 2], ['setStrokeRGBColor', '#1f4e79'], path('stroke', [0, 10, 60, 1, 110, 60])])
    expect(rules).toEqual([{ x0: 10, x1: 110, y0: 40, y1: 40, horizontal: true, thickness: 2, color: '1F4E79' }])
  })

  it('retângulo fininho pintado também é linha; os outros são fundo', () => {
    const content = read([['setFillRGBColor', '#eeeeee'], path('fill', box(10, 50, 110, 50.5)), path('fill', box(10, 10, 110, 40))])
    expect(content.rules).toMatchObject([{ horizontal: true, x0: 10, x1: 110 }])
    expect(content.fills).toMatchObject([{ x0: 10, x1: 110, y0: 60, y1: 90, color: 'EEEEEE' }])
  })

  it('barra grossa e comprida é linha', () => {
    expect(read([path('fill', box(0, 50, 190, 54))]).rules).toMatchObject([{ horizontal: true, thickness: 4 }])
  })

  it('contorno de retângulo são quatro linhas', () => {
    expect(read([path('stroke', box(10, 10, 60, 40))]).rules).toHaveLength(4)
  })

  it('duas caixas, uma dentro da outra, pintadas juntas: só a moldura', () => {
    const content = read([path('eoFill', [...box(10, 10, 110, 60), ...box(11, 11, 109, 59)])])
    expect(content.fills).toEqual([])
    expect(content.rules).toHaveLength(4)
    expect(content.rules[0]?.thickness).toBe(1)
  })

  it('transparência clareia a cor sobre o papel; quase invisível some', () => {
    expect(read([['setGState', [['ca', 0.5]]], ['setFillRGBColor', '#000000'], path('fill', box(10, 10, 60, 40))]).fills[0]?.color).toBe('808080')
    expect(read([['setGState', [['ca', 0.01]]], path('fill', box(10, 10, 60, 40))]).fills).toEqual([])
  })

  it('curvas são desenho; bolinha pequena é marcador', () => {
    const circle = (x: number, y: number, r: number) => [0, x + r, y, 2, x + r, y + r, x, y + r, x, y + r, 2, x - r, y + r, x - r, y, x - r, y, 2, x - r, y - r, x, y - r, x, y - r, 2, x + r, y - r, x + r, y, x + r, y]
    expect(read([path('fill', circle(100, 50, 30))]).drawings).toHaveLength(1)
    const dots = read([path('fill', circle(100, 50, 2))])
    expect(dots.drawings).toEqual([])
    expect(dots.dots).toHaveLength(1)
  })

  it('salvar e restaurar devolvem a cor e a posição', () => {
    const content = read([['save'], ['setFillRGBColor', '#ff0000'], ['transform', 1, 0, 0, 1, 50, 0], path('fill', box(0, 0, 20, 20)), ['restore'], path('fill', box(0, 0, 20, 20))])
    expect(content.fills.map((item) => [item.x0, item.color])).toEqual([[50, 'FF0000'], [0, '000000']])
  })
})

describe('imagens', () => {
  it('lugar na página e de onde vêm os pixels', () => {
    const { images } = read([['save'], ['transform', 80, 0, 0, 40, 10, 30], ['paintImageXObject', 'img_1', 8, 4], ['restore']])
    expect(images).toEqual([{ x0: 10, x1: 90, y0: 30, y1: 70, source: { kind: 'object', id: 'img_1' }, quarterTurns: 0, mirrored: false }])
  })

  it('máscara de um bit leva a cor do preenchimento', () => {
    const { images } = read([['setFillRGBColor', '#336699'], ['transform', 50, 0, 0, 50, 0, 0], ['paintImageMaskXObject', { data: 'img_2', width: 8, height: 8 }]])
    expect(images).toMatchObject([{ source: { kind: 'object', id: 'img_2' }, maskColor: '336699' }])
  })

  it('imagem esticada e fininha é um filete', () => {
    const content = read([['transform', 100, 0, 0, 1, 10, 50], ['paintImageXObject', 'img_3', 1, 1]])
    expect(content.images).toEqual([])
    expect(content.rules).toHaveLength(1)
  })

  it.each([
    ['em pé', [1, 0, 0, -1, 0, 0], 0, false],
    ['90° para a direita', [0, 1, 1, 0, 0, 0], 1, false],
    ['180°', [-1, 0, 0, 1, 0, 0], 2, false],
    ['270°', [0, -1, -1, 0, 0, 0], 3, false],
    ['espelhada', [-1, 0, 0, -1, 0, 0], 0, true],
    ['de ponta-cabeça', [1, 0, 0, 1, 0, 0], 2, true],
  ] as const)('orientação %s', (_, matrix, quarterTurns, mirrored) => {
    expect(imageOrientation(matrix)).toEqual({ quarterTurns, mirrored })
  })
})

it('conta as letras em cada direção, para endireitar páginas deitadas', () => {
  const ops: Op[] = [['beginText'], ['setFont', 'normal', 10], ['setTextMatrix', [0, 1, -1, 0, 20, 10]], ['showText', glyphs('tabela')]]
  const { directions } = readPage({ operators: OPS, fnArray: ops.map(([name]) => OPS[name]), argsArray: ops.map(([, ...args]) => args), viewport: [1, 0, 0, -1, 0, 100], width: 200, height: 100, font: () => FONT, isVisible: () => true, links: [] })
  expect(directions).toEqual([0, 0, 0, 6])
})
