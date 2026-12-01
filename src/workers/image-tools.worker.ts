/**
 * Worker das ferramentas de imagem do kit: decodifica, aplica uma edição e grava. A prévia usa as mesmas contas,
 * na imagem reduzida.
 */
import { encodePngStream } from './png-stream'
import { icoHeader } from '../core/image/encode/ico'
import { isCropWithin } from '../core/image/crop'
import { difference, palette, removeBackground, sharpen, type BackgroundSettings, type PaletteColor } from '../core/image/filters'
import { inspectImageFile } from '../core/image/inspect'
import { webpFallbackNote } from '../core/image/messages'
import { framePlan, scalePlan, type PhotoEdit } from '../core/image/photo-edit'
import { orientationOf, readMetadata, stripMetadata, type MetadataFormat, type PhotoMetadata } from '../core/image/exif'
import { detectFileKind, type FileKind } from '../core/file-kind'
import { UserError } from '../core/user-error'
import { createCanvas, decodeImage, hasTransparency } from './decode-image'
import { encodeAvif } from './encode-avif'
import { serveTasks, type TaskContext } from './rpc-host'
import { renderPhoto } from './photo/render'
import { free, surfaceFrom, withPixels, type Surface } from './photo/surface'

export type ImageFormatChoice = 'same' | 'jpeg' | 'png' | 'webp' | 'avif'

export type ImageEdit =
  | { kind: 'sharpen'; amount: number; radius: number }
  | { kind: 'upscale'; factor: number; sharpen: number }
  | ({ kind: 'background'; fill: string | null } & BackgroundSettings)
  | { kind: 'limit'; side: number }

interface EditInput {
  file: Blob
  edit: ImageEdit
  format: ImageFormatChoice
  /** De 0 a 1. */
  quality: number
}

const MAX_PIXELS = 100_000_000

/** Amplia em etapas de até 2×, com realce entre elas: contornos mais firmes que num passo só. */
function upscale(surface: Surface, factor: number, strength: number): Surface {
  let current = surface
  let left = factor
  while (left > 1.001) {
    const step = Math.min(2, left)
    const next = surfaceFrom(current.canvas, current.canvas.width * step, current.canvas.height * step)
    if (current !== surface) free(current)
    if (strength > 0) withPixels(next, (image) => sharpen(image, strength, step >= 1.5 ? 1.5 : 1))
    current = next
    left /= step
  }
  return current
}

/** A edição sobre a superfície; devolve a nova (ou a mesma). `share`: quanto a prévia é menor que a original. */
async function apply(surface: Surface, edit: ImageEdit, share: number): Promise<{ surface: Surface; removed?: number }> {
  switch (edit.kind) {
    case 'sharpen':
      withPixels(surface, (image) => sharpen(image, edit.amount, Math.max(1, edit.radius * share)))
      return { surface }
    case 'upscale': {
      const pixels = surface.canvas.width * surface.canvas.height * edit.factor ** 2
      if (pixels > MAX_PIXELS) throw new UserError('A imagem ampliada passaria de 100 megapixels. Use um aumento menor.')
      return { surface: share < 1 ? surface : upscale(surface, edit.factor, edit.sharpen) }
    }
    case 'background': {
      let removed = 0
      withPixels(surface, (image) => {
        removed = removeBackground(image, { ...edit, feather: edit.feather * Math.max(0.5, share) })
      })
      if (edit.fill) {
        surface.context.globalCompositeOperation = 'destination-over'
        surface.context.fillStyle = edit.fill
        surface.context.fillRect(0, 0, surface.canvas.width, surface.canvas.height)
        surface.context.globalCompositeOperation = 'source-over'
      }
      return { surface, removed }
    }
    case 'limit': {
      const scale = Math.min(1, edit.side / Math.max(surface.canvas.width, surface.canvas.height))
      return { surface: scale < 1 ? surfaceFrom(surface.canvas, surface.canvas.width * scale, surface.canvas.height * scale) : surface }
    }
  }
}

const EXTENSIONS: Record<string, string> = { jpeg: 'jpg', png: 'png', webp: 'webp', avif: 'avif' }

