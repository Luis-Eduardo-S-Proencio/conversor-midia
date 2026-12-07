import { PDF_LIMITS } from '../../../core/document/inspect'
import { IMAGE_KINDS, type FileKind } from '../../../core/file-kind'
import { formatBytes } from '../../../core/format'
import { MAX_IMAGES, convertProblem, maxFilesFor, parseSource, parseTarget, sourceOf, type ConvertSource, type PdfTarget } from '../../../core/pdf/convert'
import { documentErrorMessage } from '../../../core/document/messages'
import { UserError } from '../../../core/user-error'
import { DocumentJobError, isAbortError, runDocumentJob } from '../../../workers/document-client'
import { PdfWorkspace } from '../../kit/PdfWorkspace'
import type { FieldSpec, InputSpec, Inspected, KitFile, ToolDefinition, WorkspaceProps } from '../../kit/types'
import { pagesLabel } from '../common'
import { ConvertResult } from './ConvertResult'
import { imagePagesProblem, imagesToPdf, officeToPdf, toExcel, toImages, toPowerPoint, toWord, type ConvertInfo, type ConvertSettings } from './conversions'

/*
 * Converter PDF: PDF para Word, Excel, PowerPoint e imagem; Word, Excel, PowerPoint e imagens para PDF. O arquivo
 * aberto diz de onde vem, e só os destinos possíveis para ele aparecem. Os endereços de antes pedem o destino
 * (`?para=word`) ou a origem (`?de=imagens`).
 */

interface ConvertOptions extends ConvertSettings {
  /** Para onde vai o PDF. */
  target: PdfTarget
  /** O que o endereço pediu, antes de abrir o arquivo: muda só os textos da tela. */
  expected: ConvertSource | ''
}

const OFFICE_BYTES = 60 * 1024 * 1024
const IMAGE_BYTES = 50 * 1024 * 1024

/** Desenhar páginas e montar PDF pedem o canvas do Worker; ler o PDF para o Word, não (como antes). */
const canDraw = () => typeof OffscreenCanvas !== 'undefined'

const NO_CANVAS = 'Este navegador não tem os recursos necessários para converter este arquivo. Use uma versão recente do Chrome, Edge, Firefox ou Safari.'
const ONLY_WORD = 'Neste navegador, só a conversão para Word funciona. Para as outras, use uma versão recente do Chrome, Edge, Firefox ou Safari.'

const OFFICE_CAVEAT = 'As fontes do Office são trocadas por equivalentes livres de mesma largura. Documentos de layout complexo podem quebrar linhas e páginas em pontos diferentes: confira antes de enviar.'

/** Cada conversão: um destino do PDF, ou a origem de quem vai para PDF. */
type Conversion = PdfTarget | Exclude<ConvertSource, 'pdf'>

interface Texts {
  lead: string
  action: string
  busy: string
  done: string
  download?: string
  again: string
  caveat?: string
}

