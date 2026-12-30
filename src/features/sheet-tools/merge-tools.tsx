import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { Toggle } from '../../components/ui/Toggle'
import { EXCEL_KINDS } from '../../core/file-kind'
import { MAX_ROW } from '../../core/office/xlsx/refs'
import { columnKey, joinOptions, planMerge, rowsOf, type MergePlan, type MergedColumn, type PlanSource } from '../../core/office/xlsx/merge-plan'
import { mergeNotes } from '../../core/office/xlsx/notes'
import { UserError, isAbort } from '../../core/user-error'
import { runSheet } from '../../workers/sheet-client'
import type { BookSummary, SheetSummary } from '../../workers/sheet.worker'
import { MANY, type KitFile, type RunResult, type ToolDefinition, type WorkspaceProps } from '../kit/types'
import { SheetResult } from './SheetResult'
import { SheetTable } from './SheetTable'
import { baseName, columnsLabel, headerChoices, inspectBook, number, rowsLabel, sizeLabel } from './common'

/* Juntar planilhas: as abas escolhidas de vários arquivos, uma embaixo da outra, coluna com coluna. */

interface MergeOptions {
  /** As abas ligadas ou desligadas pela pessoa ("arquivo:aba"); as outras seguem o padrão. */
  picked: Readonly<Record<string, boolean>>
  /** As abas lidas de novo com outro cabeçalho. */
  reread: Readonly<Record<string, SheetSummary>>
  /** A aba que está sendo lida de novo. */
  reading: string | null
  joins: Readonly<Record<string, string>>
  origin: boolean
}

type Files = ReadonlyArray<KitFile<BookSummary>>

interface Listed {
  key: string
  item: KitFile<BookSummary>
  sheet: SheetSummary
  on: boolean
  label: string
}

/** Quantas linhas de cada aba aparecem na prévia. */
const PREVIEW_ROWS = 3
/** Quantas colunas incompletas aparecem antes de "Exibir todas". */
const FIRST_COLUMNS = 8

const signature = ({ region }: SheetSummary) => JSON.stringify(region.columns.map(({ name }) => columnKey(name)).toSorted())

/** Todas as abas de todos os arquivos, na ordem. De início, entram a primeira de cada arquivo e as que têm as mesmas colunas dela. */
function listSheets(options: MergeOptions, files: Files): Listed[] {
  return files.flatMap((item) => {
    const sheets = (item.info?.sheets ?? []).map((sheet) => options.reread[`${item.id}:${sheet.index}`] ?? sheet)
    const first = sheets.find((sheet) => !sheet.hidden && rowsOf(sheet.region) > 0)
    const several = sheets.length > 1
    return sheets.map((sheet): Listed => {
      const key = `${item.id}:${sheet.index}`
      const usual = first !== undefined && !sheet.hidden && rowsOf(sheet.region) > 0 && signature(sheet) === signature(first)
      return { key, item, sheet, on: options.picked[key] ?? usual, label: several ? `${item.file.name} (${sheet.name})` : item.file.name }
    })
  })
}

/** A aba que está sendo lida de novo, enquanto o arquivo dela estiver na lista: removido, ninguém espera mais por ela. */
const readingNow = (options: MergeOptions, listed: readonly Listed[]) => listed.find(({ key }) => key === options.reading)?.key

const sourcesOf = (chosen: readonly Listed[]): PlanSource[] => chosen.map(({ sheet, label }) => ({ label, region: sheet.region }))

function SheetsPanel({ files, listed, options, busy, onChange }: { files: Files; listed: readonly Listed[]; options: MergeOptions; busy: boolean; onChange: (changes: Partial<MergeOptions>) => void }) {
  const [problem, setProblem] = useState('')
  const latest = useRef(options)
  const reading = readingNow(options, listed)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => {
    latest.current = options
  })
  useEffect(() => () => controller.current?.abort(), [])

  async function readAgain({ key, item, sheet }: Listed, header: number) {
    controller.current?.abort()
    const current = new AbortController()
    controller.current = current
    setProblem('')
    onChange({ reading: key })
    try {
      const next = await runSheet('region', { file: item.file, id: item.id, sheet: sheet.index, header }, { signal: current.signal })
      onChange({ reread: { ...latest.current.reread, [key]: next }, reading: null })
    } catch (failure) {
      if (isAbort(failure)) return
      setProblem(failure instanceof UserError ? failure.message : 'Não foi possível ler esta aba novamente.')
      onChange({ reading: null })
    }
  }

  return (
    <section aria-label="Abas" className="grid gap-3">
      <h3 className="text-label font-semibold text-fg">Abas que serão juntadas</h3>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {files.map((item) => {
        const own = listed.filter((entry) => entry.item === item)
        return (
          <div key={item.id} className="grid gap-2 rounded-xl border border-border bg-surface-1 p-4">
            <p className="truncate text-label font-medium text-fg" title={item.file.name}>
              {item.file.name}
            </p>
            {own.map((entry) => {
              const { key, sheet, on } = entry
              const empty = sheet.region.columns.length === 0
              return (
                <div key={key} className="grid gap-3 border-t border-border pt-2">
                  <Toggle
                    label={sheet.hidden ? `${sheet.name} (oculta)` : sheet.name}
                    hint={empty ? 'Esta aba está vazia.' : reading === key ? 'Lendo a aba…' : sizeLabel(sheet)}
                    checked={on && !empty}
                    disabled={busy || empty}
                    onChange={(checked) => onChange({ picked: { ...options.picked, [key]: checked } })}
                  />
                  {on && !empty && (
                    <Field label="Cabeçalho" hint={sheet.region.above > 0 ? `${rowsLabel(sheet.region.above)} acima do cabeçalho não ${sheet.region.above === 1 ? 'entra' : 'entram'}.` : undefined}>
                      {(control) => <Select {...control} aria-label={`Linha do cabeçalho de ${entry.label}`} options={headerChoices(sheet)} value={String(sheet.region.header)} disabled={busy || reading !== undefined} onChange={(value) => void readAgain(entry, Number(value))} />}
                    </Field>
                  )}
                </div>
              )
            })}
          </div>
        )
      })}
    </section>
  )
}

