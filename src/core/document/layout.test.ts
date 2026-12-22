import { describe, expect, it } from 'vitest'
import { LOREM, fill, gridRules, hRule, image, lines, page, run, runCenter, runRight } from '../../test/page-builder'
import type { Block, TableBlock } from './blocks'
import { findGrids } from './grid'
import { layoutPage } from './layout'
import { lineSpans, lineText } from './lines'
import type { PageContent } from './page-content'
import { paragraphText, type ParagraphBlock } from './paragraphs'
import { readTags } from './structure'

const LEFT = 72
const RIGHT = 522

const layout = (content: Partial<PageContent>, options = {}) => layoutPage(page(content), { left: LEFT, right: RIGHT, reach: RIGHT, ...options }).blocks

const paragraphs = (blocks: readonly Block[]) => blocks.filter((block): block is ParagraphBlock => block.kind === 'paragraph')
const textsOf = (blocks: readonly Block[]) => paragraphs(blocks).map(paragraphText)
const onlyTable = (blocks: readonly Block[]): TableBlock => {
  const table = blocks.find((block) => block.kind === 'table')
  if (!table) throw new Error('sem tabela')
  return table
}
const cellTexts = (table: TableBlock) => table.cells.map((cell) => textsOf(cell.blocks).join(' / '))

describe('figuras lado a lado', () => {
  const placements = (blocks: readonly Block[]) => blocks.flatMap((block) => (block.kind === 'image' ? [[block.image.media, block.placement]] : []))

  it('sem texto entre elas, cada uma fica no lugar, sem empurrar a outra', () => {
    expect(placements(layout({ runs: lines(LOREM, LEFT, 60, 90), images: [image(72, 200, 172, 300, 'um'), image(200, 200, 300, 300, 'dois'), image(330, 200, 430, 300, 'tres')] }))).toEqual([['um', 'fixed'], ['dois', 'fixed'], ['tres', 'fixed']])
  })

  it('ao lado de uma caixa com texto, também: a caixa não desce', () => {
    const boxed = { fills: [fill(72, 200, 172, 260, '00B050')], runs: [...lines(LOREM, LEFT, 60, 90), run('Etapa', 100, 234)] }
    expect(placements(layout({ ...boxed, images: [image(200, 200, 300, 260, 'seta')] }))).toEqual([['seta', 'fixed']])
  })

  it('ao lado de texto corrido, o texto a contorna', () => {
    expect(placements(layout({ runs: lines(LOREM, 250, 210, 50), images: [image(72, 200, 230, 300, 'foto')] }))).toEqual([['foto', 'beside']])
  })
})

