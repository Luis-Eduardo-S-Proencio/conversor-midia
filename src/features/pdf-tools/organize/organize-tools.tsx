import { Combine, FileOutput, FileStack, FileX, RotateCw, SquareSplitHorizontal, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Field } from '../../../components/ui/Field'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { formatPages, parsePages } from '../../../core/pdf/page-ranges'
import {
  EMPTY_BOARD,
  boardProblem,
  parseOrganizeMode,
  selectPositions,
  selectedPositions,
  splitGroups,
  splitSections,
  syncBoard,
  toRef,
  type Board,
  type BoardItem,
  type OrganizeMode,
  type SplitChoice,
} from '../../../core/pdf/organize'
import { lossNotes } from '../../../core/pdf/losses'
import { UserError } from '../../../core/user-error'
import { runPdf } from '../../../workers/pdf-client'
import { MANY, type FieldSpec, type KitFile, type OutputFile, type RunResult, type ToolDefinition, type WorkspaceProps } from '../../kit/types'
import { checkPdfs } from '../check'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, signedWarning, type PdfInfo } from '../common'
import { PageBoard, type BoardAbilities } from './PageBoard'

/* Organizar páginas: Juntar, Dividir, Organizar, Extrair, Excluir e Girar num quadro só, com um modo para cada. */

interface OrganizeOptions extends Board, SplitChoice {
  mode: OrganizeMode
  /** Extrair: um PDF para cada página. */
  separate: boolean
}

const MODE_CHOICES: ReadonlyArray<{ value: OrganizeMode; label: string }> = [
  { value: 'organizar', label: 'Organizar as páginas' },
  { value: 'unir', label: 'Juntar PDFs em um só' },
  { value: 'dividir', label: 'Dividir em vários PDFs' },
  { value: 'extrair', label: 'Extrair páginas' },
  { value: 'excluir', label: 'Excluir páginas' },
  { value: 'girar', label: 'Girar páginas' },
]

const FULL: BoardAbilities = { reorder: true, rotate: true, edit: true }
const ABILITIES: Record<OrganizeMode, BoardAbilities> = { organizar: FULL, unir: FULL, dividir: FULL, girar: { rotate: true }, extrair: {}, excluir: {} }

/** O nome da tela em cada modo: o da ferramenta que a pessoa escolheu. */
const TITLES: Record<OrganizeMode, string> = { organizar: 'Organizar páginas', unir: 'Juntar PDF', dividir: 'Dividir PDF', extrair: 'Extrair páginas', excluir: 'Excluir páginas', girar: 'Girar PDF' }

const ICONS: Record<OrganizeMode, LucideIcon> = { organizar: FileStack, unir: Combine, dividir: SquareSplitHorizontal, extrair: FileOutput, excluir: FileX, girar: RotateCw }

const LABELS: Record<OrganizeMode, { action: string; busy: string; done: string }> = {
  organizar: { action: 'Salvar PDF', busy: 'Montando o PDF', done: 'PDF organizado' },
  unir: { action: 'Juntar PDFs', busy: 'Juntando os PDFs', done: 'PDFs em um só arquivo' },
  dividir: { action: 'Dividir PDF', busy: 'Dividindo o PDF', done: 'PDF dividido' },
  extrair: { action: 'Extrair páginas', busy: 'Extraindo páginas', done: 'Páginas extraídas' },
  excluir: { action: 'Excluir páginas', busy: 'Excluindo páginas', done: 'Páginas excluídas' },
  girar: { action: 'Salvar PDF', busy: 'Girando as páginas', done: 'Páginas giradas' },
}

const boardFiles = (files: ReadonlyArray<KitFile<PdfInfo>>) => files.map((item) => ({ id: item.id, pages: item.info?.pages.length ?? 0 }))
const boardOf = (options: OrganizeOptions, files: ReadonlyArray<KitFile<PdfInfo>>) => syncBoard(options, boardFiles(files))

