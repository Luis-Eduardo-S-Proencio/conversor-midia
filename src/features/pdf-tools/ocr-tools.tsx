import { PDF_LIMITS } from '../../core/document/inspect'
import { IMAGE_KINDS } from '../../core/file-kind'
import { averageConfidence, ocrText, type OcrPage } from '../../core/ocr/words'
import { UserError } from '../../core/user-error'
import { openOcr } from '../../workers/ocr-client'
import { runPdf } from '../../workers/pdf-client'
import { openPdfSession, runPdfReader } from '../../workers/pdf-reader-client'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { FieldSpec, Inspected, InputSpec, KitFile, RunContext, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { baseName, firstFile, inspectPdf, pagesLabel, type PdfInfo } from './common'

/*
 * OCR e extrair conteúdo: reconhecer o texto de PDFs escaneados e fotos (PDF pesquisável, Escaneado para Word)
 * e tirar do PDF o texto, as imagens e as tabelas (eram Extrair texto, Extrair imagens e Extrair tabelas).
 */

/** Nitidez em que as páginas são desenhadas para o reconhecimento. */
const OCR_DPI = 300
const MAX_OCR_PAGES = 100
const MAX_IMAGES = 100
// As fotos viram um PDF só, na memória: vale a soma delas, não quantas são.
const IMAGES_TOTAL_BYTES = 250 * 1024 * 1024

type Info = PdfInfo | null

type OcrMode = 'pesquisavel' | 'word' | 'texto' | 'imagens' | 'tabelas'

const MODES: readonly OcrMode[] = ['pesquisavel', 'word', 'texto', 'imagens', 'tabelas']

/** Os que leem o que o PDF já tem: só com PDF. */
const EXTRACTS: ReadonlySet<OcrMode> = new Set(['texto', 'imagens', 'tabelas'])

interface OcrOptions {
  mode: OcrMode
  /** PDF pesquisável: refazer também as páginas que já têm texto. */
  force: boolean
  /** Extrair texto: "Página 1" antes de cada página. */
  marks: boolean
  /** Extrair imagens: lado mínimo, em pixels. */
  min: '1' | '64' | '256'
  /** Extrair tabelas: separador do CSV. */
  separator: ';' | ',' | '\t'
}

const OCR_INPUT: InputSpec = {
  kinds: ['pdf', ...IMAGE_KINDS],
  max: MAX_IMAGES,
  // Um PDF por vez; o próximo toma o lugar dele. Fotos, várias.
  maxFor: (open) => (open.includes('pdf') ? 1 : MAX_IMAGES),
  maxBytes: PDF_LIMITS.maxFileBytes,
  maxTotalBytes: IMAGES_TOTAL_BYTES,
  noun: { one: 'arquivo', many: 'arquivos' },
  ordered: true,
  hint: `Um PDF (até ${MAX_OCR_PAGES} páginas para reconhecer o texto) ou várias fotos`,
}

async function inspect(file: File, kind: string, signal: AbortSignal): Promise<Inspected<Info>> {
  if (kind === 'pdf') return inspectPdf(file, kind, signal)
  return { info: null, ...(/^image\/(jpeg|png|webp|gif|bmp|avif)$/.test(file.type) && { thumbnail: file }) }
}

const hasImages = (files: ReadonlyArray<Pick<KitFile, 'kind'>>) => files.some((item) => item.kind !== 'pdf')

/** As páginas do PDF aberto; das fotos, a lista. */
function OcrWorkspace(props: WorkspaceProps<OcrOptions, Info>) {
  const [item, ...rest] = props.files
  return item?.kind === 'pdf' && rest.length === 0 ? <PdfWorkspace {...props} /> : null
}

function fields({ files }: { files: ReadonlyArray<KitFile<Info>> }): readonly FieldSpec<OcrOptions>[] {
  const photos = hasImages(files)
  return [
    {
      type: 'select',
      key: 'mode',
      label: 'O que fazer',
      options: [
        { value: 'pesquisavel', label: 'PDF pesquisável' },
        { value: 'word', label: 'Escaneado para Word' },
        { value: 'texto', label: 'Extrair texto', disabled: photos },
        { value: 'imagens', label: 'Extrair imagens', disabled: photos },
        { value: 'tabelas', label: 'Extrair tabelas', disabled: photos },
      ],
      ...(photos && { hint: 'Extrair texto, imagens e tabelas funciona com PDF.' }),
    },
    { type: 'toggle', key: 'force', label: 'Reconhecer também páginas que já têm texto', when: (o) => o.mode === 'pesquisavel' },
    { type: 'toggle', key: 'marks', label: 'Separar as páginas', hint: 'Escreve “Página 1”, “Página 2” antes de cada uma.', when: (o) => o.mode === 'texto' },
    {
      type: 'select',
      key: 'min',
      label: 'Tamanho mínimo',
      when: (o) => o.mode === 'imagens',
      options: [
        { value: '1', label: 'Todas' },
        { value: '64', label: 'A partir de 64 px (sem ícones)' },
        { value: '256', label: 'A partir de 256 px' },
      ],
      hint: 'A figura que se repete nas páginas sai uma vez só. Desenhos em vetor não são imagens e ficam de fora.',
    },
    {
      type: 'select',
      key: 'separator',
      label: 'Separador',
      when: (o) => o.mode === 'tabelas',
      options: [
        { value: ';', label: 'Ponto e vírgula (Excel em português)' },
        { value: ',', label: 'Vírgula' },
        { value: '\t', label: 'Tabulação' },
      ],
    },
  ]
}

function validate(options: OcrOptions, files: ReadonlyArray<KitFile<Info>>): string | null {
  const pdfs = files.filter((item) => item.kind === 'pdf')
  if (pdfs.length > 0 && files.length > 1) return 'Use um PDF só, ou só imagens.'
  if (EXTRACTS.has(options.mode)) return pdfs.length === 0 && files.length > 0 ? 'Extrair texto, imagens e tabelas funciona com PDF. Para ler o texto de fotos, use PDF pesquisável ou Escaneado para Word.' : null
  const pages = pdfs[0]?.info?.pages.length ?? 0
  return pages > MAX_OCR_PAGES ? `O reconhecimento vai até ${MAX_OCR_PAGES} páginas. Divida o PDF antes.` : null
}

interface Recognized {
  pages: Array<{ ocr: OcrPage | null; width?: number; height?: number }>
  skipped: number
}

type Context = Pick<RunContext<OcrOptions, Info>, 'files' | 'options' | 'signal' | 'onProgress'>

/** Reconhece página por página, uma de cada vez na memória. `force` refaz também as que já têm texto. */
async function recognize({ files, signal, onProgress }: Context, force: boolean): Promise<Recognized> {
  const ocr = openOcr()
  const reader = openPdfSession()
  try {
    const [first] = files
    if (first?.kind === 'pdf') {
      const { pages: boxes } = await reader.call('open', { file: first.file }, { signal })
      const texts = force ? [] : await runPdfReader('text', { file: first.file }, { signal }).catch(() => [])
      const pages: Recognized['pages'] = []
      let skipped = 0
      for (const [index, box] of boxes.entries()) {
        signal.throwIfAborted()
        if ((texts[index] ?? '').replace(/\s/g, '').length > 20) {
          skipped += 1
          pages.push({ ocr: null })
          continue
        }
        const image = await reader.call('render', { page: index + 1, side: Math.min(4200, (Math.max(box.width, box.height) * OCR_DPI) / 72) }, { signal })
        const result = await ocr.call('recognize', { image }, { signal, onProgress: (value) => onProgress((index + value) / boxes.length) })
        pages.push({ ocr: result, width: box.width, height: box.height })
        onProgress((index + 1) / boxes.length)
      }
      return { pages, skipped }
    }
    const pages: Recognized['pages'] = []
    for (const [index, item] of files.entries()) {
      signal.throwIfAborted()
      pages.push({ ocr: await ocr.call('recognize', { image: item.file }, { signal, onProgress: (value) => onProgress((index + value) / files.length) }) })
    }
    return { pages, skipped: 0 }
  } finally {
    ocr.dispose()
    reader.dispose()
  }
}

function quality(pages: Recognized['pages']): string[] {
  const read = pages.flatMap((page) => (page.ocr ? [page.ocr] : []))
  const blank = read.filter((page) => page.words.length === 0).length
  const confidence = averageConfidence(read)
  return [
    ...(read.length > 0 && confidence > 0 && confidence < 75 ? ['O reconhecimento teve dúvidas em várias palavras: confira o texto. Imagens mais nítidas, em pé e bem iluminadas dão resultado melhor.'] : []),
    ...(blank > 0 ? [`${blank === 1 ? 'Em 1 página' : `Em ${blank} páginas`} nenhum texto foi reconhecido.`] : []),
  ]
}

/** PDF pesquisável: a página continua igual, com o texto reconhecido por baixo; e o texto em TXT. */
async function searchable(context: Context): Promise<RunResult> {
  const { files, options, signal } = context
  const first = firstFile(files)
  const { pages, skipped } = await recognize(context, options.force)
  const read = pages.flatMap((page) => (page.ocr ? [page.ocr] : []))
  if (read.length === 0) throw new UserError('Todas as páginas já têm texto: o PDF já é pesquisável. Para refazer, ligue a opção de reconhecer também essas páginas.')
  const blob = await runPdf('addTextLayer', { source: first.kind === 'pdf' ? { kind: 'pdf', file: first.file } : { kind: 'images', files: files.map((item) => item.file) }, pages: pages.map((page) => page.ocr) }, { signal })
  const text = read.map(ocrText).join('\n\n')
  const base = baseName(first.file)
  return {
    files: [
      { name: `${base}-pesquisavel.pdf`, blob },
      { name: `${base}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) },
    ],
    zipName: `${base}-ocr.zip`,
    details: [{ label: 'Páginas', value: `${pagesLabel(read.length)} reconhecidas` }],
    notes: [...quality(pages), ...(skipped > 0 ? [`${pagesLabel(skipped)} já ${skipped === 1 ? 'tinha' : 'tinham'} texto e ${skipped === 1 ? 'ficou' : 'ficaram'} como ${skipped === 1 ? 'estava' : 'estavam'}.`] : [])],
  }
}

/** Escaneado para Word: parágrafos e colunas reconstruídos a partir do reconhecimento. */
async function scanToWord(context: Context): Promise<RunResult> {
  const { files, signal } = context
  const first = firstFile(files)
  const { pages } = await recognize(context, true)
  const ocr = openOcr()
  try {
    const { blob } = await ocr.call('toDocx', { pages: pages.flatMap(({ ocr: page, width, height }) => (page ? [{ ocr: page, width, height }] : [])) }, { signal })
    return {
      files: [{ name: `${baseName(first.file)}.docx`, blob }],
      text: pages.flatMap((page) => (page.ocr ? [ocrText(page.ocr)] : [])).join('\n\n'),
      details: [{ label: 'Páginas', value: pagesLabel(pages.length) }],
      notes: quality(pages),
    }
  } finally {
    ocr.dispose()
  }
}

async function extractText({ files, options, signal, onProgress }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const pages = await runPdfReader('text', { file }, { signal, onProgress })
  const text = pages.map((page, index) => (options.marks ? `Página ${index + 1}\n\n${page}` : page)).join('\n\n')
  const words = text.split(/\s+/).filter(Boolean).length
  const blank = pages.filter((page) => page.trim() === '').length
  return {
    files: [{ name: `${baseName(file)}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }) }],
    text,
    details: [{ label: 'Palavras', value: `${words.toLocaleString('pt-BR')} palavras` }],
    notes: blank > 0 ? [`${blank === 1 ? '1 página não tem' : `${blank} páginas não têm`} texto (podem ser imagens escaneadas: use o PDF pesquisável).`] : [],
  }
}

