/**
 * Worker de imagens: decodifica, converte, comprime, melhora, gera prévias e monta ZIP fora da thread principal.
 * Cada pedido recebe exatamente uma resposta, de sucesso ou com um código de erro estável.
 */
import { detectFileKind } from '../core/file-kind'
import { UnsupportedTiffError } from '../core/image/decode/tiff'
import { detailArea } from '../core/image/detail'
import { encodeBmp } from '../core/image/encode/bmp'
import { icoHeader, icoSizes } from '../core/image/encode/ico'
import { pdfParts } from '../core/image/encode/pdf'
import type { PixelSource } from '../core/image/encode/pixels'
import type { PngOptions } from '../core/image/encode/png'
import { encodeTiff } from '../core/image/encode/tiff'
import { OUTPUT_FORMAT_INFO, type OutputFormat } from '../core/image/formats'
import { isAnimatedGif } from '../core/image/header'
import { autoSettings, fitsImproved, isAuto, type ImproveRequest, type ImproveSettings } from '../core/image/improve'
import type { ProcessingErrorCode } from '../core/image/messages'
import { isReadFailure } from '../core/local-file'
import type {
  CollageJob,
  CollageJobPiece,
  CollageOutput,
  ConvertJob,
  ConvertOutput,
  DetailJob,
  DetailOutput,
  EncodeRecipe,
  ImageJob,
  JobOutput,
  PreviewJob,
  PreviewOutput,
  WorkerRequest,
  WorkerResponse,
  ZipJob,
  ZipOutput,
} from './image-protocol'
import { CanvasError, HeicUnavailable, PhotoTooHeavy, decodeImage, decodeSmaller, hasTransparency, openPhoto, tiffPages, type OpenedPhoto } from './decode-image'
import { drawScaled, type Area } from './draw-scaled'
import { encodeAvif } from './encode-avif'
import { cutOut, improve, improveDetail } from './improve'
import { studyImage, studyTone } from './photo/study'
import { surfaceFrom } from './photo/surface'
import { encodePngStream } from './png-stream'

class JobError extends Error {
  readonly code: ProcessingErrorCode

  constructor(code: ProcessingErrorCode) {
    super(code)
    this.code = code
  }
}

let webpEncoding: Promise<boolean> | undefined

/** O Safari não gera WEBP pelo canvas: devolve PNG sem avisar. Uma imagem de 1×1 revela isso. */
function canEncodeWebp(): Promise<boolean> {
  webpEncoding ??= (async () => {
    try {
      const canvas = new OffscreenCanvas(1, 1)
      canvas.getContext('2d')?.fillRect(0, 0, 1, 1)
      const blob = await canvas.convertToBlob({ type: 'image/webp' })
      return blob.type === 'image/webp'
    } catch {
      return false // sem codificador: o formato fica indisponível na interface
    }
  })()
  return webpEncoding
}

/** A falha ao abrir vira o código dela: quem mostra a mensagem é a tela. */
async function decoding<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
    throw new JobError(error instanceof UnsupportedTiffError ? 'tiff-unsupported' : error instanceof PhotoTooHeavy ? 'photo-too-heavy' : error instanceof HeicUnavailable ? 'heic-unavailable' : isReadFailure(error) ? 'read-refused' : 'decode-failed')
  }
}

const decode = (file: Blob): Promise<ImageBitmap> => decoding(decodeImage(file))

interface Surface {
  canvas: OffscreenCanvas
  context: OffscreenCanvasRenderingContext2D
}

/**
 * Canvas grande demais para a memória do aparelho falha ao criar ou devolve contexto nulo.
 * `willReadFrequently` deixa os pixels na memória comum, onde lê-los (getImageData) é rápido.
 */
function createSurface(width: number, height: number, willReadFrequently = false): Surface {
  try {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d', { willReadFrequently })
    if (context) return { canvas, context }
  } catch {
    // Falha de alocação: tratada abaixo com o mesmo código do contexto nulo.
  }
  throw new JobError('canvas-unavailable')
}