/** Marcar escrevendo as posições ("1-3, 5"), além de tocar nas miniaturas. */
function PagesField({ items, selection, busy, onChange }: { items: readonly BoardItem[]; selection: 'keep' | 'remove'; busy: boolean; onChange: (items: BoardItem[]) => void }) {
  const written = useMemo(() => formatPages(selectedPositions(items)), [items])
  // O que está sendo digitado, enquanto combina com a seleção: tocar numa miniatura volta a mostrar a seleção.
  const [draft, setDraft] = useState<{ text: string; written: string } | null>(null)
  const text = draft && draft.written === written ? draft.text : written
  const result = text.trim() === '' ? null : parsePages(text, items.length)

  function type(next: string) {
    const pages = next.trim() === '' ? [] : parsePages(next, items.length)
    // Pela metade ("1-", "1,"), a seleção acompanha o que já dá para entender; inválido, fica a de antes.
    const chosen = Array.isArray(pages) ? selectPositions(items, new Set()) : pages.ok ? selectPositions(items, new Set(pages.pages)) : null
    setDraft({ text: next, written: chosen ? formatPages(selectedPositions(chosen)) : written })
    if (chosen) onChange(chosen)
  }

  return (
    <Field
      label={selection === 'keep' ? 'Páginas a extrair' : 'Páginas a excluir'}
      hint="Toque nas miniaturas ou informe as páginas, como 1-3, 5, 8-."
      error={result && !result.ok ? result.message : undefined}
    >
      {(control) => (
        <Input
          {...control}
          value={text}
          disabled={busy}
          autoComplete="off"
          onChange={(event) => type(event.currentTarget.value)}
          // Ao sair, a escrita arrumada ("1-3, 5"); a inválida fica, com o motivo embaixo.
          onBlur={() => result?.ok !== false && setDraft(null)}
        />
      )}
    </Field>
  )
}

/** O nome de cada arquivo da divisão, com as páginas dele: o mesmo na prévia e no arquivo. */
const splitName = (base: string, positions: readonly number[], number: number) => `${base}-${formatPages(positions).replaceAll(', ', '_') || number}.pdf`

function OrganizeWorkspace({ files, options, onChange, busy }: WorkspaceProps<OrganizeOptions, PdfInfo>) {
  const board = boardOf(options, files)
  const change = (items: BoardItem[]) => onChange({ items, seen: board.seen })
  const { mode } = options
  const selection = mode === 'excluir' ? 'remove' : mode === 'extrair' ? 'keep' : 'act'
  const divided = mode === 'dividir' && board.items.length > 1 ? splitSections(options, board.items.length) : null
  const [first] = files
  const base = first ? baseName(first.file) : ''
  const sections = Array.isArray(divided) && divided.length > 1 ? divided.map((section) => ({ ...section, name: splitName(base, section.positions, section.file ?? 0) })) : undefined
  return (
    <div className="grid gap-4">
      <Field label="O que fazer">{(control) => <Select {...control} options={MODE_CHOICES} value={mode} disabled={busy} onChange={(next) => onChange({ mode: next as OrganizeMode })} />}</Field>
      {(selection === 'keep' || selection === 'remove') && <PagesField items={board.items} selection={selection} busy={busy} onChange={change} />}
      <PageBoard files={files} items={board.items} onChange={change} busy={busy} can={ABILITIES[mode]} selection={selection} sections={sections} />
    </div>
  )
}

