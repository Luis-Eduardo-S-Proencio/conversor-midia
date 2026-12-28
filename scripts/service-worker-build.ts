import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformWithOxc, type Plugin } from 'vite'
import { NOT_FOUND_FILE } from './not-found-build.ts'

/** Na raiz do site: o escopo do service worker é a pasta dele, e ele precisa cobrir o app inteiro. */
export const SW_FILE = 'sw.js'
/** Identificador em `src/service-worker/sw.ts` trocado pela lista de arquivos e pela versão. */
const PLACEHOLDER = '__SW_MANIFEST__'

export interface PrecacheFile {
  /** Caminho dentro da pasta do build, separado por "/". */
  path: string
  content: Uint8Array | string
}

export interface PrecacheManifest {
  /** Muda quando qualquer arquivo guardado (ou o próprio service worker) muda: vira o nome do cache. */
  version: string
  urls: string[]
  /** Os motores pesados deste build (`ON_DEMAND`): guardados só no primeiro uso, mas mantidos de uma versão para a outra. */
  onDemand: string[]
}

/**
 * Motores pesados de algumas ferramentas (OCR, HEIC, AVIF, senha de PDF, Office, leitura e escrita de PDF, transcrição
 * e Remover fundo com IA, com o código do ONNX Runtime, que o Transformers.js, o detector de fala e o Remover fundo
 * dividem, e a versão dele para a placa de vídeo, do Ampliar com IA), as fontes delas e as dos textos do Editar imagem (as sete de antes continuam na instalação): baixados e guardados só quando alguém usa, em vez de na instalação (seriam uns 35 MB a mais).
 */
const ON_DEMAND = /^assets\/(?:avif_enc|tesseract-core|libheif|por\.traineddata|qpdf|fontkit|ort[-.](?:wasm|webgpu)|transformers\.web|(?:office|pdf|pdf-reader|ocr|image-tools|media-tools|audio-tools|transcribe|background)\.worker|Foxit|LiberationSans|(?:arimo|carlito|tinos|cousine)-|(?:abril-fatface|amatic-sc|anton|bangers|cinzel|creepster|great-vibes|lobster|montserrat|oswald|pacifico|permanent-marker|press-start-2p|righteous)-latin-|inter-latin-wght-italic|[a-z-]+-latin-\d+-italic|(?:caveat|courier-prime|dancing-script|fredoka|playfair-display)-latin-400-)/

/** Os modelos do Transcrever áudio e do Remover fundo: só com a confirmação da pessoa, num cache próprio (`model-build.ts`). */
const MODELS = /^modelos\//

/** Fora do cache: o próprio service worker, o 404.html (cópia do index.html, que só o servidor usa), mapas de código, os modelos e arquivos internos de ferramentas (ex.: `.vite/`). */
function isPrecached(path: string): boolean {
  return path !== SW_FILE && path !== NOT_FOUND_FILE && !ON_DEMAND.test(path) && !MODELS.test(path) && !path.endsWith('.map') && !path.split('/').some((part) => part.startsWith('.'))
}

/** Código em que um pedaço do build cita outro pelo nome (`import("./x-hash.js")`, `new URL("x-hash.wasm", ...)`). */
const CODE = /\.(?:m?js|css|html)$/
/** Nomes de arquivo citados dentro do código. */
const FILE_NAME = /[\w.-]+\.\w+/g

const textOf = (content: PrecacheFile['content']) => (typeof content === 'string' ? content : new TextDecoder().decode(content))

/**
 * Os motores pesados (`ON_DEMAND`) e o que só eles usam. Cada Worker leva a própria cópia das bibliotecas que importa:
 * o gerador de MP3 (462 KB) do Worker de áudio, que é de uso raro, entrava na instalação de todo visitante, embora só
 * sirva quando esse Worker vem. Um arquivo de `assets/` citado só por motores pesados também fica para o primeiro uso;
 * citado também por algo que entra na instalação (ou por ninguém), continua entrando.
 */