async function extractImages({ files, options, signal, onProgress }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const result = await runPdfReader('images', { file, name: file.name, minSide: Number(options.min) }, { signal, onProgress })
  if (result.files.length === 0) throw new UserError('Nenhuma imagem desse tamanho foi encontrada neste PDF.')
  return {
    files: result.files,
    zipName: `${baseName(file)}-imagens.zip`,
    details: [{ label: 'Imagens', value: result.files.length === 1 ? '1 imagem' : `${result.files.length} imagens` }],
    notes: result.unreadable > 0 ? [`${result.unreadable === 1 ? '1 imagem não pôde ser lida' : `${result.unreadable} imagens não puderam ser lidas`}.`] : [],
  }
}

async function extractTables({ files, options, signal, onProgress }: Context): Promise<RunResult> {
  const { file } = firstFile(files)
  const tables = await runPdfReader('toCsv', { file, name: file.name, separator: options.separator }, { signal, onProgress })
  if (tables.length === 0) throw new UserError('Nenhuma tabela foi encontrada neste PDF. Se ele é escaneado, reconheça o texto antes, em PDF pesquisável.')
  return {
    files: tables,
    zipName: `${baseName(file)}-tabelas.zip`,
    details: [{ label: 'Tabelas', value: tables.length === 1 ? '1 tabela' : `${tables.length} tabelas` }],
    ...(tables.length === 1 && tables[0] && { text: (await tables[0].blob.text()).replace('﻿', '') }),
  }
}