/** Os PDFs que saem, conforme o modo. */
async function organize({ files, options, signal, onProgress, onStep }: Parameters<ToolDefinition<OrganizeOptions, PdfInfo>['run']>[0]): Promise<RunResult> {
  const { items } = boardOf(options, files)
  const ids = files.map((item) => item.id)
  const ref = (item: BoardItem) => toRef(item, ids)
  const base = baseName(firstFile(files).file)
  const nameOf = new Map(files.map((item) => [item.id, baseName(item.file)]))
  /** Monta, confere com outro leitor e só então entrega. Em uma parte do documento, os anexos dele não vão. */
  const build = async (groups: BoardItem[][], attachments = true) => {
    const sources = files.map((item) => item.file)
    const outputs = groups.map((group) => group.map(ref))
    const { blobs, lost } = await runPdf('assemble', { files: sources, outputs, attachments }, { signal, onProgress: (value) => onProgress(value * 0.9), onStep })
    onStep('Conferindo o resultado')
    const problems = await checkPdfs({ sources, boxes: files.map((item) => item.info?.pages ?? []), outputs: blobs.map((file, index) => ({ file, refs: outputs[index] ?? [] })) }, signal)
    onProgress(1)
    return { blobs, notes: [...lossNotes(lost), ...problems] }
  }
  const named = (blobs: readonly Blob[], name: (index: number) => string): OutputFile[] => blobs.map((blob, index) => ({ name: name(index), blob }))

  switch (options.mode) {
    case 'extrair': {
      const marked = items.filter((item) => item.selected)
      const { blobs, notes } = await build(options.separate ? marked.map((item) => [item]) : [marked], false)
      const pageName = (item: BoardItem | undefined, index: number) => (item && item.page >= 0 ? `${nameOf.get(item.fileId) ?? base}-pagina-${item.page + 1}.pdf` : `${base}-em-branco-${index + 1}.pdf`)
      return {
        files: named(blobs, (index) => (options.separate ? pageName(marked[index], index) : `${base}-paginas.pdf`)),
        zipName: `${base}-paginas.zip`,
        details: [{ label: 'Páginas', value: pagesLabel(marked.length) }],
        notes,
      }
    }
    case 'excluir': {
      const kept = items.filter((item) => !item.selected)
      const { blobs, notes } = await build([kept])
      return { files: named(blobs, () => `${base}-sem-paginas.pdf`), details: [{ label: 'Páginas', value: `Ficaram ${pagesLabel(kept.length)}` }], notes }
    }
    case 'dividir': {
      const groups = splitGroups(options, items.length)
      if ('problem' in groups) throw new UserError(groups.problem)
      const { blobs, notes } = await build(groups.map((group) => group.flatMap((position) => items[position - 1] ?? [])), false)
      return {
        files: named(blobs, (index) => splitName(base, groups[index] ?? [], index + 1)),
        zipName: `${base}-dividido.zip`,
        details: [{ label: 'Arquivos', value: blobs.length === 1 ? '1 arquivo' : `${blobs.length} arquivos` }],
        notes,
      }
    }
    case 'girar': {
      const { blobs, notes } = await build([items])
      return { files: named(blobs, () => `${base}-girado.pdf`), details: [{ label: 'Giradas', value: pagesLabel(items.filter((item) => item.rotation !== 0).length) }], notes }
    }
    case 'unir': {
      const { blobs, notes } = await build([items])
      return {
        files: named(blobs, () => `${base}-unido.pdf`),
        details: [
          { label: 'Arquivos', value: `${files.length} PDFs` },
          { label: 'Páginas', value: pagesLabel(items.length) },
        ],
        notes,
      }
    }
    default: {
      const { blobs, notes } = await build([items])
      return { files: named(blobs, () => `${base}-organizado.pdf`), details: [{ label: 'Páginas', value: pagesLabel(items.length) }], notes }
    }
  }
}

function fields({ options, files }: { options: OrganizeOptions; files: ReadonlyArray<KitFile<PdfInfo>> }): readonly FieldSpec<OrganizeOptions>[] {
  const total = boardOf(options, files).items.length
  if (options.mode === 'extrair') return [{ type: 'toggle', key: 'separate', label: 'Um PDF para cada página' }]
  if (options.mode !== 'dividir') return []
  return [
    {
      type: 'select',
      key: 'split',
      label: 'Como dividir',
      options: [
        { value: 'ranges', label: 'Por intervalos' },
        { value: 'each', label: 'Uma página por arquivo' },
        { value: 'every', label: 'Por quantidade de páginas' },
        { value: 'half', label: 'Ao meio' },
      ],
    },
    { type: 'number', key: 'every', label: 'Páginas em cada arquivo', min: 1, max: Math.max(1, total), when: (current) => current.split === 'every' },
    { type: 'text', key: 'ranges', label: 'Intervalos', placeholder: '1-3, 4-10, 11-', when: (current) => current.split === 'ranges', hint: `Cada intervalo, separado por vírgula, gera um PDF. "11-" vai até a última página. Este PDF tem ${pagesLabel(total)}.` },
  ]
}

export const tool: ToolDefinition<OrganizeOptions, PdfInfo> = {
  id: 'pdf-organize',
  title: ({ mode }) => TITLES[mode],
  icon: ({ mode }) => ICONS[mode],
  input: { ...PDF_INPUT, max: MANY, ordered: true },
  inspect: inspectPdf,
  Workspace: OrganizeWorkspace,
  // Com um PDF só, o quadro já mostra tudo; com vários, a lista muda a ordem dos arquivos, e vem antes das páginas.
  fileListFirst: true,
  hideFileList: (files) => files.length <= 1,
  defaults: { ...EMPTY_BOARD, mode: 'organizar', separate: false, split: 'each', every: 2, ranges: '' },
  fromAddress: (params) => ({ mode: parseOrganizeMode(params.get('modo')) }),
  fields,
  warning: signedWarning,
  validate: (options, files) => boardProblem(options.mode, boardOf(options, files).items, files.length, options),
  action: ({ mode }) => LABELS[mode].action,
  busyLabel: ({ mode }) => LABELS[mode].busy,
  doneLabel: ({ mode }) => LABELS[mode].done,
  downloadLabel: 'Baixar PDF',
  run: organize,
}
