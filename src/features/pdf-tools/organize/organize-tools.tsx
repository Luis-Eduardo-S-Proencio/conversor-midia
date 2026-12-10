import { useMemo } from 'react'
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
  syncBoard,
  toRef,
  type Board,
  type BoardItem,
  type OrganizeMode,
  type SplitChoice,
} from '../../../core/pdf/organize'
import { UserError } from '../../../core/user-error'
import { runPdf } from '../../../workers/pdf-client'
import type { FieldSpec, KitFile, OutputFile, RunResult, ToolDefinition, WorkspaceProps } from '../../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from '../common'
import { PageBoard, type BoardAbilities } from './PageBoard'

/* Organizar PDF: Unir, Dividir, Organizar, Extrair, Excluir e Girar páginas num quadro só, com um modo para cada. */

interface OrganizeOptions extends Board, SplitChoice {
  mode: OrganizeMode
  /** Extrair: um PDF para cada página. */
  separate: boolean
}

const MODE_CHOICES: ReadonlyArray<{ value: OrganizeMode; label: string }> = [
  { value: 'organizar', label: 'Organizar as páginas' },
  { value: 'unir', label: 'Unir PDFs num só' },
  { value: 'dividir', label: 'Dividir em vários PDFs' },
  { value: 'extrair', label: 'Extrair páginas' },
  { value: 'excluir', label: 'Excluir páginas' },
  { value: 'girar', label: 'Girar páginas' },
]

const FULL: BoardAbilities = { reorder: true, rotate: true, edit: true }
const ABILITIES: Record<OrganizeMode, BoardAbilities> = { organizar: FULL, unir: FULL, dividir: FULL, girar: { rotate: true }, extrair: { select: true }, excluir: { select: true } }

const LABELS: Record<OrganizeMode, { action: string; busy: string; done: string }> = {
  organizar: { action: 'Salvar PDF', busy: 'Montando o PDF', done: 'PDF organizado' },
  unir: { action: 'Unir PDFs', busy: 'Unindo os PDFs', done: 'PDFs unidos' },
  dividir: { action: 'Dividir PDF', busy: 'Dividindo o PDF', done: 'PDF dividido' },
  extrair: { action: 'Extrair páginas', busy: 'Extraindo páginas', done: 'Páginas extraídas' },
  excluir: { action: 'Excluir páginas', busy: 'Excluindo páginas', done: 'Páginas excluídas' },
  girar: { action: 'Salvar PDF', busy: 'Girando as páginas', done: 'Páginas giradas' },
}

const FORM_NOTE = 'Os campos de formulário viraram texto fixo: eles não passam para o PDF novo.'

const boardFiles = (files: ReadonlyArray<KitFile<PdfInfo>>) => files.map((item) => ({ id: item.id, pages: item.info?.pages.length ?? 0 }))
const boardOf = (options: OrganizeOptions, files: ReadonlyArray<KitFile<PdfInfo>>) => syncBoard(options, boardFiles(files))

/** Marcar escrevendo as posições ("1-3, 5"), além de tocar nas miniaturas. */
function PagesField({ items, selection, busy, onChange }: { items: readonly BoardItem[]; selection: 'keep' | 'remove'; busy: boolean; onChange: (items: BoardItem[]) => void }) {
  const written = useMemo(() => formatPages(selectedPositions(items)), [items])
  return (
    <Field label={selection === 'keep' ? 'Páginas a extrair' : 'Páginas a excluir'} hint="Toque nas miniaturas ou escreva, como 1-3, 5, 8-.">
      {(control) => (
        <Input
          {...control}
          key={written}
          defaultValue={written}
          disabled={busy}
          autoComplete="off"
          onBlur={(event) => {
            const text = event.currentTarget.value
            const result = parsePages(text, items.length)
            if (text.trim() === '') onChange(selectPositions(items, new Set()))
            else if (result.ok) onChange(selectPositions(items, new Set(result.pages)))
          }}
        />
      )}
    </Field>
  )
}

function OrganizeWorkspace({ files, options, onChange, busy }: WorkspaceProps<OrganizeOptions, PdfInfo>) {
  const board = boardOf(options, files)
  const change = (items: BoardItem[]) => onChange({ items, seen: board.seen })
  const { mode } = options
  const selection = mode === 'excluir' ? 'remove' : 'keep'
  return (
    <div className="grid gap-4">
      <Field label="O que fazer">{(control) => <Select {...control} options={MODE_CHOICES} value={mode} disabled={busy} onChange={(next) => onChange({ mode: next as OrganizeMode })} />}</Field>
      {(mode === 'extrair' || mode === 'excluir') && <PagesField items={board.items} selection={selection} busy={busy} onChange={change} />}
      <PageBoard files={files} items={board.items} onChange={change} busy={busy} can={ABILITIES[mode]} selection={selection} />
    </div>
  )
}