/** Zerar as dimensões libera a memória do canvas na hora, sem esperar a coleta. */
function release(canvas: OffscreenCanvas) {
  canvas.width = 0
  canvas.height = 0
}

/** Reduz sem listras falsas (moiré), com os canvas deste Worker. */
const drawResized = (source: ImageBitmap | OffscreenCanvas, context: OffscreenCanvasRenderingContext2D, area: Area, crop?: Area) => drawScaled(source, context, area, createSurface, crop)

async function encode(canvas: OffscreenCanvas, mimeType: string, quality?: number): Promise<Blob> {
  let blob: Blob
  try {
    blob = await canvas.convertToBlob({ type: mimeType, quality })
  } catch {
    throw new JobError('encode-failed')
  }
  // O navegador pode entregar PNG no lugar do formato pedido, sem erro.
  if (blob.type !== mimeType) throw new JobError('encode-unsupported')
  return blob
}

/** Formatos que o próprio app escreve a partir dos pixels do canvas (`core/image/encode`). */
const PIXEL_ENCODERS = { bmp: encodeBmp, tiff: encodeTiff } as const
type PixelFormat = keyof typeof PIXEL_ENCODERS
const isPixelFormat = (format: OutputFormat): format is PixelFormat => format in PIXEL_ENCODERS

function pixelSource({ canvas, context }: Surface): PixelSource {
  return { width: canvas.width, height: canvas.height, readRows: (y, rows) => context.getImageData(0, y, canvas.width, rows).data }
}

/** Cada parte vira Blob na hora: o navegador guarda os bytes e a faixa lida pode ser liberada. */
function blobFromParts(parts: Iterable<Uint8Array<ArrayBuffer>>, type: string): Blob {
  const blobs: Blob[] = []
  try {
    for (const part of parts) blobs.push(new Blob([part]))
  } catch (error) {
    if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
    throw new JobError('encode-failed')
  }
  return new Blob(blobs, { type })
}

/**
 * PNG próprio (`core/image/encode/png`), bem mais leve que o do navegador e sem perdas: tipo de cor pelo
 * conteúdo e filtro por linha, comprimido pelo `CompressionStream` do navegador. Sem ele (navegador antigo),
 * fica o PNG do próprio navegador.
 */
async function encodePng(surface: Surface, options: PngOptions = {}): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') return encode(surface.canvas, 'image/png')
  try {
    return await encodePngStream(pixelSource(surface), options)
  } catch (error) {
    if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
    throw new JobError('encode-failed')
  }
}

/** ICO com os tamanhos padrão; imagens não quadradas ficam centralizadas, com margens transparentes. */
async function encodeIco(source: OffscreenCanvas): Promise<Blob> {
  const images: Array<{ size: number; png: Blob }> = []
  for (const size of icoSizes(source.width, source.height)) {
    const surface = createSurface(size, size, true)
    try {
      const scale = Math.min(size / source.width, size / source.height)
      const width = Math.max(1, Math.round(source.width * scale))
      const height = Math.max(1, Math.round(source.height * scale))
      drawResized(source, surface.context, { x: Math.floor((size - width) / 2), y: Math.floor((size - height) / 2), width, height })
      // O Windows só garante o PNG de 32 bits (RGBA) dentro do ICO.
      images.push({ size, png: await encodePng(surface, { forceRgba: true }) })
    } finally {
      release(surface.canvas)
    }
  }
  const header = icoHeader(images.map(({ size, png }) => ({ size, byteLength: png.size })))
  return new Blob([header, ...images.map(({ png }) => png)], { type: OUTPUT_FORMAT_INFO.ico.mimeType })
}

