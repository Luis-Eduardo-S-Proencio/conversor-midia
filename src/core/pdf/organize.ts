/**
 * Organizar páginas: as páginas de um ou mais PDFs num quadro só (ordem, giro, cópias, marcadas) e, conforme o modo,
 * os PDFs que saem dele. Reúne Juntar, Dividir, Organizar, Extrair, Excluir e Girar páginas.
 */
import type { PageRef } from './edit'
import { parseRanges } from './page-ranges'

export type OrganizeMode = 'organizar' | 'unir' | 'dividir' | 'extrair' | 'excluir' | 'girar'

export const ORGANIZE_MODES: readonly OrganizeMode[] = ['organizar', 'unir', 'dividir', 'extrair', 'excluir', 'girar']

/** O modo pedido no endereço ("?modo=unir", de Juntar PDF); sem ele, organizar. */
export const parseOrganizeMode = (value: string | null): OrganizeMode => ORGANIZE_MODES.find((mode) => mode === value) ?? 'organizar'

export interface BoardItem {
  id: string
  /** O arquivo de onde vem; vazio na página em branco. */
  fileId: string
  /** Página no arquivo, a partir de 0; -1 é em branco. */
  page: number
  /** Giro a mais, em graus, no sentido horário. */
  rotation: number
  selected: boolean
}

export interface Board {
  items: BoardItem[]
  /** Os arquivos que já entraram no quadro, na ordem em que estavam. */
  seen: string[]
}

export interface BoardFile {
  id: string
  pages: number
}

export const EMPTY_BOARD: Board = { items: [], seen: [] }

let lastId = 0
const nextId = () => `copia-${++lastId}`

/** As páginas de um arquivo, como chegam. O identificador vem do arquivo: o quadro pode ser refeito a cada vez. */
const pagesOf = ({ id, pages }: BoardFile): BoardItem[] => Array.from({ length: pages }, (_, page) => ({ id: `${id}:${page}`, fileId: id, page, rotation: 0, selected: false }))

/**
 * O quadro com os arquivos de agora: saem as páginas dos que foram tirados, as dos que chegaram entram no fim e,
 * se a pessoa mudou a ordem dos arquivos na lista, as páginas de cada um mudam juntas (cada arquivo, um bloco).
 */
export function syncBoard({ items, seen }: Board, files: readonly BoardFile[]): Board {
  const present = files.map((file) => file.id)
  const kept = items.filter((item) => item.page < 0 || present.includes(item.fileId))
  const before = seen.filter((id) => present.includes(id))
  const order = present.filter((id) => before.includes(id))
  const moved = order.some((id, index) => id !== before[index])
  // Página em branco acompanha a página que vem antes dela.
  const owner = (index: number) => {
    for (let at = index; at >= 0; at -= 1) if ((kept[at]?.page ?? -1) >= 0) return kept[at]?.fileId ?? ''
    return ''
  }
  const arranged = moved ? kept.map((item, index) => ({ item, rank: order.indexOf(owner(index)), index })).toSorted((a, b) => a.rank - b.rank || a.index - b.index).map(({ item }) => item) : kept
  const added = files.filter((file) => !seen.includes(file.id)).flatMap(pagesOf)
  return { items: [...arranged, ...added], seen: present }
}

/* Mudanças nas páginas */

export function moveItem(items: readonly BoardItem[], id: string, to: number): BoardItem[] {
  const from = items.findIndex((item) => item.id === id)
  const item = items[from]
  if (!item || to < 0 || to >= items.length || to === from) return [...items]
  return items.toSpliced(from, 1).toSpliced(to, 0, item)
}

/** Várias páginas de uma vez, na ordem em que estão, para o lugar da página `over`: depois dela indo para a frente, antes indo para trás. */
export function moveItems(items: readonly BoardItem[], ids: ReadonlySet<string>, over: string): BoardItem[] {
  if (ids.has(over)) return [...items]
  const target = items.findIndex((item) => item.id === over)
  const from = items.findIndex((item) => ids.has(item.id))
  if (target < 0 || from < 0) return [...items]
  const rest = items.filter((item) => !ids.has(item.id))
  const at = rest.findIndex((item) => item.id === over)
  return rest.toSpliced(from < target ? at + 1 : at, 0, ...items.filter((item) => ids.has(item.id)))
}

/** As páginas para o começo ou para o fim. */
export function sendItems(items: readonly BoardItem[], ids: ReadonlySet<string>, to: 'start' | 'end'): BoardItem[] {
  const moving = items.filter((item) => ids.has(item.id))
  const rest = items.filter((item) => !ids.has(item.id))
  return to === 'start' ? [...moving, ...rest] : [...rest, ...moving]
}

