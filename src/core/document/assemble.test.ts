import { describe, expect, it } from 'vitest'
import { LOREM, fill, gridRules, hRule, image, lines, page, run, runCenter, runRight } from '../../test/page-builder'
import { assemble } from './assemble'
import { extractFurniture } from './furniture'
import { inlineText } from './inlines'
import type { Doc, DocBlock, Paragraph, Table } from './model'
import { formatMarker, toRoman } from './numbering'
import type { PageContent } from './page-content'
import { readTags } from './structure'

const LEFT = 72
const build = (...pages: PageContent[]): Doc => assemble(pages).doc
const blocksOf = (doc: Doc): DocBlock[] => doc.sections.flatMap((section) => section.blocks)
const paragraphsOf = (doc: Doc): Paragraph[] => blocksOf(doc).filter((block): block is Paragraph => block.kind === 'paragraph')
const textsOf = (doc: Doc) => paragraphsOf(doc).map((block) => inlineText(block.children))
const tableOf = (doc: Doc): Table => {
  const table = blocksOf(doc).find((block) => block.kind === 'table')
  if (table?.kind !== 'table') throw new Error('sem tabela')
  return table
}
const body = (y: number, text = LOREM) => lines(text, LEFT, y, 90, { justify: true })

describe('texto base e títulos', () => {
  it('a fonte e o tamanho mais usados são os do documento', () => {
    const doc = build(page({ runs: [...lines(LOREM, LEFT, 100, 80, { style: { font: 'Cambria', size: 11 } }), run('nota', LEFT, 400, { size: 8 })] }))
    expect(doc.base).toMatchObject({ font: 'Cambria', size: 11, bold: false, color: '000000' })
  })

  it('letra maior é título, do maior para o menor; negrito curto é subtítulo', () => {
    const doc = build(page({ runs: [run('Título', LEFT, 80, { size: 20 }), run('Seção', LEFT, 120, { size: 14 }), ...body(150), run('CLÁUSULA PRIMEIRA', LEFT, 260, { bold: true }), ...body(280)] }))
    expect(paragraphsOf(doc).map((block) => block.heading)).toEqual([1, 2, 0, 3, 0])
  })

  it('texto em negrito que termina em ponto não é título', () => {
    const doc = build(page({ runs: [...body(100), run('Atenção a este ponto.', LEFT, 200, { bold: true }), ...body(220)] }))
    expect(paragraphsOf(doc).every((block) => block.heading === 0)).toBe(true)
  })

  it('título etiquetado no PDF vale, mesmo com letra igual à do texto', () => {
    const tags = readTags({ children: [{ role: 'H2', children: [{ type: 'content', id: 'x_mc0' }] }] }, 'p1')
    const doc = assemble([page({ runs: [run('Objeto', LEFT, 100, {}, { markId: 'mc0' }), ...body(130)] })], [tags]).doc
    expect(paragraphsOf(doc)[0]?.heading).toBe(2)
  })
})

describe('espaços e recuos', () => {
  it('margens pelo texto, recuo e entrelinha', () => {
    const doc = build(page({ runs: [...body(100), ...lines(LOREM, LEFT + 36, 220, 82, { leading: 18, justify: true })] }))
    const [section] = doc.sections
    expect(section?.margins.left).toBeCloseTo(LEFT, 0)
    expect(section?.margins.right).toBeCloseTo(595 - (LEFT + 450) - 0.5, 1)
    const [first, second] = paragraphsOf(doc)
    expect(first).toMatchObject({ align: 'both', left: 0 })
    expect(second?.left).toBeCloseTo(36, 0)
    expect((second?.lineHeight ?? 0) / (first?.lineHeight ?? 1)).toBeCloseTo(1.5, 1)
    expect(second?.before).toBeGreaterThan(60)
  })

  it('documento longo, com margens diferentes dos lados: as últimas linhas não confundem a borda direita', () => {
    // 60 páginas de texto justificado (borda em 510), com últimas linhas de todos os tamanhos.
    const pages = Array.from({ length: 60 }, (_, number) =>
      page({
        runs: Array.from({ length: 12 }, (_unused, index) => {
          const y = 80 + index * 55
          const last = 60 + ((number * 12 + index) * 37) % 450
          return [0, 1, 2].map((line) => ({ ...run('x'.repeat(40), 57, y + line * 12), x1: line === 2 ? last : 510 }))
        }).flat(),
      }),
    )
    const [section] = build(...pages).sections
    expect(section?.margins.left).toBeCloseTo(57, 0)
    expect(section?.margins.right).toBeCloseTo(595 - 510 - 0.5, 0)
  })

  it('texto que passa da margem direita ganha recuo negativo', () => {
    const doc = build(page({ runs: [...body(100), ...body(200), run('passa da borda do texto', 480, 300)] }))
    expect(paragraphsOf(doc).at(-1)?.right).toBeLessThan(0)
  })
})