describe('parágrafos', () => {
  it('linhas que quebraram por falta de espaço são o mesmo parágrafo', () => {
    const blocks = layout({ runs: lines(LOREM, LEFT, 100, 90) })
    expect(textsOf(blocks)).toEqual([LOREM])
  })

  it('linha que acaba cedo termina o parágrafo, mesmo sem espaço entre eles', () => {
    const first = lines(LOREM, LEFT, 100, 90)
    const second = lines(LOREM, LEFT, 100 + first.length * 12, 90)
    expect(textsOf(layout({ runs: [...first, ...second] }))).toEqual([LOREM, LOREM])
  })

  it('vão maior que a entrelinha separa', () => {
    const full = 'palavra '.repeat(11).trim()
    expect(textsOf(layout({ runs: [run(full, LEFT, 100), run(full, LEFT, 112), run(full, LEFT, 134), run(full, LEFT, 146)] }))).toHaveLength(2)
  })

  it('recuo da primeira linha abre parágrafo', () => {
    const full = 'x'.repeat(88)
    const blocks = paragraphs(layout({ runs: [run(full, LEFT + 10, 100), run(full, LEFT, 112), run(full, LEFT + 10, 124), run(full, LEFT, 136)] }))
    expect(blocks).toHaveLength(2)
    expect(blocks.map((block) => [block.left, block.firstLine])).toEqual([[0, 10], [0, 10]])
  })

  it('linhas curtas seguidas (endereço) ficam separadas', () => {
    expect(textsOf(layout({ runs: [run('Rua das Flores, 100', LEFT, 100), run('Centro', LEFT, 112), run('Guarapuava, PR', LEFT, 124)] }))).toHaveLength(3)
  })

  it('alinhamentos: justificado, centralizado e à direita', () => {
    const body = lines(LOREM, LEFT, 100, 90, { justify: true })
    const blocks = paragraphs(layout({ runs: [...body, runCenter('Título no meio', 297, 220), runRight('Curitiba, 30 de novembro', RIGHT, 260)] }))
    expect(blocks.map((block) => block.align)).toEqual(['both', 'center', 'right'])
  })

  it('só um parágrafo justificado numa página que não é: ele continua justificado', () => {
    const ragged = ['Texto comum da carta, com as linhas de comprimento diferente, como em toda carta que se', 'escreve sem justificar, e que por isso acabam em lugares variados,', 'uma mais curta que a outra até a última.'].map((text, index) => run(text, LEFT, 100 + index * 12))
    const blocks = paragraphs(layout({ runs: [...ragged, ...lines(LOREM, LEFT, 180, 82, { justify: true })] }))
    expect(blocks.at(-1)?.align).toBe('both')
    expect(blocks[0]?.align).toBe('left')
  })

  it('linhas curtas do mesmo tamanho, umas embaixo das outras, não são um bloco justificado', () => {
    // O texto de uma célula mesclada: "Norte", "Total", "Geral" ficavam com um recuo à direita que não existe.
    const labels = ['Norte', 'Total', 'Geral'].map((text, index) => run(text, 80, 114 + index * 12))
    const blocks = paragraphs(layout({ runs: labels }))
    expect(blocks.every((block) => block.right === 0 && block.align !== 'both')).toBe(true)
  })

  it('bloco justificado recuado dos dois lados (citação) não vira linhas centralizadas', () => {
    const quote = lines(LOREM, LEFT + 40, 100, 74, { justify: true })
    const [block, ...rest] = paragraphs(layout({ runs: quote }))
    expect(rest).toEqual([])
    expect(block).toMatchObject({ align: 'both', left: 40 })
    expect(block?.right).toBeCloseTo(40, 0)
  })

  it('tamanho de letra diferente separa', () => {
    expect(textsOf(layout({ runs: [run('Título do documento', LEFT, 100, { size: 18 }), ...lines(LOREM, LEFT, 118, 90)] }))).toHaveLength(2)
  })

  it('coluna estreita de itens curtos não é um parágrafo só', () => {
    const narrow = { left: LEFT, right: LEFT + 90, reach: LEFT + 90 }
    expect(textsOf(layout({ runs: [run('Rua das Flores 100', LEFT, 100), run('Guarapuava', LEFT, 112), run('Brasil', LEFT, 124)] }, narrow))).toHaveLength(3)
  })

  it('etiquetas do PDF juntam e separam o que a geometria não decide', () => {
    const tree = { role: 'Root', children: [{ role: 'P', children: [{ type: 'content', id: 'p1R_mc0' }] }, { role: 'H2', children: [{ type: 'content', id: 'p1R_mc1' }] }] }
    const tags = readTags(tree, 'p1')
    const full = 'y'.repeat(89)
    const runs = [run(full, LEFT, 100, {}, { markId: 'mc0' }), run(full, LEFT, 112, {}, { markId: 'mc0' }), run(full, LEFT, 124, {}, { markId: 'mc1' })]
    const blocks = paragraphs(layout({ runs }, { tags }))
    expect(blocks.map((block) => block.lines.length)).toEqual([2, 1])
    expect(tags?.headingOf(blocks[1]?.tag ?? '')).toBe(2)
  })

  it('etiqueta por linha (PDF mal etiquetado) é ignorada', () => {
    const tree = { children: Array.from({ length: 8 }, (_, index) => ({ role: 'P', children: [{ type: 'content', id: `p1R_mc${index}` }] })) }
    const runs = lines(LOREM, LEFT, 100, 90, { justify: true }).map((item, index) => ({ ...item, markId: `mc${index}` }))
    const longer = [...runs, ...lines(LOREM, LEFT, 100 + runs.length * 12, 90, { justify: true }).map((item, index) => ({ ...item, markId: `mc${index + runs.length}` }))]
    expect(textsOf(layout({ runs: longer }, { tags: readTags(tree, 'p1') }))).toEqual([LOREM, LOREM])
  })
})

