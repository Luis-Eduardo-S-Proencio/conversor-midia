import { toolById } from '../../../app/tool-catalog'
import { EXCEL_KINDS, IMAGE_KINDS, OFFICE_KINDS, POWERPOINT_KINDS, WORD_KINDS, type FileKind } from '../../../core/file-kind'
import { formatDimensions } from '../../../core/format'
import { convertProblem, maxFilesFor, parseSource, parseTarget, sourceOf, type ConvertSource, type PdfTarget } from '../../../core/pdf/convert'
import { documentErrorMessage } from '../../../core/document/messages'
import { UserError } from '../../../core/user-error'
import { DocumentJobError, isAbortError, runDocumentJob } from '../../../workers/document-client'
import { runImageTool } from '../../../workers/image-tools-client'
import { PdfWorkspace } from '../../kit/PdfWorkspace'
import { MANY, type FieldSpec, type InputSpec, type Inspected, type KitFile, type ToolDefinition, type WorkspaceProps } from '../../kit/types'
import { pagesLabel } from '../common'
import { ConvertResult } from './ConvertResult'
import { imagePagesProblem, imagesToPdf, officeToPdf, pdfInfoOf, toExcel, toImages, toPowerPoint, toWord, type ConvertInfo, type ConvertSettings } from './conversions'
import { ImagePagesPreview } from './ImagePagesPreview'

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

/** Desenhar páginas e montar PDF pedem o canvas do Worker; ler o PDF para o Word, não (como antes). */
const canDraw = () => typeof OffscreenCanvas !== 'undefined'

const NO_CANVAS = 'Este navegador não tem os recursos necessários para converter este arquivo. Use uma versão recente do Chrome, Edge, Firefox ou Safari.'
const ONLY_WORD = 'Neste navegador, apenas a conversão para Word está disponível. Para as demais, use uma versão recente do Chrome, Edge, Firefox ou Safari.'

const OFFICE_CAVEAT = 'As fontes do Office são substituídas por equivalentes gratuitas de mesma largura. Em documentos com layout complexo, as quebras de linha e de página podem mudar: confira antes de enviar.'

/** Cada conversão: um destino do PDF, ou a origem de quem vai para PDF. */
type Conversion = PdfTarget | Exclude<ConvertSource, 'pdf'>

interface Texts {
  lead: string
  action: string
  busy: string
  done: string
  download?: string
  caveat?: string
}

const TEXTS: Record<Conversion, Texts> = {
  word: {
    lead: 'Converta um PDF em um documento do Word (.docx) editável.',
    action: 'Converter para Word',
    busy: 'Convertendo o PDF',
    done: 'Documento convertido',
    download: 'Baixar Word',
    caveat: 'Textos, listas, tabelas e figuras ficam editáveis. Como o PDF não armazena parágrafos nem tabelas, páginas com layout complexo podem exigir ajustes.',
  },
  excel: {
    lead: 'Converta as tabelas do PDF em uma planilha do Excel (.xlsx). Números, moedas, porcentagens e datas são reconhecidos como valores, e não como texto.',
    action: 'Converter para Excel',
    busy: 'Convertendo o PDF',
    done: 'Planilha pronta',
    download: 'Baixar Excel',
    caveat: 'O PDF armazena apenas o desenho das tabelas: confira colunas e células mescladas. Gráficos não são incluídos.',
  },
  powerpoint: {
    lead: 'Cada página é convertida em um slide (.pptx), com textos, tabelas, imagens, fundos e linhas editáveis.',
    action: 'Converter para PowerPoint',
    busy: 'Convertendo o PDF',
    done: 'Apresentação pronta',
    download: 'Baixar PowerPoint',
    caveat: 'Os textos ficam em caixas editáveis, na mesma posição do original. Gráficos e desenhos complexos são incluídos como imagem, e o PowerPoint substitui as fontes que não estão instaladas no computador.',
  },
  imagem: { lead: 'Salve cada página do PDF como imagem JPG, PNG ou WEBP, na resolução necessária.', action: 'Converter em imagens', busy: 'Desenhando as páginas', done: 'Imagens prontas' },
  docx: { lead: 'Converta um documento do Word (.doc ou .docx) em PDF, com texto selecionável.', action: 'Converter para PDF', busy: 'Convertendo o documento', done: 'PDF pronto', download: 'Baixar PDF', caveat: OFFICE_CAVEAT },
  pptx: {
    lead: 'Converta uma apresentação do PowerPoint (.ppt ou .pptx) em PDF, com um slide por página e texto selecionável.',
    action: 'Converter para PDF',
    busy: 'Convertendo a apresentação',
    done: 'PDF pronto',
    download: 'Baixar PDF',
    caveat: OFFICE_CAVEAT,
  },
  xlsx: {
    lead: 'Converta uma planilha do Excel (.xls ou .xlsx) em PDF, mantendo as cores, as bordas, os gráficos e os formatos das células.',
    action: 'Converter para PDF',
    busy: 'Convertendo a planilha',
    done: 'PDF pronto',
    download: 'Baixar PDF',
    caveat: 'As fórmulas exibem o último valor salvo no arquivo. As fontes do Office são substituídas por equivalentes gratuitas de mesma largura.',
  },
  images: { lead: 'Reúna imagens em um único PDF, na ordem da lista. Arquivos JPG são incluídos sem recompressão, sem perda de qualidade.', action: 'Criar PDF', busy: 'Montando o PDF', done: 'PDF criado', download: 'Baixar PDF' },
}

