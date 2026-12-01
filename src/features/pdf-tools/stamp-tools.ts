import { safeBaseName } from '../../core/file-name'
import { parsePages } from '../../core/pdf/page-ranges'
import { runPdf } from '../../workers/pdf-client'
import type { Horizontal, Vertical } from '../../workers/pdf/stamp'
import { PdfWorkspace } from '../kit/PdfWorkspace'
import type { FieldSpec, KitFile, RunResult, ToolDefinition } from '../kit/types'
import { PDF_INPUT, baseName, firstFile, inspectPdf, pageCount, type PdfInfo } from './common'

/* Textos e marcas repetidos nas páginas. */

const FONT_OPTIONS = [
  { value: 'sans', label: 'Sem serifa' },
  { value: 'serif', label: 'Com serifa' },
  { value: 'mono', label: 'Máquina' },
]

interface TextLook {
  size: number
  color: string
  family: 'sans' | 'serif' | 'mono'
  margin: number
  pages: string
}

const LOOK: TextLook = { size: 11, color: '#333333', family: 'sans', margin: 28, pages: '' }

function lookFields<O extends TextLook>(): FieldSpec<O>[] {
  return [
    { type: 'select', key: 'family' as Extract<keyof O, string>, label: 'Letra', options: FONT_OPTIONS },
    { type: 'number', key: 'size' as Extract<keyof O, string>, label: 'Tamanho', min: 6, max: 72, unit: 'pt' },
    { type: 'number', key: 'margin' as Extract<keyof O, string>, label: 'Distância da borda', min: 0, max: 200, unit: 'pt' },
    { type: 'color', key: 'color' as Extract<keyof O, string>, label: 'Cor' },
    { type: 'text', key: 'pages' as Extract<keyof O, string>, label: 'Páginas', placeholder: 'Todas', hint: 'Vazio para todas, ou como 2-, 1-3, 5.' },
  ]
}

const checkPages = (pages: string, [item]: ReadonlyArray<KitFile<PdfInfo>>): string | null => {
  const result = parsePages(pages, pageCount(item))
  return result.ok ? null : result.message
}

const pagesOf = (text: string, item: KitFile<PdfInfo>): number[] => {
  const result = parsePages(text, pageCount(item))
  return result.ok ? result.pages.toSorted((a, b) => a - b) : []
}

const replacedNote = (count: number) => (count > 0 ? ['Algumas letras não existem nas fontes padrão do PDF e viraram "?".'] : [])

/* Numerar */

type NumberStyle = 'n' | 'n-total' | 'page-n' | 'page-n-total' | 'dash'

const NUMBER_TEXT: Record<NumberStyle, string> = { n: '{pagina}', 'n-total': '{pagina} de {total}', 'page-n': 'Página {pagina}', 'page-n-total': 'Página {pagina} de {total}', dash: '– {pagina} –' }

interface NumbersOptions extends TextLook {
  style: NumberStyle
  vertical: 'top' | 'bottom'
  horizontal: Horizontal
  start: number
}

export const numbers: ToolDefinition<NumbersOptions, PdfInfo> = {
  id: 'pdf-numbers',
  lead: 'Ponha o número em cada página, no lugar e no formato que quiser.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { ...LOOK, style: 'n', vertical: 'bottom', horizontal: 'center', start: 1 },
  fields: [
    {
      type: 'select',
      key: 'style',
      label: 'Formato',
      options: [
        { value: 'n', label: '1' },
        { value: 'n-total', label: '1 de 10' },
        { value: 'page-n', label: 'Página 1' },
        { value: 'page-n-total', label: 'Página 1 de 10' },
        { value: 'dash', label: '– 1 –' },
      ],
    },
    {
      type: 'segmented',
      key: 'vertical',
      label: 'Altura',
      options: [
        { value: 'top', label: 'No alto' },
        { value: 'bottom', label: 'No pé' },
      ],
    },
    {
      type: 'segmented',
      key: 'horizontal',
      label: 'Lado',
      columns: 3,
      options: [
        { value: 'left', label: 'Esquerda' },
        { value: 'center', label: 'Centro' },
        { value: 'right', label: 'Direita' },
      ],
    },
    { type: 'number', key: 'start', label: 'Começar em', min: 0, max: 9999, hint: 'Para pular a capa, escreva 2- em Páginas.' },
    ...lookFields<NumbersOptions>(),
  ],
  validate: (options, files) => checkPages(options.pages, files),
  action: 'Numerar páginas',
  busyLabel: 'Numerando',
  doneLabel: 'Páginas numeradas',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const item = firstFile(files)
    const { blob } = await runPdf(
      'stampTexts',
      {
        file: item.file,
        pages: pagesOf(options.pages, item),
        items: [{ text: NUMBER_TEXT[options.style], horizontal: options.horizontal, vertical: options.vertical }],
        size: options.size,
        color: options.color,
        family: options.family,
        bold: false,
        margin: options.margin,
        start: options.start,
        fileName: '',
        date: '',
      },
      { signal, onProgress },
    )
    return { files: [{ name: `${baseName(item.file)}-numerado.pdf`, blob }] }
  },
}

