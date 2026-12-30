/**
 * O Remover fundo com inteligência artificial, no Worker: o ISNet (`BACKGROUND_MODEL`) no ONNX Runtime em WebAssembly,
 * o mesmo motor do Transcrever áudio, guardado no mesmo cache. A foto entra esticada num quadrado de 1024 px; sai a
 * máscara do objeto no mesmo quadrado (`SubjectMask`), que o Worker de imagens usa para recortar a foto inteira
 * (`core/image/cutout.ts`). Nada sai do aparelho: o modelo e o motor vêm do próprio site.
 */
import { addFlatGrain } from '../../core/image/background-grain'
import { BACKGROUND_MODEL, MASK_SIDE, PIXEL_OFFSET } from '../../core/image/background-model'
import type { SubjectMask } from '../../core/image/cutout'
import { modelFileUrl } from '../../core/models'
import { createCanvas, decodeImage } from '../decode-image'
import { drawScaled } from '../draw-scaled'
import { workerEngineThreads } from '../models/engine-threads'
import { downloadModels, readEngine, readModelFile } from '../models/model-store'
import type { TaskContext } from '../rpc-host'

type Ort = typeof import('onnxruntime-web/wasm')
type Session = Awaited<ReturnType<Ort['InferenceSession']['create']>>

let loading: Promise<{ ort: Ort; session: Session }> | undefined

/** O motor e o modelo, carregados uma vez por Worker: as fotos de um lote usam o mesmo. */
function loadModel(): Promise<{ ort: Ort; session: Session }> {
  loading ??= (async () => {
    const [file] = BACKGROUND_MODEL.files
    if (!file) throw new Error('Modelo sem arquivo.')
    const [ort, engine, model] = await Promise.all([import('onnxruntime-web/wasm'), readEngine(), readModelFile({ url: modelFileUrl(BACKGROUND_MODEL, file.path), bytes: file.bytes })])
    // Como no Transcrever (`workers/transcribe/engine.ts`): o motor já lido, sem buscá-lo em outro endereço, e as
    // linhas de execução da regra única (`engine-threads.ts`).
    ort.env.wasm.wasmBinary = engine
    ort.env.wasm.numThreads = workerEngineThreads()
    ort.env.wasm.proxy = false
    // Sem os avisos de otimização do motor no console (ex.: partes do modelo que ele não usa); erros continuam.
    ort.env.logLevel = 'error'
    const session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], logSeverityLevel: 3 })
    return { ort, session }
  })().catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}

/** Baixa e guarda o modelo e o motor (a pessoa já confirmou o tamanho). */
export async function prepareModel(_input: Record<string, never>, { progress }: TaskContext): Promise<void> {
  await downloadModels([BACKGROUND_MODEL], progress)
}

/** A foto como o modelo a vê: esticada no quadrado, cada canal em `valor / 255 − 0,5`, um plano por canal. */
async function modelInput(file: Blob): Promise<Float32Array> {
  const bitmap = await decodeImage(file)
  const { canvas, context } = createCanvas(MASK_SIDE, MASK_SIDE)
  try {
    // O que já era transparente aparece sobre branco: o modelo foi treinado com fotos sem transparência.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, MASK_SIDE, MASK_SIDE)
    drawScaled(bitmap, context, { x: 0, y: 0, width: MASK_SIDE, height: MASK_SIDE }, createCanvas)
  } finally {
    bitmap.close()
  }
  const { data } = context.getImageData(0, 0, MASK_SIDE, MASK_SIDE)
  canvas.width = canvas.height = 0
  addFlatGrain(data, MASK_SIDE)
  const area = MASK_SIDE * MASK_SIDE
  const input = new Float32Array(3 * area)
  for (let index = 0; index < area; index += 1) {
    for (let channel = 0; channel < 3; channel += 1) input[channel * area + index] = (data[index * 4 + channel] ?? 0) / 255 - PIXEL_OFFSET
  }
  return input
}

/** Onde está o objeto principal da foto: a máscara do modelo, de 0 (fundo) a 255 (objeto). */
export async function findSubject({ file }: { file: Blob }, { progress }: TaskContext): Promise<SubjectMask> {
  const [{ ort, session }, input] = await Promise.all([loadModel(), modelInput(file)])
  progress(0.1)
  const [inputName] = session.inputNames
  const [outputName] = session.outputNames
  if (!inputName || !outputName) throw new Error('Modelo sem entrada ou saída.')
  const outputs = await session.run({ [inputName]: new ort.Tensor('float32', input, [1, 3, MASK_SIDE, MASK_SIDE]) })
  const chances = outputs[outputName]?.data
  const area = MASK_SIDE * MASK_SIDE
  if (!(chances instanceof Float32Array) || chances.length !== area) throw new Error('O modelo não devolveu a máscara.')
  // Como no rembg: a menor chance da foto vira 0, e a maior, 255.
  let low = Infinity
  let high = -Infinity
  for (const value of chances) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const range = high - low
  const data = new Uint8Array(area)
  if (range > 1e-6) for (let index = 0; index < area; index += 1) data[index] = Math.round((((chances[index] ?? 0) - low) / range) * 255)
  progress(1)
  return { data, side: MASK_SIDE }
}
