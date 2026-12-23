/** Worker das planilhas: juntar várias em uma e tirar as linhas repetidas, sem travar a tela. */
import { checkMerge, checkRemoval } from '../core/office/xlsx/check'
import { findDuplicates, type DuplicateChoice, type DuplicateGroup } from '../core/office/xlsx/duplicates'
import { mergeSheets, type MergeChoice, type MergeReport } from '../core/office/xlsx/merge'
import { rowsOf } from '../core/office/xlsx/merge-plan'
import { readRegion, type Region } from '../core/office/xlsx/region'
import { removeRows, type RemovalReport } from '../core/office/xlsx/remove-rows'
import { DAMAGED, Workbook, type SheetRef } from '../core/office/xlsx/workbook'
import { UserError } from '../core/user-error'
import { openPackage, outOfMemory } from './office/unpack'
import { serveTasks, type TaskContext } from './rpc-host'
import { zipParts } from './zip-pack'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
/** Quantas linhas de dados aparecem na prévia de cada aba. */
const SAMPLE_ROWS = 5
/** Quantas linhas podem ser escolhidas como cabeçalho. */
const HEAD_ROWS = 15
const NO_SHEETS = 'Este arquivo não tem nenhuma aba com células.'

export interface SheetSummary {
  index: number
  name: string
  hidden: boolean
  region: Region
  /** As primeiras linhas de dados, coluna por coluna, como aparecem no Excel. */
  sample: string[][]
  /** As primeiras linhas com conteúdo, para escolher qual é o cabeçalho. */
  heads: Array<{ number: number; text: string }>
}

export interface BookSummary {
  sheets: SheetSummary[]
  /** Do Excel 97 a 2003: vêm os valores, e não as fórmulas. */
  legacy: boolean
}

export interface ChosenSheet {
  file: Blob
  /** O mesmo arquivo em várias abas é aberto uma vez só. */
  id: string
  label: string
  origin: string
  sheet: number
  header: number
}

export interface GroupPreview extends DuplicateGroup {
  /** O texto de cada linha do grupo, coluna por coluna. */
  cells: string[][]
}

export interface DuplicatesPreview {
  groups: GroupPreview[]
  /** Todos os grupos, e não só os que vieram. */
  total: number
  /** Linhas que sairiam. */
  removed: number
  compared: number
  blank: number
  pending: string[]
}

async function read<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof UserError || outOfMemory(error)) throw error
    if (import.meta.env.DEV) console.error(error)
    throw new UserError(DAMAGED)
  }
}

const openBook = (file: Blob) =>
  read(async () => {
    const { parts, legacy } = await openPackage(file, DAMAGED)
    const book = new Workbook(parts)
    if (book.sheets.length === 0) throw new UserError(NO_SHEETS)
    return { book, legacy }
  })

/** O último arquivo consultado continua aberto: mudar uma opção não abre tudo de novo. */
let last: { id: string; opened: ReturnType<typeof openBook> } | null = null

function keepOpen(id: string, file: Blob) {
  if (last?.id !== id) {
    const opened = openBook(file)
    const entry = { id, opened }
    last = entry
    // Uma falha (falta de memória) não fica guardada: a próxima consulta tenta de novo.
    opened.catch(() => {
      if (last === entry) last = null
    })
  }
  return last.opened
}

const sheetAt = (book: Workbook, index: number): SheetRef => {
  const ref = book.sheets.find((sheet) => sheet.index === index)
  if (!ref) throw new UserError(DAMAGED)
  return ref
}

function textsOf(book: Workbook, ref: SheetRef, numbers: ReadonlySet<number>, region: Region): Map<number, string[]> {
  const sheet = book.sheet(ref)
  const at = new Map(region.columns.map(({ column }, index) => [column, index]))
  const texts = new Map<number, string[]>()
  for (const row of sheet.rows) {
    if (!numbers.has(row.number)) continue
    const line = region.columns.map(() => '')
    for (const cell of sheet.cells(row)) {
      const index = at.get(cell.column)
      if (index !== undefined) line[index] = book.shown(cell)
    }
    texts.set(row.number, line)
  }
  return texts
}

function summary(book: Workbook, ref: SheetRef, header?: number): SheetSummary {
  const region = readRegion(book, ref, header)
  const sheet = book.sheet(ref)
  const heads: SheetSummary['heads'] = []
  for (const row of sheet.rows) {
    if (heads.length >= HEAD_ROWS) break
    const text = sheet
      .cells(row)
      .map((cell) => book.shown(cell).trim())
      .filter((item) => item !== '')
      .slice(0, 6)
      .join(', ')
    if (text !== '') heads.push({ number: row.number, text: text.slice(0, 90) })
  }
  const numbers = new Set(sheet.rows.flatMap(({ number }) => (number >= region.first && number <= region.last ? [number] : [])).slice(0, SAMPLE_ROWS))
  return { index: ref.index, name: ref.name, hidden: ref.hidden, region, sample: [...textsOf(book, ref, numbers, region).values()], heads }
}