function onDemandPaths(files: readonly PrecacheFile[]): Set<string> {
  const onDemand = new Set(files.filter((file) => ON_DEMAND.test(file.path)).map((file) => file.path))
  const assets = new Map(files.filter((file) => file.path.startsWith('assets/')).map((file) => [file.path.slice('assets/'.length), file.path]))
  const citedBy = new Map<string, Set<string>>()
  for (const file of files) {
    if (!CODE.test(file.path)) continue
    for (const [match] of textOf(file.content).matchAll(FILE_NAME)) {
      const cited = assets.get(match.replace(/^\.+/, ''))
      if (!cited || cited === file.path) continue
      const users = citedBy.get(cited) ?? new Set<string>()
      users.add(file.path)
      citedBy.set(cited, users)
    }
  }
  // Até parar de mudar: o que só um arquivo recém-incluído usava também entra.
  for (let changed = true; changed; ) {
    changed = false
    for (const [path, users] of citedBy) {
      if (onDemand.has(path) || !isPrecached(path) || ![...users].every((user) => onDemand.has(user))) continue
      onDemand.add(path)
      changed = true
    }
  }
  return onDemand
}

/**
 * O que o service worker guarda: os arquivos do build (menos os de uso raro e pesados, `ON_DEMAND`, e o que só eles usam), com o index.html no
 * endereço "/", que é como o servidor o entrega (em qualquer rota do app). A versão é um hash dos endereços e dos conteúdos.
 */
export function precacheManifest(files: readonly PrecacheFile[], workerCode: string): PrecacheManifest {
  const heavy = onDemandPaths(files)
  const onDemand = [...heavy].map((path) => `/${path}`).sort()
  const entries = files
    .filter((file) => isPrecached(file.path) && !heavy.has(file.path))
    .map((file) => ({ url: file.path === 'index.html' ? '/' : `/${file.path}`, content: file.content }))
    .sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0))
  const hash = createHash('sha256').update(workerCode)
  for (const { url, content } of entries) hash.update('\0').update(url).update('\0').update(content)
  return { version: hash.digest('hex').slice(0, 16), urls: entries.map((entry) => entry.url), onDemand }
}

export function injectManifest(workerCode: string, manifest: PrecacheManifest): string {
  const parts = workerCode.split(PLACEHOLDER)
  if (parts.length !== 2) throw new Error(`O service worker deve citar ${PLACEHOLDER} exatamente uma vez.`)
  return parts.join(JSON.stringify(manifest))
}

/**
 * Os arquivos que vão para o cache, já lidos, e os motores pesados: o código deles (para saber o que só eles usam) e o
 * resto só pelo nome (o WebAssembly e os modelos, de centenas de MB, nem são abertos).
 */
async function listFiles(dir: string): Promise<PrecacheFile[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const paths = entries.filter((entry) => entry.isFile()).map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
  const read = (path: string) => readFile(join(dir, ...path.split('/')))
  const heavy = paths.filter((path) => ON_DEMAND.test(path)).map(async (path) => ({ path, content: CODE.test(path) ? await read(path) : '' }))
  return Promise.all([...heavy, ...paths.filter(isPrecached).map(async (path) => ({ path, content: await read(path) }))])
}

/**
 * Grava `sw.js` depois do build, quando a pasta final já tem tudo (inclusive o que vem de `public/`):
 * tira os tipos do service worker e põe nele a lista do que guardar. Sem bundler: o arquivo de origem
 * não importa nada, e um service worker comum (não módulo) funciona em todos os navegadores suportados.
 */
export function serviceWorker(source: URL): Plugin {
  let outDir = ''
  return {
    name: 'media-tools:service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        const sourcePath = fileURLToPath(source)
        // Erro de sintaxe já é lançado aqui, interrompendo o build.
        const { code } = await transformWithOxc(await readFile(sourcePath, 'utf8'), sourcePath)
        if (/^\s*(import|export)\b/m.test(code)) throw new Error('O service worker não pode ter import nem export.')
        const manifest = precacheManifest(await listFiles(outDir), code)
        await writeFile(join(outDir, SW_FILE), injectManifest(code, manifest))
      },
    },
  }
}