const TEXTS: Record<Conversion, Texts> = {
  word: {
    lead: 'Transforme um PDF num documento do Word (.docx) que dá para editar.',
    action: 'Converter para Word',
    busy: 'Convertendo o PDF',
    done: 'Documento convertido',
    download: 'Baixar Word',
    again: 'Converter outro PDF',
    caveat: 'Texto, listas, tabelas e figuras ficam editáveis. O PDF não guarda parágrafos nem tabelas: páginas de layout complexo podem precisar de ajuste.',
  },
  excel: {
    lead: 'Transforme as tabelas do PDF numa planilha do Excel (.xlsx). Números, moedas, porcentagens e datas viram valores de verdade.',
    action: 'Converter para Excel',
    busy: 'Convertendo o PDF',
    done: 'Planilha pronta',
    download: 'Baixar Excel',
    again: 'Converter outro PDF',
    caveat: 'O PDF não guarda tabelas, só o desenho delas: confira colunas e células mescladas. Gráficos não são levados.',
  },
  powerpoint: {
    lead: 'Cada página vira um slide (.pptx) com textos, tabelas, imagens, fundos e linhas editáveis.',
    action: 'Converter para PowerPoint',
    busy: 'Convertendo o PDF',
    done: 'Apresentação pronta',
    download: 'Baixar PowerPoint',
    again: 'Converter outro PDF',
    caveat: 'Os textos ficam em caixas editáveis, no lugar do original. Gráficos e desenhos complexos entram como imagem, e fontes que não existem no computador são trocadas pelo PowerPoint.',
  },
  imagem: { lead: 'Salve cada página do PDF como imagem JPG, PNG ou WEBP, na nitidez que precisar.', action: 'Converter em imagens', busy: 'Desenhando as páginas', done: 'Imagens prontas', again: 'Converter outro PDF' },
  docx: { lead: 'Transforme um documento do Word (.docx) em PDF, com texto selecionável.', action: 'Converter para PDF', busy: 'Convertendo o documento', done: 'PDF pronto', download: 'Baixar PDF', again: 'Converter outro documento', caveat: OFFICE_CAVEAT },
  pptx: {
    lead: 'Transforme uma apresentação (.pptx) em PDF: um slide por página, com texto selecionável.',
    action: 'Converter para PDF',
    busy: 'Convertendo a apresentação',
    done: 'PDF pronto',
    download: 'Baixar PDF',
    again: 'Converter outra apresentação',
    caveat: OFFICE_CAVEAT,
  },
  xlsx: {
    lead: 'Transforme planilhas (.xlsx) em PDF, com as cores, bordas e formatos das células.',
    action: 'Converter para PDF',
    busy: 'Convertendo a planilha',
    done: 'PDF pronto',
    download: 'Baixar PDF',
    again: 'Converter outra planilha',
    caveat: 'As fórmulas saem com o último valor salvo no arquivo. Gráficos e imagens das planilhas não são levados.',
  },
  images: { lead: 'Junte fotos num PDF só, na ordem da lista. O JPG entra como está, sem perder qualidade.', action: 'Criar PDF', busy: 'Montando o PDF', done: 'PDF criado', download: 'Baixar PDF', again: 'Converter outras imagens' },
}

const GENERAL: Texts = {
  lead: 'Transforme PDF em Word, Excel, PowerPoint ou imagens, e documentos do Office ou fotos em PDF. Abra o arquivo: aparecem os destinos possíveis para ele.',
  action: 'Converter',
  busy: 'Convertendo',
  done: 'Pronto',
  again: 'Converter outro arquivo',
}

const kindsOf = (files: ReadonlyArray<KitFile<ConvertInfo>>): FileKind[] => files.map((item) => item.kind)

/** O que está aberto ou, antes disso, o que o endereço pediu. */
function conversionOf(options: ConvertOptions, files: ReadonlyArray<KitFile<ConvertInfo>>): Conversion | null {
  const source = sourceOf(kindsOf(files)) ?? (options.expected || null)
  if (source === null || source === 'mixed') return null
  return source === 'pdf' ? options.target : source
}

const textsOf = (options: ConvertOptions, files: ReadonlyArray<KitFile<ConvertInfo>>): Texts => {
  const conversion = conversionOf(options, files)
  return conversion ? TEXTS[conversion] : GENERAL
}

const INPUT: InputSpec = {
  kinds: ['pdf', 'docx', 'xlsx', 'pptx', ...IMAGE_KINDS],
  max: MAX_IMAGES,
  maxFor: maxFilesFor,
  maxBytes: PDF_LIMITS.maxFileBytes,
  noun: { one: 'arquivo', many: 'arquivos' },
  ordered: true,
  summary: `PDF de até ${formatBytes(PDF_LIMITS.maxFileBytes)} e ${PDF_LIMITS.maxPages} páginas, documento do Word, Excel ou PowerPoint de até ${formatBytes(OFFICE_BYTES)}, ou até ${MAX_IMAGES} imagens de até ${formatBytes(IMAGE_BYTES)} cada`,
}

/**
 * O PDF é lido pelo Worker de documentos, o do PDF para Word: ele fica guardado para uso sem internet (o leitor
 * das outras ferramentas de PDF só entra no cache no primeiro uso), e a primeira página vira a miniatura.
 */
