import { describe, expect, it } from 'vitest'
import { gridRules, hRule, lines, LOREM, page, run, runCenter } from '../../test/page-builder'
import { isMathFont } from './fonts'
import { findFormulas } from './formulas'
import type { TextRun } from './page-content'

const math = (text: string, x: number, y: number, size = 10): TextRun => run(text, x, y, { size, italic: true }, { math: true })

describe('fontes de fórmulas', () => {
  it('as do LaTeX para matemática, a Cambria Math do Word e as OpenType de matemática; as de texto, não', () => {
    for (const name of ['CMMI10', 'ABCDEF+CMSY7', 'CMEX10', 'MSBM10', 'LMMathItalic10-Regular', 'CambriaMath', 'Cambria Math', 'STIXTwoMath-Regular', 'TeXGyreTermesMath-Regular', 'MT Extra']) expect(isMathFont(name), name).toBe(true)
    for (const name of ['CMR10', 'CMBX12', 'Cambria', 'TimesNewRomanPSMT', 'TeXGyreTermes-Regular', 'Symbol', 'Arial']) expect(isMathFont(name), name).toBe(false)
  })
})

describe('fórmulas em destaque', () => {
  it('fração numa linha só dela: numerador, traço e denominador viram uma área, com folga', () => {
    // x = (a + b) / 2c, centralizada, com o número da equação longe, à direita.
    const runs = [
      ...lines('Texto do artigo antes da equacao, com palavras comuns de uma frase inteira.', 72, 100, 90),
      math('x', 250, 140),
      run('=', 258, 140),
      math('a', 272, 133),
      run('+', 280, 133),
      math('b', 288, 133),
      run('2', 276, 150),
      math('c', 282, 150),
      run('(1)', 500, 140),
      ...lines('Texto do artigo depois da equacao, com palavras comuns de uma frase inteira.', 72, 175, 90),
    ]
    const areas = findFormulas(page({ runs, rules: [hRule(270, 296, 137)] }))
    expect(areas).toHaveLength(1)
    const [area] = areas
    if (!area) throw new Error('sem área')
    expect(area.x0).toBeLessThan(250)
    expect(area.x1).toBeGreaterThan(296)
    expect(area.x1).toBeLessThan(500)
    expect(area.y0).toBeLessThan(133 - 7)
    expect(area.y1).toBeGreaterThan(150)
    // Nem o texto de cima nem o de baixo.
    expect(area.y0).toBeGreaterThan(102)
    expect(area.y1).toBeLessThan(175 - 7)
  })

  it('fórmula no meio da frase continua texto', () => {
    const runs = [run('Para todo', 72, 100), math('x', 125, 100), run('maior que zero, vale a desigualdade', 133, 100), math('y', 320, 100), run('em seguida.', 328, 100)]
    expect(findFormulas(page({ runs }))).toEqual([])
  })

  it('equação do Word (tudo em Cambria Math) centralizada vira área; texto escrito em Cambria Math, não', () => {
    const equation = runCenter('y=ax+b', 297, 140, { font: 'Cambria Math' })
    expect(findFormulas(page({ runs: [{ ...equation, math: true }] }))).toHaveLength(1)
    const prose = run('Um texto inteiro escrito com a fonte de matematica', 72, 140, { font: 'Cambria Math' })
    expect(findFormulas(page({ runs: [{ ...prose, math: true }] }))).toEqual([])
  })

  it('nomes de função na fonte do texto (sen, cos, lim, como o LaTeX escreve) contam como parte da fórmula', () => {
    // sen x + cos x / lim, numa linha só dela entre dois parágrafos.
    const runs = [
      ...lines('Texto do artigo antes da equacao, com palavras comuns de uma frase inteira.', 72, 100, 90),
      run('sen', 240, 140),
      math('x', 258, 140),
      run('+', 266, 140),
      run('cos', 276, 140),
      math('x', 294, 140),
      run('lim', 310, 140),
      math('n', 312, 148, 7),
      ...lines('Texto do artigo depois da equacao, com palavras comuns de uma frase inteira.', 72, 175, 90),
    ]
    expect(findFormulas(page({ runs }))).toHaveLength(1)
  })

  it('fórmula numa célula de tabela com linhas continua texto: a tabela cuida dela', () => {
    const runs = [run('Velocidade', 80, 114), { ...runCenter('v=d/t', 300, 114, { font: 'Cambria Math' }), math: true as const }, run('Area', 80, 134), { ...runCenter('A=πr²', 300, 134, { font: 'Cambria Math' }), math: true as const }]
    expect(findFormulas(page({ runs, rules: gridRules([72, 200, 400], [100, 120, 140]) }))).toEqual([])
  })

  it('fórmula com outras células na mesma linha (tabela sem linhas) continua texto', () => {
    // Algoritmo | O(log n) | Rápido, em três linhas de tabela.
    const runs = [0, 1, 2].flatMap((row) => {
      const y = 120 + row * 16
      return [run('Busca binaria', 72, y), math('O', 250, y), run('(log', 256, y), math('n', 278, y), run(')', 284, y), run('Rapido', 400, y)]
    })
    expect(findFormulas(page({ runs }))).toEqual([])
  })

  it('duas colunas: a fração em destaque da coluna da esquerda vira área, com o texto da outra coluna na mesma altura', () => {
    const left = (y: number) => lines('Texto da coluna da esquerda com palavras comuns.', 72, y, 43)
    const runs = [
      ...left(100),
      math('x', 150, 140),
      run('=', 158, 140),
      math('a', 172, 133),
      run('+', 180, 133),
      math('b', 188, 133),
      run('2', 178, 150),
      math('c', 184, 150),
      ...left(175),
      // A coluna da direita, corrida, passa pela altura da fórmula.
      ...lines(`${LOREM} ${LOREM}`, 310, 100, 42),
    ]
    const areas = findFormulas(page({ runs, rules: [hRule(170, 196, 137)] }))
    expect(areas).toHaveLength(1)
    expect(areas[0]?.x1).toBeLessThan(300)
  })

  it('o número da equação na mesma linha não impede a área', () => {
    const runs = [
      ...lines('Texto do artigo antes da equacao, com palavras comuns de uma frase inteira.', 72, 100, 90),
      math('E', 270, 140),
      run('=', 278, 140),
      math('mc', 290, 140),
      run('(2.1)', 500, 140),
      ...lines('Texto do artigo depois da equacao, com palavras comuns de uma frase inteira.', 72, 175, 90),
    ]
    const areas = findFormulas(page({ runs }))
    expect(areas).toHaveLength(1)
    expect(areas[0]?.x1).toBeLessThan(500)
  })

  it('página sem fonte de fórmula: nada', () => {
    expect(findFormulas(page({ runs: lines('Texto comum de uma página qualquer, sem nenhuma fórmula escrita nela.', 72, 100, 60) }))).toEqual([])
  })
})