describe('listas', () => {
  it('marcador, recuo pendurado e continuação', () => {
    const [first, second] = paragraphs(
      layout({ runs: [run('•', LEFT + 18, 100), run('z'.repeat(80), LEFT + 36, 100), run('continua aqui', LEFT + 36, 112), run('•', LEFT + 18, 124), run('Outro item', LEFT + 36, 124)] }),
    )
    expect(first).toMatchObject({ left: 36, firstLine: -18, marker: { kind: 'bullet', text: '•' } })
    expect(first?.lines).toHaveLength(2)
    expect(second?.marker?.kind).toBe('bullet')
  })

  it('bolinha desenhada (Chrome) vira marcador', () => {
    const [block] = paragraphs(layout({ runs: [run('Item da lista', LEFT + 30, 100)], dots: [{ x0: LEFT + 18, x1: LEFT + 22, y0: 95, y1: 99 }] }))
    expect(block?.marker?.text).toBe('•')
  })

  it('ponto de um gráfico, longe de qualquer linha, não vira nada', () => {
    const blocks = layout({ runs: [run('Texto comum', LEFT, 100)], dots: [{ x0: 300, x1: 304, y0: 400, y1: 404 }] })
    expect(textsOf(blocks)).toEqual(['Texto comum'])
  })

  it('número sozinho na linha é um valor, não um item', () => {
    expect(paragraphs(layout({ runs: [run('12.', LEFT, 100)] }))[0]?.marker).toBeUndefined()
  })
})

describe('aparência do texto', () => {
  it('filete sob a palavra é sublinhado, só nela', () => {
    const [block] = paragraphs(layout({ runs: [run('Nome: José da Silva', LEFT, 100)], rules: [hRule(LEFT + 30, LEFT + 95, 101.5)] }))
    const spans = block ? block.lines.flatMap(lineSpans) : []
    expect(spans.map((span) => [span.text, span.underline ?? false])).toEqual([['Nome:', false], ['José da Silva', true]])
  })

  it('filete no meio da letra é tachado', () => {
    const [block] = paragraphs(layout({ runs: [run('cancelado', LEFT, 100)], rules: [hRule(LEFT, LEFT + 45, 97)] }))
    expect(block?.lines.flatMap(lineSpans)[0]).toMatchObject({ strike: true })
  })

  it('traço longo com um nome embaixo é linha de assinatura, não sublinhado', () => {
    const blocks = layout({ runs: [run('Assinatura', LEFT + 60, 112)], rules: [hRule(LEFT, LEFT + 200, 100)] })
    expect(blocks.map((block) => block.kind)).toEqual(['rule', 'paragraph'])
  })

  it('sobrescrito e subscrito ficam na linha', () => {
    const [block] = paragraphs(layout({ runs: [run('10 m', LEFT, 100), run('2', LEFT + 20, 96, { size: 6 }), run('H', LEFT + 60, 100), run('2', LEFT + 65, 102, { size: 6 }), run('O', LEFT + 68, 100)] }))
    expect(block?.lines).toHaveLength(1)
    expect(block?.lines.flatMap(lineSpans).map((span) => [span.text, span.vertical])).toEqual([['10 m', undefined], ['2', 'super'], ['H', undefined], ['2', 'sub'], ['O', undefined]])
  })

  it('área de link marca o texto embaixo dela', () => {
    const [block] = paragraphs(layout({ runs: [run('Veja o site hoje', LEFT, 100)], links: [{ x0: LEFT + 35, x1: LEFT + 55, y0: 90, y1: 103, url: 'https://exemplo.com' }] }))
    expect(block?.lines.flatMap(lineSpans).find((span) => span.link)?.text).toBe('site')
  })

  it('marca-texto fica no trecho; texto branco sobre foto vira preto', () => {
    const [marked] = paragraphs(layout({ runs: [run('atenção', LEFT, 100)], fills: [fill(LEFT - 1, 90, LEFT + 36, 103, 'FFFF00')] }))
    expect(marked?.lines.flatMap(lineSpans)[0]?.shade).toBe('FFFF00')
    const [white] = paragraphs(layout({ runs: [run('legenda', LEFT, 100, { color: 'FFFFFF' })] }))
    expect(white?.lines.flatMap(lineSpans)[0]?.style.color).toBe('000000')
  })

  it('caixa pintada com texto claro vira um quadro com fundo', () => {
    const table = onlyTable(layout({ runs: [run('Aviso importante', LEFT + 8, 116, { color: 'FFFFFF' })], fills: [fill(LEFT, 100, RIGHT, 124, '1F4E79')] }))
    expect(table.cells).toMatchObject([{ shade: '1F4E79' }])
    expect(cellTexts(table)).toEqual(['Aviso importante'])
    expect(table.cells[0]?.blocks).toMatchObject([{ lines: [{ segments: [{ spans: [{ style: { color: 'FFFFFF' } }] }] }] }])
  })
})