/** Os PDFs que saem, conforme o modo. */
async function organize({ files, options, signal, onProgress }: Parameters<ToolDefinition<OrganizeOptions, PdfInfo>['run']>[0]): Promise<RunResult> {
  const { items } = boardOf(options, files)
  const ids = files.map((item) => item.id)
  const ref = (item: BoardItem) => toRef(item, ids)
  const base = baseName(firstFile(files).file)
  const nameOf = new Map(files.map((item) => [item.id, baseName(item.file)]))
  const build = (outputs: BoardItem[][]) => runPdf('assemble', { files: files.map((item) => item.file), outputs: outputs.map((group) => group.map(ref)) }, { signal, onProgress })
  const named = (blobs: readonly Blob[], name: (index: number) => string): OutputFile[] => blobs.map((blob, index) => ({ name: name(index), blob }))
  const notes = (flattened: boolean) => (flattened ? [FORM_NOTE] : [])

  switch (options.mode) {
    case 'extrair': {
      const marked = items.filter((item) => item.selected)
      const { blobs, flattened } = await build(options.separate ? marked.map((item) => [item]) : [marked])
      const pageName = (item: BoardItem | undefined, index: number) => (item && item.page >= 0 ? `${nameOf.get(item.fileId) ?? base}-pagina-${item.page + 1}.pdf` : `${base}-em-branco-${index + 1}.pdf`)
      return {
        files: named(blobs, (index) => (options.separate ? pageName(marked[index], index) : `${base}-paginas.pdf`)),
        zipName: `${base}-paginas.zip`,
        details: [{ label: 'Páginas', value: pagesLabel(marked.length) }],
        notes: notes(flattened),
      }
    }
    case 'excluir': {
      const kept = items.filter((item) => !item.selected)
      const { blobs, flattened } = await build([kept])
      return { files: named(blobs, () => `${base}-sem-paginas.pdf`), details: [{ label: 'Páginas', value: `Ficaram ${pagesLabel(kept.length)}` }], notes: notes(flattened) }
    }
    case 'dividir': {
      const groups = splitGroups(options, items.length)
      if ('problem' in groups) throw new UserError(groups.problem)
      const { blobs, flattened } = await build(groups.map((group) => group.flatMap((position) => items[position - 1] ?? [])))
      return {
        files: named(blobs, (index) => `${base}-${formatPages(groups[index] ?? []).replaceAll(', ', '_') || index + 1}.pdf`),
        zipName: `${base}-dividido.zip`,
        details: [{ label: 'Arquivos', value: `${blobs.length} arquivos` }],
        notes: notes(flattened),
      }
    }
    case 'girar': {
      const { blobs } = await build([items])
      return { files: named(blobs, () => `${base}-girado.pdf`), details: [{ label: 'Giradas', value: pagesLabel(items.filter((item) => item.rotation !== 0).length) }] }
    }
    case 'unir': {
      const { blobs, flattened } = await build([items])
      return {
        files: named(blobs, () => `${base}-unido.pdf`),
        details: [
          { label: 'Arquivos', value: `${files.length} PDFs` },
          { label: 'Páginas', value: pagesLabel(items.length) },
        ],
        notes: notes(flattened),
      }
    }
    default: {
      const { blobs, flattened } = await build([items])
      return { files: named(blobs, () => `${base}-organizado.pdf`), details: [{ label: 'Páginas', value: pagesLabel(items.length) }], notes: notes(flattened) }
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
        { value: 'every', label: 'A cada tantas páginas' },
        { value: 'ranges', label: 'Nos intervalos que eu escrever' },
        { value: 'half', label: 'Ao meio' },
      ],
    },
    { type: 'number', key: 'every', label: 'Páginas em cada arquivo', min: 1, max: Math.max(1, total), when: (current) => current.split === 'every' },
    { type: 'text', key: 'ranges', label: 'Intervalos', placeholder: '1-3, 4-10, 11-', when: (current) => current.split === 'ranges', hint: `Cada intervalo, separado por vírgula, vira um PDF. Este tem ${pagesLabel(total)}.` },
  ]
}

export const tool: ToolDefinition<OrganizeOptions, PdfInfo> = {
  id: 'pdf-organize',
  lead: 'Junte PDFs, mude a ordem, gire, duplique, extraia ou exclua páginas, ou divida um PDF em vários.',
  // Unir monta um PDF só na memória: vale a soma dos arquivos, não quantos são.
  input: { ...PDF_INPUT, max: 100, maxTotalBytes: 250 * 1024 * 1024, ordered: true },
  inspect: inspectPdf,
  Workspace: OrganizeWorkspace,
  // Com um PDF só, o quadro já mostra tudo; com vários, a lista muda a ordem dos arquivos.
  hideFileList: (files) => files.length <= 1,
  defaults: { ...EMPTY_BOARD, mode: 'organizar', separate: false, split: 'every', every: 1, ranges: '' },
  fromAddress: (params) => ({ mode: parseOrganizeMode(params.get('modo')) }),
  fields,
  validate: (options, files) => boardProblem(options.mode, boardOf(options, files).items, files.length, options),
  action: ({ mode }) => LABELS[mode].action,
  busyLabel: ({ mode }) => LABELS[mode].busy,
  doneLabel: ({ mode }) => LABELS[mode].done,
  downloadLabel: 'Baixar PDF',
  run: organize,
}
