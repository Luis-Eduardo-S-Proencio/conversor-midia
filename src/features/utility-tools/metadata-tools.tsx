import { Eraser, MapPin, Save } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Icon } from '../../components/ui/Icon'
import { PDF_LIMITS } from '../../core/document/inspect'
import { IMAGE_KINDS, kindList, type FileKind } from '../../core/file-kind'
import { safeBaseName } from '../../core/file-name'
import { formatBytes, formatDimensions } from '../../core/format'
import type { PhotoMetadata } from '../../core/image/exif'
import { UserError } from '../../core/user-error'
import { runImageTool } from '../../workers/image-tools-client'
import { runPdf } from '../../workers/pdf-client'
import type { PdfMetadata } from '../../workers/pdf/security'
import type { FieldSpec, InputSpec, Inspected, KitFile, Label, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'

/*
 * Metadados: o que fotos e PDFs guardam sobre quem os fez (lugar, data, câmera, autor), para ver e tirar. Reúne o
 * Metadados da foto e o Metadados do PDF: o arquivo aberto diz qual dos dois vale. Os endereços de antes pedem o
 * tipo (`?tipo=imagem`, `?tipo=pdf`), que só muda os textos antes de abrir.
 */

type Source = 'image' | 'pdf'

type MetadataInfo = ({ source: 'image' } & PhotoMetadata & { width: number; height: number }) | ({ source: 'pdf' } & PdfMetadata)

interface MetadataOptions {
  /** O que o endereço pediu, antes de abrir o arquivo. */
  expected: Source | ''
  /** O PDF cujos dados estão nos campos: outro PDF aberto traz os dele. */
  fileId: string
  mode: 'remove' | 'edit'
  title: string
  author: string
  subject: string
  keywords: string
}

const IMAGE_BYTES = 50 * 1024 * 1024
const MAX_IMAGES = 20

const sourceOfKind = (kind: FileKind): Source => (kind === 'pdf' ? 'pdf' : 'image')

/** O que está aberto: fotos, um PDF, os dois (`mixed`) ou, sem nada, o que o endereço pediu. */
export function metadataSource(kinds: readonly FileKind[], expected: Source | ''): Source | 'mixed' | null {
  const sources = new Set(kinds.map(sourceOfKind))
  if (sources.size > 1) return 'mixed'
  const [only] = sources
  return only ?? (expected || null)
}

const sourceOf = (options: MetadataOptions, files: ReadonlyArray<KitFile<MetadataInfo>>) =>
  metadataSource(
    files.map((item) => item.kind),
    options.expected,
  )

interface Texts {
  lead: string
  caveat: string
  action: string
  busy: string
  done: string
  download?: string
}

const TEXTS: Record<Source, Texts> = {
  image: {
    lead: 'Veja o que a foto conta (lugar, data, câmera) e remova tudo, sem perder qualidade.',
    caveat: 'Em JPG, PNG e WEBP os pixels não são tocados. HEIC, AVIF, GIF, BMP e TIFF são regravados em JPG ou PNG.',
    action: 'Remover metadados',
    busy: 'Removendo',
    done: 'Metadados removidos',
  },
  pdf: {
    lead: 'Veja o que o PDF conta sobre você: autor, programa usado, datas. E remova ou corrija.',
    caveat: '',
    action: 'Salvar PDF',
    busy: 'Regravando o PDF',
    done: 'Metadados atualizados',
    download: 'Baixar PDF',
  },
}

const GENERAL: Texts = {
  lead: 'Veja o que fotos e PDFs contam sobre você (lugar, data, câmera, autor) e remova. Abra fotos ou um PDF.',
  caveat: '',
  action: 'Remover metadados',
  busy: 'Removendo',
  done: 'Metadados removidos',
}

const textsOf = (options: MetadataOptions, files: ReadonlyArray<KitFile<MetadataInfo>>): Texts => {
  const source = sourceOf(options, files)
  return source === 'image' || source === 'pdf' ? TEXTS[source] : GENERAL
}

const text = (pick: (texts: Texts) => string): Label<MetadataOptions, MetadataInfo> => (options, files) => pick(textsOf(options, files))

const INPUT: InputSpec = {
  kinds: [...IMAGE_KINDS, 'pdf'],
  max: MAX_IMAGES,
  // Com um PDF aberto, o próximo arquivo toma o lugar dele.
  maxFor: (open) => (open.includes('pdf') ? 1 : MAX_IMAGES),
  maxBytes: PDF_LIMITS.maxFileBytes,
  noun: { one: 'arquivo', many: 'arquivos' },
  summary: `${kindList(IMAGE_KINDS)} de até ${formatBytes(IMAGE_BYTES)} cada, até ${MAX_IMAGES} de uma vez, ou um PDF de até ${formatBytes(PDF_LIMITS.maxFileBytes)}`,
}

async function inspect(file: File, kind: FileKind, signal: AbortSignal): Promise<Inspected<MetadataInfo>> {
  if (kind === 'pdf') return { info: { source: 'pdf', ...(await runPdf('readMetadata', { file }, { signal })) } }
  if (file.size > IMAGE_BYTES) throw new UserError(`A imagem tem mais de ${formatBytes(IMAGE_BYTES)}, o limite por imagem.`)
  const info = await runImageTool('metadata', { file }, { signal })
  return { info: { source: 'image', ...info }, meta: [{ label: 'Medidas', value: formatDimensions(info.width, info.height) }] }
}

/* Fotos */

const coordinate = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 5, maximumFractionDigits: 5 })