/* Cabeçalho e rodapé */

interface HeaderOptions extends TextLook {
  topLeft: string
  topCenter: string
  topRight: string
  bottomLeft: string
  bottomCenter: string
  bottomRight: string
  bold: boolean
}

const PLACES = [
  ['topLeft', 'left', 'top', 'Alto, à esquerda'],
  ['topCenter', 'center', 'top', 'Alto, no centro'],
  ['topRight', 'right', 'top', 'Alto, à direita'],
  ['bottomLeft', 'left', 'bottom', 'Pé, à esquerda'],
  ['bottomCenter', 'center', 'bottom', 'Pé, no centro'],
  ['bottomRight', 'right', 'bottom', 'Pé, à direita'],
] as const

export const header: ToolDefinition<HeaderOptions, PdfInfo> = {
  id: 'pdf-header',
  lead: 'Escreva textos no alto e no pé das páginas, com número, data ou nome do arquivo.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { ...LOOK, topLeft: '', topCenter: '', topRight: '', bottomLeft: '', bottomCenter: '', bottomRight: '', bold: false },
  fields: [
    { type: 'note', text: 'Use {pagina}, {total}, {data} e {arquivo} no texto: cada página mostra o valor dela.' },
    ...PLACES.map(([key, , , label]): FieldSpec<HeaderOptions> => ({ type: 'text', key, label, maxLength: 200 })),
    { type: 'toggle', key: 'bold', label: 'Negrito' },
    ...lookFields<HeaderOptions>(),
  ],
  validate: (options, files) => (PLACES.every(([key]) => options[key].trim() === '') ? 'Escreva pelo menos um texto.' : checkPages(options.pages, files)),
  action: 'Aplicar',
  busyLabel: 'Escrevendo nas páginas',
  doneLabel: 'Cabeçalho e rodapé prontos',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const item = firstFile(files)
    const { blob, replaced } = await runPdf(
      'stampTexts',
      {
        file: item.file,
        pages: pagesOf(options.pages, item),
        items: PLACES.flatMap(([key, horizontal, vertical]) => (options[key].trim() === '' ? [] : [{ text: options[key], horizontal, vertical }])),
        size: options.size,
        color: options.color,
        family: options.family,
        bold: options.bold,
        margin: options.margin,
        start: 1,
        fileName: safeBaseName(item.file.name, ''),
        date: new Date().toLocaleDateString('pt-BR'),
      },
      { signal, onProgress },
    )
    return { files: [{ name: `${baseName(item.file)}-cabecalho.pdf`, blob }], notes: replacedNote(replaced) }
  },
}

/* Marca d'água */

interface WatermarkOptions {
  kind: 'text' | 'image'
  text: string
  image: File | null
  family: 'sans' | 'serif' | 'mono'
  bold: boolean
  color: string
  opacity: number
  scale: number
  rotation: number
  layout: 'single' | 'tile'
  place: `${Vertical}-${Horizontal}`
  behind: boolean
  pages: string
}

