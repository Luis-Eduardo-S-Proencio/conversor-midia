/**
 * O modelo do Remover fundo com inteligência artificial: o ISNet "general use" (Qin et al., "Highly Accurate
 * Dichotomous Image Segmentation", ECCV 2022; pesos do repositório xuebinqin/DIS, Apache 2.0), na exportação ONNX do
 * rembg (MIT), sem as saídas auxiliares e compactado em 8 bits pela conversão do Transformers.js (repositório
 * Ko033/isnet-general-use-onnx, Apache 2.0). Separa o objeto principal de qualquer fundo, não só pessoas. Escolhido
 * entre os de uso livre: os outros que separam qualquer objeto têm de 88 a 224 MB (BiRefNet, o ISNet em 16 ou 32
 * bits); os pequenos, como o MODNet, só separam pessoas; o RMBG não permite uso comercial.
 */
import type { ModelPack } from '../models.ts'

export const BACKGROUND_MODEL: ModelPack = {
  id: 'isnet-general-use-5349b617',
  repo: 'Ko033/isnet-general-use-onnx',
  revision: '5349b617911fd60c619b52f32e2b593517b78df3',
  files: [{ path: 'onnx/model_quantized.onnx', bytes: 45_902_969, sha256: '5039225b9a4ac3df55f185d24b7a92d640c86cc4747002d7f23351e394de03a6' }],
}

/** O modelo vê a foto esticada num quadrado deste lado e devolve a máscara do mesmo tamanho. */
export const MASK_SIDE = 1024

/** Cada canal entra como `valor / 255 − 0,5` (média 0,5, desvio 1), como no treino. */
export const PIXEL_OFFSET = 0.5
