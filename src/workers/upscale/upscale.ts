/**
 * O Melhorar imagem com inteligência artificial, no Worker: a imagem é estudada (`studyImage`), o modelo do tipo dela
 * (`MODEL_FOR`) a refaz 4 vezes maior no ONNX Runtime, e o resultado é ancorado na original (`anchorToSource`), para as
 * cores e a textura de verdade continuarem lá. Em WebAssembly, é o mesmo motor do Transcrever áudio e do Remover fundo,
 * guardado no mesmo cache; no computador com placa de vídeo (`workers/models/gpu.ts`), a versão dele com WebGPU, mais de 2
 * vezes mais rápida. Se a placa falhar, ao abrir ou no meio de uma foto, o mesmo motor continua no processador, de onde
 * parou. A foto é feita em pedaços (`upscaleTiles`), cada um com uma borda que o modelo lê e que depois é jogada fora, e
 * cada pedaço vai direto para o lugar dele no resultado: na memória ficam só a foto, o resultado e um pedaço por vez. O
 * resultado volta como imagem pronta, e o Worker de imagens grava no formato escolhido. Nada sai do aparelho: os modelos
 * e o motor vêm do próprio site.
 */
import { kindOf, type ImageKind, type StretchFactor } from '../../core/image/analysis'
import { IMAGE_LIMITS } from '../../core/image/inspect'
import { anchorToSource, matchesSource, textureShare, type TextureChoice } from '../../core/image/restore'
import { applyTone, type ToneFix } from '../../core/image/tone'
import { MODEL_FOR, MODEL_SCALE, UPSCALE_MODELS, placeInResult, upscaleTiles, type UpscaleDevice, type UpscaleTile } from '../../core/image/upscale-model'
import { modelFileUrl } from '../../core/models'
import { UserError } from '../../core/user-error'
import { createCanvas, decodeImage, hasTransparency } from '../decode-image'
import { drawScaled } from '../draw-scaled'
import { workerEngineThreads } from '../models/engine-threads'
import { downloadModels, readEngine, readModelFile } from '../models/model-store'
import { studyImage, studyTone } from '../photo/study'
import { eachPixelRow, free, type Surface } from '../photo/surface'
import type { TaskContext } from '../rpc-host'

type Ort = typeof import('onnxruntime-web/wasm')
type Session = Awaited<ReturnType<Ort['InferenceSession']['create']>>

interface Model {
  ort: Ort
  session: Session
  input: string
  output: string
  /** Onde está rodando (pode não ser onde foi pedido: ver `openModel`). */
  device: UpscaleDevice
}

async function openSession(ort: Ort, kind: ImageKind, device: UpscaleDevice): Promise<Model> {
  const pack = MODEL_FOR[kind]
  const [file] = pack.files
  if (!file) throw new Error('Modelo sem arquivo.')
  const bytes = await readModelFile({ url: modelFileUrl(pack, file.path), bytes: file.bytes })
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: [device === 'gpu' ? 'webgpu' : 'wasm'], logSeverityLevel: 3 })
  const [input] = session.inputNames
  const [output] = session.outputNames
  if (!input || !output) throw new Error('Modelo sem entrada ou saída.')
  return { ort, session, input, output, device }
}

const PROBE_SIDE = 32

/** Um quadrado cinza tem de continuar cinza: pega a placa (ou o programa dela) que abre o modelo, mas erra a conta. */
async function checkGpu({ ort, session, input, output }: Model): Promise<void> {
  const gray = new Float32Array(3 * PROBE_SIDE * PROBE_SIDE).fill(0.5)
  const results = await session.run({ [input]: new ort.Tensor('float32', gray, [1, 3, PROBE_SIDE, PROBE_SIDE]) })
  const values = results[output]?.data
  if (!(values instanceof Float32Array) || !values.every((value) => Math.abs(value - 0.5) < 0.15)) throw new Error('A placa de vídeo não fez a conta certa.')
}

/** O modelo na placa de vídeo, conferido; se ela não servir, no processador, com o mesmo motor. */
async function openModel(ort: Ort, kind: ImageKind, device: UpscaleDevice): Promise<Model> {
  if (device === 'gpu') {
    try {
      const model = await openSession(ort, kind, 'gpu')
      await checkGpu(model)
      return model
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Placa de vídeo recusada, seguindo no processador:', error)
    }
  }
  return openSession(ort, kind, 'cpu')
}

