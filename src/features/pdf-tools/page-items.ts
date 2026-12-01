/** Páginas em edição: a ordem, o giro a mais e a marca de cada uma. */

export interface PageItem {
  id: string
  /** Página na origem, a partir de 0; -1 é em branco. */
  page: number
  rotation: number
  selected: boolean
}

let lastId = 0
const nextId = () => `pagina-${++lastId}`

export const initialItems = (count: number): PageItem[] => Array.from({ length: count }, (_, page) => ({ id: nextId(), page, rotation: 0, selected: false }))

export function moveItem(items: readonly PageItem[], id: string, to: number): PageItem[] {
  const from = items.findIndex((item) => item.id === id)
  const item = items[from]
  if (!item || to < 0 || to >= items.length || to === from) return [...items]
  return items.toSpliced(from, 1).toSpliced(to, 0, item)
}

export const rotateItems = (items: readonly PageItem[], ids: ReadonlySet<string>, degrees: number): PageItem[] =>
  items.map((item) => (ids.has(item.id) ? { ...item, rotation: (((item.rotation + degrees) % 360) + 360) % 360 } : item))

export const duplicateItem = (items: readonly PageItem[], id: string): PageItem[] => items.flatMap((item) => (item.id === id ? [item, { ...item, id: nextId(), selected: false }] : [item]))

export function insertBlank(items: readonly PageItem[], after: string | null): PageItem[] {
  const blank: PageItem = { id: nextId(), page: -1, rotation: 0, selected: false }
  const at = after === null ? items.length - 1 : items.findIndex((item) => item.id === after)
  return items.toSpliced(at + 1, 0, blank)
}

export const selectPages = (items: readonly PageItem[], pages: ReadonlySet<number>): PageItem[] => items.map((item) => ({ ...item, selected: pages.has(item.page + 1) }))

export const selectedPages = (items: readonly PageItem[]): number[] => items.filter((item) => item.selected).map((item) => item.page + 1)

export const toRefs = (items: readonly PageItem[]) => items.map((item) => ({ file: 0, page: item.page, rotation: item.rotation }))
