/**
 * Os modelos do Melhorar imagem com inteligência artificial, um por tipo de imagem.
 *
 * Fotos: o Real-ESRGAN "general x4v3" (Wang et al.,
 * "Real-ESRGAN: Training Real-World Blind Super-Resolution with Pure Synthetic Data", ICCVW 2021; código e pesos do
 * repositório xinntao/Real-ESRGAN, BSD-3-Clause). É a rede compacta do projeto (SRVGGNetCompact, 1,2 milhão de
 * parâmetros): amplia 4 vezes e, ao mesmo tempo, tira o ruído e os blocos do JPG, porque foi treinada com fotos
 * estragadas como as reais. Na exportação ONNX do repositório jonathanst29/tinier-upscale-models (BSD-3-Clause, em
 * 32 bits, conferida pelo autor contra os pesos originais), 4,9 MB. Escolhido entre os de uso livre: o Real-ESRGAN
 * x4plus tem 67 MB e é umas 15 vezes mais lento; o Swin2SR leve (8 MB) foi treinado com fotos só reduzidas, sem
 * defeito, e realça os blocos do JPG em vez de tirá-los; o 4xNomosWebPhoto RealPLKSR (30 MB, CC BY 4.0) dá uma pele
 * mais natural, mas é umas 8 vezes mais lento e cria uma trama falsa em foto com ruído e JPG (medido em 29/12/2026).
 *
 * Desenhos, logos e textos: o Real-ESRGAN "animevideo v3" (dos mesmos autores e licença, 0,6 milhão de parâmetros, 2,5 MB),
 * treinado com ilustrações: traço firme, cor chapada sem mancha, e metade do tempo. O "x4plus anime 6B" (18 MB) é 10
 * vezes mais lento e engrossa os traços.
 */
import type { ModelPack } from '../models.ts'
import type { ImageKind } from './analysis.ts'

export const PHOTO_MODEL: ModelPack = {
  id: 'realesr-general-x4v3-899dc1e4',
  repo: 'jonathanst29/tinier-upscale-models',
  revision: '899dc1e4b22bbf1955c2f1739c085edc080cb366',
  files: [{ path: 'realesr-general-x4v3.onnx', bytes: 4_866_396, sha256: '924ebad6532777303582d4ce7811849b88869231a3ae7093e0f21200249df8d5' }],
}

export const DRAWING_MODEL: ModelPack = {
  id: 'realesr-animevideov3-185e9142',
  repo: 'skillsafe-ai/realesr-animevideov3',
  revision: '185e9142d439d17e3fb99395600fb7d08af09de5',
  files: [{ path: 'model.onnx', bytes: 2_492_908, sha256: '78baa685a1a92cac6e14ab2af2a8ad0ef56fa48629563b1414e3a7acc54d86e2' }],
}

export const MODEL_FOR: Record<ImageKind, ModelPack> = { photo: PHOTO_MODEL, drawing: DRAWING_MODEL }

/** Os dois vão juntos no primeiro uso: o tipo só é conhecido com a imagem aberta, e o segundo é pequeno. */
export const UPSCALE_MODELS: readonly ModelPack[] = [PHOTO_MODEL, DRAWING_MODEL]

/** Quantas vezes o modelo amplia. Os outros tamanhos (o original, 1,5×, 2×, 3×) saem do resultado dele, reduzido. */
export const MODEL_SCALE = 4

/**
 * Lado de cada pedaço da foto que o modelo amplia de uma vez. Cada um leva cerca de um segundo no computador (o
 * progresso anda) e pouca memória (umas dezenas de MB), qualquer que seja o tamanho da foto.
 */
export const TILE_SIDE = 192

/**
 * A mais, em volta de cada pedaço: o modelo olha os vizinhos de cada pixel, e sem eles a emenda entre dois pedaços
 * apareceria. Essa borda é ampliada e jogada fora.
 */
export const TILE_MARGIN = 16

/** Onde o modelo roda: no processador ou na placa de vídeo do computador (`workers/models/gpu.ts`). */
export type UpscaleDevice = 'cpu' | 'gpu'

/**
 * Medido no computador (`docs/medicao-ia.md`): o processador, com 4 linhas de execução (com menos, ou no tablet, é
 * mais); a placa de vídeo, numa AMD integrada.
 */
const SECONDS_PER_MEGAPIXEL: Record<UpscaleDevice, number> = { cpu: 40, gpu: 15 }
/** O modelo de desenhos tem metade do tamanho e leva metade do tempo. */
const DRAWING_SHARE = 0.5

/** Acima disto, a tela avisa quanto tempo o modelo leva: perto de 3 minutos nos dois. Decidido em 19/12/2026. */
export const SLOW_PIXELS: Record<UpscaleDevice, number> = { cpu: 4_000_000, gpu: 12_000_000 }

/** Minutos que o modelo leva numa foto, em um computador: depende só das medidas dela, e não do aumento escolhido. */
export function upscaleMinutes({ width, height }: { width: number; height: number }, device: UpscaleDevice, kind: ImageKind = 'photo'): number {
  const share = kind === 'drawing' ? DRAWING_SHARE : 1
  return Math.max(1, Math.round(((width * height) / 1_000_000) * (SECONDS_PER_MEGAPIXEL[device] / 60) * share))
}

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

export interface UpscaleTile {
  /** A parte da foto que este pedaço entrega. */
  core: PixelRect
  /** O que o modelo lê: a parte com a borda, sem passar da foto. */
  read: PixelRect
}

/** Os pedaços, linha por linha, que cobrem a foto inteira sem sobrar nem repetir pixel. */
export function upscaleTiles(width: number, height: number, side = TILE_SIDE, margin = TILE_MARGIN): UpscaleTile[] {
  const tiles: UpscaleTile[] = []
  for (let y = 0; y < height; y += side) {
    for (let x = 0; x < width; x += side) {
      const core = { x, y, width: Math.min(side, width - x), height: Math.min(side, height - y) }
      const left = Math.max(0, x - margin)
      const top = Math.max(0, y - margin)
      const right = Math.min(width, x + core.width + margin)
      const bottom = Math.min(height, y + core.height + margin)
      tiles.push({ core, read: { x: left, y: top, width: right - left, height: bottom - top } })
    }
  }
  return tiles
}

/**
 * Onde a parte de um pedaço cai no resultado, que tem `factor` vezes o tamanho da foto. As pontas são arredondadas
 * pela mesma conta dos dois lados: pedaços vizinhos se encostam, sem fresta nem sobreposição.
 */
export function placeInResult(core: PixelRect, factor: number): PixelRect {
  const x = Math.round(core.x * factor)
  const y = Math.round(core.y * factor)
  return { x, y, width: Math.round((core.x + core.width) * factor) - x, height: Math.round((core.y + core.height) * factor) - y }
}