async function inspectPdf(file: File, signal: AbortSignal): Promise<Inspected<ConvertInfo>> {
  try {
    const { info } = await runDocumentJob({ kind: 'inspect', file }, { signal })
    return { info: { pages: info.pages, hasText: info.hasText }, meta: [{ label: 'Páginas', value: pagesLabel(info.pages) }], ...(info.firstPage && { thumbnail: info.firstPage }) }
  } catch (error) {
    if (isAbortError(error) || !(error instanceof DocumentJobError)) throw error
    throw new UserError(documentErrorMessage(error.code))
  }
}

/** O PDF é lido (páginas, texto); o resto só tem o tamanho conferido, com o limite que cada ferramenta tinha. */
async function inspect(file: File, kind: FileKind, signal: AbortSignal): Promise<Inspected<ConvertInfo>> {
  if (kind === 'pdf') return inspectPdf(file, signal)
  if (!canDraw()) throw new UserError(NO_CANVAS)
  const image = IMAGE_KINDS.includes(kind)
  const limit = image ? IMAGE_BYTES : OFFICE_BYTES
  if (file.size > limit) throw new UserError(`O arquivo tem mais de ${formatBytes(limit)}, o limite por arquivo.`)
  return { info: null, ...(image && file.type.startsWith('image/') && !/hei[cf]|tiff/.test(file.type) && { thumbnail: file }) }
}

/**
 * As páginas do PDF aberto, para escolher as que viram imagem e conferir antes de levar ao Excel ou ao PowerPoint.
 * Para o Word basta a primeira página na lista (como era no PDF para Word, que funciona também sem internet).
 */
function ConvertWorkspace(props: WorkspaceProps<ConvertOptions, ConvertInfo>) {
  const { files, options } = props
  if (!canDraw() || options.target === 'word' || files.length !== 1 || files[0]?.kind !== 'pdf') return null
  return <PdfWorkspace {...props} />
}

const ORIENTATIONS = [
  { value: 'auto', label: 'Automática' },
  { value: 'portrait', label: 'Em pé' },
  { value: 'landscape', label: 'Deitada' },
] as const

function targetField(): FieldSpec<ConvertOptions> {
  const drawn = canDraw()
  return {
    type: 'segmented',
    key: 'target',
    label: 'Converter para',
    columns: 2,
    options: [
      { value: 'word', label: 'Word' },
      { value: 'excel', label: 'Excel', disabled: !drawn },
      { value: 'powerpoint', label: 'PowerPoint', disabled: !drawn },
      { value: 'imagem', label: 'Imagem', disabled: !drawn },
    ],
    ...(!drawn && { hint: ONLY_WORD }),
  }
}

const FIELDS: Partial<Record<Conversion, readonly FieldSpec<ConvertOptions>[]>> = {
  excel: [
    {
      type: 'select',
      key: 'sheetMode',
      label: 'Como montar a planilha',
      options: [
        { value: 'pages', label: 'Uma aba por página' },
        { value: 'single', label: 'Tudo numa aba só' },
        { value: 'tables', label: 'Só as tabelas, uma por aba' },
      ],
      hint: 'Códigos com zero à esquerda, CPF e números longos ficam como texto, para nada se perder.',
    },
  ],
  imagem: [
    {
      type: 'segmented',
      key: 'format',
      label: 'Formato',
      options: [
        { value: 'jpeg', label: 'JPG' },
        { value: 'png', label: 'PNG' },
        { value: 'webp', label: 'WEBP' },
      ],
      columns: 3,
      hint: 'PNG para texto e gráficos; JPG para páginas com fotos.',
    },
    {
      type: 'segmented',
      key: 'dpi',
      label: 'Nitidez',
      options: [
        { value: '96', label: 'Tela' },
        { value: '150', label: 'Boa' },
        { value: '300', label: 'Impressão' },
      ],
      columns: 3,
      hint: ({ dpi }) => `${dpi} pontos por polegada.`,
    },
    { type: 'text', key: 'pages', label: 'Páginas', placeholder: 'Todas', hint: 'Vazio para todas, ou como 1-3, 5, 8-.' },
  ],
  xlsx: [
    { type: 'segmented', key: 'sheetOrientation', label: 'Página', columns: 3, options: ORIENTATIONS },
    { type: 'toggle', key: 'fitWidth', label: 'Ajustar à largura', hint: 'Encolhe as colunas para caberem numa página.' },
    { type: 'toggle', key: 'gridLines', label: 'Linhas de grade' },
    { type: 'toggle', key: 'titles', label: 'Nome da planilha no alto' },
  ],
  images: [
    {
      type: 'select',
      key: 'pageSize',
      label: 'Página',
      options: [
        { value: 'a4', label: 'A4' },
        { value: 'letter', label: 'Carta' },
        { value: 'image', label: 'Do tamanho da imagem' },
      ],
    },
    { type: 'segmented', key: 'pageOrientation', label: 'Posição', columns: 3, when: (o) => o.pageSize !== 'image', options: ORIENTATIONS },
    { type: 'slider', key: 'margin', label: 'Margem', min: 0, max: 72, step: 2, format: (v) => `${Math.round((v * 25.4) / 72)} mm` },
    { type: 'toggle', key: 'separate', label: 'Um PDF para cada imagem' },
  ],
}

