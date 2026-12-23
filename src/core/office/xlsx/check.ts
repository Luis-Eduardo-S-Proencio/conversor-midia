/**
 * Confere o arquivo gerado antes de entregar: o pacote abre de novo, está inteiro, e cada célula tem o que tinha. Se
 * algo não bate, a pessoa recebe um erro, nunca um arquivo com um problema escondido.
 */
import { UserError } from '../../user-error'
import { resolvePath } from '../package'
import { valueKey } from './duplicates'
import { attribute, elements, parseMarkup } from './markup'
import { dayShift, type MergeReport, type Placed } from './merge'
import { RemovedRows } from './removed-rows'
import { Workbook, Worksheet, type CellContent, type Parts, type SheetRef } from './workbook'

const FAILED = 'O arquivo gerado não passou na conferência e não foi liberado, para não entregar uma planilha com erro. O arquivo original não foi alterado.'

const decoder = new TextDecoder()

class CheckError extends UserError {
  /** O que não bateu, para quem desenvolve. */
  readonly detail: string

  constructor(detail: string) {
    super(FAILED)
    this.detail = detail
  }
}

const fail = (detail: string): never => {
  if (import.meta.env.DEV) console.error(`Conferência: ${detail}`)
  throw new CheckError(detail)
}

/** Um resultado que nem abre de novo é recusado com a mesma explicação. */
function guarded(work: () => void): void {
  try {
    work()
  } catch (error) {
    if (error instanceof UserError || error instanceof RangeError) throw error
    fail(error instanceof Error ? error.message : 'erro desconhecido')
  }
}

