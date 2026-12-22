import { readFileSync } from 'node:fs'
import { strFromU8, inflateSync, unzipSync, unzlibSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { child, childrenOf, find, parseXml, type XmlNode } from '../xml'
import { detectCompound } from './compound'
import { legacyParts } from './index'
import type { Parts } from './bytes'

/** Documentos feitos no Office de verdade e salvos no formato de 97 a 2003 (ver `tests/fixtures/documents`). */
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/documents/${name}`, import.meta.url)))
const inflate = (bytes: Uint8Array) => ((bytes[0] ?? 0) % 16 === 8 ? unzlibSync(bytes) : inflateSync(bytes))
const convert = (bytes: Uint8Array): Parts => legacyParts(bytes, { inflate, unzip: unzipSync })

const read = (parts: Parts, path: string): XmlNode => {
  const bytes = parts[path]
  if (!bytes) throw new Error(`Sem ${path}: ${Object.keys(parts).join(', ')}`)
  return parseXml(strFromU8(bytes))
}

/** Todos os nós com este nome, em qualquer nível. */
const all = (node: XmlNode, name: string): XmlNode[] => node.children.flatMap((item) => [...(item.name === name ? [item] : []), ...all(item, name)])
const textOf = (node: XmlNode): string => all(node, 't').map((item) => item.text).join('')
/** O parágrafo (`w:p` ou `a:p`) com este texto. */
const paragraph = (node: XmlNode, text: string): XmlNode => {
  const found = all(node, 'p').find((item) => textOf(item).includes(text))
  if (!found) throw new Error(`Sem o parágrafo "${text}"`)
  return found
}

describe('reconhecer um documento antigo pelo conteúdo', () => {
  it.each([
    ['relatorio.doc', 'doc'],
    ['vendas.xls', 'xls'],
    ['slides.ppt', 'ppt'],
  ])('%s', async (name, kind) => {
    expect(await detectCompound(new Blob([fixture(name)]))).toBe(kind)
  })

  it('arquivo composto que não é do Office, ou com o cabeçalho estragado, não vira nenhum deles', async () => {
    const broken = fixture('relatorio.doc')
    broken.fill(0xff, 24, 512)
    expect(await detectCompound(new Blob([broken]))).toBe('legacy-office')
    expect(await detectCompound(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])]))).toBe('legacy-office')
  })
})

describe('DOC', () => {
  const parts = convert(fixture('relatorio.doc'))
  const body = child(read(parts, 'word/document.xml'), 'body')!

  it('texto com acentos, títulos e a aparência de cada trecho', () => {
    expect(textOf(body)).toContain('além de acentuação e um parágrafo longo o bastante')
    expect(find(paragraph(body, 'Relatório de Vendas'), 'pStyle')?.attrs.val).toBeTruthy()
    const run = (text: string) => all(body, 'r').find((item) => textOf(item).startsWith(text))!
    expect(find(run('negrito'), 'b')).toBeDefined()
    expect(find(run('itálico'), 'i')).toBeDefined()
    expect(find(run('sublinhado'), 'u')?.attrs.val).toBe('single')
    expect(find(run('Texto vermelho'), 'color')?.attrs.val?.toUpperCase()).toBe('FF0000')
  })

  it('alinhamento, listas e quebra de página', () => {
    expect(find(paragraph(body, 'Texto centralizado'), 'jc')?.attrs.val).toBe('center')
    expect(find(paragraph(body, 'Texto vermelho à direita'), 'jc')?.attrs.val).toBe('right')
    const list = (text: string) => find(paragraph(body, text), 'numId')?.attrs.val
    expect(list('Primeiro item')).toBe(list('Terceiro item'))
    expect(list('Passo um')).not.toBe(list('Primeiro item'))
    const formats = all(read(parts, 'word/numbering.xml'), 'numFmt').map((item) => item.attrs.val)
    expect(formats).toEqual(expect.arrayContaining(['bullet', 'decimal']))
  })

  it('tabela com as células no lugar', () => {
    const table = child(body, 'tbl')!
    expect(childrenOf(table, 'tr').map((row) => childrenOf(row, 'tc').map(textOf))).toEqual([
      ['Produto', 'Quantidade', 'Valor'],
      ['Caderno', '12', 'R$ 1.234,56'],
      ['Caneta', '150', 'R$ 89,90'],
      ['Total', '162', 'R$ 1.324,46'],
    ])
  })

  it('figura, cabeçalho e número de página', () => {
    expect(parts['word/media/image1.jpg']?.slice(0, 3)).toEqual(new Uint8Array([0xff, 0xd8, 0xff]))
    const extras = Object.keys(parts).filter((path) => /word\/(header|footer)\d+\.xml$/.test(path)).map((path) => strFromU8(parts[path]!))
    expect(extras.join('')).toContain('Empresa Exemplo')
    expect(extras.join('')).toMatch(/PAGE/)
  })

  it('notas de rodapé, células mescladas, tabela dentro de tabela e formas', () => {
    const more = convert(fixture('notas-e-formas.doc'))
    const document = child(read(more, 'word/document.xml'), 'body')!
    expect(textOf(read(more, 'word/footnotes.xml'))).toContain('Nota do parágrafo 6')
    expect(all(document, 'footnoteReference')).toHaveLength(3)
    expect(all(document, 'vMerge').length + all(document, 'gridSpan').length).toBeGreaterThan(0)
    expect(all(document, 'tbl').some((table) => all(table, 'tbl').some((inner) => textOf(inner).includes('Dentro C')))).toBe(true)
    expect(find(document, 'srcRect')).toBeDefined()
  })
})

describe('XLS', () => {
  const parts = convert(fixture('vendas.xls'))

  it('planilhas pelo nome, textos, números com o formato e colunas', () => {
    const names = all(read(parts, 'xl/workbook.xml'), 'sheet').map((item) => item.attrs.name)
    expect(names).toHaveLength(2)
    const strings = all(read(parts, 'xl/sharedStrings.xml'), 'si').map(textOf)
    expect(strings).toEqual(expect.arrayContaining(['Vendas por região']))
    const sheet = read(parts, 'xl/worksheets/sheet1.xml')
    const values = all(sheet, 'c').filter((item) => item.attrs.t !== 's').map((item) => Number(child(item, 'v')?.text))
    expect(values).toContain(98765.43)
    const formats = all(read(parts, 'xl/styles.xml'), 'numFmt').map((item) => item.attrs.formatCode)
    expect(formats.join(' ')).toContain('R$')
    expect(all(sheet, 'col').length).toBeGreaterThan(0)
  })

  it('gráficos viram os do formato atual, com as séries, as categorias e as cores', () => {
    const more = convert(fixture('graficos.xls'))
    const chart = read(more, 'xl/charts/chart1-1.xml')
    const plot = find(chart, 'barChart')!
    expect(find(plot, 'barDir')?.attrs.val).toBe('col')
    const series = childrenOf(plot, 'ser')
    expect(series.map((item) => all(child(item, 'tx')!, 'v')[0]?.text)).toEqual(['Norte', 'Sul', 'Meta'])
    expect(all(child(series[0]!, 'cat')!, 'v').map((item) => item.text)).toEqual(['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun'])
    expect(all(child(series[0]!, 'val')!, 'v').map((item) => Number(item.text))).toEqual([120, 150, 90, 210, 180, 240])
    expect(textOf(find(chart, 'title')!)).toBe('Colunas')
    const kinds = ['lineChart', 'pieChart', 'barChart', 'areaChart', 'doughnutChart', 'lineChart', 'barChart']
    expect(kinds.map((kind, index) => find(read(more, `xl/charts/chart1-${index + 2}.xml`), kind)?.name)).toEqual(kinds)
    expect(find(read(more, 'xl/charts/chart2-9.xml'), 'scatterChart')).toBeDefined()
    // As figuras da planilha saem como estavam no arquivo.
    expect(more['xl/media/image1.png']?.slice(1, 4)).toEqual(new Uint8Array([0x50, 0x4e, 0x47]))
  })
})

describe('PPT', () => {
  const parts = convert(fixture('slides.ppt'))

  it('um slide para cada, com títulos, tópicos, forma e tabela', () => {
    expect(Object.keys(parts).filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))).toHaveLength(3)
    expect(textOf(read(parts, 'ppt/slides/slide1.xml'))).toContain('Apresentação de teste')
    const second = read(parts, 'ppt/slides/slide2.xml')
    expect(textOf(second)).toContain('Primeiro tópico')
    expect(find(paragraph(second, 'Primeiro tópico'), 'buChar')).toBeDefined()
    expect(textOf(second)).toContain('Forma com texto')
    expect(textOf(read(parts, 'ppt/slides/slide3.xml'))).toMatch(/NomeValorAlfa10Beta20/)
  })

  it('lista numerada, slide oculto, texto girado e o número do slide', () => {
    const more = convert(fixture('listas-e-formas.ppt'))
    const first = read(more, 'ppt/slides/slide1.xml')
    expect(find(paragraph(first, 'Primeiro passo'), 'buAutoNum')?.attrs.type).toBeTruthy()
    expect(textOf(first)).toContain('Rodapé da empresa')
    const second = read(more, 'ppt/slides/slide2.xml')
    const turned = all(second, 'sp').find((item) => textOf(item).includes('Texto girado 20 graus'))!
    expect(Number(find(turned, 'xfrm')?.attrs.rot)).toBe(20 * 60_000)
    expect(read(more, 'ppt/slides/slide3.xml').attrs.show).toBe('0')
  })
})

describe('arquivos que não abrem', () => {
  it('com senha: diz que é a senha', () => {
    expect(() => convert(fixture('com-senha.xls'))).toThrow('protegido por senha')
  })

  // Cada leitor passa por setores, correntes e registros trocados por lixo: precisa responder logo, com partes ou com um
  // erro, nunca com uma volta sem fim nem com uma reserva de memória do tamanho que o arquivo inventar.
  it.each(['relatorio.doc', 'notas-e-formas.doc', 'vendas.xls', 'graficos.xls', 'slides.ppt', 'listas-e-formas.ppt'])('%s estragado de várias formas: nunca trava', (name) => {
    const whole = fixture(name)
    const started = performance.now()
    let seed = 7
    const random = () => (seed = (seed * 48_271) % 2_147_483_647)
    let [opened, refused] = [0, 0]
    for (let round = 0; round < 40; round += 1) {
      const bytes = whole.slice(0, round % 4 === 0 ? Math.floor((whole.length * (round + 4)) / 48) : whole.length)
      for (let change = 0; change < 5 * (round + 1); change += 1) bytes[512 + (random() % (bytes.length - 512))] = random() & 255
      try {
        convert(bytes)
        opened += 1
      } catch (error) {
        expect(error).toBeInstanceOf(Error)
        refused += 1
      }
    }
    expect(opened + refused).toBe(40)
    expect(performance.now() - started).toBeLessThan(20_000)
  })
})
