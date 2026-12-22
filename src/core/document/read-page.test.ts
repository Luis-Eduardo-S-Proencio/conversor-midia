import { describe, expect, it } from 'vitest'
import type { PageContent } from './page-content'
import { imageOrientation, readPage, trackPainting, type OperatorTable, type PdfFont } from './read-page'

// Operadores com números quaisquer: quem os dá é o pdf.js.
const NAMES = [
  'save', 'restore', 'transform', 'setLineWidth', 'setGState', 'beginText', 'setCharSpacing', 'setWordSpacing', 'setHScale', 'setLeading', 'setFont',
  'setTextRenderingMode', 'setTextRise', 'moveText', 'setLeadingMoveText', 'setTextMatrix', 'nextLine', 'showText', 'showSpacedText', 'nextLineShowText',
  'nextLineSetSpacingShowText', 'setStrokeColorN', 'setFillColorN', 'setStrokeRGBColor', 'setFillRGBColor', 'setStrokeTransparent', 'setFillTransparent',
  'beginMarkedContent', 'beginMarkedContentProps', 'endMarkedContent', 'paintFormXObjectBegin', 'paintFormXObjectEnd', 'beginGroup', 'endGroup',
  'beginAnnotation', 'endAnnotation', 'paintImageMaskXObject', 'paintImageMaskXObjectGroup', 'paintImageMaskXObjectRepeat', 'paintImageXObject',
  'paintInlineImageXObject', 'paintInlineImageXObjectGroup', 'paintImageXObjectRepeat', 'paintSolidColorImageMask', 'shadingFill', 'constructPath', 'clip', 'eoClip',
  'stroke', 'closeStroke', 'fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke',
] as const
const OPS = Object.fromEntries(NAMES.map((name, index) => [name, index + 1])) as unknown as OperatorTable

const FONT: PdfFont = { name: 'ABCDEF+ArialMT', bold: false, italic: false, serif: false, monospace: false, widthScale: 0.001, vertical: false }
const SYMBOLS: PdfFont = { ...FONT, name: 'ABCDEF+Wingdings-Regular' }
const BOLD: PdfFont = { ...FONT, name: 'ABCDEF+Arial-BoldMT' }

/** Letras de meio quadratim. */
const glyphs = (text: string) => Array.from(text, (unicode) => ({ unicode, width: 500 }))

type Op = readonly [name: (typeof NAMES)[number], ...args: unknown[]]

/** Folha de 200 × 100 pontos. */
const source = (hiddenLayer?: string) => ({
  operators: OPS,
  viewport: [1, 0, 0, -1, 0, 100] as const,
  width: 200,
  height: 100,
  font: (id: string) => (id === 'negrito' ? BOLD : id === 'simbolos' ? SYMBOLS : FONT),
  gradient: (id: string) => (id === 'azul' ? '3366CC' : undefined),
  isVisible: (properties: unknown) => properties !== hiddenLayer,
  links: [],
})

const read = (ops: readonly Op[], hiddenLayer?: string): PageContent =>
  readPage({ ...source(hiddenLayer), fnArray: ops.map(([name]) => OPS[name]), argsArray: ops.map(([, ...args]) => args) }).content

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

const path = (op: 'fill' | 'stroke' | 'eoFill', data: number[]): Op => ['constructPath', OPS[op], [Float32Array.from(data)], new Float32Array(4)]
const box = (x0: number, y0: number, x1: number, y1: number) => [0, x0, y0, 1, x1, y0, 1, x1, y1, 1, x0, y1, 4]