const CAVEAT = 'Reconhece texto impresso em português. Letra de mão, páginas tortas ou de cabeça para baixo e fotos escuras dão resultado ruim.'

interface ModeTexts {
  lead: string
  caveat: string
  action: string
  busy: string
  done: string
  download: string
  run: (context: Context) => Promise<RunResult>
}

const MODE: Record<OcrMode, ModeTexts> = {
  pesquisavel: {
    lead: 'Reconheça o texto de PDFs escaneados ou fotos. A página continua igual, e o texto passa a ser pesquisável e copiável.',
    caveat: `${CAVEAT} Na primeira vez, o reconhecedor (cerca de 4 MB) é baixado.`,
    action: 'Reconhecer texto',
    busy: 'Reconhecendo o texto',
    done: 'PDF pesquisável pronto',
    download: 'Baixar PDF',
    run: searchable,
  },
  word: {
    lead: 'Transforme páginas escaneadas ou fotos num documento do Word com texto editável.',
    caveat: `${CAVEAT} Parágrafos e colunas alinhadas são reconstruídos; imagens, cores e negrito não. Para PDF que já tem texto, use o PDF para Word, em Converter PDF.`,
    action: 'Converter para Word',
    busy: 'Reconhecendo o texto',
    done: 'Documento pronto',
    download: 'Baixar Word',
    run: scanToWord,
  },
  texto: {
    lead: 'Leve o texto do PDF, na ordem de leitura, para copiar ou baixar em TXT.',
    caveat: '',
    action: 'Extrair texto',
    busy: 'Lendo o texto',
    done: 'Texto extraído',
    download: 'Baixar TXT',
    run: extractText,
  },
  imagens: {
    lead: 'Salve as fotos e figuras que estão dentro do PDF, na resolução em que foram guardadas.',
    caveat: '',
    action: 'Extrair imagens',
    busy: 'Procurando imagens',
    done: 'Imagens extraídas',
    download: 'Baixar',
    run: extractImages,
  },
  tabelas: {
    lead: 'Cada tabela do PDF num arquivo CSV, que abre no Excel, no Google Planilhas e em outros programas.',
    caveat: 'O PDF guarda só o desenho das tabelas. Para uma planilha formatada, use o PDF para Excel, em Converter PDF.',
    action: 'Extrair tabelas',
    busy: 'Procurando tabelas',
    done: 'Tabelas extraídas',
    download: 'Baixar',
    run: extractTables,
  },
}

