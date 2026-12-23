import { describe, expect, it } from 'vitest'
import { NO_STAMPS, markCorner, markPlaces, numberedPages, numbersHint, resolveStamps, stampPages, stampsProblem, textMarkSize, textRuns, type StampChoices, type TextStamp } from './stamps'

const page = { width: 600, height: 800 }
/** Cada letra mede metade do tamanho: as contas ficam fáceis de conferir. */
const measure = (text: string, size: number) => text.length * size * 0.5

const withStamps = (changes: { [K in keyof StampChoices]?: Partial<StampChoices[K]> }): StampChoices => ({
  numbers: { ...NO_STAMPS.numbers, ...changes.numbers },
  header: { ...NO_STAMPS.header, ...changes.header },
  watermark: { ...NO_STAMPS.watermark, ...changes.watermark },
})

const textStamp = (changes: Partial<TextStamp> = {}): TextStamp => ({
  pages: [1, 2, 3],
  items: [{ text: '{pagina}', horizontal: 'center', vertical: 'bottom' }],
  size: 10,
  color: '#000000',
  family: 'sans',
  bold: false,
  margin: 20,
  start: 1,
  fileName: 'contrato',
  date: '02/12/2026',
  ...changes,
})

describe('marcas repetidas nas páginas', () => {
  it('páginas: vazio vale todas, em ordem; escrito errado diz o que houve', () => {
    expect(stampPages('', 4)).toEqual([1, 2, 3, 4])
    expect(stampPages('3, 1-2', 4)).toEqual([1, 2, 3])
    expect(stampPages('2-', 4)).toEqual([2, 3, 4])
    expect(stampPages('9', 4)).toEqual({ problem: expect.stringContaining('páginas de 1 a 4') })
  })

  it('o que falta, com o nome de cada marca; desligadas, nada falta', () => {
    expect(stampsProblem(NO_STAMPS, 3)).toBeNull()
    expect(stampsProblem(withStamps({ numbers: { on: true, pages: '7' } }), 3)).toMatch(/^Números nas páginas: Este PDF tem páginas de 1 a 3/)
    expect(stampsProblem(withStamps({ header: { on: true } }), 3)).toBe('Cabeçalho e rodapé: digite pelo menos um texto.')
    expect(stampsProblem(withStamps({ header: { on: true, topLeft: 'Oi', pages: 'x' } }), 3)).toMatch(/^Cabeçalho e rodapé: "x"/)
    expect(stampsProblem(withStamps({ watermark: { on: true, text: '  ' } }), 3)).toBe('Marca-d’água: digite o texto da marca.')
    expect(stampsProblem(withStamps({ watermark: { on: true, kind: 'image' } }), 3)).toBe('Marca-d’água: escolha a imagem da marca.')
    expect(stampsProblem(withStamps({ watermark: { on: true } }), 3)).toBeNull()
  })

  it('numeração: a capa fica de fora, começa na página pedida e com o número pedido', () => {
    const { numbers } = withStamps({ numbers: { on: true, skipFirst: true, start: 5 } })
    expect(numberedPages(numbers, 4)).toEqual([2, 3, 4])
    expect(numbersHint(numbers, 4)).toBe('A página 2 recebe o número 5.')
    expect(numberedPages({ ...numbers, skipFirst: false, from: 3 }, 4)).toEqual([3, 4])
    expect(numbersHint({ ...numbers, from: 9 }, 4)).toBe('Nenhuma página recebe número com essas opções.')
    expect(stampsProblem(withStamps({ numbers: { on: true, from: 9 } }), 4)).toMatch(/nenhuma página recebe número/)
  })

  it('formato escrito pela pessoa: precisa ter o número', () => {
    const custom = withStamps({ numbers: { on: true, style: 'custom', format: 'Folha {pagina} de {total}', start: 3 } })
    expect(stampsProblem(custom, 2)).toBeNull()
    const { numbers } = resolveStamps(custom, 2, { fileName: '', date: '' })
    expect(numbers && textRuns(numbers, 1, page, measure).map(({ text }) => text)).toEqual(['Folha 4 de 4'])
    expect(stampsProblem(withStamps({ numbers: { on: true, style: 'custom', format: 'Folha' } }), 2)).toMatch(/inclua \{pagina\}/)
  })

  it('a distância da borda que muda para não cobrir o conteúdo vale só naquela página', () => {
    const choices = withStamps({ numbers: { on: true } })
    const { numbers } = resolveStamps(choices, 2, { fileName: '', date: '', margins: { 2: 12 } })
    if (!numbers) throw new Error('sem numeração')
    const [first] = textRuns(numbers, 0, page, measure)
    const [second] = textRuns(numbers, 1, page, measure)
    expect((first?.y ?? 0) - (second?.y ?? 0)).toBe(16)
    expect(resolveStamps(withStamps({ numbers: { on: true, avoid: false } }), 2, { fileName: '', date: '', margins: { 2: 12 } }).numbers).not.toHaveProperty('margins')
  })

  it('para o Worker: só as ligadas, com as páginas do resultado', () => {
    expect(resolveStamps(NO_STAMPS, 3, { fileName: 'a', date: 'b' })).toEqual({ numbers: null, header: null, watermark: null })
    const stamps = resolveStamps(withStamps({ numbers: { on: true, style: 'page-n-total', pages: '2-' }, header: { on: true, topCenter: 'Relatório {arquivo}', bottomRight: '{data}', bold: true }, watermark: { on: true, place: 'top-right', opacity: 40, scale: 50 } }), 3, { fileName: 'contrato', date: '02/12/2026' })
    expect(stamps.numbers).toMatchObject({ pages: [2, 3], items: [{ text: 'Página {pagina} de {total}', horizontal: 'center', vertical: 'bottom' }], start: 1, bold: false })
    expect(stamps.header).toMatchObject({ pages: [1, 2, 3], bold: true, fileName: 'contrato', date: '02/12/2026' })
    expect(stamps.header?.items).toEqual([
      { text: 'Relatório {arquivo}', horizontal: 'center', vertical: 'top' },
      { text: '{data}', horizontal: 'right', vertical: 'bottom' },
    ])
    expect(stamps.watermark).toMatchObject({ mark: { kind: 'text', text: 'CONFIDENCIAL' }, horizontal: 'right', vertical: 'top', opacity: 0.4, scale: 0.5 })
  })

  it('a marca de imagem vai com a imagem escolhida', () => {
    const image = new Blob(['x'], { type: 'image/png' })
    const stamps = resolveStamps(withStamps({ watermark: { on: true, kind: 'image', image } }), 1, { fileName: '', date: '' })
    expect(stamps.watermark?.mark).toEqual({ kind: 'image', blob: image })
  })
})