/** Onde uma coluna existe, com poucas palavras. */
function whereIs(column: MergedColumn, sources: readonly PlanSource[]): string {
  const [has, lacks] = [sources.filter((_, index) => column.sources[index] !== null), sources.filter((_, index) => column.sources[index] === null)]
  const names = (list: readonly PlanSource[]) => (list.length <= 2 ? list.map(({ label }) => label).join(' e ') : `${list.length} abas`)
  return has.length <= lacks.length ? `Apenas em ${names(has)}.` : `Não existe em ${names(lacks)}.`
}

function ColumnsPanel({ sources, plan, joins, busy, onChange }: { sources: readonly PlanSource[]; plan: MergePlan; joins: MergeOptions['joins']; busy: boolean; onChange: (joins: MergeOptions['joins']) => void }) {
  const [all, setAll] = useState(false)
  const base = useMemo(() => planMerge(sources), [sources])
  const partial = base.columns.filter((column) => column.sources.includes(null))
  const shared = base.columns.length - partial.length
  const shown = all ? partial : partial.slice(0, FIRST_COLUMNS)
  return (
    <section aria-label="Colunas" className="grid gap-3">
      <div className="grid gap-1">
        <h3 className="text-label font-semibold text-fg">Colunas</h3>
        <p className="text-secondary text-fg-muted">
          {partial.length === 0
            ? `As ${columnsLabel(shared)} existem em todas as abas, mesmo onde a ordem é outra.`
            : `${shared === 0 ? 'Nenhuma coluna existe' : shared === 1 ? '1 coluna existe' : `${number(shared)} colunas existem`} em todas as abas. ${partial.length === 1 ? 'Uma não existe' : `${number(partial.length)} não existem`} em todas e ${partial.length === 1 ? 'fica separada' : 'ficam separadas'}, para não misturar dados diferentes. Se for a mesma coluna com outro nome, junte as duas.`}
        </p>
      </div>
      {partial.length > 0 && (
        <ul aria-label="Colunas que não estão em todas as abas" className="grid gap-2 sm:grid-cols-2">
          {shown.map((column) => {
            const others = Object.fromEntries(Object.entries(joins).filter(([key]) => key !== column.key))
            const without = planMerge(sources, others)
            const self = without.columns.find((item) => item.key === column.key)
            // Outra coluna já entrou nesta: ela não pode ir para uma terceira.
            const receives = Object.values(others).includes(column.key)
            const choices = self && !receives ? joinOptions(without, self) : []
            const value = joins[column.key] ?? ''
            return (
              <li key={column.key} className="grid content-start rounded-xl border border-border bg-surface-1 p-3">
                <Field label={column.name} hint={`${whereIs(column, sources)}${receives ? ' Recebe outra coluna.' : ''}`}>
                  {(control) => (
                    <Select
                      {...control}
                      options={[{ value: '', label: 'Manter separada' }, ...choices.map((choice) => ({ value: choice.key, label: `Juntar com ${choice.name}` }))]}
                      value={value}
                      disabled={busy || choices.length === 0}
                      onChange={(next) => onChange(next === '' ? others : { ...others, [column.key]: next })}
                    />
                  )}
                </Field>
              </li>
            )
          })}
        </ul>
      )}
      {partial.length > shown.length && (
        <Button size="sm" className="justify-self-start" onClick={() => setAll(true)}>
          {`Exibir todas (${partial.length})`}
        </Button>
      )}
      {plan.columns.length < base.columns.length && <p className="text-caption text-fg-muted">{`A planilha unida terá ${columnsLabel(plan.columns.length)}.`}</p>}
    </section>
  )
}