/** PDF de uma página com a imagem em JPG, que entra no arquivo sem ser copiada. */
async function encodePdf(canvas: OffscreenCanvas, quality: number): Promise<Blob> {
  const jpeg = await encode(canvas, 'image/jpeg', quality)
  const { head, tail } = pdfParts({ width: canvas.width, height: canvas.height, imageLength: jpeg.size })
  return new Blob([head, jpeg, tail], { type: OUTPUT_FORMAT_INFO.pdf.mimeType })
}

async function encodeAvifImage({ canvas, context }: Surface, quality: number): Promise<Blob> {
  try {
    return await encodeAvif(context.getImageData(0, 0, canvas.width, canvas.height), quality)
  } catch (error) {
    if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
    throw new JobError('avif-failed')
  }
}

async function encodeAs(job: EncodeRecipe, surface: Surface): Promise<Blob> {
  const { target } = job
  const format = OUTPUT_FORMAT_INFO[target]
  if (isPixelFormat(target)) return blobFromParts(PIXEL_ENCODERS[target](pixelSource(surface)), format.mimeType)
  if (target === 'png') return encodePng(surface)
  if (target === 'ico') return encodeIco(surface.canvas)
  if (target === 'pdf') return encodePdf(surface.canvas, job.quality)
  if (target === 'avif') return encodeAvifImage(surface, job.quality)
  return encode(surface.canvas, format.mimeType, format.lossy ? job.quality : undefined)
}

/** As forças de cada conta: as escolhidas ou, no automático, as que as medidas da imagem pedem. */
const settingsFor = (source: ImageBitmap, request: ImproveRequest): ImproveSettings =>
  isAuto(request) ? autoSettings(studyImage(source), request, request.tone ? studyTone(source) : null) : request

/**
 * A imagem pronta para gravar: no tamanho pedido ou melhorada, sobre o fundo escolhido quando o formato não tem
 * transparência.
 */
function drawFor(bitmap: ImageBitmap, recipe: EncodeRecipe, request?: ImproveRequest): Surface {
  const opaque = !OUTPUT_FORMAT_INFO[recipe.target].supportsAlpha
  if (request) {
    if (!fitsImproved(bitmap, request.factor)) throw new JobError('too-large-output')
    const surface = improve(surfaceFrom(bitmap), settingsFor(bitmap, request))
    if (opaque) {
      surface.context.globalCompositeOperation = 'destination-over'
      surface.context.fillStyle = recipe.background
      surface.context.fillRect(0, 0, surface.canvas.width, surface.canvas.height)
      surface.context.globalCompositeOperation = 'source-over'
    }
    return surface
  }
  const { width, height } = recipe.resize ?? bitmap
  // Os formatos que o app escreve leem os pixels de volta (PNG duas vezes): o navegador guarda o canvas na CPU.
  const surface = createSurface(width, height, isPixelFormat(recipe.target) || recipe.target === 'png' || recipe.target === 'avif')
  if (opaque) {
    surface.context.fillStyle = recipe.background
    surface.context.fillRect(0, 0, width, height)
  }
  if (recipe.resize) drawResized(bitmap, surface.context, { x: 0, y: 0, width, height })
  else surface.context.drawImage(bitmap, 0, 0)
  return surface
}

async function convert(job: ConvertJob): Promise<ConvertOutput> {
  const bitmap = job.source ?? (await decode(job.file))
  let surface: Surface | undefined
  try {
    surface = drawFor(bitmap, job, job.improve)
    bitmap.close() // o canvas já tem os pixels; libera a imagem decodificada antes de codificar
    const { width, height } = surface.canvas
    return { kind: 'convert', blob: await encodeAs(job, surface), width, height }
  } finally {
    bitmap.close()
    if (surface) release(surface.canvas)
  }
}

interface HeldPhoto {
  id: string
  source: ImageBitmap
  /** A última gravação: mexer só na parte mostrada não grava de novo. */
  trial?: { recipe: string; result: ImageBitmap; size: number }
  /** As forças do último pedido: mexer só na parte mostrada não mede a foto de novo. */
  settings?: { request: string; value: ImproveSettings }
}

