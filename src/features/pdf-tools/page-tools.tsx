import { useMemo } from 'react'
import { formatPages, parsePages, parseRanges } from '../../core/pdf/page-ranges'
import { UserError } from '../../core/user-error'
import { runPdf } from '../../workers/pdf-client'
import { Field } from '../../components/ui/Field'
import { Input } from '../../components/ui/Input'
import type { KitFile, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pageCount, pagesLabel, type PdfInfo } from './common'
import { PageBoard } from './PageBoard'
import { initialItems, selectPages, selectedPages, toRefs, type PageItem } from './page-items'

/* Ferramentas sobre as páginas de um PDF: todas montam o arquivo novo pela mesma tarefa (`assemble`). */

export interface PageOptions {
  /** A que arquivo `items` pertence. */
  fileId: string
  items: PageItem[]
}

const NO_PAGES: PageOptions = { fileId: '', items: [] }

const startPages = (files: ReadonlyArray<KitFile<PdfInfo>>, options: PageOptions): Partial<PageOptions> | null => {
  const [item] = files
  return item?.info && item.id !== options.fileId ? { fileId: item.id, items: initialItems(item.info.pages.length) } : null
}

const FORM_NOTE = 'Os campos de formulário viraram texto fixo: eles não passam para o PDF novo.'

async function buildPdf(file: File, outputs: Parameters<typeof runPdf<'assemble'>>[1]['outputs'], context: { signal: AbortSignal; onProgress: (value: number) => void }) {
  return runPdf('assemble', { files: [file], outputs }, context)
}

/* Organizar */

function OrganizeWorkspace({ files, options, onChange, busy }: WorkspaceProps<PageOptions, PdfInfo>) {
  const [item] = files
  return item?.info ? <PageBoard file={item.file} info={item.info} items={options.items} onChange={(items) => onChange({ items })} busy={busy} can={{ reorder: true, rotate: true, edit: true }} /> : null
}

export const organize: ToolDefinition<PageOptions, PdfInfo> = {
  id: 'pdf-organize',
  lead: 'Arraste as páginas para mudar a ordem. Gire, duplique, exclua e ponha páginas em branco.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: OrganizeWorkspace,
  hideFileList: true,
  defaults: NO_PAGES,
  onFiles: startPages,
  action: 'Salvar PDF',
  busyLabel: 'Montando o PDF',
  doneLabel: 'PDF organizado',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, ...context }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blobs, flattened } = await buildPdf(file, [toRefs(options.items)], context)
    return { files: blobs.map((blob) => ({ name: `${baseName(file)}-organizado.pdf`, blob })), details: [{ label: 'Páginas', value: pagesLabel(options.items.length) }], notes: flattened ? [FORM_NOTE] : [] }
  },
}

/* Girar */

function RotateWorkspace({ files, options, onChange, busy }: WorkspaceProps<PageOptions, PdfInfo>) {
  const [item] = files
  return item?.info ? <PageBoard file={item.file} info={item.info} items={options.items} onChange={(items) => onChange({ items })} busy={busy} can={{ rotate: true }} /> : null
}

export const rotate: ToolDefinition<PageOptions, PdfInfo> = {
  id: 'pdf-rotate',
  lead: 'Gire todas as páginas ou só as que estão na posição errada.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: RotateWorkspace,
  hideFileList: true,
  defaults: NO_PAGES,
  onFiles: startPages,
  validate: (options) => (options.items.some((item) => item.rotation !== 0) ? null : 'Gire pelo menos uma página.'),
  action: 'Salvar PDF',
  busyLabel: 'Girando as páginas',
  doneLabel: 'Páginas giradas',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, ...context }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blobs } = await buildPdf(file, [toRefs(options.items)], context)
    const turned = options.items.filter((item) => item.rotation !== 0).length
    return { files: blobs.map((blob) => ({ name: `${baseName(file)}-girado.pdf`, blob })), details: [{ label: 'Giradas', value: pagesLabel(turned) }] }
  },
}

/* Extrair e excluir: marcar nas miniaturas ou escrever os números */

