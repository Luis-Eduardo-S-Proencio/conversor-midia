/** O documento montado, pronto para virar Word (ou prévia na tela). Medidas em pontos. */
import type { CellBorders, Border } from './grid'
import type { Align } from './paragraphs'
import type { MarkerKind } from './markers'
import type { NoteNumbering } from './notes'
import type { NoteKind } from './page-content'

export interface TextProps {
  font: string
  size: number
  bold: boolean
  italic: boolean
  color: string
  underline?: boolean
  strike?: boolean
  vertical?: 'super' | 'sub'
  shade?: string
  /** Texto da direita para a esquerda (hebraico, árabe). */
  rtl?: boolean
}

/** Figura solta na página: posição em relação à folha. */
export interface FloatPosition {
  x: number
  y: number
  behind: boolean
  /** Fica onde está sem o texto a contornar (o padrão, quando não está atrás dele). */
  wraps?: boolean
}

export type Inline =
  | { kind: 'text'; text: string; props: TextProps; link?: string }
  | { kind: 'tab'; props: TextProps }
  | { kind: 'break'; type: 'page' | 'column' }
  | { kind: 'field'; field: 'page' | 'pages'; props: TextProps }
  | { kind: 'image'; image: number; width: number; height: number; float?: FloatPosition }
  | { kind: 'shape'; width: number; height: number; float: FloatPosition; fill?: string; line?: Border; radius: number }
  | { kind: 'note'; note: NoteKind; id: number; mark: string; self?: true; props: TextProps }

/** Parágrafo num lugar fixo da folha, com o texto em pé. */
export interface Frame {
  x: number
  y: number
  width: number
  height: number
  direction: 'down' | 'up'
}

export interface TabStop {
  at: number
  align: 'left' | 'right'
  leader?: 'dot'
}

export interface Paragraph {
  kind: 'paragraph'
  /** Nível do título (1 a 3); 0 é texto comum. */
  heading: 0 | 1 | 2 | 3
  align: Align
  left: number
  right: number
  firstLine: number
  before: number
  after: number
  /** Entrelinha em múltiplos da altura natural da linha. */
  lineHeight: number
  list?: { id: number; props: TextProps }
  tabs: TabStop[]
  children: Inline[]
  frame?: Frame
  /** Parágrafo vazio que só ocupa esta altura, exata. */
  height?: number
  /** Fundo do parágrafo, de recuo a recuo, em "RRGGBB". */
  shade?: string
  /** Filete embaixo do parágrafo, e a distância do texto até ele. */
  rule?: Border & { space: number }
  /** Parágrafo da direita para a esquerda: "left" e "right" (alinhamento, recuos, tabulações) são o início e o fim. */
  rtl?: boolean
}

export interface Cell {
  columnSpan: number
  /** Célula mesclada na vertical: onde começa e onde continua. */
  merge?: 'start' | 'continue'
  borders: CellBorders
  shade?: string
  valign: 'top' | 'center' | 'bottom'
  content: DocBlock[]
}

export interface Row {
  height: number
  cells: Cell[]
}

export interface Table {
  kind: 'table'
  indent: number
  widths: number[]
  /** Margens internas das células, à esquerda e à direita. */
  padding: { left: number; right: number }
  rows: Row[]
}

export type DocBlock = Paragraph | Table

export interface ListDef {
  id: number
  kind: Exclude<MarkerKind, 'outline'>
  /** "%1.", "(%1)"; no marcador, o próprio símbolo. */
  text: string
  start: number
  /** O que separa o número do texto. */
  suffix: 'tab' | 'space'
}

export interface Margins {
  top: number
  right: number
  bottom: number
  left: number
  header: number
  footer: number
}

export interface SectionColumn {
  width: number
  gap: number
}

export interface Section {
  width: number
  height: number
  margins: Margins
  start: 'page' | 'continuous'
  columns: SectionColumn[]
  blocks: DocBlock[]
}

/** Nota de rodapé ou de fim: o texto dela começa pelo próprio número. */
export interface DocNote {
  id: number
  content: DocBlock[]
}

export interface NoteList {
  numbering: NoteNumbering
  notes: DocNote[]
}

export interface Doc {
  base: TextProps
  sections: Section[]
  header: DocBlock[]
  footer: DocBlock[]
  /** A primeira página não tem cabeçalho nem rodapé. */
  plainFirstPage: boolean
  lists: ListDef[]
  footnotes: NoteList
  endnotes: NoteList
  /** Imagens usadas, na ordem dos índices. */
  images: string[]
}