describe('tabelas com linhas', () => {
  const xs = [LEFT, 200, 320, RIGHT]
  const ys = [100, 120, 140, 160]

  it('células na ordem, com o texto e as bordas de cada uma', () => {
    const table = onlyTable(layout({ rules: gridRules(xs, ys), runs: [run('Produto', 78, 114), run('Qtd', 206, 114), run('Caneta', 78, 134), run('10', 206, 134)] }))
    expect(table.cells).toHaveLength(9)
    expect(cellTexts(table)).toEqual(['Produto', 'Qtd', '', 'Caneta', '10', '', '', '', ''])
    expect(table.cells[0]?.borders).toMatchObject({ top: { color: '000000' }, left: {}, bottom: {}, right: {} })
    expect(table.padding).toBe(6)
  })

  it('mesclagem: sem a linha entre elas, as células são uma só', () => {
    const rules = [hRule(LEFT, RIGHT, 100), hRule(LEFT, RIGHT, 120), hRule(LEFT, RIGHT, 160), hRule(200, RIGHT, 140), ...gridRules([LEFT, 200, RIGHT], [100, 160]).filter((rule) => !rule.horizontal && rule.x0 !== 200), { x0: 200, x1: 200, y0: 120, y1: 160, horizontal: false, thickness: 0.5, color: '000000' }]
    const table = onlyTable(layout({ rules, runs: [run('Cabeçalho', 80, 114), run('Alto', 80, 144), run('um', 206, 134), run('dois', 206, 154)] }))
    expect(table.cells.map((cell) => [cell.row, cell.column, cell.rowSpan, cell.columnSpan])).toEqual([[0, 0, 1, 2], [1, 0, 2, 1], [1, 1, 1, 1], [2, 1, 1, 1]])
  })

  it('um trecho que atravessa a borda é dividido entre as células', () => {
    const wide = run('Total 99', 180, 114)
    const table = onlyTable(layout({ rules: gridRules([LEFT, 205, RIGHT], [100, 120, 140]), runs: [wide, run('x', 80, 134)] }))
    expect(cellTexts(table).slice(0, 2)).toEqual(['Total', '99'])
  })

  it('valores à direita, pela coluna inteira', () => {
    const runs = ['35,00', '1.240,00', '130,00'].map((value, index) => runRight(value, RIGHT - 6, 114 + index * 20))
    const table = onlyTable(layout({ rules: gridRules(xs, ys), runs: [...runs, run('a', 78, 114)] }))
    const column = table.cells.filter((cell) => cell.column === 2).flatMap((cell) => paragraphs(cell.blocks))
    expect(column.map((block) => block.align)).toEqual(['right', 'right', 'right'])
  })

  it('fundo da célula e texto no meio da altura', () => {
    const table = onlyTable(layout({ rules: gridRules([LEFT, 300, RIGHT], [100, 160]), runs: [run('meio', 78, 133), run('alto', 306, 109)], fills: [fill(LEFT, 100, 300, 160, 'EEEEEE')] }))
    expect(table.cells.map((cell) => [cell.valign, cell.shade])).toEqual([['center', 'EEEEEE'], ['top', undefined]])
  })

  it('moldura em volta da página inteira não é tabela; grade sem nada dentro sai', () => {
    expect(layout({ rules: gridRules([20, 575], [20, 822]), runs: lines(LOREM, LEFT, 100, 90) }).map((block) => block.kind)).toEqual(['paragraph'])
    expect(layout({ rules: gridRules([300, 400, 500], [300, 350, 400]), runs: [run('longe', LEFT, 100)] }).map((block) => block.kind)).toEqual(['paragraph'])
  })

  it('texto antes e depois mantém a ordem', () => {
    const blocks = layout({ rules: gridRules(xs, [200, 220, 240]), runs: [run('Antes', LEFT, 180), run('dentro', 78, 214), run('Depois', LEFT, 260)] })
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'table', 'paragraph'])
  })

  it('findGrids devolve o que não faz parte de grade', () => {
    const loose = hRule(LEFT, RIGHT, 500)
    const { grids, rules } = findGrids([...gridRules(xs, ys), loose])
    expect(grids).toHaveLength(1)
    expect(rules).toEqual([loose])
  })
})