describe('emendas de linhas', () => {
  const join = (a: string, b: string, extra = '') => textsOf(build(page({ runs: [run('x'.repeat(86 - a.length) + a, LEFT, 100), run(b, LEFT, 112), ...body(200, `${extra} ${LOREM}`)] })))[0]?.replace(/^x+/, '')

  it('tira o hífen que só dividia a palavra', () => {
    expect(join(' trans-', 'ferência do bem')).toBe(' transferência do bem')
  })

  it('mantém o hífen do pronome e o de palavra composta que aparece no documento', () => {
    expect(join(' tornar-', 'se parte')).toBe(' tornar-se parte')
    expect(join(' guarda-', 'chuva novo', 'guarda-chuva')).toBe(' guarda-chuva novo')
  })

  it('hífen opcional some na emenda', () => {
    expect(join(' con­', 'trato social')).toBe(' contrato social')
  })

  it('troca de aparência no meio da linha, com o espaço do lado sem sublinhado', () => {
    const doc = build(page({ runs: [run('Nome:', LEFT, 100), run('José', LEFT + 30, 100), run('fim', LEFT + 55, 100)], rules: [hRule(LEFT + 30, LEFT + 50, 101.5)] }))
    expect(paragraphsOf(doc)[0]?.children.map((child) => (child.kind === 'text' ? [child.text, child.props.underline ?? false] : child.kind))).toEqual([['Nome: ', false], ['José', true], [' fim', false]])
  })

  it('colunas na mesma linha viram tabulações nos lugares certos', () => {
    const doc = build(page({ runs: [run('Nome: Maria', LEFT, 100), run('Data: 30/11/2026', 320, 100), ...body(140)] }))
    const [first] = paragraphsOf(doc)
    expect(inlineText(first?.children ?? [])).toBe('Nome: Maria\tData: 30/11/2026')
    expect(first?.tabs).toMatchObject([{ align: 'left' }])
    expect(first?.tabs[0]?.at).toBeCloseTo(320 - LEFT, 0)
  })

  it('pontilhado seguido de uma coluna: os pontos levam até ela, sem outra tabulação', () => {
    const doc = build(page({ runs: [run('Nome ....................', LEFT, 100), run('Maria', 480, 100), ...body(160)] }))
    const [first] = paragraphsOf(doc)
    expect(inlineText(first?.children ?? [])).toBe('Nome\tMaria')
    expect(first?.tabs).toMatchObject([{ align: 'right', leader: 'dot' }])
  })

  it('o sublinhado para onde o traço para: a vírgula depois dele fica sem', () => {
    const doc = build(page({ runs: [run('texto sublinhado, e o resto', LEFT, 100), ...body(160)], rules: [hRule(LEFT + 30, LEFT + 80, 101.5)] }))
    const parts = (paragraphsOf(doc)[0]?.children ?? []).flatMap((child) => (child.kind === 'text' ? [[child.text, Boolean(child.props.underline)]] : []))
    expect(parts).toEqual([['texto ', false], ['sublinhado', true], [', e o resto', false]])
  })

  it('faixa pintada de margem a margem é fundo do parágrafo; a que cobre só as palavras, do texto', () => {
    const band = build(page({ runs: [run('Título na faixa', LEFT, 100), ...body(160)], fills: [fill(LEFT, 90, 522, 104, 'DDEBF7')] }))
    expect(paragraphsOf(band)[0]?.shade).toBe('DDEBF7')
    expect(paragraphsOf(band)[0]?.children).toMatchObject([{ props: { shade: undefined } }])
    const marked = build(page({ runs: [run('Título marcado', LEFT, 100), ...body(160)], fills: [fill(LEFT, 90, 142, 104, 'FFFF00')] }))
    expect(paragraphsOf(marked)[0]?.shade).toBeUndefined()
    expect(paragraphsOf(marked)[0]?.children).toMatchObject([{ props: { shade: 'FFFF00' } }])
  })

  it('pontilhado de sumário vira tabulação à direita com pontos', () => {
    const doc = build(page({ runs: [run('Introdução ........................ 3', LEFT, 100), run('Método ............................ 12', LEFT, 114), ...body(160)] }))
    expect(textsOf(doc).slice(0, 2)).toEqual(['Introdução\t3', 'Método\t12'])
    expect(paragraphsOf(doc)[0]?.tabs).toMatchObject([{ align: 'right', leader: 'dot' }])
  })
})

