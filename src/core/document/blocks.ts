/** O que se monta de uma página: parágrafos, tabelas, figuras, filetes e colunas. */
import type { FlowBox } from './columns'
import type { Rect } from './geometry'
import type { Border, CellBorders, Grid } from './grid'
import type { Span } from './lines'
import type { PlacedImage, Rule } from './page-content'
import type { ParagraphBlock } from './paragraphs'

export interface TableCell extends Rect {
  row: number
  column: number
  rowSpan: number
  columnSpan: number
  borders: CellBorders
  shade?: string
  valign: 'top' | 'center' | 'bottom'
  blocks: Block[]
}

export interface TableBlock extends Rect {
  kind: 'table'
  xs: number[]
  ys: number[]
  cells: TableCell[]
  /** Distância do texto às bordas das células, à esquerda e à direita. */
  padding: number
  paddingRight: number
}

export interface ImageBlock extends Rect {
  kind: 'image'
  image: PlacedImage
  /**
   * Ao lado de texto: a figura flutua e o texto a contorna. Atrás: o texto passa por cima. Fixa: ao lado de outras
   * figuras ou de caixas, no lugar da página, sem empurrar nenhuma.
   */
  placement: 'inline' | 'beside' | 'behind' | 'fixed'
  align: 'left' | 'center' | 'right'
}

export interface RuleBlock extends Rect {
  kind: 'rule'
  border: Border
}

/** Retângulo colorido ou contornado, atrás do texto. Só no Word: `layoutPage` o devolve à parte. */
export interface ShapeBlock extends Rect {
  kind: 'shape'
  fill?: string
  line?: Border
  radius: number
}

export interface ColumnsBlock extends Rect {
  kind: 'columns'
  columns: Array<Rect & { blocks: Block[] }>
}

export type Block = ParagraphBlock | TableBlock | ImageBlock | RuleBlock | ShapeBlock | ColumnsBlock

/** Conteúdo ainda por montar de uma região (página ou célula). */
export interface Items {
  spans: Span[]
  grids: Grid[]
  images: PlacedImage[]
  rules: Rule[]
}

/** Algo que ocupa lugar na região, na hora de empilhar. */
export interface Flow extends FlowBox {
  table?: TableBlock
  image?: PlacedImage
  rule?: Rule
}

export const rectOf = ({ x0, x1, y0, y1 }: Rect): Rect => ({ x0, x1, y0, y1 })