/** O que há em cada aba, para escolher. */
async function inspect({ file }: { file: Blob }): Promise<BookSummary> {
  const { book, legacy } = await openBook(file)
  return read(() => ({ sheets: book.sheets.map((ref) => summary(book, ref)), legacy }))
}

/** A mesma aba com o cabeçalho em outra linha. */
async function region({ file, id, sheet, header }: { file: Blob; id: string; sheet: number; header: number }): Promise<SheetSummary> {
  const { book } = await keepOpen(id, file)
  return read(() => summary(book, sheetAt(book, sheet), header))
}

async function merge({ sheets, choice }: { sheets: readonly ChosenSheet[]; choice: MergeChoice }, context: TaskContext): Promise<{ blob: Blob; report: MergeReport }> {
  const books = new Map<string, Workbook>()
  const files = new Map(sheets.map(({ id, file }) => [id, file]))
  for (const [id, file] of files) {
    context.step(files.size === 1 ? 'Lendo o arquivo' : `Lendo o arquivo ${books.size + 1} de ${files.size}`)
    books.set(id, (await openBook(file)).book)
    context.progress((books.size / files.size) * 0.35)
  }
  const merged = await read(() => {
    const sources = sheets.map(({ id, sheet, header, label, origin }) => {
      const workbook = books.get(id)
      if (!workbook) throw new UserError(DAMAGED)
      const ref = sheetAt(workbook, sheet)
      return { workbook, sheet: ref, region: readRegion(workbook, ref, header), label, origin }
    })
    context.step('Juntando as linhas')
    return mergeSheets(sources, choice, (value) => context.progress(0.35 + value * 0.3))
  })
  context.step('Conferindo o resultado')
  checkMerge(merged.parts, merged.placed, merged.report, choice.origin ? merged.plan.columns.length + 1 : null)
  context.progress(0.8)
  return { blob: await pack(merged.parts, XLSX_TYPE, context), report: merged.report }
}

async function duplicates({ file, id, sheet, header, choice, limit }: { file: Blob; id: string; sheet: number; header: number; choice: DuplicateChoice; limit: number }): Promise<DuplicatesPreview> {
  const { book } = await keepOpen(id, file)
  return read(() => {
    const ref = sheetAt(book, sheet)
    const area = readRegion(book, ref, header)
    const { groups, ...found } = findDuplicates(book, ref, area, choice)
    const shown = groups.slice(0, limit)
    const texts = textsOf(book, ref, new Set(shown.flatMap(({ rows }) => rows)), area)
    return {
      ...found,
      pending: found.pending.slice(0, 5),
      total: groups.length,
      removed: groups.reduce((sum, { rows }) => sum + rows.length - 1, 0),
      groups: shown.map((group) => ({ ...group, cells: group.rows.map((row) => texts.get(row) ?? []) })),
    }
  })
}

export interface DedupeOutput {
  blob: Blob
  removed: number
  groups: number
  /** Linhas de dados que ficaram. */
  kept: number
  report: RemovalReport
}

async function dedupe({ file, sheet, header, choice, type }: { file: Blob; sheet: number; header: number; choice: DuplicateChoice; type: string }, context: TaskContext): Promise<DedupeOutput> {
  context.step('Lendo a planilha')
  const { book } = await openBook(file)
  context.progress(0.2)
  const work = await read(() => {
    const ref = sheetAt(book, sheet)
    const area = readRegion(book, ref, header)
    context.step('Procurando linhas repetidas')
    const { groups, pending } = findDuplicates(book, ref, area, choice)
    if (pending.length > 0) throw new UserError('Esta planilha tem fórmulas sem o resultado gravado. Abra-a no Excel, salve e tente novamente.')
    if (groups.length === 0) throw new UserError('Nenhuma linha repetida encontrada com estas opções.')
    context.progress(0.35)
    context.step('Removendo as linhas repetidas')
    const twins = new Map(groups.flatMap(({ rows, keep }) => rows.flatMap((row) => (row === keep ? [] : [[row, keep] as const]))))
    return { ref, area, groups, twins, ...removeRows(book, ref, twins) }
  })
  context.progress(0.6)
  context.step('Conferindo o resultado')
  checkRemoval(work.parts, book, work.ref, work.twins.keys(), work.inheritors)
  context.progress(0.8)
  return { blob: await pack(work.parts, type, context), removed: work.twins.size, groups: work.groups.length, kept: rowsOf(work.area) - work.twins.size, report: work.report }
}

async function pack(parts: Record<string, Uint8Array>, type: string, context: TaskContext): Promise<Blob> {
  context.step('Gravando a planilha')
  const paths = Object.keys(parts)
  // O tipo das partes vem primeiro: é por ele que alguns programas reconhecem o arquivo.
  const order = [...paths.filter((path) => path === '[Content_Types].xml'), ...paths.filter((path) => path !== '[Content_Types].xml')]
  return zipParts(order.map((path) => ({ path, data: parts[path] ?? '' })), type, (done) => context.progress(0.8 + (done / order.length) * 0.2))
}

const tasks = { inspect, region, merge, duplicates, dedupe }

export type SheetTasks = typeof tasks

serveTasks(tasks)