function SelectWorkspace({ files, options, onChange, busy, selection }: WorkspaceProps<PageOptions, PdfInfo> & { selection: 'keep' | 'remove' }) {
  const [item] = files
  const written = useMemo(() => formatPages(selectedPages(options.items)), [options.items])
  if (!item?.info) return null
  const total = item.info.pages.length
  return (
    <div className="grid gap-4">
      <Field label={selection === 'keep' ? 'Páginas a extrair' : 'Páginas a excluir'} hint="Toque nas miniaturas ou escreva, como 1-3, 5, 8-.">
        {(control) => (
          <Input
            {...control}
            key={written}
            defaultValue={written}
            disabled={busy}
            autoComplete="off"
            onBlur={(event) => {
              const result = parsePages(event.currentTarget.value, total)
              if (event.currentTarget.value.trim() === '') onChange({ items: selectPages(options.items, new Set()) })
              else if (result.ok) onChange({ items: selectPages(options.items, new Set(result.pages)) })
            }}
          />
        )}
      </Field>
      <PageBoard file={item.file} info={item.info} items={options.items} onChange={(items) => onChange({ items })} busy={busy} can={{ select: true }} selection={selection} />
    </div>
  )
}

interface ExtractOptions extends PageOptions {
  separate: boolean
}

export const extract: ToolDefinition<ExtractOptions, PdfInfo> = {
  id: 'pdf-extract-pages',
  lead: 'Escolha as páginas que quer guardar num PDF novo.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: (props) => <SelectWorkspace {...props} onChange={props.onChange as (changes: Partial<PageOptions>) => void} selection="keep" />,
  hideFileList: true,
  defaults: { ...NO_PAGES, separate: false },
  onFiles: startPages,
  fields: [{ type: 'toggle', key: 'separate', label: 'Um PDF para cada página' }],
  validate: (options) => (options.items.some((item) => item.selected) ? null : 'Marque pelo menos uma página.'),
  action: 'Extrair páginas',
  busyLabel: 'Extraindo páginas',
  doneLabel: 'Páginas extraídas',
  async run({ files, options, ...context }): Promise<RunResult> {
    const { file } = firstFile(files)
    const refs = toRefs(options.items.filter((item) => item.selected))
    const { blobs, flattened } = await buildPdf(file, options.separate ? refs.map((ref) => [ref]) : [refs], context)
    const base = baseName(file)
    return {
      files: blobs.map((blob, index) => ({ name: options.separate ? `${base}-pagina-${(refs[index]?.page ?? index) + 1}.pdf` : `${base}-paginas.pdf`, blob })),
      zipName: `${base}-paginas.zip`,
      details: [{ label: 'Páginas', value: pagesLabel(refs.length) }],
      notes: flattened ? [FORM_NOTE] : [],
    }
  },
}

export const remove: ToolDefinition<PageOptions, PdfInfo> = {
  id: 'pdf-delete-pages',
  lead: 'Marque as páginas que devem sair. As outras continuam como estão.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: (props) => <SelectWorkspace {...props} selection="remove" />,
  hideFileList: true,
  defaults: NO_PAGES,
  onFiles: startPages,
  validate(options) {
    const leaving = options.items.filter((item) => item.selected).length
    if (leaving === 0) return 'Marque pelo menos uma página.'
    return leaving === options.items.length ? 'Pelo menos uma página precisa ficar.' : null
  },
  action: 'Excluir páginas',
  busyLabel: 'Excluindo páginas',
  doneLabel: 'Páginas excluídas',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, ...context }): Promise<RunResult> {
    const { file } = firstFile(files)
    const kept = options.items.filter((item) => !item.selected)
    const { blobs, flattened } = await buildPdf(file, [toRefs(kept)], context)
    return { files: blobs.map((blob) => ({ name: `${baseName(file)}-sem-paginas.pdf`, blob })), details: [{ label: 'Páginas', value: `Ficaram ${pagesLabel(kept.length)}` }], notes: flattened ? [FORM_NOTE] : [] }
  },
}

/* Dividir */