const GENERAL: Texts = {
  lead: 'Converta PDF em Word, Excel, PowerPoint ou imagens, e documentos do Office ou imagens em PDF. Ao abrir o arquivo, são exibidos os formatos disponíveis para ele.',
  action: 'Converter',
  busy: 'Convertendo',
  done: 'Pronto',
}

/** O nome de cada conversão no catálogo, pelo que vai no endereço dela. */
const ADDRESS: Record<Conversion, string> = { word: 'para=word', excel: 'para=excel', powerpoint: 'para=powerpoint', imagem: 'para=imagem', docx: 'de=word', xlsx: 'de=excel', pptx: 'de=powerpoint', images: 'de=imagens' }

/** Aberta por uma das conversões, a tela tem o nome dela (e o acompanha, se o arquivo aberto for de outra). */
function titleOf(options: ConvertOptions, files: ReadonlyArray<KitFile<ConvertInfo>>): string {
  const { title, features = [] } = toolById('pdf-convert')
  const conversion = options.expected ? conversionOf(options, files) : null
  return (conversion && features.find(({ query }) => query === ADDRESS[conversion])?.title) || title
}

/** O que cada conversão pede para abrir. */
const ASKS: Record<ConvertSource, Pick<InputSpec, 'kinds' | 'noun' | 'max'>> = {
  pdf: { kinds: ['pdf'], noun: { one: 'PDF', many: 'PDFs' } },
  docx: { kinds: WORD_KINDS, noun: { one: 'documento', many: 'documentos' } },
  xlsx: { kinds: EXCEL_KINDS, noun: { one: 'planilha', many: 'planilhas', female: true } },
  pptx: { kinds: POWERPOINT_KINDS, noun: { one: 'apresentação', many: 'apresentações', female: true } },
  images: { kinds: IMAGE_KINDS, noun: { one: 'imagem', many: 'imagens', female: true }, max: MANY },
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
  kinds: ['pdf', ...OFFICE_KINDS, ...IMAGE_KINDS],
  max: MANY,
  maxFor: maxFilesFor,
  noun: { one: 'arquivo', many: 'arquivos' },
  ordered: true,
  summary: 'Um PDF, um documento do Word, Excel ou PowerPoint, ou várias imagens',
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

/**
 * O PDF é lido (páginas, texto); o documento do Office só na conversão. A imagem é aberta no Worker de
 * imagens, que dá as medidas já em pé (a página é montada com elas, na prévia e no arquivo) e uma miniatura de 800 px
 * sobre branco, nítida na prévia da página e leve com muitas fotos abertas (também HEIC e TIFF).
 */
async function inspect(file: File, kind: FileKind, signal: AbortSignal): Promise<Inspected<ConvertInfo>> {
  if (kind === 'pdf') return inspectPdf(file, signal)
  if (!canDraw()) throw new UserError(NO_CANVAS)
  if (!IMAGE_KINDS.includes(kind)) return { info: null }
  const { width, height, thumbnail } = await runImageTool('inspect', { file, onPaper: true }, { signal })
  return { info: { width, height }, meta: [{ label: 'Medidas', value: formatDimensions(width, height) }], thumbnail }
}

/**
 * As páginas do PDF aberto, para escolher as que viram imagem e conferir antes de levar ao Excel ou ao PowerPoint.
 * Para o Word basta a primeira página na lista (como era no PDF para Word, que funciona também sem internet).
 */
function ConvertWorkspace(props: WorkspaceProps<ConvertOptions, ConvertInfo>) {
  const { files, options } = props
  if (isImages(files)) return <ImagePagesPreview {...props} />
  if (!canDraw() || options.target === 'word' || files.length !== 1 || files[0]?.kind !== 'pdf') return null
  return <PdfWorkspace {...props} />
}

const toMillimeters = (points: number) => `${Math.round((points * 25.4) / 72)} mm`
const isImages = (files: ReadonlyArray<KitFile<ConvertInfo>>) => files.length > 0 && sourceOf(kindsOf(files)) === 'images'

const ORIENTATIONS = [
  { value: 'auto', label: 'Automática' },
  { value: 'portrait', label: 'Retrato' },
  { value: 'landscape', label: 'Paisagem' },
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
        { value: 'single', label: 'Tudo em uma única aba' },
        { value: 'tables', label: 'Apenas as tabelas, uma por aba' },
      ],
      hint: 'Códigos com zero à esquerda, CPF e números longos são mantidos como texto, para preservar todos os dígitos.',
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
    { type: 'text', key: 'pages', label: 'Páginas', placeholder: 'Todas', hint: 'Deixe em branco para todas, ou informe como 1-3, 5, 8-.' },
  ],
  xlsx: [
    { type: 'segmented', key: 'sheetOrientation', label: 'Página', columns: 3, options: ORIENTATIONS },
    { type: 'toggle', key: 'fitWidth', label: 'Ajustar à largura', hint: 'Reduz as colunas para caberem em uma página.' },
    { type: 'toggle', key: 'gridLines', label: 'Linhas de grade' },
    { type: 'toggle', key: 'titles', label: 'Nome da planilha no topo' },
  ],
  images: [
    {
      type: 'select',
      key: 'pageSize',
      label: 'Página',
      options: [
        { value: 'a4', label: 'A4 (210 × 297 mm)' },
        { value: 'a5', label: 'A5 (148 × 210 mm)' },
        { value: 'a3', label: 'A3 (297 × 420 mm)' },
        { value: 'letter', label: 'Carta (216 × 279 mm)' },
        { value: 'legal', label: 'Ofício (216 × 356 mm)' },
        { value: 'image', label: 'Do tamanho da imagem' },
      ],
    },
    { type: 'segmented', key: 'pageOrientation', label: 'Posição', columns: 3, when: (o) => o.pageSize !== 'image', options: ORIENTATIONS },
    {
      type: 'segmented',
      key: 'perPage',
      label: 'Imagens por página',
      when: (o) => o.pageSize !== 'image' && !o.separate,
      options: ['1', '2', '4', '6', '9'].map((value) => ({ value, label: value })),
    },
    {
      type: 'segmented',
      key: 'fit',
      label: 'Encaixe',
      columns: 2,
      when: (o) => o.pageSize !== 'image',
      options: [
        { value: 'contain', label: 'Inteira' },
        { value: 'cover', label: 'Preencher' },
      ],
      hint: (o) => (o.fit === 'cover' ? 'Preencher ocupa todo o espaço e corta as bordas excedentes.' : 'A imagem aparece inteira, com espaço ao redor quando a proporção é diferente.'),
    },
    { type: 'slider', key: 'margin', label: 'Margem', min: 0, max: 72, step: 2, format: toMillimeters },
    { type: 'slider', key: 'gap', label: 'Espaço entre as imagens', min: 0, max: 36, step: 2, format: toMillimeters, when: (o) => o.pageSize !== 'image' && !o.separate && o.perPage !== '1' },
    { type: 'toggle', key: 'numbers', label: 'Números das páginas', when: (o) => !o.separate },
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
  const pdf = pdfInfoOf(item?.info)
  const problem = convertProblem({ source, count: files.length, target: options.target, ...(pdf && { pdf }) })
  if (problem || source !== 'pdf') return problem
  if (options.target !== 'word' && !canDraw()) return ONLY_WORD
  return options.target === 'imagem' ? imagePagesProblem(options.pages, item) : null
}