export const removeItems = (items: readonly BoardItem[], ids: ReadonlySet<string>): BoardItem[] => items.filter((item) => !ids.has(item.id))

export const rotateItems = (items: readonly BoardItem[], ids: ReadonlySet<string>, degrees: number): BoardItem[] =>
  items.map((item) => (ids.has(item.id) ? { ...item, rotation: (((item.rotation + degrees) % 360) + 360) % 360 } : item))

/** Uma cópia de cada página, logo depois dela. */
export const duplicateItems = (items: readonly BoardItem[], ids: ReadonlySet<string>): BoardItem[] => items.flatMap((item) => (ids.has(item.id) ? [item, { ...item, id: nextId(), selected: false }] : [item]))

/** Página em branco no fim. */
export const appendBlank = (items: readonly BoardItem[]): BoardItem[] => [...items, { id: nextId(), fileId: '', page: -1, rotation: 0, selected: false }]

/** Marca as páginas nestas posições do quadro (a partir de 1). */
export const selectPositions = (items: readonly BoardItem[], positions: ReadonlySet<number>): BoardItem[] => items.map((item, index) => ({ ...item, selected: positions.has(index + 1) }))

/** Posições das marcadas (a partir de 1). */
export const selectedPositions = (items: readonly BoardItem[]): number[] => items.flatMap((item, index) => (item.selected ? [index + 1] : []))

/* O que sai */

export interface SplitChoice {
  split: 'each' | 'every' | 'ranges' | 'half'
  every: number
  ranges: string
}

/** Grupos de posições (a partir de 1) de cada PDF que sai ao dividir. */
export function splitGroups(choice: SplitChoice, total: number): number[][] | { problem: string } {
  if (choice.split === 'ranges') {
    const result = parseRanges(choice.ranges, total)
    return result.ok ? result.ranges : { problem: result.message }
  }
  const step = choice.split === 'half' ? Math.ceil(total / 2) : choice.split === 'each' ? 1 : Math.max(1, choice.every)
  const all = Array.from({ length: total }, (_, index) => index + 1)
  return Array.from({ length: Math.ceil(total / step) }, (_, index) => all.slice(index * step, (index + 1) * step))
}

export interface SplitSection {
  /** Posições (a partir de 1) deste arquivo; as que não vão para nenhum, sem `file`. */
  positions: number[]
  file?: number
}

/** A divisão como vai ficar: cada arquivo com as páginas dele e, no fim, as que não entram em nenhum. */
export function splitSections(choice: SplitChoice, total: number): SplitSection[] | { problem: string } {
  const groups = splitGroups(choice, total)
  if ('problem' in groups) return groups
  const used = new Set(groups.flat())
  const left = Array.from({ length: total }, (_, index) => index + 1).filter((position) => !used.has(position))
  return [...groups.map((positions, index) => ({ positions, file: index + 1 })), ...(left.length > 0 ? [{ positions: left }] : [])]
}

/** O que falta para começar, em cada modo; `null` quando está tudo certo. */
export function boardProblem(mode: OrganizeMode, items: readonly BoardItem[], files: number, split: SplitChoice): string | null {
  const marked = items.filter((item) => item.selected).length
  switch (mode) {
    case 'unir':
      return files < 2 ? 'Escolha pelo menos 2 PDFs.' : null
    case 'girar':
      return items.some((item) => item.rotation !== 0) ? null : 'Gire pelo menos uma página.'
    case 'extrair':
      return marked === 0 ? 'Marque pelo menos uma página.' : null
    case 'excluir':
      if (marked === 0) return 'Marque pelo menos uma página.'
      return marked === items.length ? 'Pelo menos uma página precisa ser mantida.' : null
    case 'dividir': {
      if (items.length < 2) return 'Este PDF tem apenas 1 página.'
      if (split.split === 'every') return split.every >= items.length ? 'Com esse número de páginas por arquivo, o PDF não é dividido.' : null
      const groups = splitGroups(split, items.length)
      return 'problem' in groups ? groups.problem : null
    }
    default:
      return items.length === 0 ? 'Não há nenhuma página para salvar.' : null
  }
}

/** A página do quadro para o Worker: `file` é a posição do arquivo na lista. */
export const toRef = (item: BoardItem, files: readonly string[]): PageRef => ({ file: Math.max(0, files.indexOf(item.fileId)), page: item.page, ...(item.rotation !== 0 && { rotation: item.rotation }) })