async function encode(surface: Surface, format: Exclude<ImageFormatChoice, 'same'>, quality: number): Promise<{ blob: Blob; extension: string }> {
  const { canvas, context } = surface
  if (format === 'png') {
    const blob = typeof CompressionStream === 'undefined' ? await canvas.convertToBlob({ type: 'image/png' }) : await encodePngStream({ width: canvas.width, height: canvas.height, readRows: (y, rows) => context.getImageData(0, y, canvas.width, rows).data }, {})
    return { blob, extension: 'png' }
  }
  if (format === 'avif') return { blob: await encodeAvif(context.getImageData(0, 0, canvas.width, canvas.height), quality), extension: 'avif' }
  if (format === 'jpeg') {
    context.globalCompositeOperation = 'destination-over'
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.globalCompositeOperation = 'source-over'
  }
  const type = `image/${format}`
  const blob = await canvas.convertToBlob({ type, quality })
  if (blob.type !== type) throw new UserError(`Este navegador não gera ${format.toUpperCase()}. Escolha JPG ou PNG.`)
  return { blob, extension: EXTENSIONS[format] ?? format }
}

let webpEncoding: Promise<boolean> | undefined

/** O Safari não gera WEBP pelo canvas: devolve PNG sem avisar. */
function canEncodeWebp(): Promise<boolean> {
  webpEncoding ??= createCanvas(1, 1)
    .canvas.convertToBlob({ type: 'image/webp' })
    .then(({ type }) => type === 'image/webp')
  return webpEncoding
}

/**
 * "Igual ao original": o formato do arquivo, ou PNG quando ele não guarda a transparência que surgiu. WEBP, onde o
 * navegador não o gera, vira PNG (com transparência) ou JPG.
 */
async function outputFormat(choice: ImageFormatChoice, kind: FileKind, transparent: boolean): Promise<Exclude<ImageFormatChoice, 'same'>> {
  if (choice !== 'same') return choice
  if (kind === 'webp' && (await canEncodeWebp())) return 'webp'
  if (transparent) return 'png'
  return kind === 'png' || kind === 'bmp' || kind === 'gif' ? 'png' : 'jpeg'
}

/** Foto JPG não é regravada com qualidade maior que a dela: só ficaria mais pesada. */
async function qualityFor(file: Blob, kind: FileKind, quality: number, least = 0): Promise<number> {
  const inspection = kind === 'jpeg' ? await inspectImageFile(file) : undefined
  const original = inspection?.ok ? inspection.image.jpegQuality : undefined
  return original === undefined ? quality : Math.min(quality, Math.max(least, original / 100))
}

/** A transparência só existe (ou surge) nestes casos; conferir os pixels custa. */
const mayBeTransparent = (kind: FileKind) => kind !== 'jpeg' && kind !== 'heic'

async function editImage({ file, edit, format, quality }: EditInput): Promise<{ blob: Blob; extension: string; width: number; height: number; removed?: number; kind: FileKind }> {
  const kind = await detectFileKind(file)
  const bitmap = await decodeImage(file)
  const source = surfaceFrom(bitmap)
  bitmap.close()
  const { surface, removed } = await apply(source, edit, 1)
  try {
    const transparent = format === 'same' && (edit.kind === 'background' || mayBeTransparent(kind)) && hasTransparency(surface.context, surface.canvas.width, surface.canvas.height)
    const { blob, extension } = await encode(surface, await outputFormat(format, kind, transparent), await qualityFor(file, kind, quality, 0.6))
    return { blob, extension, width: surface.canvas.width, height: surface.canvas.height, kind, ...(removed !== undefined && { removed }) }
  } finally {
    free(surface)
    if (surface !== source) free(source)
  }
}

interface PhotoInput {
  file: Blob
  edit: PhotoEdit
  format: ImageFormatChoice
  /** De 0 a 1. */
  quality: number
}

export interface PhotoOutput {
  blob: Blob
  extension: string
  width: number
  height: number
  /** O que a pessoa precisa saber sobre este arquivo. */
  note?: string
}