interface SplitOptions {
  mode: 'every' | 'ranges' | 'half'
  every: number
  ranges: string
}

function splitPlan(options: SplitOptions, total: number): number[][] {
  if (options.mode === 'ranges') {
    const result = parseRanges(options.ranges, total)
    if (!result.ok) throw new UserError(result.message)
    return result.ranges
  }
  const step = options.mode === 'half' ? Math.ceil(total / 2) : options.every
  const all = Array.from({ length: total }, (_, index) => index + 1)
  return Array.from({ length: Math.ceil(total / step) }, (_, index) => all.slice(index * step, (index + 1) * step))
}

export const split: ToolDefinition<SplitOptions, PdfInfo> = {
  id: 'pdf-split',
  lead: 'Separe um PDF em vários: a cada tantas páginas ou nos intervalos que você escrever.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  defaults: { mode: 'every', every: 1, ranges: '' },
  fields: ({ files: [item] }) => [
    {
      type: 'select',
      key: 'mode',
      label: 'Como dividir',
      options: [
        { value: 'every', label: 'A cada tantas páginas' },
        { value: 'ranges', label: 'Nos intervalos que eu escrever' },
        { value: 'half', label: 'Ao meio' },
      ],
    },
    { type: 'number', key: 'every', label: 'Páginas em cada arquivo', min: 1, max: Math.max(1, pageCount(item)), when: (options) => options.mode === 'every' },
    { type: 'text', key: 'ranges', label: 'Intervalos', placeholder: '1-3, 4-10, 11-', when: (options) => options.mode === 'ranges', hint: `Cada intervalo, separado por vírgula, vira um PDF. Este tem ${pagesLabel(pageCount(item))}.` },
  ],
  validate(options, [item]) {
    const total = pageCount(item)
    if (total < 2) return 'Este PDF tem só 1 página.'
    if (options.mode === 'every') return options.every >= total ? 'Com esse número, o PDF não se divide.' : null
    const result = options.mode === 'ranges' ? parseRanges(options.ranges, total) : null
    return result && !result.ok ? result.message : null
  },
  action: 'Dividir PDF',
  busyLabel: 'Dividindo o PDF',
  doneLabel: 'PDF dividido',
  async run({ files, options, ...context }): Promise<RunResult> {
    const item = firstFile(files)
    const plan = splitPlan(options, pageCount(item))
    const { blobs, flattened } = await buildPdf(item.file, plan.map((pages) => pages.map((page) => ({ file: 0, page: page - 1 }))), context)
    const base = baseName(item.file)
    return {
      files: blobs.map((blob, index) => ({ name: `${base}-${formatPages(plan[index] ?? []).replaceAll(', ', '_') || index + 1}.pdf`, blob })),
      zipName: `${base}-dividido.zip`,
      details: [{ label: 'Arquivos', value: `${blobs.length} arquivos` }],
      notes: flattened ? [FORM_NOTE] : [],
    }
  },
}

/* Unir */

export const merge: ToolDefinition<object, PdfInfo> = {
  id: 'pdf-merge',
  lead: 'Junte vários PDFs num arquivo só, na ordem da lista.',
  input: { ...PDF_INPUT, max: 30, min: 2, ordered: true },
  inspect: inspectPdf,
  defaults: {},
  action: 'Unir PDFs',
  busyLabel: 'Unindo os PDFs',
  doneLabel: 'PDFs unidos',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }): Promise<RunResult> {
    const refs = files.flatMap((item, file) => Array.from({ length: pageCount(item) }, (_, page) => ({ file, page })))
    const { blobs, flattened } = await runPdf('assemble', { files: files.map((item) => item.file), outputs: [refs] }, { signal, onProgress })
    return {
      files: blobs.map((blob) => ({ name: `${baseName(firstFile(files).file)}-unido.pdf`, blob })),
      details: [
        { label: 'Arquivos', value: `${files.length} PDFs` },
        { label: 'Páginas', value: pagesLabel(refs.length) },
      ],
      notes: flattened ? [FORM_NOTE] : [],
    }
  },
}
