/** Onde estão os dados de uma aba: a linha do cabeçalho, da primeira à última linha de dados e as colunas em uso. */
import { attribute, parseMarkup } from './markup'
import { parseArea, type Area } from './refs'
import type { CellContent, SheetCell, SheetRef, SheetRow, Workbook, Worksheet } from './workbook'

export interface Region {
  /** Linha do cabeçalho; 0 sem cabeçalho. */
  header: number
  /** Primeira e última linha de dados (`last` menor que `first` quando não há nenhuma). */
  first: number
  last: number
  /** Colunas com algum conteúdo, na ordem, com o nome do cabeçalho (vazio quando ele não diz). */
  columns: Array<{ column: number; name: string }>
  /** Linhas com conteúdo acima do cabeçalho (título, observações). */
  above: number
  /** Células com conteúdo fora da tabela do Excel, quando a aba tem uma. */
  outside: number
  /** A tabela do Excel tem uma linha de totais, que não é de dados. */
  totals: boolean
}

/** Até onde se procura o cabeçalho. */
const SEARCHED_ROWS = 60

interface Filled {
  row: SheetRow
  cells: Array<{ cell: SheetCell; content: CellContent }>
}

const filled = (workbook: Workbook, sheet: Worksheet, row: SheetRow): Filled => ({
  row,
  cells: sheet.cells(row).flatMap((cell) => {
    const content = workbook.content(cell)
    return content.kind === 'empty' ? [] : [{ cell, content }]
  }),
})

/** A tabela do Excel ("Formatar como tabela"), quando a aba tem uma só: ela diz com certeza onde os dados estão. */
function onlyTable(workbook: Workbook, ref: SheetRef): { area: Area; header: number; last: number } | null {
  const tables = workbook.relations(ref.path).filter((relation) => relation.type === 'table' && workbook.parts[relation.target])
  const [table] = tables
  if (!table || tables.length > 1) return null
  const { root } = parseMarkup(workbook.text(table.target) ?? '')
  const area = parseArea(attribute(root, 'ref') ?? '')
  if (!area) return null
  const header = attribute(root, 'headerRowCount') === '0' ? 0 : area.top
  return { area, header, last: area.bottom - Number(attribute(root, 'totalsRowCount') ?? 0) }
}

/**
 * O cabeçalho é a primeira linha quase cheia, escrita em texto e sem nomes repetidos: títulos e observações ocupam uma
 * ou duas células, e linhas de dados costumam ter números e datas.
 */
function guessHeader(rows: readonly Filled[]): number {
  const candidates = rows.filter((row) => row.cells.length > 0)
  const widths = candidates.map((row) => row.cells.length).toSorted((a, b) => a - b)
  // A largura comum: um título não a diminui, e uma linha solta e comprida não a aumenta.
  const usual = widths[Math.floor(widths.length * 0.6)] ?? 0
  for (const { row, cells } of candidates) {
    if (cells.length < Math.max(1, usual * 0.6)) continue
    const texts = cells.flatMap(({ content }) => (content.kind === 'text' ? [content.text.trim().toLowerCase()] : []))
    const enough = texts.length >= cells.length * 0.6 && texts.length > 0
    return enough && new Set(texts).size >= texts.length * 0.75 ? row.number : 0
  }
  return 0
}

/** `header`: a linha escolhida pela pessoa (0, sem cabeçalho); sem ela, a que parece ser. */
export function readRegion(workbook: Workbook, ref: SheetRef, header?: number): Region {
  const sheet = workbook.sheet(ref)
  const table = onlyTable(workbook, ref)
  const within = table && (header === undefined || header === table.header) ? table : null
  const chosen = within ? within.header : (header ?? guessHeader(sheet.rows.slice(0, SEARCHED_ROWS).map((row) => filled(workbook, sheet, row))))
  const first = within ? within.area.top + (within.header === 0 ? 0 : 1) : chosen + 1
  const names = new Map<number, string>()
  const used = new Set<number>()
  let last = 0
  let above = 0
  let outside = 0
  for (const row of sheet.rows) {
    const { cells } = filled(workbook, sheet, row)
    if (cells.length === 0) continue
    if (row.number < (chosen || first)) {
      above += 1
      continue
    }
    for (const { cell, content } of cells) {
      if (within && (row.number > within.last || cell.column < within.area.left || cell.column > within.area.right)) {
        // A linha de totais da tabela faz parte dela.
        if (row.number > within.area.bottom || cell.column < within.area.left || cell.column > within.area.right) outside += 1
        continue
      }
      used.add(cell.column)
      if (row.number === chosen) names.set(cell.column, workbook.shown(cell, content).replace(/\s+/g, ' ').trim())
      else last = Math.max(last, row.number)
    }
  }
  if (within) for (let column = within.area.left; column <= within.area.right; column += 1) used.add(column)
  return {
    header: chosen,
    first,
    last: within ? within.last : last,
    columns: [...used].toSorted((a, b) => a - b).map((column) => ({ column, name: names.get(column) ?? '' })),
    above,
    outside,
    totals: within !== null && within.last < within.area.bottom,
  }
}