describe('onde cada texto cai', () => {
  it('troca as marcas: número da página entre as marcadas, total, data e arquivo', () => {
    const stamp = textStamp({ items: [{ text: '{pagina}/{total} {arquivo} {data}', horizontal: 'left', vertical: 'top' }], start: 5 })
    expect(textRuns(stamp, 1, page, measure)[0]?.text).toBe('6/7 contrato 02/12/2026')
  })

  it('no pé, a linha de base sobe com a margem; no alto, desce', () => {
    const [bottom] = textRuns(textStamp(), 0, page, measure)
    expect(bottom?.y).toBeCloseTo(20 + 10 * 0.2)
    const [top] = textRuns(textStamp({ items: [{ text: 'x', horizontal: 'center', vertical: 'top' }] }), 0, page, measure)
    expect(top?.y).toBeCloseTo(800 - 20 - 10 * 0.75)
  })

  it('esquerda, centro e direita pela largura do texto', () => {
    const runs = (horizontal: 'left' | 'center' | 'right') => textRuns(textStamp({ items: [{ text: 'abcd', horizontal, vertical: 'bottom' }] }), 0, page, measure)[0]?.x
    expect(runs('left')).toBe(20)
    expect(runs('center')).toBe((600 - 20) / 2)
    expect(runs('right')).toBe(600 - 20 - 20)
  })

  it('várias linhas: a última fica no pé, as outras acima', () => {
    const runs = textRuns(textStamp({ items: [{ text: 'um\ndois', horizontal: 'left', vertical: 'bottom' }] }), 0, page, measure)
    expect(runs.map((run) => run.text)).toEqual(['um', 'dois'])
    expect((runs[0]?.y ?? 0) - (runs[1]?.y ?? 0)).toBeCloseTo(12.5)
  })

  it('letras fora das fontes do PDF viram "?" e são contadas', () => {
    const [run] = textRuns(textStamp({ items: [{ text: 'ok ✓', horizontal: 'left', vertical: 'bottom' }] }), 0, page, measure)
    expect(run).toMatchObject({ text: 'ok ?', replaced: 1 })
  })
})

describe('onde a marca d’água cai', () => {
  const mark = textMarkSize(400)
  const single = { scale: 0.5, rotation: 0, layout: 'single' as const, horizontal: 'center' as const, vertical: 'middle' as const }

  it('uma vez, no centro, com a largura pedida e a proporção da marca', () => {
    const [place] = markPlaces(single, mark, page)
    expect(place).toMatchObject({ cx: 300, cy: 400, width: 300 })
    expect(place?.height).toBeCloseTo((300 / 400) * mark.height)
  })

  it('nos cantos, com margem', () => {
    const [place] = markPlaces({ ...single, horizontal: 'right', vertical: 'top' }, mark, page)
    expect((place?.cx ?? 0) + 150).toBeCloseTo(600 - 24)
    expect(place?.cy).toBeCloseTo(800 - 24 - (place?.height ?? 0) / 2)
  })

  it('na página toda, repetida até cobrir', () => {
    const places = markPlaces({ ...single, layout: 'tile', scale: 0.2 }, mark, page)
    expect(places.length).toBeGreaterThan(10)
    expect(Math.max(...places.map((place) => place.cy))).toBeGreaterThanOrEqual(800 - 60)
  })

  it('o canto de onde a marca gira põe o centro no lugar', () => {
    const place = { cx: 300, cy: 400, width: 200, height: 50 }
    expect(markCorner(place, 0)).toEqual({ x: 200, y: 375 })
    const turned = markCorner(place, 90)
    expect(turned.x).toBeCloseTo(325)
    expect(turned.y).toBeCloseTo(300)
  })
})
