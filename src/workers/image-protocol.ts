import type { CollageShadow, PixelRect } from '../core/image/collage'
import type { DetailView } from '../core/image/detail'
import type { OutputFormat } from '../core/image/formats'
import type { ImproveRequest, PixelArea } from '../core/image/improve'
import type { ProcessingErrorCode } from '../core/image/messages'
import type { Dimensions } from '../core/image/resize'

/* Tarefas que o Worker de imagens executa. */

/** Como a imagem é gravada. */
export interface EncodeRecipe {
  target: OutputFormat
  /** De 0 a 1; usada só por formatos com perdas (no PDF, pelo JPG de dentro). */
  quality: number
  /** Cor que substitui a transparência quando o formato não a suporta (JPG, BMP, PDF). */
  background: string
  /**
   * Medidas do resultado, calculadas pela ferramenta sobre as medidas da prévia (imagem já orientada).
   * Sem elas, a imagem mantém o tamanho.
   */
  resize?: Dimensions
}

export interface ConvertJob extends EncodeRecipe {
  kind: 'convert'
  file: Blob
  /** A imagem já aberta (a ampliada pela inteligência artificial): no lugar de abrir o arquivo. Muda de dono ao ser enviada. */
  source?: ImageBitmap
  /** Ruído, ampliação e nitidez, antes de gravar: as forças escolhidas ou o pedido automático. */
  improve?: ImproveRequest
}

/**
 * Um pedaço do resultado em tamanho real, antes e depois, para a pessoa ver antes de processar. Com `improve`, só o
 * pedaço é melhorado; com `encode`, a imagem inteira é gravada (o tamanho do arquivo é o de verdade) e relida.
 */
export interface DetailJob {
  kind: 'detail'
  /** Identifica a foto: pedidos seguidos da mesma não a decodificam de novo. */
  photo: string
  file: Blob
  view: DetailView
  recipe: { improve: ImproveRequest; encode?: never } | { encode: EncodeRecipe; improve?: never }
}

export interface PreviewJob {
  kind: 'preview'
  file: Blob
  /** Formato sem o cabeçalho lido antes: informa também a transparência e as páginas. */
  inspect?: boolean
  /** Maior lado, em pixels. */
  previewSize: number
  thumbnailSize: number
  /** Abre o JPG já menor, no tamanho da prévia, e deixa o arquivo como está: quem exporta reabre no tamanho de que precisa. */
  smaller?: boolean
}

export interface ProbeJob {
  kind: 'probe'
}

export interface ZipJob {
  kind: 'zip'
  entries: Array<{ name: string; blob: Blob }>
}

/** Uma foto da colagem: o arquivo, onde ela entra no quadro e que parte dela aparece (do plano em core/image/collage). */
export interface CollageJobPiece {
  file: Blob
  /** Retângulo da foto no quadro, em pixels, girado em torno do centro (graus, sentido horário). */
  box: { cx: number; cy: number; width: number; height: number; rotation: number }
  radius: number
  /** Moldura em volta da foto, em pixels (0 = sem moldura). */
  border: number
  borderColor: string
  /** Parte da foto que aparece, em pixels da foto já orientada. */
  source: PixelRect
  /** Medidas da foto a que `source` se refere: ela pode ser aberta menor. Sem elas, são as da foto aberta. */
  photo?: Dimensions
}

/** Várias fotos num quadro só, desenhadas na ordem (a última fica por cima), gravado em JPG. */
export interface CollageJob {
  kind: 'collage'
  width: number
  height: number
  background: string
  quality: number
  shadow?: CollageShadow
  pieces: CollageJobPiece[]
}

export type ImageJob = ConvertJob | PreviewJob | ProbeJob | ZipJob | CollageJob | DetailJob

/* Resultados, um por tipo de tarefa. */

export interface ConvertOutput {
  kind: 'convert'
  blob: Blob
  width: number
  height: number
}

export interface PreviewOutput {
  kind: 'preview'
  preview: Blob
  thumbnail: Blob
  /** Dimensões da imagem original, já orientada. */
  width: number
  height: number
  /** Só com `inspect`. */
  hasAlpha?: boolean
  /** Só com `inspect`, no TIFF de mais de uma página. */
  pages?: number
  /** Só com `inspect`, no GIF. */
  animated?: boolean
  /** A foto só abriu reduzida: esta cópia toma o lugar do arquivo. */
  replacement?: Blob
}

export interface ProbeOutput {
  kind: 'probe'
  webpEncoding: boolean
}

export interface ZipOutput {
  kind: 'zip'
  blob: Blob
}

export interface CollageOutput {
  kind: 'collage'
  blob: Blob
  width: number
  height: number
}

export interface DetailOutput {
  kind: 'detail'
  before: ImageBitmap
  after: ImageBitmap
  /** Medidas do resultado inteiro. */
  width: number
  height: number
  /** A parte mostrada, nele. */
  area: PixelArea
  /** Tamanho do arquivo, com `encode`. */
  size?: number
}

export type JobOutput = ConvertOutput | PreviewOutput | ProbeOutput | ZipOutput | CollageOutput | DetailOutput

export type OutputFor<J extends ImageJob> = Extract<JobOutput, { kind: J['kind'] }>

/* Mensagens trocadas com o Worker: todo pedido recebe uma resposta de sucesso ou de erro. */

export type WorkerRequest = ImageJob & { id: number }

export type WorkerResponse =
  | { id: number; ok: true; output: JobOutput }
  | { id: number; ok: false; code: ProcessingErrorCode }