function MergeWorkspace({ files, options, onChange, busy }: WorkspaceProps<MergeOptions, BookSummary>) {
  const listed = listSheets(options, files)
  const chosen = listed.filter((entry) => entry.on)
  // Refeitas apenas quando muda o que elas citam: escrever em outro campo não recalcula a prévia.
  const mark = JSON.stringify(chosen.map(({ key, sheet, label }) => [key, sheet.region, label]))
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const sources = useMemo(() => sourcesOf(chosen), [mark])
  const plan = useMemo(() => planMerge(sources, options.joins), [sources, options.joins])
  const width = plan.columns.length
  return (
    <div className="grid gap-6">
      <SheetsPanel files={files} listed={listed} options={options} busy={busy} onChange={onChange} />
      {chosen.length > 1 && (
        <>
          <ColumnsPanel sources={sources} plan={plan} joins={options.joins} busy={busy} onChange={(joins) => onChange({ joins })} />
          <section aria-label="Prévia" className="grid gap-3">
            <div className="grid gap-1">
              <h3 className="text-label font-semibold text-fg">Prévia da planilha unida</h3>
              <p className="text-secondary text-fg-muted tabular-nums">{`${rowsLabel(plan.rows)} e ${columnsLabel(width + (options.origin ? 1 : 0))} no total. Aqui aparecem as primeiras linhas de cada aba.`}</p>
            </div>
            <SheetTable
              label="Prévia da planilha unida"
              columns={[...plan.columns.map((column) => ({ id: column.key, title: column.name })), ...(options.origin ? [{ id: 'origem', title: 'Arquivo de origem' }] : [])]}
              rows={chosen.flatMap(({ key, sheet, label }, index) =>
                sheet.sample.slice(0, PREVIEW_ROWS).map((line, at) => ({
                  id: `${key}:${at}`,
                  cells: [...plan.columns.map((column) => line[sheet.region.columns.findIndex((own) => own.column === column.sources[index])] ?? ''), ...(options.origin ? [label] : [])],
                })),
              )}
            />
          </section>
        </>
      )}
    </div>
  )
}

function validate(options: MergeOptions, files: Files): string | null {
  const listed = listSheets(options, files)
  if (readingNow(options, listed) !== undefined) return 'Lendo a aba novamente…'
  const chosen = listed.filter((entry) => entry.on)
  if (chosen.length === 0) return 'Selecione as abas que serão juntadas.'
  if (chosen.length === 1) return 'Adicione outro arquivo ou selecione mais uma aba.'
  const rows = chosen.reduce((sum, { sheet }) => sum + rowsOf(sheet.region), 0)
  if (rows === 0) return 'As abas selecionadas não têm linhas de dados.'
  if (rows >= MAX_ROW) return `Juntas, estas abas têm ${number(rows)} linhas, e uma planilha do Excel aceita até ${number(MAX_ROW)}.`
  return null
}

async function run({ files, options, signal, onProgress, onStep }: Parameters<ToolDefinition<MergeOptions, BookSummary>['run']>[0]): Promise<RunResult> {
  const listed = listSheets(options, files)
  const chosen = listed.filter((entry) => entry.on)
  const { blob, report } = await runSheet(
    'merge',
    {
      // A aba só entra no nome quando o mesmo arquivo vem com mais de uma.
      sheets: chosen.map(({ item, sheet, label }) => ({ file: item.file, id: item.id, label, origin: chosen.filter((other) => other.item === item).length > 1 ? label : item.file.name, sheet: sheet.index, header: sheet.region.header })),
      choice: { joins: options.joins, origin: options.origin },
    },
    { signal, onProgress, onStep },
  )
  const legacy = chosen.some(({ item }) => item.info?.legacy)
  const left = listed.filter((entry) => !entry.on && !entry.sheet.hidden && rowsOf(entry.sheet.region) > 0)
  const [first] = chosen
  return {
    files: [{ name: `${first ? baseName(first.item.file) : 'planilha'}-unida.xlsx`, blob }],
    details: [
      { label: 'Abas', value: `${chosen.length} abas` },
      { label: 'Linhas', value: rowsLabel(report.rows) },
      { label: 'Colunas', value: columnsLabel(report.columns) },
    ],
    notes: [...mergeNotes(report, legacy), ...(left.length > 0 ? [`${left.length === 1 ? 'Uma aba com dados não foi selecionada' : `${left.length} abas com dados não foram selecionadas`}: ${left.slice(0, 4).map(({ label }) => label).join(', ')}${left.length > 4 ? '…' : ''}.`] : [])],
    extra: { sheet: 0, header: chosen.some(({ sheet }) => sheet.region.header > 0) ? 1 : 0 },
  }
}

export const merge: ToolDefinition<MergeOptions, BookSummary> = {
  id: 'sheet-merge',
  input: { kinds: EXCEL_KINDS, max: MANY, ordered: true, alsoAccept: '.xlsm', noun: { one: 'arquivo', many: 'arquivos' } },
  inspect: inspectBook,
  Workspace: MergeWorkspace,
  ResultPreview: SheetResult,
  fileListFirst: true,
  defaults: { picked: {}, reread: {}, reading: null, joins: {}, origin: false },
  fields: [{ type: 'toggle', key: 'origin', label: 'Incluir o nome do arquivo em cada linha', hint: 'Adiciona a coluna "Arquivo de origem" no fim.' }],
  validate,
  action: 'Juntar planilhas',
  busyLabel: 'Juntando as planilhas',
  doneLabel: 'Planilhas em um só arquivo',
  downloadLabel: 'Baixar planilha',
  run,
}