/** `named`: o nome só aparece com várias fotos; com uma, ele já está logo acima, na lista de arquivos. */
function PhotoFacts({ name, info, named }: { name: string; info: PhotoMetadata; named: boolean }) {
  const empty = info.entries.length === 0 && !info.position && info.blocks.length === 0
  return (
    <section aria-label={name} className="grid gap-3 rounded-lg border border-border bg-surface-1 p-4">
      {named && <h3 className="text-sm font-semibold break-all text-fg">{name}</h3>}
      {info.position && (
        <Alert variant="warning" title="Esta foto diz onde foi tirada" live={false}>
          <span className="flex items-center gap-1.5 tabular-nums">
            <Icon icon={MapPin} size="sm" />
            {`Latitude ${coordinate(info.position.latitude)}, longitude ${coordinate(info.position.longitude)}`}
          </span>
        </Alert>
      )}
      {empty ? (
        <p className="text-sm text-fg-muted">Nenhum metadado encontrado nesta imagem.</p>
      ) : (
        <dl className="grid gap-2">
          {[...info.entries, ...info.blocks.map((block) => ({ label: 'Também há', value: block }))].map((entry, index) => (
            <div key={`${entry.label}-${index}`} className="grid gap-0.5 sm:grid-cols-[13rem_minmax(0,1fr)]">
              <dt className="text-sm text-fg-subtle">{entry.label}</dt>
              <dd className="text-sm break-words text-fg">{entry.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

/* PDF */

const KEY_LABELS: Record<string, string> = { Title: 'Título', Author: 'Autor', Subject: 'Assunto', Keywords: 'Palavras-chave', Creator: 'Criado com', Producer: 'Gerado por', CreationDate: 'Criado em', ModDate: 'Alterado em' }

/** "D:20260131120000-03'00'" → "31/01/2026 12:00". */
function readable(key: string, value: string): string {
  const match = /^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(value)
  if (!match || !key.endsWith('Date')) return value
  return `${match[3]}/${match[2]}/${match[1]}${match[4] ? ` ${match[4]}:${match[5] ?? '00'}` : ''}`
}

function PdfFacts({ info: { entries, xmp } }: { info: PdfMetadata }) {
  return (
    <div className="rounded-lg border border-border bg-surface-1 p-4">
      {entries.length === 0 && !xmp ? (
        <p className="text-sm text-fg-muted">Este PDF não guarda título, autor nem datas.</p>
      ) : (
        <dl className="grid gap-3">
          {entries.map((entry) => (
            <div key={entry.key} className="grid gap-0.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="text-sm text-fg-subtle">{KEY_LABELS[entry.key] ?? entry.key}</dt>
              <dd className="text-sm break-words text-fg">{readable(entry.key, entry.value)}</dd>
            </div>
          ))}
          {xmp && (
            <div className="grid gap-0.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="text-sm text-fg-subtle">Bloco XMP</dt>
              <dd className="text-sm text-fg">Presente (repete os dados acima e pode trazer outros)</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  )
}

/** Fotos e PDF juntos não são lidos: a validação explica o que fazer. */
function MetadataWorkspace({ files, options }: WorkspaceProps<MetadataOptions, MetadataInfo>) {
  if (sourceOf(options, files) === 'mixed') return null
  return (
    <div className="grid gap-4">
      {files.map(({ id, file, info }) => {
        if (info?.source === 'pdf') return <PdfFacts key={id} info={info} />
        if (info?.source === 'image') return <PhotoFacts key={id} name={file.name} info={info} named={files.length > 1} />
        return null
      })}
    </div>
  )
}

const editing = (options: MetadataOptions) => options.mode === 'edit'

const PDF_FIELDS: readonly FieldSpec<MetadataOptions>[] = [
  {
    type: 'segmented',
    key: 'mode',
    label: 'O que fazer',
    options: [
      { value: 'remove', label: 'Remover tudo' },
      { value: 'edit', label: 'Corrigir' },
    ],
  },
  { type: 'text', key: 'title', label: 'Título', when: editing },
  { type: 'text', key: 'author', label: 'Autor', when: editing },
  { type: 'text', key: 'subject', label: 'Assunto', when: editing },
  { type: 'text', key: 'keywords', label: 'Palavras-chave', when: editing, hint: 'Separadas por vírgula.' },
]

const parseType = (value: string | null): Source | undefined => (value === 'imagem' ? 'image' : value === 'pdf' ? 'pdf' : undefined)

async function stripImages(files: ReadonlyArray<KitFile<MetadataInfo>>, signal: AbortSignal, onProgress: (value: number) => void): Promise<RunResult> {
  const outputs: RunResult['files'] = []
  let reencoded = 0
  for (const [index, item] of files.entries()) {
    const result = await runImageTool('strip', { file: item.file }, { signal })
    if (result.reencoded) reencoded += 1
    outputs.push({ name: `${safeBaseName(item.file.name, 'imagem')}-limpa.${result.extension}`, blob: result.blob })
    onProgress((index + 1) / files.length)
  }
  return { files: outputs, zipName: 'imagens-sem-metadados.zip', notes: reencoded > 0 ? [`${reencoded === 1 ? '1 imagem foi regravada' : `${reencoded} imagens foram regravadas`}, porque o formato não permite só tirar os dados.`] : [] }
}

async function rewritePdf(file: File, options: MetadataOptions, signal: AbortSignal, onProgress: (value: number) => void): Promise<RunResult> {
  const { mode, title, author, subject, keywords } = options
  const blob = await runPdf('writeMetadata', { file, mode, title, author, subject, keywords }, { signal, onProgress })
  return { files: [{ name: `${safeBaseName(file.name, 'documento')}-${mode === 'remove' ? 'sem-metadados' : 'metadados'}.pdf`, blob }] }
}

export const metadata: ToolDefinition<MetadataOptions, MetadataInfo> = {
  id: 'util-metadata',
  lead: text((texts) => texts.lead),
  input: INPUT,
  inspect,
  Workspace: MetadataWorkspace,
  defaults: { expected: '', fileId: '', mode: 'remove', title: '', author: '', subject: '', keywords: '' },
  fromAddress: (params) => {
    const expected = parseType(params.get('tipo'))
    return expected ? { expected } : {}
  },
  // Os campos de corrigir começam com o que o PDF aberto já tem.
  onFiles([item], options) {
    if (item?.info?.source !== 'pdf' || item.id === options.fileId) return null
    const value = (key: string) => (item.info?.source === 'pdf' ? (item.info.entries.find((entry) => entry.key === key)?.value ?? '') : '')
    return { fileId: item.id, title: value('Title'), author: value('Author'), subject: value('Subject'), keywords: value('Keywords') }
  },
  fields: ({ options, files }) => (files.length > 0 && sourceOf(options, files) === 'pdf' ? PDF_FIELDS : []),
  validate: (options, files) => (sourceOf(options, files) === 'mixed' ? 'Abra só fotos ou só um PDF: os dois juntos não dá.' : null),
  caveat: text((texts) => texts.caveat),
  action: text((texts) => texts.action),
  // O ícone da ferramenta (ⓘ) não combina com a ação.
  actionIconFor: (options, files) => (sourceOf(options, files) === 'pdf' ? Save : Eraser),
  busyLabel: text((texts) => texts.busy),
  doneLabel: text((texts) => texts.done),
  downloadLabel: text((texts) => texts.download ?? 'Baixar'),
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const [first] = files
    if (!first) throw new Error('Nenhum arquivo')
    return first.kind === 'pdf' ? rewritePdf(first.file, options, signal, onProgress) : stripImages(files, signal, onProgress)
  },
}