describe('listas', () => {
  it('numeração simples e marcadores viram listas do Word, sem o número no texto', () => {
    const doc = build(page({ runs: [run('1.', LEFT, 100), run('Primeiro item', LEFT + 18, 100), run('2.', LEFT, 114), run('Segundo item', LEFT + 18, 114), run('•', LEFT, 140), run('Solto', LEFT + 18, 140), ...body(200)] }))
    expect(doc.lists).toMatchObject([{ kind: 'decimal', text: '%1.', start: 1, suffix: 'tab' }, { kind: 'bullet', text: '•' }])
    expect(textsOf(doc).slice(0, 3)).toEqual(['Primeiro item', 'Segundo item', 'Solto'])
    expect(paragraphsOf(doc)[0]).toMatchObject({ left: 18, firstLine: -18, list: { id: 1 } })
  })

  it('a contagem que recomeça é outra lista', () => {
    const items = ['a)', 'b)', 'a)', 'b)'].flatMap((marker, index) => [run(marker, LEFT, 100 + index * 20), run(`Item ${index}`, LEFT + 18, 100 + index * 20)])
    const doc = build(page({ runs: [...items, ...body(300)] }))
    expect(paragraphsOf(doc).slice(0, 4).map((block) => block.list?.id)).toEqual([1, 1, 2, 2])
  })

  it('número isolado volta a ser texto, com o recuo', () => {
    const doc = build(page({ runs: [run('3)', LEFT, 100), run('Item solto', LEFT + 18, 100), ...body(200)] }))
    expect(doc.lists).toEqual([])
    expect(textsOf(doc)[0]).toBe('3)\tItem solto')
  })

  it('1.1 e 2.3.1 ficam escritos: o Word renumeraria', () => {
    const doc = build(page({ runs: [run('1.1', LEFT, 100), run('Escopo', LEFT + 30, 100), ...body(200)] }))
    expect(textsOf(doc)[0]).toBe('1.1\tEscopo')
  })
})

describe('tabelas', () => {
  it('larguras, alturas, mesclagem e célula vazia', () => {
    const rules = [...gridRules([72, 200, 320], [100, 130, 160]).filter((rule) => !(rule.horizontal && rule.y0 === 130)), hRule(200, 320, 130)]
    const table = tableOf(build(page({ rules, runs: [run('alto', 80, 132), run('um', 206, 118)] })))
    expect(table.widths.map(Math.round)).toEqual([128, 120])
    expect(table.rows.map((row) => row.height)).toEqual([30, 30])
    expect(table.rows.map((row) => row.cells.map((cell) => cell.merge))).toEqual([['start', undefined], ['continue', undefined]])
    expect(table.rows.every((row) => row.cells.every((cell) => cell.content.at(-1)?.kind === 'paragraph'))).toBe(true)
  })

  it('duas tabelas seguidas ficam separadas por um parágrafo (senão o Word as junta)', () => {
    const doc = build(page({ rules: [...gridRules([72, 200], [100, 130]), ...gridRules([72, 200], [150, 180])], runs: [run('a', 80, 118), run('b', 80, 168)] }))
    expect(blocksOf(doc).map((block) => block.kind).filter((kind, index, all) => kind === 'table' && all[index - 1] === 'table')).toEqual([])
  })
})

