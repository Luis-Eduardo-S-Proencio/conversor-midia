import { describe, expect, it } from 'vitest'
import { columnKey, joinOptions, planMerge, type PlanSource } from './merge-plan'

const source = (label: string, names: string[], header = 1, rows = 2): PlanSource => ({
  label,
  region: { header, first: header + 1, last: header + rows, columns: names.map((name, index) => ({ column: index + 1, name })), above: 0, outside: 0, totals: false },
})
const table = (plan: ReturnType<typeof planMerge>) => plan.columns.map(({ name, sources }) => [name, ...sources])

describe('nome de coluna', () => {
  it('é o mesmo com outra escrita', () => {
    expect(columnKey(' E-mail ')).toBe(columnKey('email'))
    expect(columnKey('Preço')).toBe(columnKey('PRECO'))
    expect(columnKey('Data_Nasc.')).toBe(columnKey('data nasc'))
  })

  it('continua diferente quando o sinal muda o sentido', () => {
    expect(columnKey('Valor %')).not.toBe(columnKey('Valor'))
    expect(columnKey('Valor (US$)')).not.toBe(columnKey('Valor (R$)'))
    expect(columnKey('Meta+')).not.toBe(columnKey('Meta-'))
  })
})

describe('colunas da planilha unida', () => {
  it('junta pelo nome, em qualquer ordem, e deixa separadas as que só um arquivo tem', () => {
    expect(table(planMerge([source('a', ['Nome', 'Valor']), source('b', ['valor', 'Cidade', 'NOME'])]))).toEqual([
      ['Nome', 1, 3],
      ['Valor', 2, 1],
      ['Cidade', null, 2],
    ])
  })

  it('duas colunas com o mesmo nome no mesmo arquivo não se misturam', () => {
    expect(table(planMerge([source('a', ['Valor', 'Valor']), source('b', ['Valor'])]))).toEqual([
      ['Valor', 1, 1],
      ['Valor (2ª)', 2, null],
    ])
  })

  it('sem cabeçalho em nenhum, vale a posição', () => {
    const plan = planMerge([source('a', ['', ''], 0), source('b', ['', '', ''], 0)])
    expect(plan.header).toBe(false)
    expect(table(plan)).toEqual([['Coluna A', 1, 1], ['Coluna B', 2, 2], ['Coluna C', null, 3]])
  })

  it('uma coluna sem nome só se junta com a de um arquivo de cabeçalho igual', () => {
    expect(planMerge([source('a', ['Nome', '']), source('b', ['Nome', ''])]).columns).toHaveLength(2)
    expect(planMerge([source('a', ['Nome', '']), source('b', ['Cliente', ''])]).columns).toHaveLength(4)
  })

  it('a pessoa junta colunas de nomes diferentes, e nunca duas do mesmo arquivo', () => {
    const sources = [source('a', ['Nome', 'Fone']), source('b', ['Cliente', 'Telefone', 'Celular'])]
    const joined = planMerge(sources, { [columnKey('Cliente')]: columnKey('Nome'), [columnKey('Telefone')]: columnKey('Fone') })
    expect(table(joined)).toEqual([['Nome', 1, 1], ['Fone', 2, 2], ['Celular', null, 3]])
    expect(joined.columns[0]?.joined).toEqual([{ key: 'cliente', name: 'Cliente' }])
    // Telefone e Celular são do mesmo arquivo: uma apagaria a outra.
    expect(planMerge(sources, { telefone: 'fone', celular: 'fone' }).columns).toHaveLength(5)
  })

  it('oferece só as colunas que podem se juntar', () => {
    const plan = planMerge([source('a', ['Nome', 'Fone']), source('b', ['Nome', 'Telefone'])])
    const phone = plan.columns.find(({ name }) => name === 'Fone')
    if (!phone) throw new Error('sem Fone')
    expect(joinOptions(plan, phone).map(({ name }) => name)).toEqual(['Telefone'])
  })
})