describe('tabelas sem linhas', () => {
  const rows = [['Cidade', 'UF', 'População'], ['Guarapuava', 'PR', '182.644'], ['Curitiba', 'PR', '1.963.726'], ['Joinville', 'SC', '616.323']]
  const runs = rows.flatMap(([city = '', state = '', people = ''], index) => [run(city, LEFT, 200 + index * 18), run(state, 250, 200 + index * 18), runRight(people, 500, 200 + index * 18)])

  it('colunas alinhadas viram tabela, com a legenda de cima fora dela', () => {
    const blocks = layout({ runs: [run('Sem bordas:', LEFT, 170), ...runs] })
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'table'])
    const table = onlyTable(blocks)
    expect(cellTexts(table)).toEqual(rows.flat())
    expect(table.cells.filter((cell) => cell.column === 2).flatMap((cell) => paragraphs(cell.blocks)).every((block) => block.align === 'right')).toBe(true)
  })

  it('filetes viram bordas das linhas', () => {
    const table = onlyTable(layout({ runs, rules: [hRule(LEFT, 500, 186), hRule(LEFT, 500, 206), hRule(LEFT, 500, 262)] }))
    expect(table.cells.filter((cell) => cell.row === 0).every((cell) => cell.borders.top && cell.borders.bottom)).toBe(true)
    expect(table.cells.filter((cell) => cell.row === 2).some((cell) => cell.borders.top)).toBe(false)
  })

  it('zebrada: a linha pintada junta as linhas de texto dela', () => {
    const striped = [run('Dia', 80, 100), run('Atividade', 200, 100), run('Segunda', 80, 127), run('Reunião com a equipe para definir as prioridades da semana toda', 200, 121), run('e distribuição', 200, 133), run('Terça', 80, 160), run('Visita', 200, 160)]
    const table = onlyTable(layout({ runs: striped, fills: [fill(LEFT, 110, RIGHT, 145, 'EEEEEE')] }))
    expect(cellTexts(table)).toEqual(['Dia', 'Atividade', 'Segunda', 'Reunião com a equipe para definir as prioridades da semana toda e distribuição', 'Terça', 'Visita'])
    expect(table.cells.map((cell) => cell.shade)).toEqual([undefined, undefined, 'EEEEEE', 'EEEEEE', undefined, undefined])
  })

  it('sumário (títulos e números de página) continua como linhas com tabulação', () => {
    const summary = ['Introdução', 'Método', 'Resultados', 'Conclusão'].flatMap((title, index) => [run(title, LEFT, 100 + index * 16), runRight(String(index * 7 + 1), RIGHT, 100 + index * 16)])
    const blocks = layout({ runs: summary })
    expect(blocks.every((block) => block.kind === 'paragraph')).toBe(true)
    expect(paragraphs(blocks).map((block) => block.lines.map(lineText).join())).toContain('Introdução\t1')
  })
})

describe('colunas', () => {
  const left = lines(LOREM, LEFT, 120, 40, { justify: true })
  const right = lines(LOREM, 310, 120, 40, { justify: true })

  it('duas colunas de texto corrido são lidas uma depois da outra', () => {
    const [columns, ...rest] = layout({ runs: [...left, ...right] })
    expect(rest).toEqual([])
    if (columns?.kind !== 'columns') throw new Error('sem colunas')
    expect(columns.columns.map((column) => textsOf(column.blocks))).toEqual([[LOREM], [LOREM]])
  })

  it('título em cima e título curto embaixo ficam fora das colunas', () => {
    const bottom = Math.max(...left.map((item) => item.y)) + 40
    const blocks = layout({ runs: [runCenter('Um título que atravessa as duas colunas do artigo inteiro', 297, 90, { size: 16 }), ...left, ...right, run('Referências', LEFT, bottom), ...lines(LOREM, LEFT, bottom + 20, 90)] })
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'columns', 'paragraph', 'paragraph'])
    expect(textsOf(blocks)[1]).toBe('Referências')
  })

  it('texto em duas colunas dentro de uma célula vira sequência, não seção', () => {
    const rules = gridRules([60, 530], [100, 400])
    const table = onlyTable(layout({ rules, runs: [...left, ...right] }))
    expect(textsOf(table.cells[0]?.blocks ?? [])).toEqual([LOREM, LOREM])
  })
})

