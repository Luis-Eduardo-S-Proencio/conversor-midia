/** Regras do recorte de vídeo que não existem no de imagem. Funções puras: sem React nem DOM. */
import type { Dimensions } from '../image/resize'

/** Menor lado da área, em pixels: codificadores de vídeo recusam quadros minúsculos. */
export const MIN_VIDEO_CROP_SIDE = 16

const even = (side: number) => side - (side % 2)

/** Codificadores H.264 exigem largura e altura pares: onde a medida for ímpar, ela perde 1 px. Assim o vídeo sai sempre em H.264, o formato que toca em todo lugar. */
export const encodableSize = (size: Dimensions): Dimensions => ({ width: even(size.width), height: even(size.height) })