/** Editar imagem: a receita inteira numa exportação só. */
async function exportPhoto({ file, edit, format, quality }: PhotoInput): Promise<PhotoOutput> {
  const kind = await detectFileKind(file)
  const bitmap = await decodeImage(file)
  try {
    const size = { width: bitmap.width, height: bitmap.height }
    const plan = framePlan(size, edit)
    if (!isCropWithin(plan.crop, plan.oriented)) throw new UserError('A área de recorte passa da borda da foto. Ajuste o recorte e exporte de novo.')
    if (plan.output.width * plan.output.height > MAX_PIXELS) throw new UserError('A imagem passaria de 100 megapixels. Escolha um tamanho menor.')
    const surface = await renderPhoto({ image: bitmap, size }, edit, plan, () => bitmap.close())
    try {
      const { width, height } = surface.canvas
      const transparent = format === 'same' && (plan.border !== null || mayBeTransparent(kind)) && hasTransparency(surface.context, width, height)
      const target = await outputFormat(format, kind, transparent)
      const { blob, extension } = await encode(surface, target, await qualityFor(file, kind, quality))
      const replaced = format === 'same' && kind === 'webp' && (target === 'jpeg' || target === 'png')
      return { blob, extension, width, height, ...(replaced && { note: webpFallbackNote(target) }) }
    } finally {
      free(surface)
    }
  } finally {
    bitmap.close()
  }
}

/* Prévia: a imagem fica aberta, e cada mudança redesenha a cópia reduzida. */

let opened: { source: Surface; width: number; height: number; share: number } | null = null

async function preview(edit: ImageEdit | null): Promise<{ blob: Blob; removed?: number }> {
  if (!opened) throw new Error('Nenhuma imagem aberta')
  const copy = surfaceFrom(opened.source.canvas)
  const { surface, removed } = edit ? await apply(copy, edit, opened.share) : { surface: copy, removed: undefined }
  const blob = await surface.canvas.convertToBlob({ type: 'image/png' })
  free(surface)
  if (surface !== copy) free(copy)
  return { blob, ...(removed !== undefined && { removed }) }
}

/** Prévia do Editar imagem: o mesmo motor, com a foto e o plano reduzidos até `side` (o maior lado). */
async function previewPhoto(edit: PhotoEdit, side: number): Promise<{ bitmap: ImageBitmap }> {
  if (!opened) throw new Error('Nenhuma imagem aberta')
  const size = { width: opened.width, height: opened.height }
  const plan = framePlan(size, edit)
  const scale = Math.min(1, side / Math.max(plan.output.width, plan.output.height))
  const surface = await renderPhoto({ image: opened.source.canvas, size }, edit, scalePlan(plan, scale))
  const bitmap = surface.canvas.transferToImageBitmap()
  free(surface)
  return { bitmap }
}

export interface FaviconOutput {
  files: Array<{ name: string; blob: Blob }>
}