let engine: Promise<Ort> | undefined

/** O motor, carregado uma vez por Worker. */
function loadEngine(device: UpscaleDevice): Promise<Ort> {
  engine ??= (async () => {
    const [ort, binary] = await Promise.all([device === 'gpu' ? import('onnxruntime-web-gpu') : import('onnxruntime-web/wasm'), readEngine(device)])
    // Como no Remover fundo (`workers/background/find-subject.ts`): o motor já lido, sem buscá-lo em outro endereço,
    // e as linhas de execução da regra única (`engine-threads.ts`).
    ort.env.wasm.wasmBinary = binary
    ort.env.wasm.numThreads = workerEngineThreads()
    ort.env.wasm.proxy = false
    ort.env.logLevel = 'error'
    return ort
  })().catch((error: unknown) => {
    engine = undefined
    throw error
  })
  return engine
}

const models: Partial<Record<ImageKind, Promise<Model>>> = {}

/** O modelo de cada tipo, aberto uma vez por Worker: as fotos de um lote usam o mesmo. */
function loadModel(kind: ImageKind, device: UpscaleDevice): Promise<Model> {
  const opening = (models[kind] ??= loadEngine(device)
    .then((ort) => openModel(ort, kind, device))
    .catch((error: unknown) => {
      delete models[kind]
      throw error
    }))
  return opening
}

/** Baixa e guarda os modelos e o motor (a pessoa já confirmou o tamanho). */
export async function prepareModel({ device }: { device: UpscaleDevice }, { progress }: TaskContext): Promise<void> {
  await downloadModels(UPSCALE_MODELS, progress, device)
}

/** Os aumentos que a tela oferece (o Worker não confia no que recebe). */
const FACTORS: readonly number[] = [1, 1.5, 2, 3, 4]

export interface UpscaleInput {
  file: Blob
  factor: number
  /** O aumento foi escolhido pela ferramenta: imagem já esticada cresce menos, até onde há detalhe para mostrar. */
  autoFactor: boolean
  /** Sem ele, o tipo que as medidas da imagem indicam. */
  kind?: ImageKind
  texture: TextureChoice
  /** Corrigir cor e luz, se for uma foto que precisa. */
  tone: boolean
  /** Onde rodar. O mesmo do `prepareModel`: cada um tem o motor dele. */
  device: UpscaleDevice
}

export interface UpscaleOutput {
  /** A foto melhorada, já em pé e com a transparência que tinha. */
  image: ImageBitmap
  /** Como foi tratada. */
  kind: ImageKind
  /** Quantas vezes a original estava esticada além da resolução de verdade. */
  stretch: StretchFactor
}

/** RGB de 0 a 1, um plano por canal (NCHW), como o modelo foi treinado. */
function planesOf(data: Uint8ClampedArray, area: number): Float32Array {
  const planes = new Float32Array(3 * area)
  for (let index = 0; index < area; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) planes[channel * area + index] = (data[index * 4 + channel] ?? 0) / 255
  }
  return planes
}

/** A transparência como imagem cinza, para o modelo firmar o contorno dela também. */
function alphaPlanes(data: Uint8ClampedArray, area: number): Float32Array {
  const planes = new Float32Array(3 * area)
  for (let index = 0; index < area; index += 1) planes[index] = planes[area + index] = planes[2 * area + index] = (data[index * 4 + 3] ?? 0) / 255
  return planes
}

/** Passos com que a cor do objeto avança sobre o transparente. */
const BLEED = 6

