import { IMAGE_KINDS } from '../../core/file-kind'
import { runPdf } from '../../workers/pdf-client'
import type { PdfMetadata } from '../../workers/pdf/security'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'

/* Ferramentas sobre o PDF inteiro: comprimir, reparar, proteger, desbloquear, metadados; e imagens para PDF. */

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
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, images, kept } = await runPdf('compress', { file, level: options.level }, { signal, onProgress })
    return {
      files: [{ name: kept ? file.name : `${baseName(file)}-comprimido.pdf`, blob }],
      beforeBytes: file.size,
      details: images > 0 ? [{ label: 'Imagens', value: images === 1 ? '1 imagem otimizada' : `${images} imagens otimizadas` }] : [],
      notes: kept ? ['Este PDF já está enxuto: nada do que dá para fazer o deixaria menor. O arquivo original foi mantido.'] : [],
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

/* Proteger */

interface ProtectOptions {
  password: string
  confirm: string
  restrict: boolean
  owner: string
  print: 'full' | 'low' | 'none'
  modify: 'all' | 'annotate' | 'form' | 'none'
  extract: boolean
}

export const protect: ToolDefinition<ProtectOptions, PdfInfo> = {
  id: 'pdf-protect',
  lead: 'Ponha senha (criptografia AES de 256 bits) e escolha o que quem abrir pode fazer.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { password: '', confirm: '', restrict: false, owner: '', print: 'full', modify: 'none', extract: false },
  fields: [
    { type: 'text', key: 'password', label: 'Senha para abrir', password: true, maxLength: 120 },
    { type: 'text', key: 'confirm', label: 'Repita a senha', password: true, maxLength: 120, when: (o) => o.password !== '' },
    { type: 'toggle', key: 'restrict', label: 'Limitar impressão e edição' },
    {
      type: 'select',
      key: 'print',
      label: 'Imprimir',
      when: (o) => o.restrict,
      options: [
        { value: 'full', label: 'Permitir' },
        { value: 'low', label: 'Só em baixa qualidade' },
        { value: 'none', label: 'Não permitir' },
      ],
    },
    {
      type: 'select',
      key: 'modify',
      label: 'Editar',
      when: (o) => o.restrict,
      options: [
        { value: 'none', label: 'Não permitir' },
        { value: 'form', label: 'Só preencher formulários' },
        { value: 'annotate', label: 'Comentar e preencher' },
        { value: 'all', label: 'Permitir' },
      ],
    },
    { type: 'toggle', key: 'extract', label: 'Permitir copiar texto e imagens', when: (o) => o.restrict },
    { type: 'text', key: 'owner', label: 'Senha de dono (opcional)', password: true, maxLength: 120, when: (o) => o.restrict, hint: 'Serve para tirar as restrições depois. Sem ela, uma aleatória é usada.' },
  ],
  caveat: 'Guarde a senha: sem ela não há como abrir o arquivo. As restrições de impressão e edição dependem de o leitor de PDF respeitá-las.',
  validate(options) {
    if (options.password === '' && !options.restrict) return 'Escolha uma senha ou limite o que pode ser feito.'
    if (options.password !== '' && options.password.length < 4) return 'Use uma senha com pelo menos 4 caracteres.'
    if (options.password !== options.confirm && options.password !== '') return 'As duas senhas precisam ser iguais.'
    return null
  },
  action: 'Proteger PDF',
  busyLabel: 'Protegendo o PDF',
  doneLabel: 'PDF protegido',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const free = !options.restrict
    const blob = await runPdf(
      'protect',
      { file, password: options.password, owner: options.restrict ? options.owner : '', print: free ? 'full' : options.print, modify: free ? 'all' : options.modify, extract: free || options.extract },
      { signal, onProgress },
    )
    return { files: [{ name: `${baseName(file)}-protegido.pdf`, blob }], message: options.password === '' ? undefined : 'O PDF foi protegido com a senha que você escolheu. Por isso não há prévia: ele só abre com ela.' }
  },
}

/* Desbloquear */

