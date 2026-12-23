import { useEffect, useId, useRef, useState } from 'react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { Field } from '../../components/ui/Field'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Select } from '../../components/ui/Select'
import { cx } from '../../components/ui/cx'
import type { DuplicateChoice } from '../../core/office/xlsx/duplicates'
import { rowsOf } from '../../core/office/xlsx/merge-plan'
import { removalNotes } from '../../core/office/xlsx/notes'
import { columnLetters } from '../../core/office/xlsx/refs'
import { UserError, isAbort } from '../../core/user-error'
import type { TaskSession } from '../../workers/rpc-client'
import { openSheetSession, runSheet } from '../../workers/sheet-client'
import type { BookSummary, DuplicatesPreview, GroupPreview, SheetSummary, SheetTasks } from '../../workers/sheet.worker'
import type { KitFile, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { SheetResult } from './SheetResult'
import { SheetTable } from './SheetTable'
import { baseName, headerChoices, inspectBook, number, rowsLabel, sizeLabel } from './common'

/* Remover linhas duplicadas: mostra o que se repete, deixa escolher qual fica e muda só isso no arquivo. */

interface DedupeOptions {
  /** De qual arquivo são estas escolhas: outro arquivo recomeça. */
  file: string
  sheet: number
  /** `null`: o cabeçalho encontrado. */
  header: number | null
  compare: 'all' | 'some'
  columns: readonly number[]
  loose: boolean
  keep: 'first' | 'last'
  picks: Readonly<Record<number, number>>
  /** O que a procura encontrou, e com quais escolhas. */
  found: { key: string; summary: SheetSummary; result: DuplicatesPreview } | null
}

const DEFAULTS: DedupeOptions = { file: '', sheet: -1, header: null, compare: 'all', columns: [], loose: false, keep: 'first', picks: {}, found: null }

/** Quantos grupos aparecem de uma vez. */
const PAGE = 20

const sheetsOf = (item: KitFile<BookSummary> | undefined) => item?.info?.sheets ?? []

/** A aba escolhida ou, de início, a primeira com dados. */
function currentSheet(options: DedupeOptions, item: KitFile<BookSummary> | undefined): SheetSummary | undefined {
  const sheets = sheetsOf(item)
  return sheets.find((sheet) => sheet.index === options.sheet) ?? sheets.find((sheet) => !sheet.hidden && rowsOf(sheet.region) > 0) ?? sheets[0]
}

const headerOf = (options: DedupeOptions, sheet: SheetSummary) => options.header ?? sheet.region.header

const choiceOf = (options: DedupeOptions): DuplicateChoice => ({ columns: options.compare === 'all' ? null : options.columns, loose: options.loose, keep: options.keep, picks: options.picks })

/** O que muda o resultado da procura; trocar a linha que fica em um grupo não muda. */
const searchKey = (options: DedupeOptions, item: KitFile, sheet: SheetSummary, limit: number) =>
  JSON.stringify([item.id, sheet.index, headerOf(options, sheet), options.compare === 'all' ? null : options.columns.toSorted((a, b) => a - b), options.loose, limit])

const withoutLimit = (key: string) => key.slice(0, key.lastIndexOf(','))

/** Qual linha fica em um grupo: a escolhida nele ou, sem escolha, a primeira ou a última. */
const keptIn = ({ rows }: GroupPreview, { picks, keep }: DedupeOptions): number => {
  const first = rows[0] ?? 0
  const picked = picks[first]
  return picked !== undefined && rows.includes(picked) ? picked : keep === 'first' ? first : (rows.at(-1) ?? first)
}

/** Procura as repetidas enquanto as opções mudam, com o arquivo aberto uma vez só. */
function useDuplicates(item: KitFile<BookSummary>, sheet: SheetSummary, options: DedupeOptions, limit: number, onFound: (found: NonNullable<DedupeOptions['found']>) => void) {
  const session = useRef<TaskSession<SheetTasks> | null>(null)
  const latest = useRef({ options, onFound })
  const [problem, setProblem] = useState<{ key: string; text: string } | null>(null)
  useEffect(() => {
    latest.current = { options, onFound }
  })
  useEffect(() => {
    const current = openSheetSession()
    session.current = current
    return () => {
      current.dispose()
      session.current = null
    }
  }, [])

  const key = searchKey(options, item, sheet, limit)
  const known = options.found?.key === key
  const { file, id } = item
  const { index } = sheet
  const nothing = options.compare === 'some' && options.columns.length === 0
  useEffect(() => {
    if (known || nothing) return
    const controller = new AbortController()
    // Marcar várias colunas seguidas procura uma vez só.
    const timer = setTimeout(async () => {
      const { options: now } = latest.current
      const header = headerOf(now, sheet)
      const target = { file, id, sheet: index, header }
      try {
        const summary = header === sheet.region.header ? sheet : await session.current?.call('region', target, { signal: controller.signal })
        const result = await session.current?.call('duplicates', { ...target, choice: { ...choiceOf(now), picks: {} }, limit }, { signal: controller.signal })
        if (!summary || !result || controller.signal.aborted) return
        setProblem(null)
        latest.current.onFound({ key, summary, result })
      } catch (failure) {
        if (!isAbort(failure)) setProblem({ key, text: failure instanceof UserError ? failure.message : 'Não foi possível procurar as linhas repetidas.' })
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [known, nothing, key, file, id, index, sheet, limit])

  return { searching: !known && !nothing && problem?.key !== key, problem: problem?.key === key ? problem.text : null }
}

function Group({ group, position, summary, options, busy, onPick }: { group: GroupPreview; position: number; summary: SheetSummary; options: DedupeOptions; busy: boolean; onPick: (row: number) => void }) {
  const name = useId()
  const kept = keptIn(group, options)
  const compared = new Set(options.compare === 'all' ? summary.region.columns.map(({ column }) => column) : options.columns)
  return (
    <section aria-label={`Grupo ${position}`} className="grid gap-2">
      <h4 className="text-label font-medium text-fg tabular-nums">{`Grupo ${position}: ${group.rows.length} linhas iguais`}</h4>
      <SheetTable
        label={`Linhas do grupo ${position}`}
        leadTitle="Manter"
        columns={summary.region.columns.map(({ column, name: title }) => ({ id: String(column), title: title || `Coluna ${columnLetters(column)}`, strong: compared.has(column) }))}
        rows={group.rows.map((row, index) => ({
          id: String(row),
          muted: row !== kept,
          cells: group.cells[index] ?? [],
          lead: (
            <label className={cx('flex min-h-7 items-center gap-2 pointer-coarse:min-h-11', busy ? 'cursor-not-allowed' : 'cursor-pointer')}>
              <input type="radio" name={name} checked={row === kept} disabled={busy} onChange={() => onPick(row)} className="size-4 accent-(--accent-solid)" />
              <span className="whitespace-nowrap">{`Linha ${row}`}</span>
            </label>
          ),
        }))}
      />
    </section>
  )
}

function DedupeWorkspace({ files, options, onChange, busy }: WorkspaceProps<DedupeOptions, BookSummary>) {
  const [item] = files
  const sheet = currentSheet(options, item)
  if (!item || !sheet) return null
  return <DedupeBoard item={item} sheet={sheet} options={options} onChange={onChange} busy={busy} />
}

function DedupeBoard({ item, sheet, options, onChange, busy }: { item: KitFile<BookSummary>; sheet: SheetSummary; options: DedupeOptions; onChange: (changes: Partial<DedupeOptions>) => void; busy: boolean }) {
  const [limit, setLimit] = useState(PAGE)
  const compareId = useId()
  const { searching, problem } = useDuplicates(item, sheet, options, limit, (found) => onChange({ found }))
  const sheets = sheetsOf(item)
  const { found } = options
  const sameSearch = found !== null && withoutLimit(found.key) === withoutLimit(searchKey(options, item, sheet, limit))
  // As colunas da aba com o cabeçalho escolhido; enquanto ela é lida de novo, as de antes.
  const summary = found && found.summary.index === sheet.index && found.summary.region.header === headerOf(options, sheet) ? found.summary : sheet
  const restart = (changes: Partial<DedupeOptions>) => {
    setLimit(PAGE)
    onChange({ picks: {}, ...changes })
  }
  const toggle = (column: number) => restart({ columns: options.columns.includes(column) ? options.columns.filter((own) => own !== column) : [...options.columns, column] })
  const result = sameSearch ? found.result : null

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {sheets.length > 1 && (
          <Field label="Aba" hint={sizeLabel(sheet)}>
            {(control) => (
              <Select {...control} options={sheets.map((own) => ({ value: String(own.index), label: own.hidden ? `${own.name} (oculta)` : own.name, disabled: own.region.columns.length === 0 }))} value={String(sheet.index)} disabled={busy} onChange={(value) => restart({ sheet: Number(value), header: null, columns: [], compare: 'all' })} />
            )}
          </Field>
        )}
        <Field label="Cabeçalho" hint="Esta linha e as de cima não são comparadas nem removidas.">
          {(control) => <Select {...control} options={headerChoices(sheet)} value={String(headerOf(options, sheet))} disabled={busy} onChange={(value) => restart({ header: Number(value), columns: [], compare: 'all' })} />}
        </Field>
      </div>

      <section aria-labelledby={compareId} className="grid gap-3">
        <h3 id={compareId} className="text-label font-semibold text-fg">
          O que comparar
        </h3>
        <SegmentedControl
          label="O que comparar"
          hideLabel
          options={[
            { value: 'all', label: 'Todas as colunas' },
            { value: 'some', label: 'Escolher colunas' },
          ]}
          value={options.compare}
          disabled={busy}
          onChange={(value) => restart({ compare: value as DedupeOptions['compare'] })}
        />
        {options.compare === 'some' && (
          <>
            <div role="group" aria-label="Colunas comparadas" className="flex flex-wrap gap-2">
              {summary.region.columns.map(({ column, name }) => (
                <Chip key={column} selected={options.columns.includes(column)} disabled={busy} onClick={() => toggle(column)}>
                  {name || `Coluna ${columnLetters(column)}`}
                </Chip>
              ))}
            </div>
            <p className="text-secondary text-fg-muted">Linhas iguais nestas colunas contam como repetidas, mesmo com diferenças nas outras. A linha removida sai inteira.</p>
          </>
        )}
      </section>

      <section aria-label="Linhas repetidas" className="grid gap-4">
        <div aria-live="polite" className="grid gap-1">
          <h3 className="text-label font-semibold text-fg tabular-nums">
            {options.compare === 'some' && options.columns.length === 0 ? 'Selecione as colunas que serão comparadas.' : problem ? 'Não foi possível procurar' : !result ? 'Procurando linhas repetidas…' : result.removed === 0 ? 'Nenhuma linha repetida' : `${result.removed === 1 ? '1 linha repetida' : `${number(result.removed)} linhas repetidas`} em ${result.total === 1 ? '1 grupo' : `${number(result.total)} grupos`}`}
          </h3>
          {result && (
            <p className="text-secondary text-fg-muted tabular-nums">
              {result.removed === 0
                ? `As ${rowsLabel(result.compared)} comparadas são diferentes entre si.${options.compare === 'all' ? ' Se houver uma coluna que nunca se repete, como um código, escolha apenas as colunas que interessam.' : ''}`
                : `${rowsLabel(result.compared)} comparadas. Ficam ${rowsLabel(result.compared - result.removed)}. Em cada grupo, selecione a linha que deve ficar.`}
              {result.blank > 0 && ` ${rowsLabel(result.blank)} sem nada nas colunas comparadas ${result.blank === 1 ? 'fica como está' : 'ficam como estão'}.`}
            </p>
          )}
        </div>
        {problem && (
          <Alert variant="error" title="Não foi possível procurar as linhas repetidas">
            {problem}
          </Alert>
        )}
        {result && result.pending.length > 0 && (
          <Alert variant="error" title="Fórmulas sem resultado gravado" live={false}>
            {`As células ${result.pending.join(', ')} têm fórmulas sem o resultado, e sem ele não dá para comparar. Abra o arquivo no Excel, salve e escolha-o novamente.`}
          </Alert>
        )}
        {result?.groups.map((group, index) => (
          <Group key={group.rows[0]} group={group} position={index + 1} summary={summary} options={options} busy={busy} onPick={(row) => onChange({ picks: { ...options.picks, [group.rows[0] ?? 0]: row } })} />
        ))}
        {result && result.total > result.groups.length && (
          <Button size="sm" className="justify-self-start" loading={searching} disabled={busy} onClick={() => setLimit((current) => current + PAGE * 2)}>
            {`Exibir mais grupos (faltam ${number(result.total - result.groups.length)})`}
          </Button>
        )}
      </section>
    </div>
  )
}

/** Na pasta de trabalho com macros, o arquivo continua com macros. */
const TYPES: Record<string, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xltx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.template',
  xltm: 'application/vnd.ms-excel.template.macroEnabled.12',
}

function validate(options: DedupeOptions, files: ReadonlyArray<KitFile<BookSummary>>): string | null {
  const [item] = files
  const sheet = currentSheet(options, item)
  if (!item || !sheet) return null
  if (options.compare === 'some' && options.columns.length === 0) return 'Selecione as colunas que serão comparadas.'
  const { found } = options
  if (!found || withoutLimit(found.key) !== withoutLimit(searchKey(options, item, sheet, 0))) return 'Procurando linhas repetidas…'
  if (found.result.pending.length > 0) return 'Há fórmulas sem o resultado gravado nas colunas comparadas.'
  return found.result.removed === 0 ? 'Nenhuma linha repetida encontrada com estas opções.' : null
}

async function run({ files, options, signal, onProgress, onStep }: Parameters<ToolDefinition<DedupeOptions, BookSummary>['run']>[0]): Promise<RunResult> {
  const [item] = files
  const sheet = currentSheet(options, item)
  if (!item || !sheet) throw new UserError('Escolha uma planilha.')
  const extension = item.file.name.split('.').at(-1)?.toLowerCase() ?? ''
  const type = TYPES[extension]
  const header = headerOf(options, sheet)
  const { blob, removed, groups, kept, report } = await runSheet('dedupe', { file: item.file, sheet: sheet.index, header, choice: choiceOf(options), type: type ?? (TYPES.xlsx as string) }, { signal, onProgress, onStep })
  return {
    files: [{ name: `${baseName(item.file)}-sem-duplicadas.${type ? extension : 'xlsx'}`, blob }],
    details: [
      { label: 'Encontradas', value: `${number(removed + groups)} linhas iguais em ${groups === 1 ? '1 grupo' : `${number(groups)} grupos`}` },
      { label: 'Removidas', value: removed === 1 ? '1 linha removida' : `${number(removed)} linhas removidas` },
      { label: 'Mantidas', value: kept === 1 ? '1 linha mantida' : `${number(kept)} linhas mantidas` },
    ],
    notes: removalNotes(report),
    extra: { sheet: sheet.index, header },
  }
}

const OLD_EXCEL = 'Este é um arquivo XLS, do Excel 97 a 2003. Para manter as fórmulas e a formatação, abra-o no Excel, salve como XLSX e escolha o arquivo novo.'

export const dedupe: ToolDefinition<DedupeOptions, BookSummary> = {
  id: 'sheet-dedupe',
  lead: 'Encontre linhas repetidas em uma planilha do Excel, confira cada grupo e remova apenas o que sobra.',
  input: { kinds: ['xlsx'], alsoAccept: '.xlsm', refusals: { xls: OLD_EXCEL }, noun: { one: 'planilha', many: 'planilhas', female: true }, summary: 'XLSX ou XLSM' },
  inspect: inspectBook,
  Workspace: DedupeWorkspace,
  ResultPreview: SheetResult,
  fileListFirst: true,
  defaults: DEFAULTS,
  onFiles: (files, options) => (files[0] && files[0].id !== options.file ? { ...DEFAULTS, keep: options.keep, loose: options.loose, file: files[0].id } : null),
  fields: [
    {
      type: 'segmented',
      key: 'keep',
      label: 'Linha que fica em cada grupo',
      columns: 2,
      options: [
        { value: 'first', label: 'A primeira' },
        { value: 'last', label: 'A última' },
      ],
    },
    { type: 'toggle', key: 'loose', label: 'Ignorar maiúsculas e espaços extras', hint: '"Ana" e "ANA " contam como iguais. Desligado, apenas valores idênticos.' },
  ],
  validate,
  action: ({ found }) => {
    const removed = found?.result.removed ?? 0
    return removed > 0 ? `Remover ${removed === 1 ? '1 linha' : `${number(removed)} linhas`}` : 'Remover linhas duplicadas'
  },
  busyLabel: 'Removendo linhas repetidas',
  doneLabel: 'Linhas repetidas removidas',
  downloadLabel: 'Baixar planilha',
  againLabel: 'Escolher outra planilha',
  run,
}