/** A cor de um pixel transparente vem preta: levada ao modelo, sujaria o contorno. Ela passa a ser a do objeto ao lado. */
function bleedColors(data: Uint8ClampedArray, width: number, height: number): void {
  const known = new Uint8Array(width * height)
  const mean = [0, 0, 0]
  let count = 0
  for (let at = 0; at < known.length; at += 1) {
    if ((data[at * 4 + 3] ?? 0) < 8) continue
    known[at] = 1
    count += 1
    for (let channel = 0; channel < 3; channel += 1) mean[channel] = (mean[channel] ?? 0) + (data[at * 4 + channel] ?? 0)
  }
  for (let step = 0; step < BLEED; step += 1) {
    const found: number[] = []
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = y * width + x
        if (known[at]) continue
        const sum = [0, 0, 0]
        let near = 0
        for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny += 1) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx += 1) {
            const other = ny * width + nx
            if (!known[other]) continue
            near += 1
            for (let channel = 0; channel < 3; channel += 1) sum[channel] = (sum[channel] ?? 0) + (data[other * 4 + channel] ?? 0)
          }
        }
        if (near === 0) continue
        for (let channel = 0; channel < 3; channel += 1) data[at * 4 + channel] = (sum[channel] ?? 0) / near
        found.push(at)
      }
    }
    for (const at of found) known[at] = 1
  }
  // Longe do objeto ninguém vê: a cor média, sem criar contorno.
  for (let at = 0; at < known.length; at += 1) if (!known[at]) for (let channel = 0; channel < 3; channel += 1) data[at * 4 + channel] = count === 0 ? 0 : (mean[channel] ?? 0) / count
}

/** O resultado do modelo não parece com o pedaço que entrou: a conta saiu errada. */
class WrongResult extends Error {}

/** Um pedaço refeito 4 vezes maior e ancorado no que entrou. */
async function runModel({ ort, session, input, output }: Model, planes: Float32Array, width: number, height: number, texture: number, flat: boolean): Promise<Float32Array> {
  const results = await session.run({ [input]: new ort.Tensor('float32', planes, [1, 3, height, width]) })
  const values = results[output]?.data
  if (!(values instanceof Float32Array) || values.length !== planes.length * MODEL_SCALE * MODEL_SCALE) throw new Error('O modelo não devolveu a imagem ampliada.')
  if (!matchesSource(values, planes, width, height, MODEL_SCALE)) throw new WrongResult('O modelo devolveu outra imagem.')
  anchorToSource(values, planes, width, height, MODEL_SCALE, texture, flat)
  return values
}

interface Treatment {
  kind: ImageKind
  texture: number
  /** A imagem tem partes transparentes. */
  alpha: boolean
}

/** Um pedaço pronto, só a parte dele (sem a borda), num canvas. */
async function upscaleTile(model: Model, source: OffscreenCanvasRenderingContext2D, { core, read }: UpscaleTile, { kind, texture, alpha }: Treatment): Promise<OffscreenCanvas> {
  const { data } = source.getImageData(read.x, read.y, read.width, read.height)
  const area = read.width * read.height
  const see = alpha && data.some((value, index) => index % 4 === 3 && value < 255)
  const mask = see ? await runModel(model, alphaPlanes(data, area), read.width, read.height, 0, true) : null
  if (see) bleedColors(data, read.width, read.height)
  const values = await runModel(model, planesOf(data, area), read.width, read.height, texture, kind === 'drawing')
  const outWidth = read.width * MODEL_SCALE
  const plane = area * MODEL_SCALE * MODEL_SCALE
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
      // Quase transparente e quase opaco viram os extremos: o fundo tem de sumir por inteiro.
      const seen = mask ? (mask[from] ?? 0) : 1
      pixels.data[to + 3] = seen < 0.03 ? 0 : seen > 0.97 ? 255 : seen * 255
    }
  }
  const tile = createCanvas(width, height)
  tile.context.putImageData(pixels, 0, 0)
  return tile.canvas
}

/** O pedaço ampliado por cálculo: no lugar de um resultado errado, nunca uma imagem pior. */
function enlargeTile(source: OffscreenCanvasRenderingContext2D, { core }: UpscaleTile): OffscreenCanvas {
  const tile = createCanvas(core.width * MODEL_SCALE, core.height * MODEL_SCALE)
  tile.context.imageSmoothingQuality = 'high'
  tile.context.drawImage(source.canvas, core.x, core.y, core.width, core.height, 0, 0, tile.canvas.width, tile.canvas.height)
  return tile.canvas
}