describe('tabela que passa de uma página para a outra', () => {
  const tablePage = (xs: number[], top: number, bottom: number) => page({ rules: gridRules(xs, [top, top + (bottom - top) / 2, bottom]), runs: [run('um', xs[0] ?? 0, top + 20), run('dois', xs[0] ?? 0, bottom - 20)] })

  it('com as mesmas colunas, continua a mesma tabela', () => {
    const doc = build(tablePage([72, 250, 522], 60, 780), tablePage([72, 250, 522], 60, 400))
    expect(blocksOf(doc).map((block) => block.kind)).toEqual(['table', 'table'])
  })

  it('com outras colunas, um parágrafo separa as duas', () => {
    const doc = build(tablePage([72, 250, 522], 60, 780), tablePage([72, 180, 300, 522], 60, 400))
    expect(blocksOf(doc).map((block) => block.kind)).toEqual(['table', 'paragraph', 'table'])
  })
})

describe('figuras', () => {
  it('a mesma figura usada duas vezes entra uma vez', () => {
    const doc = build(page({ runs: body(400), images: [image(72, 100, 172, 160, 'logo'), image(72, 200, 172, 260, 'logo')] }))
    expect(doc.images).toEqual(['logo'])
  })

  it('figura que não deu para ler não entra', () => {
    const unread = image(72, 100, 172, 160)
    delete unread.media
    expect(build(page({ runs: body(400), images: [unread] })).images).toEqual([])
  })

  it('texto em pé na margem vai para um quadro no mesmo lugar; marca d’água na diagonal sai', () => {
    const style = { font: 'Arial', size: 12, bold: false, italic: false, color: '808080' }
    const doc = build(page({ runs: body(100), rotated: [{ x0: 20, x1: 32, y0: 300, y1: 500, text: 'via do cliente', style, quarterTurns: 3 }, { x0: 100, x1: 400, y0: 300, y1: 600, text: 'CÓPIA', style, quarterTurns: null }] }))
    expect(paragraphsOf(doc).find((block) => block.frame)).toMatchObject({ frame: { x: 20, direction: 'up' } })
    expect(textsOf(doc).join()).not.toContain('CÓPIA')
  })
})

describe('páginas', () => {
  const fullPage = (text: string) => page({ runs: Array.from({ length: 6 }, (_, index) => body(100 + index * 125, text)).flat() })

  it('parágrafo cortado pela virada da página é emendado', () => {
    const start = 'Esta frase começa no pé da primeira página e tem palavras o bastante para encher a linha,'
    const doc = build(page({ runs: [...body(100), ...body(400), run(start.slice(0, 89).padEnd(89, 'x'), LEFT, 700)] }), page({ runs: [run('e termina na segunda.', LEFT, 100), ...body(140), ...body(400)] }))
    expect(textsOf(doc).some((text) => text.startsWith('Esta frase') && text.endsWith('e termina na segunda.'))).toBe(true)
  })

  it('página que acaba antes do fim quebra de propósito; a cheia corre para a seguinte', () => {
    const breaks = (doc: Doc) => paragraphsOf(doc).filter((block) => block.children.some((child) => child.kind === 'break')).length
    expect(breaks(build(page({ runs: body(100) }), fullPage(LOREM)))).toBe(1)
    expect(breaks(build(fullPage(LOREM), fullPage(LOREM)))).toBe(0)
  })

  it('folha deitada no meio é outra seção', () => {
    const doc = build(fullPage(LOREM), page({ width: 842, height: 595, runs: lines(LOREM, LEFT, 100, 130) }), fullPage(LOREM))
    expect(doc.sections.map((section) => [Math.round(section.width), section.start])).toEqual([[595, 'page'], [842, 'page'], [595, 'page']])
  })

  it('duas colunas viram uma seção contínua com as larguras delas', () => {
    const columns = [...lines(LOREM, LEFT, 140, 40, { justify: true }), ...lines(LOREM, 310, 140, 40, { justify: true })]
    const doc = build(page({ runs: [runCenter('Um título que atravessa as duas colunas do artigo inteiro', 290, 100, { size: 16 }), ...columns] }))
    expect(doc.sections.map((section) => section.columns.length)).toEqual([0, 2])
    expect(doc.sections[1]?.start).toBe('continuous')
    expect(paragraphsOf(doc).filter((block) => block.children.some((child) => child.kind === 'break' && child.type === 'column'))).toHaveLength(1)
  })

  it('conta as páginas escaneadas e as letras', () => {
    const result = assemble([page({ runs: body(100) }), page({ images: [image(0, 0, 595, 842)] })])
    expect(result.scannedPages).toBe(1)
    expect(result.letters).toBeGreaterThan(200)
    expect(assemble([page({ images: [image(0, 0, 595, 842)] })]).letters).toBe(0)
  })
})