const FAVICON_SIZES = [16, 32, 48] as const
const PNG_SIZES: ReadonlyArray<readonly [string, number]> = [['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]

async function squarePng(bitmap: ImageBitmap, size: number, background: string | null, padding: number, radius: number): Promise<Blob> {
  // Reduções fortes em etapas de metade: ícone pequeno sem serrilhado.
  let source: ImageBitmap | OffscreenCanvas = bitmap
  while (Math.max(source.width, source.height) > size * 2) source = surfaceFrom(source, Math.ceil(source.width / 2), Math.ceil(source.height / 2)).canvas
  const { canvas, context } = createCanvas(size, size)
  context.imageSmoothingQuality = 'high'
  if (radius > 0 || background) {
    context.beginPath()
    context.roundRect(0, 0, size, size, size * radius)
    context.clip()
    if (background) {
      context.fillStyle = background
      context.fillRect(0, 0, size, size)
    }
  }
  const room = size * (1 - 2 * padding)
  const scale = Math.min(room / source.width, room / source.height)
  context.drawImage(source, (size - source.width * scale) / 2, (size - source.height * scale) / 2, source.width * scale, source.height * scale)
  return canvas.convertToBlob({ type: 'image/png' })
}

const metadataFormat = (kind: FileKind): MetadataFormat => (kind === 'jpeg' || kind === 'png' || kind === 'webp' || kind === 'heic' ? kind : 'other')

const tasks = {
  edit: editImage,

  async open({ file, side }: { file: Blob; side: number }): Promise<{ width: number; height: number }> {
    const bitmap = await decodeImage(file)
    const { width, height } = bitmap
    const share = Math.min(1, side / Math.max(width, height))
    if (opened) free(opened.source)
    opened = { source: surfaceFrom(bitmap, width * share, height * share), width, height, share }
    bitmap.close()
    return { width, height }
  },

  preview: ({ edit }: { edit: ImageEdit | null }) => preview(edit),

  exportPhoto,

  previewPhoto: ({ edit, side }: { edit: PhotoEdit; side: number }) => previewPhoto(edit, side),

  /** Miniatura e medidas, para a lista de arquivos. */
  async inspect({ file }: { file: Blob }): Promise<{ width: number; height: number; thumbnail: Blob }> {
    const bitmap = await decodeImage(file)
    const { width, height } = bitmap
    const scale = Math.min(1, 96 / Math.max(width, height))
    const { canvas } = surfaceFrom(bitmap, width * scale, height * scale)
    bitmap.close()
    return { width, height, thumbnail: await canvas.convertToBlob({ type: 'image/png' }) }
  },

  async palette({ file, count }: { file: Blob; count: number }): Promise<PaletteColor[]> {
    const bitmap = await decodeImage(file)
    const scale = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height))
    const { canvas, context } = surfaceFrom(bitmap, bitmap.width * scale, bitmap.height * scale)
    bitmap.close()
    return palette(context.getImageData(0, 0, canvas.width, canvas.height), count)
  },

  async favicon({ file, background, padding, radius }: { file: Blob; background: string | null; padding: number; radius: number }, context: TaskContext): Promise<FaviconOutput> {
    const bitmap = await decodeImage(file)
    try {
      const ico = await Promise.all(FAVICON_SIZES.map(async (size) => ({ size, png: await squarePng(bitmap, size, background, padding, radius) })))
      const header = icoHeader(ico.map(({ size, png }) => ({ size, byteLength: png.size })))
      const files: FaviconOutput['files'] = [{ name: 'favicon.ico', blob: new Blob([header, ...ico.map(({ png }) => png)], { type: 'image/x-icon' }) }]
      for (const [index, [name, size]] of PNG_SIZES.entries()) {
        files.push({ name, blob: await squarePng(bitmap, size, name.startsWith('apple') ? (background ?? '#ffffff') : background, padding, name.startsWith('apple') ? 0 : radius) })
        context.progress((index + 1) / PNG_SIZES.length)
      }
      return { files }
    } finally {
      bitmap.close()
    }
  },

  async compare({ a, b, threshold }: { a: Blob; b: Blob; threshold: number }): Promise<{ blob: Blob; share: number; sameSize: boolean }> {
    const [first, second] = [await decodeImage(a), await decodeImage(b)]
    const scale = Math.min(1, 2400 / Math.max(first.width, first.height))
    const left = surfaceFrom(first, first.width * scale, first.height * scale)
    const right = surfaceFrom(second, left.canvas.width, left.canvas.height)
    const sameSize = first.width === second.width && first.height === second.height
    first.close()
    second.close()
    const { width, height } = left.canvas
    const { pixels, share } = difference(left.context.getImageData(0, 0, width, height), right.context.getImageData(0, 0, width, height), threshold)
    left.context.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0)
    return { blob: await left.canvas.convertToBlob({ type: 'image/png' }), share, sameSize }
  },

  async metadata({ file }: { file: Blob }): Promise<PhotoMetadata & { width: number; height: number; kind: FileKind }> {
    const kind = await detectFileKind(file)
    const bitmap = await decodeImage(file)
    const { width, height } = bitmap
    bitmap.close()
    return { ...readMetadata(new Uint8Array(await file.arrayBuffer()), metadataFormat(kind)), width, height, kind }
  },

  /** Sem metadados e com os mesmos pixels; nos outros formatos (HEIC, AVIF...), regravada. */
  async strip({ file }: { file: Blob }): Promise<{ blob: Blob; extension: string; reencoded: boolean }> {
    const kind = await detectFileKind(file)
    const format = metadataFormat(kind)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const clean = stripMetadata(bytes, format, orientationOf(readMetadata(bytes, format)))
    if (clean && format !== 'heic' && format !== 'other') return { blob: new Blob([clean], { type: `image/${format}` }), extension: EXTENSIONS[format] ?? format, reencoded: false }
    const { blob, extension } = await editImage({ file, edit: { kind: 'limit', side: Number.MAX_SAFE_INTEGER }, format: 'same', quality: 0.95 })
    return { blob, extension, reencoded: true }
  },
}

export type ImageToolsTasks = typeof tasks

serveTasks(tasks)
