/**
 * Worker de reconhecimento de texto (OCR): Tesseract em WebAssembly, com os dados de português servidos pelo
 * próprio site. Tudo no aparelho; o motor e os dados (cerca de 4 MB) só são baixados quando alguém usa.
 */
import { gunzipSync } from 'fflate'
import simdUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm?url'
import plainUrl from 'tesseract.js-core/tesseract-core-lstm.wasm?url'
import portugueseUrl from '@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url'
import { assemble } from '../core/document/assemble'
import { contentFromOcr, parseTsv, type OcrPage } from '../core/ocr/words'
import { UserError } from '../core/user-error'
import { createCanvas, decodeImage } from './decode-image'
import { packDocx } from './docx-pack'
import { MediaStore } from './pdf-images'
import { serveTasks, type TaskContext } from './rpc-host'

interface TessApi {
  Init: (path: string | null, language: string, mode: number) => number
  SetVariable: (name: string, value: string) => void
  SetPageSegMode: (mode: number) => void
  SetImageFile: (exif: number, angle: number) => number
  Recognize: (monitor: null) => number
  GetTSVText: (page: number) => string
  End: () => void
}

interface TessModule {
  FS: { writeFile: (path: string, data: Uint8Array) => void }
  TessBaseAPI: new () => TessApi
}

/** Só o motor de rede neural (LSTM): é o dos dados que o site serve. */
const LSTM_ONLY = 1
const PAGE_SEGMENTATION_AUTO = 3

/** Instruções SIMD do WebAssembly: uma função mínima que as usa diz se o navegador tem. */
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new UserError('Não foi possível baixar o reconhecedor de texto. Verifique a conexão com a internet e tente novamente.')
  return new Uint8Array(await response.arrayBuffer())
}

let progress: (value: number) => void = () => {}

async function start(): Promise<{ module: TessModule; api: TessApi }> {
  const simd = WebAssembly.validate(SIMD_PROBE)
  const [wasmBinary, packed, core] = await Promise.all([
    fetchBytes(simd ? simdUrl : plainUrl),
    fetchBytes(portugueseUrl),
    simd ? import('tesseract.js-core/tesseract-core-simd-lstm.js') : import('tesseract.js-core/tesseract-core-lstm.js'),
  ])
  const module = (await core.default({ wasmBinary, TesseractProgress: (value: number) => progress(value / 100) })) as TessModule
  // Alguns servidores já entregam o .gz aberto.
  module.FS.writeFile('por.traineddata', packed[0] === 0x1f && packed[1] === 0x8b ? gunzipSync(packed) : packed)
  const api = new module.TessBaseAPI()
  if (api.Init(null, 'por', LSTM_ONLY) !== 0) throw new Error('O reconhecedor de texto não iniciou')
  api.SetVariable('preserve_interword_spaces', '0')
  api.SetPageSegMode(PAGE_SEGMENTATION_AUTO)
  return { module, api }
}

let engine: ReturnType<typeof start> | null = null

const MIN_SIDE = 1600
const MAX_SIDE = 4200

/** Em tons de cinza e num tamanho bom para o reconhecimento (letras com pelo menos uns 20 pixels). */
async function prepare(file: Blob): Promise<{ bytes: Uint8Array; width: number; height: number; scale: number }> {
  const bitmap = await decodeImage(file)
  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    const scale = longest > MAX_SIDE ? MAX_SIDE / longest : longest < MIN_SIDE ? Math.min(3, MIN_SIDE / longest) : 1
    const { canvas, context } = createCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await canvas.convertToBlob({ type: 'image/png' })
    const { width, height } = canvas
    canvas.width = canvas.height = 0
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height, scale }
  } finally {
    bitmap.close()
  }
}

const DOCX_A4: readonly [number, number] = [595.3, 841.9]

const tasks = {
  /** Reconhece uma página (imagem). O motor fica pronto para as próximas. */
  async recognize({ image }: { image: Blob }, context: TaskContext): Promise<OcrPage> {
    engine ??= start()
    let current: Awaited<ReturnType<typeof start>>
    try {
      current = await engine
    } catch (error) {
      engine = null
      throw error
    }
    const { bytes, width, height } = await prepare(image)
    progress = context.progress
    current.module.FS.writeFile('/input', bytes)
    if (current.api.SetImageFile(1, 0) === 1) throw new UserError('Não foi possível ler a imagem da página.')
    current.api.Recognize(null)
    return { width, height, words: parseTsv(current.api.GetTSVText(0)) }
  },

  /** Páginas reconhecidas → .docx editável, pela mesma montagem do PDF para Word. */
  async toDocx({ pages }: { pages: Array<{ ocr: OcrPage; width?: number; height?: number }> }): Promise<{ blob: Blob; letters: number }> {
    const contents = pages.map(({ ocr, width = DOCX_A4[0], height }) => contentFromOcr(ocr, width, height ?? (width * ocr.height) / ocr.width))
    const { doc, letters } = assemble(contents)
    if (letters === 0) throw new UserError('Nenhum texto foi reconhecido. Verifique se a imagem está nítida, na orientação correta e bem iluminada.')
    return { blob: await packDocx(doc, new MediaStore(), 'pt-BR'), letters }
  },
}

export type OcrTasks = typeof tasks

serveTasks(tasks)