describe('cabeçalho e rodapé', () => {
  const numbered = (number: number) =>
    page({
      runs: [run('Escritório Modelo', LEFT, 40), ...body(120, `Página de texto número ${'abcdef'[number]} ${LOREM}`), ...body(400), runRight(`Página ${number} de 3`, 522, 810)],
      rules: [hRule(LEFT, 522, 50)],
      images: [image(480, 20, 522, 46, 'logo')],
    })
  const doc = build(numbered(1), numbered(2), numbered(3))

  it('o que se repete nas pontas sai do texto e vai para o cabeçalho e o rodapé', () => {
    expect(textsOf(doc).join()).not.toContain('Escritório Modelo')
    expect(doc.header.flatMap((block) => (block.kind === 'paragraph' ? [inlineText(block.children)] : [])).join()).toContain('Escritório Modelo')
    expect(doc.images).toEqual(['logo'])
  })

  it('o número da página e o total viram campos', () => {
    const [footer] = doc.footer
    if (footer?.kind !== 'paragraph') throw new Error('sem rodapé')
    expect(footer.children.map((child) => (child.kind === 'field' ? child.field : child.kind === 'text' ? child.text : child.kind))).toEqual(['Página ', 'page', ' de ', 'pages'])
  })

  it('capa sem cabeçalho: primeira página diferente', () => {
    expect(build(page({ runs: [run('CAPA', 250, 400, { size: 30 })] }), numbered(2), numbered(3), numbered(4), numbered(5)).plainFirstPage).toBe(true)
  })

  it('texto diferente em cada página não é cabeçalho', () => {
    const { header, pages } = extractFurniture([page({ runs: [run('Capítulo um', LEFT, 60)] }), page({ runs: [run('Outra coisa', LEFT, 60)] })])
    expect(header).toBeNull()
    expect(pages.map((item) => item.runs.length)).toEqual([1, 1])
  })

  it('título em letra grande que muda só no número fica em cada página, e não no cabeçalho', () => {
    const titled = (number: number) => page({ runs: [run(`Pagina ${number} do documento`, LEFT, 60, { size: 18, bold: true }), run(`Este é o texto normal da página ${number}.`, LEFT, 100), ...body(140)] })
    const doc = build(titled(1), titled(2), titled(3))
    expect(doc.header).toEqual([])
    const titles = paragraphsOf(doc).filter((block) => inlineText(block.children).includes('do documento'))
    expect(titles.map((block) => [inlineText(block.children).trim(), block.heading])).toEqual([1, 2, 3].map((number) => [`Pagina ${number} do documento`, 1]))
  })

  it('continuam no cabeçalho: o número da página em letra grande, a linha pequena numerada e o título igual em todas', () => {
    for (const top of [(number: number) => run(`Página ${number}`, LEFT, 40, { size: 18 }), (number: number) => run(`Contrato 15, folha ${number}`, LEFT, 40), () => run('Escritório Modelo', LEFT, 40, { size: 18 })]) {
      const { header } = extractFurniture([1, 2, 3].map((number) => page({ runs: [top(number), ...body(140)] })))
      expect(header?.runs).toHaveLength(1)
    }
  })

  it('fotos de página inteira, diferentes, no mesmo lugar (escaneado) não são papel timbrado', () => {
    const { header, pages } = extractFurniture([page({ images: [image(0, 0, 595, 842, 'um')] }), page({ images: [image(0, 0, 595, 842, 'dois')] })])
    expect(header).toBeNull()
    expect(pages.every((item) => item.images.length === 1)).toBe(true)
  })

  it('a faixa pintada atrás do cabeçalho vai com ele, e não por cima do texto', () => {
    const banded = (number: number) => page({ runs: [run('Relatório anual', LEFT, 40, { color: 'FFFFFF' }), ...body(120, `Página ${'xabc'[number]}. ${LOREM}`)], fills: [fill(0, 0, 595, 60, '1F4E79')] })
    const doc = build(banded(1), banded(2), banded(3))
    const isPainted = (block: DocBlock) => block.kind === 'table' ? block.rows[0]?.cells[0]?.shade === '1F4E79' : block.children.some((inline) => inline.kind === 'shape' && inline.fill === '1F4E79')
    expect(doc.header.filter(isPainted)).toHaveLength(1)
    expect(blocksOf(doc).some(isPainted)).toBe(false)
  })

  it('numa página só, o que o PDF etiqueta como enfeite é rodapé', () => {
    const single = build(page({ runs: [...body(120), run('1', 520, 810, {}, { artifact: true })] }))
    expect(single.footer).toMatchObject([{ children: [{ kind: 'field', field: 'page' }] }])
  })
})

