import { runPdf } from '../../workers/pdf-client'
import type { PdfMetadata } from '../../workers/pdf/security'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'
import { CompressResult, type CompressExtra } from './compress/CompressResult'

/* Ferramentas sobre o PDF inteiro: comprimir, reparar e metadados. */

/* Comprimir */

interface CompressOptions {
  level: 'light' | 'medium' | 'strong'
}

const LEVEL_HINTS: Record<CompressOptions['level'], string> = {
  light: 'Imagens quase iguais. Para imprimir.',
  medium: 'Bom equilíbrio. Para ler na tela e enviar por e-mail.',
  strong: 'O menor tamanho, com perda visível nas fotos.',
}

export const compress: ToolDefinition<CompressOptions, PdfInfo> = {
  id: 'pdf-compress',
  lead: 'Diminua o PDF: as imagens de dentro são otimizadas e o texto continua nítido e selecionável.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { level: 'medium' },
  fields: [
    {
      type: 'segmented',
      key: 'level',
      label: 'Compressão',
      columns: 3,
      options: [
        { value: 'light', label: 'Leve' },
        { value: 'medium', label: 'Média' },
        { value: 'strong', label: 'Forte' },
      ],
      hint: ({ level }) => LEVEL_HINTS[level],
    },
  ],
  action: 'Comprimir PDF',
  busyLabel: 'Comprimindo o PDF',
  doneLabel: 'PDF comprimido',
  downloadLabel: 'Baixar PDF',
  ResultPreview: CompressResult,
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, images, kept } = await runPdf('compress', { file, level: options.level }, { signal, onProgress })
    return {
      files: [{ name: kept ? file.name : `${baseName(file)}-comprimido.pdf`, blob }],
      beforeBytes: file.size,
      details: images > 0 ? [{ label: 'Imagens', value: images === 1 ? '1 imagem otimizada' : `${images} imagens otimizadas` }] : [],
      notes: kept ? ['Este PDF já está enxuto: nada do que dá para fazer o deixaria menor. O arquivo original foi mantido.'] : [],
      extra: { kept } satisfies CompressExtra,
    }
  },
}

/* Reparar */

export const repair: ToolDefinition<object, unknown> = {
  id: 'pdf-repair',
  lead: 'Reconstrua a estrutura de um PDF que não abre ou abre com erros.',
  input: PDF_INPUT,
  defaults: {},
  caveat: 'O que se perdeu do arquivo (por exemplo, um download pela metade) não volta: recupera-se o que ainda está nele.',
  action: 'Reparar PDF',
  busyLabel: 'Reparando o PDF',
  doneLabel: 'PDF reparado',
  downloadLabel: 'Baixar PDF',
  async run({ files, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, pages, problems } = await runPdf('repair', { file }, { signal, onProgress })
    return {
      files: [{ name: `${baseName(file)}-reparado.pdf`, blob }],
      details: [{ label: 'Páginas', value: pagesLabel(pages) }],
      notes: problems > 0 ? ['O arquivo tinha erros, que foram corrigidos. Confira as páginas: alguma pode ter vindo incompleta.'] : ['Nenhum erro de estrutura foi encontrado neste PDF. Ele foi regravado mesmo assim.'],
    }
  },
}

/* Metadados */

interface MetadataOptions {
  fileId: string
  mode: 'remove' | 'edit'
  title: string
  author: string
  subject: string
  keywords: string
}

const KEY_LABELS: Record<string, string> = { Title: 'Título', Author: 'Autor', Subject: 'Assunto', Keywords: 'Palavras-chave', Creator: 'Criado com', Producer: 'Gerado por', CreationDate: 'Criado em', ModDate: 'Alterado em' }

/** "D:20260131120000-03'00'" → "31/01/2026 12:00". */
function readable(key: string, value: string): string {
  const match = /^D:(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?/.exec(value)
  if (!match || !key.endsWith('Date')) return value
  return `${match[3]}/${match[2]}/${match[1]}${match[4] ? ` ${match[4]}:${match[5] ?? '00'}` : ''}`
}

function MetadataWorkspace({ files }: WorkspaceProps<MetadataOptions, PdfMetadata>) {
  const [item] = files
  if (!item?.info) return null
  const { entries, xmp } = item.info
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

export const metadata: ToolDefinition<MetadataOptions, PdfMetadata> = {
  id: 'pdf-metadata',
  lead: 'Veja o que o PDF conta sobre você: autor, programa usado, datas. E remova ou corrija.',
  input: PDF_INPUT,
  inspect: async (file, _kind, signal) => ({ info: await runPdf('readMetadata', { file }, { signal }) }),
  Workspace: MetadataWorkspace,
  defaults: { fileId: '', mode: 'remove', title: '', author: '', subject: '', keywords: '' },
  onFiles([item], options) {
    if (!item?.info || item.id === options.fileId) return null
    const value = (key: string) => item.info?.entries.find((entry) => entry.key === key)?.value ?? ''
    return { fileId: item.id, title: value('Title'), author: value('Author'), subject: value('Subject'), keywords: value('Keywords') }
  },
  fields: [
    {
      type: 'segmented',
      key: 'mode',
      label: 'O que fazer',
      options: [
        { value: 'remove', label: 'Remover tudo' },
        { value: 'edit', label: 'Corrigir' },
      ],
    },
    { type: 'text', key: 'title', label: 'Título', when: (o) => o.mode === 'edit' },
    { type: 'text', key: 'author', label: 'Autor', when: (o) => o.mode === 'edit' },
    { type: 'text', key: 'subject', label: 'Assunto', when: (o) => o.mode === 'edit' },
    { type: 'text', key: 'keywords', label: 'Palavras-chave', when: (o) => o.mode === 'edit', hint: 'Separadas por vírgula.' },
  ],
  action: 'Salvar PDF',
  busyLabel: 'Regravando o PDF',
  doneLabel: 'Metadados atualizados',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const blob = await runPdf('writeMetadata', { file, mode: options.mode, title: options.title, author: options.author, subject: options.subject, keywords: options.keywords }, { signal, onProgress })
    return { files: [{ name: `${baseName(file)}-${options.mode === 'remove' ? 'sem-metadados' : 'metadados'}.pdf`, blob }] }
  },
}