/** A foto do detalhe em tamanho real fica aberta entre um pedido e outro. */
let held: HeldPhoto | undefined

async function hold(id: string, file: Blob): Promise<HeldPhoto> {
  if (held?.id === id) return held
  held?.source.close()
  held?.trial?.result.close()
  held = undefined
  const photo: HeldPhoto = { id, source: await decode(file) }
  held = photo
  return photo
}

/** Grava a imagem inteira com a receita e relê o arquivo: o detalhe mostrado é o dele, e o tamanho também. */
async function trialOf(photo: HeldPhoto, recipe: EncodeRecipe): Promise<{ result: ImageBitmap; size: number }> {
  const key = JSON.stringify(recipe)
  if (photo.trial?.recipe === key) return photo.trial
  photo.trial?.result.close()
  photo.trial = undefined
  const surface = drawFor(photo.source, recipe)
  let blob: Blob
  try {
    blob = await encodeAs(recipe, surface)
  } finally {
    release(surface.canvas)
  }
  const trial = { recipe: key, result: await decode(blob), size: blob.size }
  photo.trial = trial
  return trial
}

async function detail({ photo: id, file, view, recipe }: DetailJob): Promise<DetailOutput> {
  const photo = await hold(id, file)
  const { source } = photo
  if (recipe.improve) {
    if (!fitsImproved(source, recipe.improve.factor)) throw new JobError('too-large-output')
    const request = JSON.stringify(recipe.improve)
    if (photo.settings?.request !== request) photo.settings = { request, value: settingsFor(source, recipe.improve) }
    return { kind: 'detail', ...improveDetail(source, photo.settings.value, view) }
  }
  const { result, size } = await trialOf(photo, recipe.encode)
  const { width, height } = result
  const area = detailArea(result, view)
  const [across, down] = [source.width / width, source.height / height]
  // Reduzida, a parte de antes aparece do mesmo tamanho da de depois.
  const before = cutOut(source, { x: area.x * across, y: area.y * down, width: area.width * across, height: area.height * down }, area.width, area.height)
  return { kind: 'detail', before, after: cutOut(result, area, area.width, area.height), width, height, area, size }
}

/** Cópia que cabe em `maxSide` (o maior lado), sem ampliar. Quem recebe libera o canvas. */
function shrunk(source: ImageBitmap | OffscreenCanvas, maxSide: number): Surface {
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const surface = createSurface(width, height)
  try {
    drawResized(source, surface.context, { x: 0, y: 0, width, height })
  } catch (error) {
    release(surface.canvas)
    throw error
  }
  return surface
}

async function encodeShrunk(source: ImageBitmap | OffscreenCanvas, maxSide: number, mimeType: string): Promise<Blob> {
  const { canvas } = shrunk(source, maxSide)
  try {
    return await encode(canvas, mimeType, 0.85)
  } finally {
    release(canvas)
  }
}

/** O que o cabeçalho não disse: transparência (na imagem já reduzida), páginas e animação. */
async function inspected(file: Blob, { canvas, context }: Surface): Promise<Pick<PreviewOutput, 'hasAlpha' | 'pages' | 'animated'>> {
  const kind = await detectFileKind(file)
  const pages = kind === 'tiff' ? await tiffPages(file) : 1
  const animated = kind === 'gif' && isAnimatedGif(new Uint8Array(await file.arrayBuffer()))
  return { hasAlpha: hasTransparency(context, canvas.width, canvas.height), animated, ...(pages > 1 && { pages }) }
}

/** Folga da foto aberta menor sobre o tamanho em que ela aparece: na prévia, menos; no arquivo, o bastante para sair igual. */
const PREVIEW_MARGIN = 1.5
const FINAL_MARGIN = 2

/**
 * Prévia e miniatura reduzidas: a imagem original inteira nunca vai para a tela. A miniatura sai da
 * prévia, e não da original: reduzir a imagem inteira de novo custaria quase o dobro do tempo.
 */