/** `?modo=` dos endereços antigos: Escaneado para Word e os três Extrair (sem modo, o PDF pesquisável). */
const parseMode = (value: string | null): OcrMode | undefined => MODES.find((mode) => mode === value)

export const tool: ToolDefinition<OcrOptions, Info> = {
  id: 'pdf-ocr',
  lead: ({ mode }) => MODE[mode].lead,
  input: OCR_INPUT,
  inspect,
  Workspace: OcrWorkspace,
  defaults: { mode: 'pesquisavel', force: false, marks: false, min: '64', separator: ';' },
  fromAddress: (params) => {
    const mode = parseMode(params.get('modo'))
    return mode ? { mode } : {}
  },
  // Fotos não têm o que extrair: o reconhecimento é o que serve para elas.
  onFiles: (files, options) => (EXTRACTS.has(options.mode) && hasImages(files) ? { mode: 'pesquisavel' } : null),
  fields,
  caveat: ({ mode }) => MODE[mode].caveat,
  validate,
  action: ({ mode }) => MODE[mode].action,
  busyLabel: ({ mode }) => MODE[mode].busy,
  doneLabel: ({ mode }) => MODE[mode].done,
  downloadLabel: ({ mode }) => MODE[mode].download,
  run: (context) => MODE[context.options.mode].run(context),
}
