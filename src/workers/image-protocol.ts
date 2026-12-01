import type { CollageShadow, PixelRect } from '../core/image/collage'
import type { CropRect } from '../core/image/crop'
import type { OutputFormat } from '../core/image/formats'
import type { ProcessingErrorCode } from '../core/image/messages'
import type { Orientation } from '../core/image/orientation'
import type { Dimensions } from '../core/image/resize'

/* Tarefas que o Worker de imagens executa. */

interface ConvertBase {
  kind: 'convert'
  file: Blob
  target: OutputFormat
  /** De 0 a 1; usada só por formatos com perdas (no PDF, pelo JPG de dentro). */
  quality: number
  /** Cor que substitui a transparência quando o formato não a suporta (JPG, BMP, PDF). */
  background: string
}

/** Medidas, orientação ou recorte, nunca mais de um: cada ferramenta faz uma só coisa com a imagem. */
export type ConvertJob = ConvertBase &
  (
    | {
        /**
         * Medidas do resultado, calculadas pela ferramenta sobre as medidas da prévia (imagem já orientada).
         * Sem elas, a imagem mantém o tamanho.
         */
        resize?: Dimensions
        orientation?: never
        crop?: never
      }
    | {
        /** Giro e espelhamento sobre a imagem como ela aparece (orientação EXIF já aplicada). */
        orientation: Orientation
        resize?: never
        crop?: never
      }
    | {
        /** Área a manter, em pixels da imagem como ela aparece (orientação EXIF já aplicada). */
        crop: CropRect
        resize?: never
        orientation?: never
      }
  )

export interface PreviewJob {
  kind: 'preview'
  file: Blob
  /** Maior lado, em pixels. */
  previewSize: number
  thumbnailSize: number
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

/**
 * Imagem num formato que as ferramentas não leem direto (HEIC, AVIF, GIF, BMP): vira JPG (fotos) ou PNG (sem
 * perdas, com transparência), e dali em diante é uma imagem comum.
 */
export interface ImportJob {
  kind: 'import'
  file: Blob
}

export type ImageJob = ConvertJob | PreviewJob | ProbeJob | ZipJob | CollageJob | ImportJob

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

export interface ImportOutput {
  kind: 'import'
  blob: Blob
}

export type JobOutput = ConvertOutput | PreviewOutput | ProbeOutput | ZipOutput | CollageOutput | ImportOutput

export type OutputFor<J extends ImageJob> = Extract<JobOutput, { kind: J['kind'] }>

/* Mensagens trocadas com o Worker: todo pedido recebe uma resposta de sucesso ou de erro. */

export type WorkerRequest = ImageJob & { id: number }

export type WorkerResponse =
  | { id: number; ok: true; output: JobOutput }
  | { id: number; ok: false; code: ProcessingErrorCode }
