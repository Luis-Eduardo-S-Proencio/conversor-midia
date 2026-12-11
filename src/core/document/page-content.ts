import type { Rect } from './geometry'

/** Aparência de um pedaço de texto, já com nome de fonte que o Word conhece. */
export interface TextStyle {
  font: string
  /** Tamanho na página, em pontos. */
  size: number
  bold: boolean
  italic: boolean
  /** "RRGGBB"; "000000" é o preto comum. */
  color: string
}

/** Pedaço de texto contínuo na mesma linha de base e com a mesma aparência, sem espaços nas pontas. */
export interface TextRun {
  text: string
  x0: number
  x1: number
  /** Linha de base. */
  y: number
  style: TextStyle
  /** Começo de cada caractere de `text` (para dividir o pedaço, por exemplo entre células). */
  xs: readonly number[]
  /** Trecho do PDF etiquetado a que o texto pertence, quando o arquivo traz etiquetas. */
  markId?: string
  /** Etiquetado como enfeite da página (cabeçalho, rodapé, número da página). */
  artifact: boolean
  /** Escrito com fonte de fórmulas (ver `isMathFont`). */
  math?: true
}

/** Texto girado (marca d'água, título em pé na margem): fica fora da montagem das linhas. */
export interface RotatedText extends Rect {
  text: string
  style: TextStyle
  /** Quartos de volta no sentido horário; `null` na diagonal (marca d'água). */
  quarterTurns: 0 | 1 | 2 | 3 | null
}

/** Linha reta horizontal ou vertical desenhada na página (bordas de tabela, sublinhados, divisórias). */
export interface Rule extends Rect {
  horizontal: boolean
  thickness: number
  color: string
}

/** Retângulo pintado (fundo de célula, tarja). O de maior `order` fica por cima. */
export interface Fill extends Rect {
  color: string
  order: number
}

/** De onde vêm os pixels: um objeto do PDF (pelo nome) ou dados embutidos na própria lista de desenho. */
export type ImageSource = { kind: 'object'; id: string } | { kind: 'inline'; data: unknown }

export interface PlacedImage extends Rect {
  source: ImageSource
  /** Arquivo da figura já pronto (o mesmo para figuras iguais); sem ele, não deu para ler os pixels. */
  media?: string
  /** Máscara de 1 bit: os pixels marcados recebem esta cor; o resto fica transparente. */
  maskColor?: string
  /** Quartos de volta no sentido horário e depois espelho horizontal, para os pixels ficarem como na página. */
  quarterTurns: 0 | 1 | 2 | 3
  mirrored: boolean
}

export interface LinkArea extends Rect {
  url: string
}

/** Tudo o que interessa de uma página, em pontos, com a origem no canto superior esquerdo e y para baixo. */
export interface PageContent {
  width: number
  height: number
  runs: TextRun[]
  /** Texto sem tinta: o de um reconhecimento (OCR) por cima da página escaneada. */
  hiddenRuns: TextRun[]
  rotated: RotatedText[]
  rules: Rule[]
  fills: Fill[]
  images: PlacedImage[]
  links: LinkArea[]
  /** Bolinhas e quadradinhos desenhados: o Chrome, por exemplo, desenha assim os marcadores de lista. */
  dots: Rect[]
  /** Áreas com desenho de curvas ou linhas inclinadas (logotipo, gráfico). */
  drawings: Rect[]
}
