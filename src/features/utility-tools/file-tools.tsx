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
import { formatTime } from '../../core/video/time'
import { runImageTool } from '../../workers/image-tools-client'
import { runMedia } from '../../workers/media-tools-client'
import { runPdfReader } from '../../workers/pdf-reader-client'
import { runUtil } from '../../workers/util-client'
import type { ExtractedFile } from '../../workers/util.worker'
import type { InputSpec, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'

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

/* Compactar */

interface ZipOptions {
  name: string
  level: 'deflate' | 'store'
}

export const zip: ToolDefinition<ZipOptions, unknown> = {
  id: 'util-zip',
  lead: 'Junte vários arquivos, de qualquer tipo, num ZIP.',
  input: { ...ANY_INPUT, max: 200 },
  defaults: { name: 'arquivos', level: 'deflate' },
  fields: [
    { type: 'text', key: 'name', label: 'Nome do ZIP', maxLength: 100 },
    {
      type: 'segmented',
      key: 'level',
      label: 'Compressão',
      options: [
        { value: 'deflate', label: 'Comprimir' },
        { value: 'store', label: 'Só juntar' },
      ],
      hint: 'Fotos, vídeos e PDFs já são comprimidos: o ZIP quase não os diminui.',
    },
  ],
  action: 'Criar ZIP',
  busyLabel: 'Compactando',
  doneLabel: 'ZIP pronto',
  downloadLabel: 'Baixar ZIP',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const taken = new Set<string>()
    const entries = files.map(({ file }) => {
      let path = file.name
      for (let copy = 2; taken.has(path.toLowerCase()); copy += 1) path = file.name.replace(/(\.[^.]*)?$/, (extension) => ` (${copy})${extension}`)
      taken.add(path.toLowerCase())
      return { path, data: file as Blob }
    })
    const blob = await runUtil('zip', { entries, ...(options.level === 'store' && { level: 'store' as const }) }, { signal, onProgress })
    return { files: [{ name: `${options.name.trim().replace(/[<>:"/\\|?*]/g, '_') || 'arquivos'}.zip`, blob }], beforeBytes: files.reduce((sum, item) => sum + item.file.size, 0) }
  },
}

/* Extrair */

interface UnzipInfo {
  files: ExtractedFile[]
  skipped: number
}

function UnzipWorkspace({ files: [item] }: WorkspaceProps<object, UnzipInfo>) {
  if (!item?.info) return null
  const { files } = item.info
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

/** Tipo certo para o download: pelo conteúdo, nunca como página que o navegador abriria. */
async function typed(blob: Blob): Promise<Blob> {
  const kind = await detectFileKind(blob)
  const accept = FILE_KINDS[kind].accept.split(',').find((item) => item.includes('/'))
  return new Blob([blob], { type: accept && kind !== 'svg' ? accept : 'application/octet-stream' })
}

export const unzip: ToolDefinition<object, UnzipInfo> = {
  id: 'util-unzip',
  lead: 'Abra um ZIP, veja o que há dentro e baixe só o que precisar. Nada é executado.',
  input: { kinds: ['zip', 'docx', 'xlsx', 'pptx'], maxBytes: 500 * 1024 * 1024, noun: { one: 'ZIP', many: 'ZIPs' } },
  async inspect(file, _kind, signal) {
    const info = await runUtil('unzip', { file }, { signal })
    return { info, meta: [{ label: 'Conteúdo', value: info.files.length === 1 ? '1 arquivo' : `${info.files.length} arquivos` }] }
  },
  Workspace: UnzipWorkspace,
  defaults: {},
  caveat: 'ZIP com senha não é aberto. RAR e 7z também não.',
  validate: (_options, [item]) => ((item?.info?.files.length ?? 0) === 0 ? 'Não há arquivos neste ZIP.' : null),
  action: 'Extrair tudo',
  busyLabel: 'Extraindo',
  doneLabel: 'Arquivos extraídos',
  async run({ files: [item] }): Promise<RunResult> {
    const extracted = item?.info?.files ?? []
    return {
      files: await Promise.all(extracted.map(async ({ path, blob }) => ({ name: path.split('/').at(-1) ?? path, blob: await typed(blob) }))),
      zipName: 'extraidos.zip',
      notes: item?.info && item.info.skipped > 0 ? [`${item.info.skipped === 1 ? '1 item ficou de fora' : `${item.info.skipped} itens ficaram de fora`}, por usar compressão ou nome que não é seguro abrir.`] : [],
    }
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
  lead: 'Converta comprimento, peso, temperatura, área, volume, velocidade, dados e mais.',
  Workspace: UnitsWorkspace,
  defaults: { quantity: 'length', value: '1', from: 'm', to: 'ft' },
  validate: (options) => (parseNumber(options.value) === null ? 'Escreva um número.' : null),
  action: 'Salvar tabela',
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
