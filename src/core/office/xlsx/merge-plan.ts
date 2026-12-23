/** Qual coluna de cada arquivo vai para qual coluna da planilha unida. Nomes iguais se juntam; na dúvida, ficam separadas. */
import { columnLetters } from './refs'
import type { Region } from './region'

export interface PlanSource {
  /** Nome curto do arquivo e da aba, para dizer de onde a coluna veio. */
  label: string
  region: Region
}

export interface MergedColumn {
  /** Identifica a coluna nas escolhas da pessoa. */
  key: string
  /** Como aparece na tela. */
  name: string
  /** Vai no cabeçalho com um nome criado aqui, porque a coluna não tinha. */
  unnamed: boolean
  /** A coluna de cada fonte, ou `null` onde ela não existe. */
  sources: Array<number | null>
  /** As colunas que a pessoa mandou para esta, com o nome delas. */
  joined: Array<{ key: string; name: string }>
}

export interface MergePlan {
  columns: MergedColumn[]
  /** A planilha unida tem cabeçalho. */
  header: boolean
  /** Linhas de dados, somadas. */
  rows: number
}

/**
 * "E-mail " e "email", "Preço" e "PRECO" são o mesmo nome. Os sinais que mudam o sentido ("Valor %", "Valor (US$)")
 * continuam contando: colunas diferentes não se misturam.
 */
export const columnKey = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/(?<=\p{L})-(?=\p{L})/gu, '')
    .replace(/[\s_.:]+/g, '')

export const rowsOf = ({ first, last }: Region): number => Math.max(0, last - first + 1)

/** Cada coluna de uma fonte, com a chave dela. */
function keysOf(source: PlanSource, index: number, allBare: boolean, signature: string): Array<{ column: number; key: string; name: string; unnamed: boolean }> {
  const times = new Map<string, number>()
  return source.region.columns.map(({ column, name }) => {
    const letters = columnLetters(column)
    if (allBare) return { column, key: `#${column}`, name: `Coluna ${letters}`, unnamed: true }
    const base = columnKey(name)
    // Sem nome, só o cabeçalho inteiro igual garante que é a mesma coluna.
    if (base === '') return { column, key: `?${column}@${source.region.header === 0 ? `fonte ${index}` : signature}`, name: `Coluna ${letters} (sem nome)`, unnamed: true }
    const time = (times.get(base) ?? 0) + 1
    times.set(base, time)
    // Duas colunas com o mesmo nome no mesmo arquivo: a primeira se junta com a primeira, a segunda com a segunda.
    return { column, key: time === 1 ? base : `${base}#${time}`, name: time === 1 ? name : `${name} (${time}ª)`, unnamed: false }
  })
}

/** `joins`: a chave de uma coluna e a da coluna em que ela deve entrar. */
export function planMerge(sources: readonly PlanSource[], joins: Readonly<Record<string, string>> = {}): MergePlan {
  const allBare = sources.every(({ region }) => region.header === 0)
  const lists = sources.map((source, index) => keysOf(source, index, allBare, JSON.stringify(source.region.columns.map(({ column, name }) => [column, columnKey(name)]))))
  const known = new Set(lists.flatMap((list) => list.map(({ key }) => key)))
  const columns = new Map<string, MergedColumn>()
  const names = new Map<string, string>()
  /** Só junta quando nenhuma fonte tem mais de uma delas: senão, uma apagaria a outra. */
  const clash = (to: string) => lists.some((list) => list.filter(({ key }) => key === to || joins[key] === to).length > 1)
  const destination = (key: string) => {
    const to = joins[key]
    return to !== undefined && to !== key && known.has(to) && joins[to] === undefined && !clash(to) ? to : key
  }
  for (const list of lists) for (const { key, name, unnamed } of list) {
    names.set(key, names.get(key) ?? name)
    if (destination(key) === key && !columns.has(key)) columns.set(key, { key, name, unnamed, sources: sources.map(() => null), joined: [] })
  }
  lists.forEach((list, index) => {
    for (const { key, column } of list) {
      const to = columns.get(destination(key))
      if (!to) continue
      to.sources[index] = column
      if (to.key !== key && !to.joined.some((item) => item.key === key)) to.joined.push({ key, name: names.get(key) ?? key })
    }
  })
  return { columns: [...columns.values()], header: !allBare, rows: sources.reduce((sum, { region }) => sum + rowsOf(region), 0) }
}

/** As colunas em que esta pode entrar: as que nenhuma fonte tem junto com ela. */
export function joinOptions(plan: MergePlan, column: MergedColumn): MergedColumn[] {
  return plan.columns.filter((other) => other !== column && other.sources.every((own, index) => own === null || column.sources[index] === null))
}
