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
export type NoteKind = 'footnote' | 'endnote'

/** O número de uma nota: o que está na frase ou o que abre a própria nota. */
export interface NoteLink {
  id: number
  kind: NoteKind
  /** O que abre a nota, na área dela. */
  self?: true
}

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
  /** É o número de uma nota de rodapé ou de fim (ver `notes.ts`). */
  note?: NoteLink
}

/** Texto girado (marca d'água, título em pé na margem): fica fora da montagem das linhas. */
export interface RotatedText extends Rect {
  text: string
  style: TextStyle
  /** Quartos de volta no sentido horário; `null` na diagonal (marca d'água). */
  quarterTurns: 0 | 1 | 2 | 3 | null
  /** Quantas linhas o texto ocupa, lado a lado (1 quando não vem). */
  lines?: number
}

/** Contorno de um retângulo desenhado de uma vez: a borda de uma forma. */
export interface Outline extends Rect {
  thickness: number
  color: string
  /** Raio dos cantos arredondados; 0 nos cantos retos. */
  radius: number
}

/** Linha reta horizontal ou vertical desenhada na página (bordas de tabela, sublinhados, divisórias). */
export interface Rule extends Rect {
  horizontal: boolean
  thickness: number
  color: string
  /** O contorno de que esta linha é um dos lados. */
  outline?: Outline
}

/** Retângulo pintado (fundo de célula, tarja). O de maior `order` fica por cima. */
export interface Fill extends Rect {
  color: string
  order: number
  /** Raio dos cantos arredondados. */
  radius?: number
}

/** Área pintada com degradê ou estampa. */
export interface Gradient extends Rect {
  /** A cor média dele; `null` quando não dá para saber (estampa). */
  color: string | null
  order: number
}

/** Bolinha, quadradinho ou ponta de seta. */
export interface Dot extends Rect {
  color?: string
  shape?: 'round' | 'square' | 'arrow'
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
  /** A altura dela na página, na mesma conta dos fundos pintados (ver `Fill`); sem ela, por cima deles. */
  order?: number
  /** Fundo em degradê desenhado à parte: não é uma figura no meio do texto. */
  backdrop?: true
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
  dots: Dot[]
  /** Áreas com desenho de curvas ou linhas inclinadas (logotipo, gráfico). */
  drawings: Rect[]
  /** Áreas com degradê ou estampa, até a leitura decidir o que fazer com elas (ver `gradients.ts`). */
  gradients: Gradient[]
}
