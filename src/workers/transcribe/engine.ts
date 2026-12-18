/**
 * O Transformers.js e o ONNX Runtime configurados para só ler do próprio site: os modelos do cache dos modelos (ou do
 * site, onde não há cache) e o motor em WebAssembly já lido. Sem isso, ao carregar, o Transformers.js apontaria o
 * motor para o jsDelivr e os modelos para o Hugging Face.
 */
import { MODELS_PATH } from '../../core/models'
import { MODEL_CACHE, openModelCache, readEngine } from '../models/model-store'

export type Transformers = typeof import('@huggingface/transformers')

export async function loadEngine(): Promise<Transformers> {
  const [transformers, engine, cache] = await Promise.all([import('@huggingface/transformers'), readEngine(), openModelCache()])
  const { env } = transformers
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = MODELS_PATH
  // Sem o cache (janela anônima de alguns navegadores), lê direto do site a cada vez.
  env.useBrowserCache = cache !== null
  env.cacheKey = MODEL_CACHE
  // O cache próprio do motor cria um endereço `blob:` para o código dele, que a CSP (script-src 'self') recusa.
  env.useWasmCache = false
  // É o mesmo `env.wasm` do `onnxruntime-web/wasm` que o detector de fala usa (o Vite troca o do WebGPU por ele).
  const wasm = env.backends.onnx.wasm
  if (!wasm) throw new Error('ONNX Runtime sem WebAssembly.')
  // Com um endereço do motor, o ONNX Runtime o buscaria lá (o Transformers.js põe um CDN): o código vem no pacote,
  // e o binário, já lido, daqui.
  wasm.wasmPaths = undefined
  wasm.wasmBinary = engine
  // Uma linha de execução só, mesmo com a página isolada (o Ampliar com IA e o Remover fundo usam a regra de
  // `engine-threads.ts`): com várias, no Firefox, as linhas do motor fecham logo depois de criadas e a transcrição
  // não termina (visto em 17/12/2026; no Chromium funciona). Causa não encontrada: ver `docs/medicao-ia.md`.
  wasm.numThreads = 1
  wasm.proxy = false
  return transformers
}