async function preview(job: PreviewJob): Promise<PreviewOutput> {
  const small = job.smaller ? await decodeSmaller(job.file, (size) => (PREVIEW_MARGIN * job.previewSize) / Math.max(size.width, size.height)) : null
  const { bitmap, replacement }: OpenedPhoto = small ?? (await decoding(openPhoto(job.file)))
  const { width, height } = small ?? bitmap
  let large: Surface | undefined
  try {
    const mimeType = (await canEncodeWebp()) ? 'image/webp' : 'image/png'
    large = shrunk(bitmap, job.previewSize)
    bitmap.close() // a prévia já tem o que é preciso; libera a imagem decodificada
    const previewBlob = await encode(large.canvas, mimeType, 0.85)
    const thumbnail = await encodeShrunk(large.canvas, job.thumbnailSize, mimeType)
    return { kind: 'preview', preview: previewBlob, thumbnail, width, height, ...(job.inspect && (await inspected(job.file, large))), ...(replacement && { replacement }) }
  } finally {
    bitmap.close()
    if (large) release(large.canvas)
  }
}

/**
 * ZIP montado em fluxo: um arquivo por vez na memória, e cada pedaço do ZIP vira Blob na hora.
 * BMP e TIFF não têm compressão; montar tudo de uma vez guardaria o lote inteiro duas vezes.
 */
async function zip(job: ZipJob): Promise<ZipOutput> {
  const { Zip, ZipPassThrough } = await import('fflate')
  const parts: Blob[] = []
  let failure: unknown
  const archive = new Zip((error, chunk) => {
    if (error) failure = error
    // O fflate entrega Uint8Array de ArrayBuffer comum; o tipo genérico só não sabe disso.
    else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
  })
  for (const entry of job.entries) {
    // Guardar sem recomprimir: é muito mais rápido, e a maioria dos formatos já vem comprimida.
    const file = new ZipPassThrough(entry.name)
    archive.add(file)
    file.push(new Uint8Array(await entry.blob.arrayBuffer()), true)
  }
  archive.end()
  if (failure) throw failure
  return { kind: 'zip', blob: new Blob(parts, { type: 'application/zip' }) }
}

/** Contorno de retângulo com cantos arredondados (centrado na origem), para recortar ou preencher. */
function roundedRect(context: OffscreenCanvasRenderingContext2D, width: number, height: number, radius: number) {
  context.beginPath()
  context.roundRect(-width / 2, -height / 2, width, height, Math.max(0, Math.min(radius, width / 2, height / 2)))
}

const tileSize = ({ box }: CollageJobPiece) => ({ width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)) })

/** O JPG aberto só no tamanho de que o espaço dele precisa; `null` se a foto tem de ser aberta inteira. */
function openForTile(piece: CollageJobPiece): ReturnType<typeof decodeSmaller> {
  const tile = tileSize(piece)
  return decodeSmaller(piece.file, FINAL_MARGIN * Math.max(tile.width / piece.source.width, tile.height / piece.source.height))
}