/** O mesmo pedaço, no processador se a placa de vídeo parar no meio (o computador dormiu, o driver reiniciou). */
async function upscaleTileSafely(model: Model, source: OffscreenCanvasRenderingContext2D, tile: UpscaleTile, treatment: Treatment): Promise<OffscreenCanvas> {
  try {
    return await upscaleTile(model, source, tile, treatment)
  } catch (error) {
    if (model.device === 'cpu') {
      if (error instanceof WrongResult) return enlargeTile(source, tile)
      throw error
    }
    if (import.meta.env.DEV) console.warn('A placa de vídeo parou, seguindo no processador:', error)
    models[treatment.kind] = openSession(model.ort, treatment.kind, 'cpu')
    return upscaleTileSafely(await models[treatment.kind]!, source, tile, treatment)
  }
}

/** Menor lado que uma imagem encolhida ao tamanho de verdade ainda pode ter. */
const LEAST_SIDE = 32

/** A imagem no tamanho em que o detalhe dela está: a esticada volta ao de antes, e o modelo refaz o que falta. */
function nativeSource(bitmap: ImageBitmap, stretch: StretchFactor): Surface {
  const source = createCanvas(Math.round(bitmap.width / stretch), Math.round(bitmap.height / stretch))
  if (stretch === 1) source.context.drawImage(bitmap, 0, 0)
  else drawScaled(bitmap, source.context, { x: 0, y: 0, width: source.canvas.width, height: source.canvas.height }, createCanvas)
  return source
}

const TOO_LARGE = 'Com este aumento, a imagem ficaria maior do que um navegador consegue desenhar. Escolha um aumento menor.'

/** A foto melhorada, `factor` vezes maior (o modelo sempre faz 4 vezes; os outros tamanhos saem do resultado reduzido). */
export async function upscale({ file, factor: wanted, autoFactor, kind: chosen, texture, tone, device }: UpscaleInput, { progress }: TaskContext): Promise<UpscaleOutput> {
  if (!FACTORS.includes(wanted)) throw new Error('Aumento inválido.')
  const bitmap = await decodeImage(file)
  let source: Surface | undefined
  let result: Surface | undefined
  let whole: Surface | undefined
  try {
    const { width, height } = bitmap
    let features = studyImage(bitmap)
    const stretch = Math.min(width, height) / features.stretch >= LEAST_SIDE ? features.stretch : 1
    source = nativeSource(bitmap, stretch)
    if (stretch > 1) features = studyImage(source.canvas)
    const kind = chosen ?? kindOf(features)
    const fix: ToneFix | null = tone && kind === 'photo' ? studyTone(bitmap) : null
    bitmap.close()

    const factor = autoFactor ? Math.max(1, Math.min(wanted, MODEL_SCALE / stretch)) : wanted
    const [outWidth, outHeight] = [Math.round(width * factor), Math.round(height * factor)]
    if (outWidth * outHeight > IMAGE_LIMITS.maxPixels) throw new UserError(TOO_LARGE)
    result = createCanvas(outWidth, outHeight)
    const { canvas: from, context } = source
    const treatment: Treatment = { kind, texture: textureShare(kind, features.noise, texture), alpha: hasTransparency(context, from.width, from.height) }
    // Esticada, os pedaços se juntam primeiro no tamanho do modelo: encaixados um a um em medidas quebradas, a emenda apareceria.
    if (stretch > 1) whole = createCanvas(from.width * MODEL_SCALE, from.height * MODEL_SCALE)

    const tiles = upscaleTiles(from.width, from.height)
    for (const [index, tile] of tiles.entries()) {
      const piece = await upscaleTileSafely(await loadModel(kind, device), context, tile, treatment)
      const scale = whole ? MODEL_SCALE : factor
      const target = whole ?? result
      const place = placeInResult(tile.core, scale)
      if (scale === MODEL_SCALE) target.context.drawImage(piece, place.x, place.y)
      else drawScaled(piece, target.context, place, createCanvas)
      piece.width = piece.height = 0
      progress((index + 1) / tiles.length)
    }
    if (whole) drawScaled(whole.canvas, result.context, { x: 0, y: 0, width: outWidth, height: outHeight }, createCanvas)
    if (fix) eachPixelRow(result, (data) => applyTone(data, fix))
    return { image: result.canvas.transferToImageBitmap(), kind, stretch }
  } finally {
    bitmap.close()
    if (source) free(source)
    if (whole) free(whole)
  }
}