describe('linhas, fundos e desenhos', () => {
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

describe('formas dos slides e dos documentos do Office', () => {
  /** Retângulo de cantos redondos de raio 10, como o PowerPoint grava. */
  const rounded = (x0: number, y0: number, x1: number, y1: number, r = 10) => {
    const k = r * 0.4477
    return [
      0, x0 + r, y0, 1, x1 - r, y0, 2, x1 - k, y0, x1, y0 + k, x1, y0 + r, 1, x1, y1 - r, 2, x1, y1 - k, x1 - k, y1, x1 - r, y1,
      1, x0 + r, y1, 2, x0 + k, y1, x0, y1 - k, x0, y1 - r, 1, x0, y0 + r, 2, x0, y0 + k, x0 + k, y0, x0 + r, y0, 4,
    ]
  }

  it('cantos arredondados: fundo com o raio, e não um desenho', () => {
    const content = read([['setFillRGBColor', '#0070c0'], path('fill', rounded(20, 20, 120, 80))])
    expect(content.drawings).toEqual([])
    expect(content.fills).toMatchObject([{ x0: 20, x1: 120, y0: 20, y1: 80, color: '0070C0' }])
    expect(content.fills[0]?.radius).toBeCloseTo(10, 0)
  })

  it('sublinhado do PowerPoint, um retângulo com pontos a mais nos lados, é linha', () => {
    const content = read([path('fill', [0, 10, 50, 1, 40, 50, 1, 70, 50, 1, 70, 51, 1, 40, 51, 1, 10, 51, 4])])
    expect(content.rules).toMatchObject([{ horizontal: true, x0: 10, x1: 70 }])
    expect(content.drawings).toEqual([])
  })

  it('contorno fechado: as quatro linhas sabem que são da mesma forma', () => {
    const { rules } = read([['setLineWidth', 2], ['setStrokeRGBColor', '#2f528f'], path('stroke', box(10, 10, 60, 40))])
    expect(new Set(rules.map((rule) => rule.outline)).size).toBe(1)
    expect(rules[0]?.outline).toEqual({ x0: 10, x1: 60, y0: 60, y1: 90, thickness: 2, color: '2F528F', radius: 0 })
  })

  it('triângulo pequeno é ponta de seta; polígono grande é desenho', () => {
    expect(read([['setFillRGBColor', '#ff0000'], path('fill', [0, 100, 50, 1, 94, 53, 1, 94, 47, 4])]).dots).toMatchObject([{ shape: 'arrow', color: 'FF0000' }])
    expect(read([path('fill', [0, 100, 50, 1, 60, 80, 1, 40, 20, 4])]).drawings).toHaveLength(1)
  })

  it('a área da curva inclui a barriga dela, e não só as pontas', () => {
    const [drawing] = read([path('fill', [0, 50, 20, 2, 150, 20, 150, 80, 50, 80, 4])]).drawings
    expect(drawing?.x1).toBeCloseTo(125, 0)
  })

  it('fundo pintado além do recorte: só o que aparece', () => {
    const cut: Op[] = [['clip'], ['constructPath', OPS.fill, [null], null]]
    const content = read([['save'], ['clip'], ['constructPath', 0, [Float32Array.from(box(20, 20, 60, 60))], new Float32Array(4)], path('fill', box(0, 0, 200, 100)), ['restore'], path('fill', box(100, 10, 140, 30))])
    expect(content.fills).toMatchObject([{ x0: 20, x1: 60, y0: 40, y1: 80 }, { x0: 100, x1: 140 }])
    expect(cut).toHaveLength(2)
  })

  it('traços além do recorte: só a parte que aparece, e a moldura cortada deixa de ser moldura', () => {
    const cutTo = (x0: number, y0: number, x1: number, y1: number): Op[] => [['clip'], ['constructPath', 0, [Float32Array.from(box(x0, y0, x1, y1))], new Float32Array(4)]]
    const cut = read([...cutTo(0, 0, 200, 50), path('stroke', box(20, 20, 120, 90))]).rules
    // O lado de cima fica fora do recorte; os do lado acabam nele.
    expect(cut).toHaveLength(3)
    expect(cut.every((rule) => rule.outline === undefined && rule.y0 >= 49)).toBe(true)
    const whole = read([...cutTo(10, 10, 130, 95), path('stroke', box(20, 20, 120, 90))]).rules
    expect(whole).toHaveLength(4)
    expect(whole.every((rule) => rule.outline !== undefined)).toBe(true)
  })

  it('degradê: a área, com a cor média quando se sabe', () => {
    const content = read([['setFillColorN', 'Shading', 'azul', null], path('fill', box(20, 20, 120, 80)), ['setFillRGBColor', '#000000'], path('fill', box(150, 20, 180, 40))])
    expect(content.gradients).toMatchObject([{ x0: 20, x1: 120, y0: 20, y1: 80, color: '3366CC' }])
    expect(content.fills).toMatchObject([{ x0: 150, color: '000000' }])
    // Pintado direto na área recortada (o outro jeito de o PDF guardar); estampa não tem cor média.
    const direct = read([['save'], ['clip'], ['constructPath', 0, [Float32Array.from(box(0, 0, 50, 50))], new Float32Array(4)], ['shadingFill', 'azul'], ['restore'], ['setFillColorN', 'TilingPattern', 'xadrez'], path('fill', box(60, 0, 120, 50))])
    expect(direct.gradients).toMatchObject([{ x0: 0, x1: 50, color: '3366CC' }, { x0: 60, x1: 120, color: null }])
  })

  it('letra comum escrita com fonte de símbolos ganha uma fonte que todo aparelho tem', () => {
    const [tick] = read(write('✓', 20, 50, 'simbolos')).runs
    expect(tick).toMatchObject({ text: '✓', style: { font: 'Segoe UI Symbol' } })
  })

  it('acompanhar a lista: diz de cada comando onde ele pinta e o que é', () => {
    const track = trackPainting(source())
    const ops: Op[] = [['save'], ['setFillRGBColor', '#ff0000'], path('fill', box(10, 10, 60, 40)), ['setFillColorN', 'Shading', 'azul', null], path('fill', box(80, 10, 130, 40)), ['restore'], ...write('texto', 20, 80)]
    const painted = ops.map(([name, ...args]) => track(OPS[name], args))
    expect(painted.map((item) => item?.kind ?? null)).toEqual([null, null, 'other', null, 'gradient', null, null, null, null, 'text'])
    expect(painted[2]?.box).toEqual({ x0: 10, x1: 60, y0: 60, y1: 90 })
    expect(painted.at(-1)?.box).toMatchObject({ x0: 20, x1: 45 })
  })
})

describe('imagens', () => {
  it('lugar na página e de onde vêm os pixels', () => {
    const { images } = read([['save'], ['transform', 80, 0, 0, 40, 10, 30], ['paintImageXObject', 'img_1', 8, 4], ['restore']])
    expect(images).toEqual([{ x0: 10, x1: 90, y0: 30, y1: 70, source: { kind: 'object', id: 'img_1' }, quarterTurns: 0, mirrored: false, order: 2 }])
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