describe('figuras e filetes', () => {
  it('sozinha na linha, com o alinhamento dela', () => {
    const blocks = layout({ runs: [run('Antes', LEFT, 100), run('Depois', LEFT, 320)], images: [image(217, 120, 377, 300)] })
    expect(blocks.map((block) => block.kind)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(blocks[1]).toMatchObject({ placement: 'inline', align: 'center' })
  })

  it('nem no meio nem encostada à direita: fica à esquerda, com o recuo exato', () => {
    const alignOf = (x0: number, x1: number) => layout({ runs: [run('Antes', LEFT, 100), run('Depois', LEFT, 320)], images: [image(x0, 120, x1, 300)] })[1]
    expect(alignOf(260, 420)).toMatchObject({ x0: 260, align: 'left' })
    expect(alignOf(RIGHT - 160, RIGHT)).toMatchObject({ align: 'right' })
    expect(alignOf(LEFT, LEFT + 160)).toMatchObject({ align: 'left' })
  })

  it('ao lado do texto, flutua, e o parágrafo continua embaixo dela', () => {
    const beside = lines(LOREM, 220, 110, 60)
    const below = beside.at(-1)
    const ending = 'continua na largura inteira da página depois que a figura acaba, sem virar outro parágrafo.'
    const rest = lines(ending, LEFT, (below?.y ?? 0) + 12, 90)
    const full = beside.map((item, index) => (index === beside.length - 1 ? { ...item, x1: RIGHT } : item))
    const blocks = layout({ runs: [...full, ...rest], images: [image(LEFT, 100, 205, (below?.y ?? 0) + 2)] })
    expect(blocks[0]).toMatchObject({ kind: 'image', placement: 'beside', align: 'left' })
    expect(textsOf(blocks)).toEqual([`${LOREM} ${ending}`])
  })

  it('imagem da página inteira com texto por cima vai para trás do texto', () => {
    const blocks = layout({ runs: lines(LOREM, LEFT, 100, 90), images: [image(0, 0, 595, 842)] })
    expect(blocks[0]).toMatchObject({ kind: 'image', placement: 'behind' })
  })

  it('assinaturas lado a lado: uma tabela com o traço em cima de cada nome', () => {
    const table = onlyTable(layout({ rules: [hRule(LEFT, 270, 300), hRule(320, RIGHT, 300)], runs: [runCenter('CONTRATANTE', 171, 312), runCenter('CONTRATADA', 421, 312)] }))
    expect(cellTexts(table)).toEqual(['CONTRATANTE', '', 'CONTRATADA'])
    expect(table.cells.map((cell) => Boolean(cell.borders.top))).toEqual([true, false, true])
  })
})

describe('páginas especiais', () => {
  it('escaneada com reconhecimento: vale o texto escondido, e a foto da página sai', () => {
    const result = layoutPage(page({ hiddenRuns: lines(LOREM, LEFT, 100, 90), images: [image(0, 0, 595, 842)] }), { left: LEFT, right: RIGHT, reach: RIGHT })
    expect(result.scanned).toBe(false)
    expect(textsOf(result.blocks)).toEqual([LOREM])
    expect(result.blocks.some((block) => block.kind === 'image')).toBe(false)
  })

  it('só imagem: entra como figura e é contada', () => {
    const result = layoutPage(page({ images: [image(0, 0, 595, 842)] }))
    expect(result.scanned).toBe(true)
    expect(result.blocks).toMatchObject([{ kind: 'image', placement: 'inline' }])
  })

  it('página vazia não tem blocos', () => {
    expect(layoutPage(page())).toMatchObject({ blocks: [], scanned: false })
  })
})