const FROM_PDF = { word: toWord, excel: toExcel, powerpoint: toPowerPoint, imagem: toImages } as const

export const tool: ToolDefinition<ConvertOptions, ConvertInfo> = {
  id: 'pdf-convert',
  title: titleOf,
  lead: (options, files) => textsOf(options, files).lead,
  input: INPUT,
  asks: ({ expected }) => (expected ? ASKS[expected] : null),
  inspect,
  // O PDF para Word só precisa do Worker; o que desenha ou monta PDF confere o canvas ao abrir o arquivo.
  supported: () => typeof Worker !== 'undefined',
  Workspace: ConvertWorkspace,
  // A prévia das páginas fica à vista enquanto as opções mudam; o quadro de páginas do PDF, não (é grande).
  stickyWorkspace: (_options, files) => isImages(files),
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
    fit: 'contain',
    perPage: '1',
    gap: 12,
    numbers: false,
    separate: false,
  },
  fromAddress(params) {
    const target = parseTarget(params.get('para'))
    const source = parseSource(params.get('de'))
    return { ...(target && { target, expected: 'pdf' as const }), ...(source && { expected: source }) }
  },
  toAddress: ({ target }) => (target ? ADDRESS[target] : null),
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
  caveat: (options, files) => textsOf(options, files).caveat ?? '',
}
