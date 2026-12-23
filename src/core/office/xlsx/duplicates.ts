/** Quais linhas de uma aba se repetem. A comparação é pelo valor da célula e pelo tipo dele, nunca só pela aparência. */
import { attribute, element, elements } from './markup'
import { cellAddress, parseArea } from './refs'
import type { Region } from './region'
import type { CellContent, SheetRef, Workbook } from './workbook'

export interface DuplicateChoice {
  /** Colunas comparadas; `null` compara todas. */
  columns: readonly number[] | null
  /** Trata "Ana " e "ANA" como iguais. */
  loose: boolean
  keep: 'first' | 'last'
  /** A linha escolhida para ficar em um grupo, pela primeira linha dele. */
  picks?: Readonly<Record<number, number>>
}

export interface DuplicateGroup {
  rows: number[]
  keep: number
}

export interface Duplicates {
  groups: DuplicateGroup[]
  /** Linhas comparadas. */
  compared: number
  /** Linhas sem nada nas colunas comparadas: não dá para dizer que se repetem, e ficam. */
  blank: number
  /** Fórmulas sem resultado gravado nas colunas comparadas: sem ele, não dá para comparar. */
  pending: string[]
}

/** O que identifica um valor: o tipo e ele mesmo. O número tem as 15 casas que o Excel garante. */
export function valueKey(content: CellContent, loose = false): string {
  switch (content.kind) {
    case 'number':
      return `n${Number(content.number.toPrecision(15))}`
    case 'text':
      return `t${loose ? content.text.replace(/\s+/g, ' ').trim().toLowerCase() : content.text}`
    case 'boolean':
      return `b${content.value}`
    case 'error':
      return `e${content.text}`
    default:
      return ''
  }
}

/** Numa célula mesclada em várias linhas, o valor está só na primeira: as outras valem o mesmo. */
export function mergedDown(sheet: ReturnType<Workbook['sheet']>): Map<string, { row: number; column: number }> {
  const owners = new Map<string, { row: number; column: number }>()
  for (const node of elements(element(sheet.document.root, 'mergeCells'), 'mergeCell')) {
    const area = parseArea(attribute(node, 'ref') ?? '')
    // Uma mescla da planilha inteira não é de dados.
    if (!area || area.bottom === area.top || area.bottom - area.top > 100_000) continue
    for (let row = area.top + 1; row <= area.bottom; row += 1) owners.set(`${row}:${area.left}`, { row: area.top, column: area.left })
  }
  return owners
}

export function findDuplicates(workbook: Workbook, ref: SheetRef, region: Region, choice: DuplicateChoice): Duplicates {
  const sheet = workbook.sheet(ref)
  const compared = new Set(choice.columns ?? region.columns.map(({ column }) => column))
  const merged = mergedDown(sheet)
  const above = new Map<string, string>()
  const owners = new Set([...merged.values()].map(({ row, column }) => `${row}:${column}`))
  const found = new Map<string, number[]>()
  const pending: string[] = []
  let count = 0
  let blank = 0
  for (const row of sheet.rows) {
    if (row.number < region.first || row.number > region.last) continue
    const values = new Map<number, string>()
    for (const cell of sheet.cells(row)) {
      if (!compared.has(cell.column)) continue
      const content = workbook.content(cell)
      if (content.kind === 'pending') pending.push(cellAddress(row.number, cell.column))
      const value = valueKey(content, choice.loose)
      if (value !== '' && value !== 't') values.set(cell.column, value)
      if (owners.has(`${row.number}:${cell.column}`)) above.set(`${row.number}:${cell.column}`, value)
    }
    if (merged.size > 0) {
      for (const column of compared) {
        const owner = values.has(column) ? undefined : merged.get(`${row.number}:${column}`)
        const value = owner && above.get(`${owner.row}:${owner.column}`)
        if (value) values.set(column, value)
      }
    }
    if (values.size === 0) {
      if (choice.columns && sheet.cells(row).some((cell) => workbook.content(cell).kind !== 'empty')) blank += 1
      continue
    }
    count += 1
    const key = JSON.stringify([...values].toSorted(([a], [b]) => a - b))
    const same = found.get(key)
    if (same) same.push(row.number)
    else found.set(key, [row.number])
  }
  const groups = [...found.values()]
    .filter((rows) => rows.length > 1)
    .map((rows): DuplicateGroup => {
      const first = rows[0] ?? 0
      const picked = choice.picks?.[first]
      return { rows, keep: picked !== undefined && rows.includes(picked) ? picked : choice.keep === 'first' ? first : (rows.at(-1) ?? first) }
    })
  return { groups, compared: count, blank, pending }
}