function fields({ options, files }: { options: ConvertOptions; files: ReadonlyArray<KitFile<ConvertInfo>> }): readonly FieldSpec<ConvertOptions>[] {
  const conversion = conversionOf(options, files)
  if (files.length === 0 || conversion === null) return []
  const own = FIELDS[conversion] ?? []
  return sourceOf(kindsOf(files)) === 'pdf' ? [targetField(), ...own] : own
}

function validate(options: ConvertOptions, files: ReadonlyArray<KitFile<ConvertInfo>>): string | null {
  const source = sourceOf(kindsOf(files))
  const [item] = files
  const pdf = item?.info ?? undefined
  const problem = convertProblem({ source, count: files.length, target: options.target, ...(pdf && { pdf }) })
  if (problem || source !== 'pdf') return problem
  if (options.target !== 'word' && !canDraw()) return ONLY_WORD
  return options.target === 'imagem' ? imagePagesProblem(options.pages, item) : null
}

const FROM_PDF = { word: toWord, excel: toExcel, powerpoint: toPowerPoint, imagem: toImages } as const

export const tool: ToolDefinition<ConvertOptions, ConvertInfo> = {
  id: 'pdf-convert',
  lead: (options, files) => textsOf(options, files).lead,
  input: INPUT,
  inspect,
  // O PDF para Word só precisa do Worker; o que desenha ou monta PDF confere o canvas ao abrir o arquivo.
  supported: () => typeof Worker !== 'undefined',
  Workspace: ConvertWorkspace,
  defaults: {
    target: 'word',
    expected: '',
    sheetMode: 'pages',
    format: 'jpeg',
    dpi: '150',
    pages: '',
    sheetOrientation: 'auto',
    fitWidth: true,
    gridLines: false,
    titles: true,
    pageSize: 'a4',
    pageOrientation: 'auto',
    margin: 0,
    separate: false,
  },
  fromAddress(params) {
    const target = parseTarget(params.get('para'))
    const source = parseSource(params.get('de'))
    return { ...(target && { target, expected: 'pdf' as const }), ...(source && { expected: source }) }
  },
  fields,
  validate,
  async run(context) {
    const source = sourceOf(kindsOf(context.files))
    if (source === 'pdf') return FROM_PDF[context.options.target](context)
    if (source === 'images') return imagesToPdf(context)
    if (source === 'docx' || source === 'xlsx' || source === 'pptx') return officeToPdf(source, context)
    throw new UserError('Converta um tipo de arquivo por vez: um PDF, um documento do Office ou imagens.')
  },
  ResultPreview: ConvertResult,
  action: (options, files) => textsOf(options, files).action,
  busyLabel: (options, files) => textsOf(options, files).busy,
  doneLabel: (options, files) => textsOf(options, files).done,
  downloadLabel: (options, files) => textsOf(options, files).download ?? 'Baixar',
  againLabel: (options, files) => textsOf(options, files).again,
  caveat: (options, files) => textsOf(options, files).caveat ?? '',
}
