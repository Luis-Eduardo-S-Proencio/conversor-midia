import { ArrowDownUp, Download, File as FileIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { saveBlob } from '../../components/tool/download'
import { Button, IconButton } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Icon } from '../../components/ui/Icon'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { FILE_KINDS, detectFileKind, type FileKind } from '../../core/file-kind'
import { formatBytes } from '../../core/format'
import { mediaKindOf } from '../../core/media-kind'
import { QUANTITIES, convertUnit, formatUnit, parseNumber } from '../../core/util/units'
import { UserError, isAbort } from '../../core/user-error'
import { formatTime } from '../../core/video/time'
import { runImageTool } from '../../workers/image-tools-client'
import { runMedia } from '../../workers/media-tools-client'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { runUtil } from '../../workers/util-client'
import type { ExtractedFile } from '../../workers/util.worker'
import type { FieldSpec, InputSpec, Inspected, KitFile, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'

/* Arquivos (informações, ZIP) e unidades. */

const ANY_KINDS = Object.keys(FILE_KINDS) as FileKind[]
const ANY_INPUT: InputSpec = { kinds: ANY_KINDS, maxBytes: 1024 * 1024 * 1024, noun: { one: 'arquivo', many: 'arquivos' }, anyFile: true }

/* Informações do arquivo */

interface FileFacts {
  rows: Array<{ label: string; value: string }>
}

/** Dados próprios do tipo; o que não der para ler só não aparece. */
async function facts(file: File, kind: FileKind, signal: AbortSignal): Promise<FileFacts['rows']> {
  const media = mediaKindOf(kind)
  try {
    if (media === 'image') {
      const info = await runImageTool('metadata', { file }, { signal })
      return [{ label: 'Medidas', value: `${info.width} × ${info.height} px` }, { label: 'Megapixels', value: ((info.width * info.height) / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }, ...info.entries.slice(0, 12), ...(info.position ? [{ label: 'Localização', value: 'Guardada na foto (GPS)' }] : [])]
    }
    if (media === 'video') {
      const info = await runMedia('inspectVideo', { file }, { signal })
      return [
        { label: 'Resolução', value: `${info.width} × ${info.height}` },
        { label: 'Duração', value: formatTime(info.duration) },
        { label: 'Quadros por segundo', value: info.frameRate.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) },
        { label: 'Taxa total', value: `${Math.round(info.bitrate / 1000).toLocaleString('pt-BR')} kbit/s` },
        { label: 'Som', value: info.hasAudio ? 'Sim' : 'Não' },
      ]
    }
    if (media === 'audio') {
      const info = await runMedia('inspectAudio', { file }, { signal })
      return [
        { label: 'Duração', value: formatTime(info.duration) },
        { label: 'Codec', value: info.codec.toUpperCase() },
        { label: 'Taxa', value: `${Math.round(info.bitrate / 1000)} kbit/s` },
        { label: 'Amostragem', value: `${(info.rate / 1000).toLocaleString('pt-BR')} kHz, ${info.channels === 1 ? 'mono' : 'estéreo'}` },
      ]
    }
    if (kind === 'pdf') {
      const info = await runPdfReader('inspect', { file, thumbnail: 0 }, { signal })
      const [first] = info.pages
      return [
        { label: 'Páginas', value: String(info.pages.length) },
        ...(first ? [{ label: 'Tamanho da página', value: `${Math.round((first.width * 25.4) / 72)} × ${Math.round((first.height * 25.4) / 72)} mm` }] : []),
        { label: 'Texto', value: info.hasText ? 'Sim' : 'Não (pode ser escaneado)' },
        { label: 'Formulário', value: info.hasForm ? 'Sim' : 'Não' },
      ]
    }
  } catch (error) {
    if (signal.aborted) throw error
    return [{ label: 'Conteúdo', value: error instanceof Error && error.name === 'UserError' ? error.message : 'Não foi possível ler por dentro.' }]
  }
  return []
}

const extensionOf = (name: string) => (name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : '')
const EXPECTED: Partial<Record<FileKind, readonly string[]>> = { jpeg: ['jpg', 'jpeg', 'jfif'], heic: ['heic', 'heif'], tiff: ['tif', 'tiff'], mp4: ['mp4', 'm4v'], ogg: ['ogg', 'oga', 'opus'], zip: ['zip', 'jar', 'apk', 'epub', 'odt', 'ods', 'odp'] }

function FactsWorkspace({ files: [item] }: WorkspaceProps<object, FileFacts>) {
  if (!item?.info) return null
  return (
    <dl className="grid gap-3 rounded-lg border border-border bg-surface-1 p-4">
      {item.info.rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="grid gap-0.5 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <dt className="text-sm text-fg-subtle">{row.label}</dt>
          <dd className="text-sm break-all text-fg">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export const fileInfo: ToolDefinition<object, FileFacts> = {
  id: 'util-file-info',
  lead: 'Descubra o tipo verdadeiro de um arquivo (mesmo com a extensão errada), os dados dele e a soma de verificação.',
  input: { ...ANY_INPUT, max: 1 },
  async inspect(file, kind, signal) {
    const actual = kind as FileKind
    const extension = extensionOf(file.name)
    const expected = EXPECTED[actual] ?? [actual]
    const [own, hash] = await Promise.all([facts(file, actual, signal), runUtil('hash', { file }, { signal })])
    const rows = [
      { label: 'Nome', value: file.name },
      { label: 'Tipo pelo conteúdo', value: actual === 'unknown' ? 'Não reconhecido' : FILE_KINDS[actual].label },
      ...(actual !== 'unknown' && extension !== '' && !expected.includes(extension) ? [{ label: 'Atenção', value: `A extensão ".${extension}" não combina com o conteúdo.` }] : []),
      { label: 'Tamanho', value: `${formatBytes(file.size)} (${file.size.toLocaleString('pt-BR')} bytes)` },
      { label: 'Alterado em', value: new Date(file.lastModified).toLocaleString('pt-BR') },
      ...own,
      ...(hash ? [{ label: 'SHA-256', value: hash.sha256 }, { label: 'SHA-1', value: hash.sha1 }] : [{ label: 'Soma de verificação', value: 'Arquivo grande demais para calcular aqui (até 512 MB).' }]),
    ]
    return { info: { rows } }
  },
  Workspace: FactsWorkspace,
  hideFileList: true,
  defaults: {},
  action: 'Salvar relatório',
  busyLabel: 'Gerando',
  doneLabel: 'Relatório pronto',
  async run({ files: [item] }): Promise<RunResult> {
    const text = (item?.info?.rows ?? []).map((row) => `${row.label}: ${row.value}`).join('\r\n')
    return { files: [{ name: 'informacoes-do-arquivo.txt', blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) }], text }
  },
}

/*
 * ZIP: juntar arquivos num ZIP (Compactar) ou tirar o que há dentro de um (Extrair, `?modo=extrair`, o endereço do
 * Extrair ZIP de antes). Um ZIP aberto sozinho passa para o Extrair; chegando outros arquivos, volta ao Compactar.
 */

type ZipMode = 'compactar' | 'extrair'

interface ZipOptions {
  mode: ZipMode
  /** O Extrair foi escolhido sozinho, ao abrir um ZIP: outros arquivos que chegam voltam ao Compactar. */
  switched: boolean
  name: string
  level: 'deflate' | 'store'
}

/** O que há dentro do ZIP, ou por que ele não abre (o Compactar guarda o arquivo como está, mesmo assim). */
type ZipContents = { files: ExtractedFile[]; skipped: number } | { problem: string }

/** Os que dá para abrir: o ZIP e os documentos do Office, que são ZIPs por dentro. */
const ZIP_KINDS: readonly FileKind[] = ['zip', 'docx', 'xlsx', 'pptx']
const UNZIP_BYTES = 500 * 1024 * 1024

async function readZip(file: File, kind: FileKind, signal: AbortSignal): Promise<Inspected<ZipContents | null>> {
  if (!ZIP_KINDS.includes(kind)) return { info: null }
  if (file.size > UNZIP_BYTES) return { info: { problem: `O ZIP tem mais de ${formatBytes(UNZIP_BYTES)}, o limite para extrair.` } }
  try {
    const contents = await runUtil('unzip', { file }, { signal })
    return { info: contents, meta: [{ label: 'Conteúdo', value: contents.files.length === 1 ? '1 arquivo' : `${contents.files.length} arquivos` }] }
  } catch (error) {
    if (isAbort(error) || signal.aborted) throw error
    if (!(error instanceof UserError) && import.meta.env.DEV) console.error(error)
    return { info: { problem: error instanceof UserError ? error.message : 'Não foi possível abrir o ZIP.' } }
  }
}

const extracting = (options: ZipOptions) => options.mode === 'extrair'
const compacting = (options: ZipOptions) => options.mode === 'compactar'

const ZIP_FIELDS: readonly FieldSpec<ZipOptions>[] = [
  {
    type: 'segmented',
    key: 'mode',
    label: 'O que fazer',
    options: [
      { value: 'compactar', label: 'Compactar' },
      { value: 'extrair', label: 'Extrair' },
    ],
  },
  { type: 'text', key: 'name', label: 'Nome do ZIP', maxLength: 100, when: compacting },
  {
    type: 'segmented',
    key: 'level',
    label: 'Compressão',
    options: [
      { value: 'deflate', label: 'Comprimir' },
      { value: 'store', label: 'Só juntar' },
    ],
    hint: 'Fotos, vídeos e PDFs já são comprimidos: o ZIP quase não os diminui.',
    when: compacting,
  },
]

const ZIP_TEXTS: Record<ZipMode, { lead: string; caveat: string; action: string; busy: string; done: string; download: string }> = {
  compactar: { lead: 'Junte vários arquivos, de qualquer tipo, num ZIP. Ou abra um ZIP para tirar o que há dentro.', caveat: '', action: 'Criar ZIP', busy: 'Compactando', done: 'ZIP pronto', download: 'Baixar ZIP' },
  extrair: { lead: 'Abra um ZIP, veja o que há dentro e baixe só o que precisar. Nada é executado.', caveat: 'ZIP com senha não é aberto. RAR e 7z também não.', action: 'Extrair tudo', busy: 'Extraindo', done: 'Arquivos extraídos', download: 'Baixar' },
}

const contentsOf = (item: KitFile<ZipContents | null> | undefined) => (item?.info && 'files' in item.info ? item.info : null)

/** No Extrair, o ZIP que não abre fica marcado na lista, com o motivo (no Compactar ele entra como está). */
const zipFileProblem = (item: KitFile<ZipContents | null>, options: ZipOptions): string | null => (options.mode === 'extrair' && item.info && 'problem' in item.info ? item.info.problem : null)

function zipProblem(options: ZipOptions, files: ReadonlyArray<KitFile<ZipContents | null>>): string | null {
  if (options.mode === 'compactar') return null
  const [item] = files
  if (files.length > 1) return 'Extraia um ZIP por vez: deixe só ele aberto, ou escolha Compactar.'
  if (!item || !ZIP_KINDS.includes(item.kind)) return 'Este arquivo não é um ZIP. Para guardá-lo num ZIP, escolha Compactar.'
  if (item.info && 'problem' in item.info) return 'Escolha um ZIP que abra.'
  return contentsOf(item)?.files.length === 0 ? 'Não há arquivos neste ZIP.' : null
}

async function compact(files: ReadonlyArray<KitFile<ZipContents | null>>, options: ZipOptions, signal: AbortSignal, onProgress: (value: number) => void): Promise<RunResult> {
  const taken = new Set<string>()
  const entries = files.map(({ file }) => {
    let path = file.name
    for (let copy = 2; taken.has(path.toLowerCase()); copy += 1) path = file.name.replace(/(\.[^.]*)?$/, (extension) => ` (${copy})${extension}`)
    taken.add(path.toLowerCase())
    return { path, data: file as Blob }
  })
  const blob = await runUtil('zip', { entries, ...(options.level === 'store' && { level: 'store' as const }) }, { signal, onProgress })
  return { files: [{ name: `${options.name.trim().replace(/[<>:"/\\|?*]/g, '_') || 'arquivos'}.zip`, blob }], beforeBytes: files.reduce((sum, item) => sum + item.file.size, 0) }
}

/** Tipo certo para o download: pelo conteúdo, nunca como página que o navegador abriria. */
async function typed(blob: Blob): Promise<Blob> {
  const kind = await detectFileKind(blob)
  const accept = FILE_KINDS[kind].accept.split(',').find((item) => item.includes('/'))
  return new Blob([blob], { type: accept && kind !== 'svg' ? accept : 'application/octet-stream' })
}

async function extract(item: KitFile<ZipContents | null> | undefined): Promise<RunResult> {
  const contents = contentsOf(item)
  const extracted = contents?.files ?? []
  return {
    files: await Promise.all(extracted.map(async ({ path, blob }) => ({ name: path.split('/').at(-1) ?? path, blob: await typed(blob) }))),
    zipName: 'extraidos.zip',
    notes: contents && contents.skipped > 0 ? [`${contents.skipped === 1 ? '1 item ficou de fora' : `${contents.skipped} itens ficaram de fora`}, por usar compressão ou nome que não é seguro abrir.`] : [],
  }
}

/** O que há dentro do ZIP aberto, com o baixar de cada um. Só no Extrair. */
function ZipWorkspace({ files: [item, ...others], options }: WorkspaceProps<ZipOptions, ZipContents | null>) {
  const contents = contentsOf(item)
  if (options.mode !== 'extrair' || others.length > 0 || !contents) return null
  const { files } = contents
  return (
    <ul aria-label="Arquivos dentro do ZIP" className="grid max-h-[60dvh] gap-px overflow-y-auto rounded-lg border border-border bg-border">
      {files.map(({ path, blob }) => {
        const name = path.split('/').at(-1) ?? path
        return (
          <li key={path} className="flex items-center gap-3 bg-surface-1 py-1 pr-1 pl-4">
            <Icon icon={FileIcon} size="sm" className="text-fg-subtle" />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-sm text-fg" title={path}>
                {path}
              </span>
              <span className="text-xs text-fg-subtle tabular-nums">{formatBytes(blob.size)}</span>
            </span>
            <IconButton icon={Download} label={`Baixar ${name}`} tooltipAlign="end" onClick={() => saveBlob(blob, name)} />
          </li>
        )
      })}
    </ul>
  )
}

const parseMode = (value: string | null): ZipMode | undefined => (value === 'extrair' || value === 'compactar' ? value : undefined)

export const zip: ToolDefinition<ZipOptions, ZipContents | null> = {
  id: 'util-zip',
  lead: ({ mode }) => ZIP_TEXTS[mode].lead,
  input: { ...ANY_INPUT, max: 200, hint: `Para extrair, um ZIP de até ${formatBytes(UNZIP_BYTES)}` },
  inspect: readZip,
  Workspace: ZipWorkspace,
  defaults: { mode: 'compactar', switched: false, name: 'arquivos', level: 'deflate' },
  fromAddress: (params) => {
    const mode = parseMode(params.get('modo'))
    return mode ? { mode } : {}
  },
  // Quem abre só um ZIP quer ver o que há dentro; quem junta outros arquivos a ele, compactar.
  onFiles(files, options) {
    const [item] = files
    if (files.length === 1 && item?.kind === 'zip' && compacting(options)) return { mode: 'extrair', switched: true }
    if (files.length > 1 && extracting(options) && options.switched) return { mode: 'compactar', switched: false }
    return null
  },
  fields: ZIP_FIELDS,
  fileProblem: zipFileProblem,
  validate: zipProblem,
  caveat: ({ mode }) => ZIP_TEXTS[mode].caveat,
  action: ({ mode }) => ZIP_TEXTS[mode].action,
  busyLabel: ({ mode }) => ZIP_TEXTS[mode].busy,
  doneLabel: ({ mode }) => ZIP_TEXTS[mode].done,
  downloadLabel: ({ mode }) => ZIP_TEXTS[mode].download,
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    return options.mode === 'extrair' ? extract(files[0]) : compact(files, options, signal, onProgress)
  },
}

/* Unidades */

interface UnitOptions {
  quantity: string
  value: string
  from: string
  to: string
}

function UnitsWorkspace({ options, onChange }: WorkspaceProps<UnitOptions, unknown>) {
  const [copied, setCopied] = useState(false)
  const quantity = QUANTITIES.find((item) => item.id === options.quantity) ?? QUANTITIES[0]
  const units = useMemo(() => (quantity?.units ?? []).map((unit) => ({ value: unit.id, label: unit.label })), [quantity])
  const value = parseNumber(options.value)
  const result = value === null ? '' : formatUnit(convertUnit(options.quantity, value, options.from, options.to))
  return (
    <div className="grid gap-5 rounded-lg border border-border bg-surface-1 p-4 sm:p-6">
      <Field label="Grandeza">
        {(control) => (
          <Select
            {...control}
            options={QUANTITIES.map((item) => ({ value: item.id, label: item.label }))}
            value={options.quantity}
            onChange={(id) => {
              const next = QUANTITIES.find((item) => item.id === id)
              onChange({ quantity: id, from: next?.units[0]?.id ?? '', to: next?.units[2]?.id ?? next?.units[1]?.id ?? '' })
            }}
          />
        )}
      </Field>
      <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="grid gap-3">
          <Field label="De">{(control) => <Select {...control} options={units} value={options.from} onChange={(from) => onChange({ from })} />}</Field>
          <Field label="Valor" error={options.value.trim() !== '' && value === null ? 'Escreva um número.' : undefined}>
            {(control) => <Input {...control} inputMode="decimal" autoComplete="off" value={options.value} onChange={(event) => onChange({ value: event.currentTarget.value })} />}
          </Field>
        </div>
        <IconButton icon={ArrowDownUp} label="Inverter as unidades" onClick={() => onChange({ from: options.to, to: options.from })} />
        <div className="grid gap-3">
          <Field label="Para">{(control) => <Select {...control} options={units} value={options.to} onChange={(to) => onChange({ to })} />}</Field>
          <Field label="Resultado">{(control) => <Input {...control} readOnly value={result} className="font-semibold" />}</Field>
        </div>
      </div>
      <Button
        className="justify-self-start"
        disabled={result === ''}
        onClick={() => {
          void navigator.clipboard.writeText(result).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }}
      >
        {copied ? 'Copiado' : 'Copiar resultado'}
      </Button>
    </div>
  )
}

export const units: ToolDefinition<UnitOptions, unknown> = {
  id: 'util-units',
  disposableResult: true,
  lead: 'Converta comprimento, peso, temperatura, área, volume, velocidade, dados e mais.',
  stageTitle: 'Conversão',
  Workspace: UnitsWorkspace,
  defaults: { quantity: 'length', value: '1', from: 'm', to: 'ft' },
  validate: (options) => (parseNumber(options.value) === null ? 'Escreva um número.' : null),
  // A conversão é na hora: baixar a tabela é um extra, sem o destaque do botão principal.
  action: 'Baixar tabela',
  actionIcon: Download,
  secondaryAction: true,
  busyLabel: 'Gerando',
  doneLabel: 'Tabela pronta',
  async run({ options }): Promise<RunResult> {
    const quantity = QUANTITIES.find((item) => item.id === options.quantity)
    const value = parseNumber(options.value) ?? 0
    const source = quantity?.units.find((unit) => unit.id === options.from)
    const text = (quantity?.units ?? []).map((unit) => `${formatUnit(value)} ${source?.label ?? ''} = ${formatUnit(convertUnit(options.quantity, value, options.from, unit.id))} ${unit.label}`).join('\r\n')
    return { files: [{ name: 'conversao.txt', blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) }], text }
  },
}