export const watermark: ToolDefinition<WatermarkOptions, PdfInfo> = {
  id: 'pdf-watermark',
  lead: 'Ponha um texto ou uma imagem sobre as páginas, uma vez ou repetida.',
  input: PDF_INPUT,
  inspect: inspectPdf,
  Workspace: PdfWorkspace,
  defaults: { kind: 'text', text: 'CONFIDENCIAL', image: null, family: 'sans', bold: true, color: '#d62466', opacity: 25, scale: 60, rotation: 45, layout: 'single', place: 'middle-center', behind: false, pages: '' },
  fields: [
    {
      type: 'segmented',
      key: 'kind',
      label: 'Marca',
      options: [
        { value: 'text', label: 'Texto' },
        { value: 'image', label: 'Imagem' },
      ],
    },
    { type: 'text', key: 'text', label: 'Texto', maxLength: 80, when: (o) => o.kind === 'text' },
    { type: 'select', key: 'family', label: 'Letra', options: FONT_OPTIONS, when: (o) => o.kind === 'text' },
    { type: 'toggle', key: 'bold', label: 'Negrito', when: (o) => o.kind === 'text' },
    { type: 'color', key: 'color', label: 'Cor', when: (o) => o.kind === 'text' },
    { type: 'file', key: 'image', label: 'Imagem', kinds: ['png', 'jpeg', 'webp'], button: 'Escolher imagem', when: (o) => o.kind === 'image', hint: 'PNG com fundo transparente fica melhor.' },
    { type: 'slider', key: 'opacity', label: 'Opacidade', min: 5, max: 100, format: (v) => `${v}%` },
    { type: 'slider', key: 'scale', label: 'Tamanho', min: 5, max: 100, format: (v) => `${v}% da largura` },
    { type: 'slider', key: 'rotation', label: 'Inclinação', min: -90, max: 90, step: 5, format: (v) => `${v}°` },
    {
      type: 'segmented',
      key: 'layout',
      label: 'Repetição',
      options: [
        { value: 'single', label: 'Uma vez' },
        { value: 'tile', label: 'Página toda' },
      ],
    },
    {
      type: 'select',
      key: 'place',
      label: 'Lugar',
      when: (o) => o.layout === 'single',
      options: [
        { value: 'middle-center', label: 'No centro' },
        { value: 'top-left', label: 'Alto, à esquerda' },
        { value: 'top-center', label: 'Alto, no centro' },
        { value: 'top-right', label: 'Alto, à direita' },
        { value: 'middle-left', label: 'Meio, à esquerda' },
        { value: 'middle-right', label: 'Meio, à direita' },
        { value: 'bottom-left', label: 'Pé, à esquerda' },
        { value: 'bottom-center', label: 'Pé, no centro' },
        { value: 'bottom-right', label: 'Pé, à direita' },
      ],
    },
    { type: 'toggle', key: 'behind', label: 'Atrás do conteúdo', hint: 'Em página escaneada ou com fundo pintado, a marca pode ficar escondida.' },
    { type: 'text', key: 'pages', label: 'Páginas', placeholder: 'Todas', hint: 'Vazio para todas, ou como 2-, 1-3, 5.' },
  ],
  validate(options, files) {
    if (options.kind === 'text' && options.text.trim() === '') return 'Escreva o texto da marca.'
    if (options.kind === 'image' && !options.image) return 'Escolha a imagem da marca.'
    return checkPages(options.pages, files)
  },
  action: 'Aplicar marca d’água',
  busyLabel: 'Aplicando a marca',
  doneLabel: 'Marca d’água aplicada',
  downloadLabel: 'Baixar PDF',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const item = firstFile(files)
    const [vertical, horizontal] = options.place.split('-') as [Vertical, Horizontal]
    const { blob, replaced } = await runPdf(
      'watermark',
      {
        file: item.file,
        pages: pagesOf(options.pages, item),
        mark: options.kind === 'image' && options.image ? { kind: 'image', blob: options.image } : { kind: 'text', text: options.text, family: options.family, bold: options.bold, color: options.color },
        scale: options.scale / 100,
        opacity: options.opacity / 100,
        rotation: options.rotation,
        layout: options.layout,
        horizontal,
        vertical,
        behind: options.behind,
      },
      { signal, onProgress },
    )
    return { files: [{ name: `${baseName(item.file)}-marca.pdf`, blob }], notes: replacedNote(replaced) }
  },
}
