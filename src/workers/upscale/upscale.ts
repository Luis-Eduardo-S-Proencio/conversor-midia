/**
 * O Ampliar com inteligência artificial, no Worker: o Real-ESRGAN (`UPSCALE_MODEL`) no ONNX Runtime em WebAssembly, o
 * mesmo motor do Transcrever áudio e do Remover fundo, guardado no mesmo cache. A foto é ampliada em pedaços
 * (`upscaleTiles`), cada um com uma borda que o modelo lê e que depois é jogada fora, e cada pedaço vai direto para o
 * lugar dele no resultado, já no aumento pedido: na memória ficam só a foto, o resultado e um pedaço por vez. O
 * resultado volta como imagem pronta, e o Worker de imagens grava no formato escolhido. Nada sai do aparelho: o modelo
 * e o motor vêm do próprio site.
 */
import { IMAGE_LIMITS } from '../../core/image/inspect'
import { MODEL_SCALE, UPSCALE_MODEL, placeInResult, upscaleTiles, type UpscaleTile } from '../../core/image/upscale-model'
import { modelFileUrl } from '../../core/models'
import { UserError } from '../../core/user-error'
import { createCanvas, decodeImage, hasTransparency } from '../decode-image'
import { drawScaled } from '../draw-scaled'
import { workerEngineThreads } from '../models/engine-threads'
import { downloadModels, readEngine, readModelFile } from '../models/model-store'
import type { TaskContext } from '../rpc-host'

type Ort = typeof import('onnxruntime-web/wasm')
type Session = Awaited<ReturnType<Ort['InferenceSession']['create']>>

interface Model {
  ort: Ort
  session: Session
  input: string
  output: string
}

let loading: Promise<Model> | undefined

/** O motor e o modelo, carregados uma vez por Worker: as fotos de um lote usam o mesmo. */
function loadModel(): Promise<Model> {
  loading ??= (async () => {
    const [file] = UPSCALE_MODEL.files
    if (!file) throw new Error('Modelo sem arquivo.')
    const [ort, engine, model] = await Promise.all([import('onnxruntime-web/wasm'), readEngine(), readModelFile({ url: modelFileUrl(UPSCALE_MODEL, file.path), bytes: file.bytes })])
    // Como no Remover fundo (`workers/background/find-subject.ts`): o motor já lido, sem buscá-lo em outro endereço,
    // e as linhas de execução da regra única (`engine-threads.ts`).
    ort.env.wasm.wasmBinary = engine
    ort.env.wasm.numThreads = workerEngineThreads()
    ort.env.wasm.proxy = false
    ort.env.logLevel = 'error'
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], logSeverityLevel: 3 })
    const [input] = session.inputNames
    const [output] = session.outputNames
    if (!input || !output) throw new Error('Modelo sem entrada ou saída.')
    return { ort, session, input, output }
  })().catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}

/** Baixa e guarda o modelo e o motor (a pessoa já confirmou o tamanho). */
export async function prepareModel(_input: Record<string, never>, { progress }: TaskContext): Promise<void> {
  await downloadModels([UPSCALE_MODEL], progress)
}

/** Os aumentos que a tela oferece (o Worker não confia no que recebe). */
const FACTORS: readonly number[] = [1.5, 2, 3, 4]

export interface UpscaleInput {
  file: Blob
  factor: number
}

export interface UpscaleOutput {
  /** A foto ampliada, já em pé e com a transparência que tinha. */
  image: ImageBitmap
}

/** Um pedaço ampliado 4 vezes pelo modelo, só a parte dele (sem a borda), num canvas. */
async function upscaleTile({ ort, session, input, output }: Model, source: OffscreenCanvasRenderingContext2D, { core, read }: UpscaleTile): Promise<OffscreenCanvas> {
  const { data } = source.getImageData(read.x, read.y, read.width, read.height)
  const area = read.width * read.height
  // RGB de 0 a 1, um plano por canal (NCHW), como o modelo foi treinado.
  const planes = new Float32Array(3 * area)
  for (let index = 0; index < area; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) planes[channel * area + index] = (data[index * 4 + channel] ?? 0) / 255
  }
  const results = await session.run({ [input]: new ort.Tensor('float32', planes, [1, 3, read.height, read.width]) })
  const values = results[output]?.data
  const [outWidth, outHeight] = [read.width * MODEL_SCALE, read.height * MODEL_SCALE]
  const plane = outWidth * outHeight
  if (!(values instanceof Float32Array) || values.length !== 3 * plane) throw new Error('O modelo não devolveu a imagem ampliada.')
  const [left, top] = [(core.x - read.x) * MODEL_SCALE, (core.y - read.y) * MODEL_SCALE]
  const [width, height] = [core.width * MODEL_SCALE, core.height * MODEL_SCALE]
  const pixels = new ImageData(width, height)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = (top + y) * outWidth + left + x
      const to = (y * width + x) * 4
      // O Uint8ClampedArray arredonda e prende entre 0 e 255 (o modelo passa um pouco das pontas).
      pixels.data[to] = (values[from] ?? 0) * 255
      pixels.data[to + 1] = (values[plane + from] ?? 0) * 255
      pixels.data[to + 2] = (values[2 * plane + from] ?? 0) * 255
      pixels.data[to + 3] = 255
    }
  }
  const tile = createCanvas(width, height)
  tile.context.putImageData(pixels, 0, 0)
  return tile.canvas
}

/** A foto ampliada `factor` vezes pelo modelo (que amplia 4 vezes; os outros aumentos saem do resultado reduzido). */
export async function upscale({ file, factor }: UpscaleInput, { progress }: TaskContext): Promise<UpscaleOutput> {
  if (!FACTORS.includes(factor)) throw new Error('Aumento inválido.')
  const [model, bitmap] = await Promise.all([loadModel(), decodeImage(file)])
  const { width, height } = bitmap
  const [outWidth, outHeight] = [Math.round(width * factor), Math.round(height * factor)]
  if (outWidth * outHeight > IMAGE_LIMITS.maxPixels) {
    bitmap.close()
    throw new UserError('Com este aumento, a imagem ficaria maior do que um navegador consegue desenhar. Escolha um aumento menor.')
  }
  const source = createCanvas(width, height)
  source.context.drawImage(bitmap, 0, 0)
  let result: ReturnType<typeof createCanvas>
  try {
    result = createCanvas(outWidth, outHeight)
    if (hasTransparency(source.context, width, height)) {
      // A transparência vem da foto, ampliada como sempre; o modelo pinta só a cor, por cima do que não é transparente.
      result.context.imageSmoothingQuality = 'high'
      result.context.drawImage(bitmap, 0, 0, outWidth, outHeight)
      result.context.globalCompositeOperation = 'source-atop'
    }
  } finally {
    bitmap.close()
  }
  try {
    const tiles = upscaleTiles(width, height)
    for (const [index, tile] of tiles.entries()) {
      const piece = await upscaleTile(model, source.context, tile)
      const place = placeInResult(tile.core, factor)
      if (factor === MODEL_SCALE) result.context.drawImage(piece, place.x, place.y)
      else drawScaled(piece, result.context, place, createCanvas)
      piece.width = piece.height = 0
      progress((index + 1) / tiles.length)
    }
  } finally {
    source.canvas.width = source.canvas.height = 0
  }
  return { image: result.canvas.transferToImageBitmap() }
}