it('fotos lado a lado no fim da página não ocupam lugar no texto: a página seguinte começa com uma quebra', () => {
  const doc = build(page({ runs: body(100), images: [image(72, 200, 280, 760, 'um'), image(300, 200, 522, 760, 'dois')] }), page({ runs: body(80, `Página dois. ${LOREM}`) }))
  const inlines = paragraphsOf(doc).flatMap((block) => block.children)
  expect(inlines.filter((inline) => inline.kind === 'image')).toMatchObject([{ float: { x: 72, y: 200, wraps: false } }, { float: { x: 300, y: 200, wraps: false } }])
  const at = inlines.findIndex((inline) => inline.kind === 'break' && inline.type === 'page')
  expect(at).toBeGreaterThan(0)
  expect(inlines.slice(at + 1).find((inline) => inline.kind === 'text')).toMatchObject({ text: expect.stringContaining('Página dois.') as unknown })
})

it('texto que começa no meio da página seguinte: uma linha vazia guarda o lugar, porque o Word ignora o espaço depois da quebra', () => {
  const doc = build(page({ runs: body(80) }), page({ runs: [run('CAPÍTULO DOIS', 240, 400, { size: 20 })] }), page({ runs: body(80, `Página três. ${LOREM}`) }))
  const paragraphs = paragraphsOf(doc)
  const at = paragraphs.findIndex((block) => inlineText(block.children) === 'CAPÍTULO DOIS')
  expect(paragraphs[at]?.before).toBe(0)
  expect(paragraphs[at - 1]).toMatchObject({ children: [] })
  expect(paragraphs[at - 1]?.height).toBeGreaterThan(280)
  // Começando no alto, como a primeira, não há linha a mais.
  expect(paragraphs.filter((block) => block.height !== undefined)).toHaveLength(1)
})

it('tabela no meio da página seguinte: a linha que guarda o lugar é uma só', () => {
  const doc = build(page({ runs: body(80) }), page({ runs: [run('Um', 80, 415), run('Dois', 200, 415)], rules: gridRules([72, 190, 310], [400, 420]) }), page({ runs: body(80, `Página três. ${LOREM}`) }))
  const blocks = blocksOf(doc)
  const at = blocks.findIndex((block) => block.kind === 'table')
  expect(blocks[at - 1]).toMatchObject({ kind: 'paragraph', children: [], before: 0 })
  expect((blocks[at - 1] as Paragraph).height).toBeGreaterThan(280)
  expect(blocks[at - 2]).not.toMatchObject({ children: [] })
})

it('caixa com fundo e texto claro vira tabela de uma célula', () => {
  const table = tableOf(build(page({ runs: [run('Aviso', 80, 116, { color: 'FFFFFF' }), ...body(200)], fills: [fill(72, 100, 522, 124, '1F4E79')] })))
  expect(table.rows).toMatchObject([{ cells: [{ shade: '1F4E79' }] }])
})

it('número do item, no formato da lista', () => {
  expect([formatMarker('decimal', 3), formatMarker('lowerLetter', 3), formatMarker('upperLetter', 3), formatMarker('lowerRoman', 4), formatMarker('upperRoman', 4)]).toEqual(['3', 'c', 'C', 'iv', 'IV'])
})

it('números romanos', () => {
  expect([1, 4, 9, 14, 40, 99].map(toRoman)).toEqual(['i', 'iv', 'ix', 'xiv', 'xl', 'xcix'])
})