/** Todas as ligações levam a algum lugar, todas as partes têm tipo e o que mudou está bem formado. */
function checkPackage(parts: Parts, before: Parts = {}): void {
  const types = parts['[Content_Types].xml']
  if (!types) return fail('sem tipos')
  const { root } = parseMarkup(decoder.decode(types))
  const defaults = new Set(elements(root, 'Default').map((node) => (attribute(node, 'Extension') ?? '').toLowerCase()))
  const overrides = new Set(elements(root, 'Override').map((node) => (attribute(node, 'PartName') ?? '').replace(/^\//, '').toLowerCase()))
  for (const [path, bytes] of Object.entries(parts)) {
    if (path === '[Content_Types].xml' || path.endsWith('/')) continue
    const known = path in before
    if (!known && !overrides.has(path.toLowerCase()) && !defaults.has(path.split('.').at(-1)?.toLowerCase() ?? '')) fail(`parte sem tipo: ${path}`)
    if (bytes === before[path] || !/\.(?:xml|rels)$/i.test(path)) continue
    const text = decoder.decode(bytes)
    if (/\/worksheets\/[^/]+\.xml$/.test(path)) {
      new Worksheet(text)
      continue
    }
    const document = parseMarkup(text)
    if (!path.endsWith('.rels')) continue
    const owner = path.replace(/_rels\/([^/]*)\.rels$/, '$1')
    for (const node of elements(document.root, 'Relationship')) {
      const target = resolvePath(owner, attribute(node, 'Target') ?? '')
      if (attribute(node, 'TargetMode') !== 'External' && !parts[target] && !(known && !before[target])) fail(`ligação sem destino: ${path} → ${target}`)
    }
  }
}

const sameValue = (a: CellContent, b: CellContent) => valueKey(a) === valueKey(b)

const index = (sheet: Worksheet) => new Map(sheet.rows.map((row) => [row.number, row]))

/** A planilha sem as linhas repetidas: cada linha que ficou continua igual, e só saíram as escolhidas. */
export const checkRemoval = (...input: Parameters<typeof removalMatches>): void => guarded(() => removalMatches(...input))

function removalMatches(parts: Parts, workbook: Workbook, home: SheetRef, removed: Iterable<number>, inheritors: ReadonlySet<string>): void {
  checkPackage(parts, workbook.parts)
  const result = new Workbook(parts)
  if (result.sheets.length !== workbook.sheets.length) fail('número de abas')
  const gone = new RemovedRows(removed)
  workbook.sheets.forEach((ref, at) => {
    const next = result.sheets[at]
    if (!next || next.name !== ref.name) return fail(`aba ${ref.name}`)
    const own = ref === home
    // Aba que não mudou é a mesma parte, byte a byte.
    if (parts[next.path] === workbook.parts[ref.path]) return
    const [before, after] = [workbook.sheet(ref), result.sheet(next)]
    const rows = own ? before.rows.filter((row) => !gone.has(row.number)) : before.rows
    if (after.rows.length !== rows.length) fail(`linhas de ${ref.name}: ${after.rows.length} de ${rows.length}`)
    const found = index(after)
    for (const row of rows) {
      const number = own ? gone.after(row.number) : row.number
      const written = found.get(number)
      if (!written) return fail(`linha ${row.number} de ${ref.name}`)
      const cells = new Map(after.cells(written).map((cell) => [cell.column, cell]))
      for (const cell of before.cells(row)) {
        if (own && inheritors.has(`${row.number}:${cell.column}`)) continue
        const other = cells.get(cell.column)
        if (!other || other.style !== cell.style) return fail(`célula ${row.number}:${cell.column} de ${ref.name}`)
        const content = result.content(other)
        // Fórmula que o Excel recalcula ao abrir: sem o valor antigo, que não vale mais.
        if (content.kind === 'pending' && other.formula && cell.formula) continue
        if (!sameValue(workbook.content(cell), content)) fail(`valor de ${row.number}:${cell.column} em ${ref.name}`)
        if (other.formula && !cell.formula) fail(`fórmula nova em ${row.number}:${cell.column}`)
      }
    }
  })
}

/** A planilha unida: toda célula de toda fonte está lá, com o mesmo valor, e não há nenhuma a mais. */
export const checkMerge = (...input: Parameters<typeof mergeMatches>): void => guarded(() => mergeMatches(...input))

function mergeMatches(parts: Parts, placed: readonly Placed[], report: MergeReport, originColumn: number | null): void {
  checkPackage(parts)
  const result = new Workbook(parts)
  const [ref] = result.sheets
  if (!ref) return fail('sem aba')
  const sheet = result.sheet(ref)
  const rows = index(sheet)
  let formulas = 0
  for (const { source, step, columns } of placed) {
    const { workbook, region } = source
    const data = workbook.sheet(source.sheet)
    for (const row of data.rows) {
      if (row.number < region.first || row.number > region.last) continue
      const written = rows.get(row.number + step)
      const cells = new Map(written ? sheet.cells(written).map((cell) => [cell.column, cell]) : [])
      const seen = new Set(originColumn === null ? [] : [originColumn])
      for (const cell of data.cells(row)) {
        const content = workbook.content(cell)
        const column = columns.get(cell.column)
        if (column === undefined) {
          // Só a coluna vazia fica de fora.
          if (content.kind !== 'empty' && region.outside === 0) fail(`coluna ${cell.column} de ${source.label}`)
          continue
        }
        const other = cells.get(column)
        if (!other) return fail(`célula ${row.number}:${cell.column} de ${source.label}`)
        seen.add(column)
        if (other.formula) formulas += 1
        const next = result.content(other)
        if (content.kind === 'pending') continue
        const expected: CellContent = content.kind === 'number' ? { kind: 'number', number: content.number + dayShift(workbook, cell.style, result.epoch1904) } : content
        if (!sameValue(expected, next)) fail(`valor de ${row.number}:${cell.column} em ${source.label}`)
      }
      if ([...cells.values()].some((cell) => !seen.has(cell.column))) fail(`células a mais em ${source.label}`)
    }
  }
  if (formulas !== report.formulas) fail(`fórmulas: ${formulas} de ${report.formulas}`)
}
