/**
 * O que as ferramentas com inteligência artificial (Transcrever áudio, Remover fundo) baixam uma vez e guardam no
 * aparelho: os modelos (servidos pelo site em `/modelos/`) e o motor que os executa (ONNX Runtime em WebAssembly), o
 * mesmo para todos. Ficam num cache só deles, fora dos caches das versões do site: um deploy novo não os apaga, e a
 * pessoa não baixa tudo de novo. Usado pela página (falta baixar algo?) e pelos Workers (baixar e ler). Nada da pessoa
 * entra aqui: só arquivos do próprio site.
 */
import ortGpuWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { ALL_MODEL_PACKS, modelFileUrl, type ModelPack } from '../../core/models'
import { UserError } from '../../core/user-error'

/** Sem o prefixo `media-tools-` dos caches das versões, que o service worker apaga quando ficam velhos. */
export const MODEL_CACHE = 'media-tools:modelos'

/** Tamanho do motor (`onnxruntime-web`, versão fixada pelo Transformers.js); o teste confere com o do pacote. */
export const ORT_WASM_BYTES = 14_264_838
export const ORT_WASM_URL: string = ortWasmUrl

export interface Download {
  url: string
  bytes: number
}

/**
 * O motor comum (`cpu`) e o do Ampliar com IA na placa de vídeo (`gpu`), que também roda no processador: quem usa o
 * segundo não precisa do primeiro, nem se a placa falhar no meio.
 */
export type EngineKind = 'cpu' | 'gpu'

export const ENGINES: Record<EngineKind, Download> = {
  cpu: { url: ORT_WASM_URL, bytes: ORT_WASM_BYTES },
  gpu: { url: ortGpuWasmUrl, bytes: 26_861_777 },
}

/** O que estes modelos precisam, com o motor. */
export function downloadsFor(packs: readonly ModelPack[], engine: EngineKind = 'cpu'): Download[] {
  return [...packs.flatMap((pack) => pack.files.map((file) => ({ url: modelFileUrl(pack, file.path), bytes: file.bytes }))), ENGINES[engine]]
}

/** Tudo o que pode ficar guardado: o que não estiver aqui é de uma versão anterior e sai do cache. */
export const ALL_DOWNLOADS: readonly Download[] = [...downloadsFor(ALL_MODEL_PACKS), ENGINES.gpu]

const NO_SPACE = 'Não há espaço suficiente no aparelho para guardar o modelo. Libere espaço e tente novamente.'
const BROKEN = 'O download do modelo não foi concluído. Verifique a conexão com a internet e tente novamente.'
const OFFLINE = 'Não foi possível baixar o modelo. Verifique a conexão com a internet e tente novamente.'

/** O cache dos modelos, ou `null` onde o navegador não deixa guardar (a janela anônima de alguns navegadores). */
export async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null
  try {
    return await caches.open(MODEL_CACHE)
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Cache dos modelos indisponível:', error)
    return null
  }
}

/** O que ainda falta baixar: tudo, quando não há onde guardar. Uma entrada só existe inteira (conferida antes de entrar). */
export async function missingDownloads(cache: Cache | null, wanted: readonly Download[]): Promise<Download[]> {
  if (!cache) return [...wanted]
  const stored = await Promise.all(wanted.map((item) => cache.match(item.url)))
  return wanted.filter((_, index) => !stored[index])
}

/** Quantos bytes faltam baixar antes de transcrever com estes modelos, para a pessoa confirmar. */
export async function bytesToDownload(packs: readonly ModelPack[], engine?: EngineKind): Promise<{ bytes: number; stored: boolean }> {
  const cache = await openModelCache()
  const missing = await missingDownloads(cache, downloadsFor(packs, engine))
  return { bytes: missing.reduce((sum, item) => sum + item.bytes, 0), stored: cache !== null }
}

/** Quais destes modelos têm algum arquivo por baixar (o motor fica de fora), para a pergunta dizer o que vem. */
export async function packsToDownload(packs: readonly ModelPack[]): Promise<ModelPack[]> {
  const cache = await openModelCache()
  const missing = new Set((await missingDownloads(cache, downloadsFor(packs))).map((item) => item.url))
  return packs.filter((pack) => pack.files.some((file) => missing.has(modelFileUrl(pack, file.path))))
}

const isQuotaError = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError'

/** Lê a resposta inteira, contando o que chega; confere o tamanho no fim. */
async function readAll(response: Response, expected: number, onBytes: (count: number) => void): Promise<Blob> {
  const reader = response.body?.getReader()
  if (!reader) throw new UserError(OFFLINE)
  const parts: Uint8Array<ArrayBuffer>[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    received += value.length
    onBytes(received)
  }
  // Também pega a página do app que um servidor devolve no lugar de um arquivo que não existe.
  if (received !== expected) throw new UserError(BROKEN)
  return new Blob(parts)
}

/**
 * Baixa e guarda o que falta destes modelos, com o progresso de 0 a 1 pelos bytes. Apaga o que sobrou de versões
 * anteriores (os outros modelos atuais ficam). Sem onde guardar, não baixa nada aqui: o Worker lê direto do site.
 */
export async function downloadModels(packs: readonly ModelPack[], onProgress: (value: number) => void, engine?: EngineKind): Promise<void> {
  const cache = await openModelCache()
  if (!cache) return
  const current = new Set(ALL_DOWNLOADS.map((item) => new URL(item.url, self.location.href).href))
  const stale = (await cache.keys()).filter((request) => !current.has(request.url))
  await Promise.all(stale.map((request) => cache.delete(request)))

  const missing = await missingDownloads(cache, downloadsFor(packs, engine))
  const total = missing.reduce((sum, item) => sum + item.bytes, 0)
  let finished = 0
  for (const item of missing) {
    let response: Response
    try {
      // Sem guardar no cache HTTP do navegador: o arquivo já vai para o cache dos modelos (seria espaço em dobro).
      response = await fetch(item.url, { cache: 'no-store' })
    } catch (error) {
      if (import.meta.env.DEV) console.warn(error)
      throw new UserError(OFFLINE)
    }
    if (!response.ok) throw new UserError(OFFLINE)
    const blob = await readAll(response, item.bytes, (count) => onProgress((finished + count) / total))
    try {
      await cache.put(item.url, new Response(blob))
    } catch (error) {
      if (isQuotaError(error)) throw new UserError(NO_SPACE)
      throw error
    }
    finished += item.bytes
  }
}

/** Um arquivo de modelo (ou o motor): do cache dos modelos ou, sem ele, direto do site, conferido pelo tamanho. */
export async function readModelFile(item: Download): Promise<ArrayBuffer> {
  const cache = await openModelCache()
  const response = (await cache?.match(item.url)) ?? (await fetch(item.url))
  if (!response.ok) throw new UserError(OFFLINE)
  const buffer = await response.arrayBuffer()
  if (buffer.byteLength !== item.bytes) throw new UserError(BROKEN)
  return buffer
}

/** O motor em WebAssembly. */
export const readEngine = (engine: EngineKind = 'cpu') => readModelFile(ENGINES[engine])