/** Uma foto da colagem: desenha no espaço dela, direto da foto aberta, a parte que aparece. Fecha a foto. */
function drawCollagePiece(context: OffscreenCanvasRenderingContext2D, piece: CollageJobPiece, bitmap: ImageBitmap, shadow: CollageJob['shadow']) {
  const { width: tileWidth, height: tileHeight } = tileSize(piece)
  let tile: Surface | undefined
  try {
    // A parte pedida, em pixels inteiros e sempre dentro da foto do plano; a foto aberta pode ser menor do que ela.
    const photo = piece.photo ?? bitmap
    const x = Math.min(photo.width - 1, Math.max(0, Math.floor(piece.source.x)))
    const y = Math.min(photo.height - 1, Math.max(0, Math.floor(piece.source.y)))
    const width = Math.max(1, Math.min(photo.width - x, Math.round(piece.source.width)))
    const height = Math.max(1, Math.min(photo.height - y, Math.round(piece.source.height)))
    const [across, down] = [bitmap.width / photo.width, bitmap.height / photo.height]
    tile = createSurface(tileWidth, tileHeight)
    drawResized(bitmap, tile.context, { x: 0, y: 0, width: tileWidth, height: tileHeight }, { x: x * across, y: y * down, width: width * across, height: height * down })
    bitmap.close()

    context.save()
    context.translate(piece.box.cx, piece.box.cy)
    context.rotate((piece.box.rotation * Math.PI) / 180)
    if (piece.border > 0 || shadow) {
      // Moldura (ou só a forma da foto, quando não há moldura) com a sombra; a foto vem por cima, sem sombra.
      const outer = piece.border > 0 && piece.radius > 0 ? piece.radius + piece.border : piece.radius
      if (shadow) {
        context.shadowColor = shadow.color
        context.shadowBlur = shadow.blur
        context.shadowOffsetY = shadow.offsetY
      }
      context.fillStyle = piece.borderColor
      roundedRect(context, tileWidth + 2 * piece.border, tileHeight + 2 * piece.border, outer)
      context.fill()
      context.shadowColor = 'transparent'
      context.shadowBlur = 0
      context.shadowOffsetY = 0
    }
    roundedRect(context, tileWidth, tileHeight, piece.radius)
    context.clip()
    context.drawImage(tile.canvas, -tileWidth / 2, -tileHeight / 2)
    context.restore()
  } finally {
    bitmap.close()
    if (tile) release(tile.canvas)
  }
}

/**
 * As fotos entram uma por vez. Só a que abre menor é adiantada, enquanto a anterior termina; inteiras, nunca há duas:
 * nove fotos de 12 MP decodificadas juntas passariam de 400 MB.
 */
async function collage(job: CollageJob): Promise<CollageOutput> {
  const surface = createSurface(job.width, job.height)
  let ahead: ReturnType<typeof decodeSmaller> | undefined
  try {
    surface.context.fillStyle = job.background
    surface.context.fillRect(0, 0, job.width, job.height)
    surface.context.imageSmoothingQuality = 'high'
    for (const [index, piece] of job.pieces.entries()) {
      const current = ahead ?? openForTile(piece)
      const next = job.pieces[index + 1]
      ahead = next && openForTile(next)
      // Adiantada, ela pode ter falhado só porque havia outra aberta: tenta de novo menor antes de abrir inteira.
      const { bitmap } = (await current) ?? (await openForTile(piece)) ?? (await decoding(openPhoto(piece.file)))
      drawCollagePiece(surface.context, piece, bitmap, job.shadow)
    }
    const blob = await encode(surface.canvas, 'image/jpeg', job.quality)
    return { kind: 'collage', blob, width: job.width, height: job.height }
  } finally {
    void ahead?.then((photo) => photo?.bitmap.close())
    release(surface.canvas)
  }
}

async function run(job: ImageJob): Promise<JobOutput> {
  switch (job.kind) {
    case 'convert':
      return convert(job)
    case 'preview':
      return preview(job)
    case 'probe':
      return { kind: 'probe', webpEncoding: await canEncodeWebp() }
    case 'zip':
      return zip(job)
    case 'collage':
      return collage(job)
    case 'detail':
      return detail(job)
  }
}

function respond(response: WorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(response, { transfer })
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const request = event.data
  run(request).then(
    (output) => respond({ id: request.id, ok: true, output }, output.kind === 'detail' ? [output.before, output.after] : []),
    (error: unknown) => {
      if (error instanceof JobError) {
        respond({ id: request.id, ok: false, code: error.code })
        return
      }
      if (import.meta.env.DEV) console.error(error) // detalhe técnico só em desenvolvimento
      respond({ id: request.id, ok: false, code: error instanceof CanvasError ? 'canvas-unavailable' : 'unexpected' })
    },
  )
})