interface UnlockOptions {
  password: string
  authorized: boolean
}

export const unlock: ToolDefinition<UnlockOptions, unknown> = {
  id: 'pdf-unlock',
  lead: 'Tire a senha ou as restrições de um PDF que você tem autorização para abrir.',
  input: PDF_INPUT,
  defaults: { password: '', authorized: false },
  fields: [
    { type: 'text', key: 'password', label: 'Senha do PDF', password: true, maxLength: 120, hint: 'Deixe vazio se ele abre sem senha e só tem restrições de impressão ou edição.' },
    { type: 'toggle', key: 'authorized', label: 'Tenho autorização para remover a proteção deste arquivo' },
  ],
  caveat: 'Esta ferramenta não descobre senhas: é preciso saber a do arquivo.',
  validate: (options) => (options.authorized ? null : 'Confirme que você tem autorização.'),
  action: 'Desbloquear PDF',
  busyLabel: 'Desbloqueando o PDF',
  doneLabel: 'PDF desbloqueado',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstFile(files)
    const { blob, wasProtected } = await runPdf('unlock', { file, password: options.password }, { signal, onProgress })
    return { files: [{ name: `${baseName(file)}-desbloqueado.pdf`, blob }], notes: wasProtected ? [] : ['Este PDF não tinha proteção nenhuma.'] }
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

/* Imagens para PDF */

interface ImagesOptions {
  size: 'image' | 'a4' | 'letter'
  orientation: 'auto' | 'portrait' | 'landscape'
  margin: number
  separate: boolean
}

export const imagesToPdf: ToolDefinition<ImagesOptions, unknown> = {
  id: 'images-to-pdf',
  lead: 'Junte fotos num PDF só, na ordem da lista. O JPG entra como está, sem perder qualidade.',
  input: { kinds: IMAGE_KINDS, max: 60, maxBytes: 50 * 1024 * 1024, noun: { one: 'imagem', many: 'imagens', female: true }, ordered: true },
  inspect: async (file) => ({ info: null, ...(file.type.startsWith('image/') && !/hei[cf]|tiff/.test(file.type) && { thumbnail: file }) }),
  defaults: { size: 'a4', orientation: 'auto', margin: 0, separate: false },
  fields: [
    {
      type: 'select',
      key: 'size',
      label: 'Página',
      options: [
        { value: 'a4', label: 'A4' },
        { value: 'letter', label: 'Carta' },
        { value: 'image', label: 'Do tamanho da imagem' },
      ],
    },
    {
      type: 'segmented',
      key: 'orientation',
      label: 'Posição',
      columns: 3,
      when: (o) => o.size !== 'image',
      options: [
        { value: 'auto', label: 'Automática' },
        { value: 'portrait', label: 'Em pé' },
        { value: 'landscape', label: 'Deitada' },
      ],
    },
    { type: 'slider', key: 'margin', label: 'Margem', min: 0, max: 72, step: 2, format: (v) => `${Math.round((v * 25.4) / 72)} mm` },
    { type: 'toggle', key: 'separate', label: 'Um PDF para cada imagem' },
  ],
  action: 'Criar PDF',
  busyLabel: 'Montando o PDF',
  doneLabel: 'PDF criado',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const settings = { size: options.size, orientation: options.orientation, margin: options.margin }
    if (!options.separate) {
      const blob = await runPdf('imagesToPdf', { files: files.map((item) => item.file), ...settings }, { signal, onProgress })
      return { files: [{ name: `${baseName(firstFile(files).file, 'imagens')}.pdf`, blob }], details: [{ label: 'Páginas', value: pagesLabel(files.length) }] }
    }
    const outputs: RunResult['files'] = []
    for (const [index, item] of files.entries()) {
      outputs.push({ name: `${baseName(item.file, 'imagem')}.pdf`, blob: await runPdf('imagesToPdf', { files: [item.file], ...settings }, { signal }) })
      onProgress((index + 1) / files.length)
    }
    return { files: outputs, zipName: 'imagens-em-pdf.zip' }
  },
}
