/**
 * Worker das ferramentas de imagem do kit: decodifica, aplica uma edição e grava. A prévia usa as mesmas contas,
 * na imagem reduzida.
 */
import { encodePngStream } from './png-stream'
import { icoHeader } from '../core/image/encode/ico'
import { NEUTRAL_COLOR, adjustColor, blurPixels, difference, palette, pixelate, removeBackground, sharpen, type BackgroundSettings, type ColorSettings, type HideMode, type PaletteColor } from '../core/image/filters'
import { inspectImageFile } from '../core/image/inspect'
import { orientationOf, readMetadata, stripMetadata, type MetadataFormat, type PhotoMetadata } from '../core/image/exif'
import { detectFileKind, type FileKind } from '../core/file-kind'
import { UserError } from '../core/user-error'
import { createCanvas, decodeImage, hasTransparency } from './decode-image'
import { encodeAvif } from './encode-avif'
import { serveTasks, type TaskContext } from './rpc-host'
import { textFontLoader } from './text-font-files'
import type { TextFontId } from '../core/video/text'
import { fontOf } from '../core/video/text'

type Surface = ReturnType<typeof createCanvas>

export type ImageFormatChoice = 'same' | 'jpeg' | 'png' | 'webp' | 'avif'

export interface TextItem {
  id: string
  text: string
  /** Centro e largura máxima, em frações da imagem. */
  x: number
  y: number
  /** Tamanho da letra em fração do lado menor. */
  size: number
  color: string
  font: TextFontId
  bold: boolean
  align: 'left' | 'center' | 'right'
  outline: string | null
  background: string | null
  rotation: number
  opacity: number
}

export interface HideRegion {
  id: string
  x: number
  y: number
  width: number
  height: number
  mode: HideMode
  color: string
  ellipse: boolean
}

export type ImageEdit =
  | ({ kind: 'adjust' } & ColorSettings)
  | { kind: 'sharpen'; amount: number; radius: number }
  | { kind: 'upscale'; factor: number; sharpen: number }
  | { kind: 'border'; width: number; color: string; radius: number; circle: boolean }
  | { kind: 'watermark'; text: string; image: Blob | null; font: TextFontId; color: string; opacity: number; scale: number; rotation: number; layout: 'single' | 'tile'; place: string }
  | { kind: 'text'; items: TextItem[] }
  | { kind: 'hide'; regions: HideRegion[]; strength: number }
  | ({ kind: 'background'; fill: string | null } & BackgroundSettings)
  | { kind: 'fit'; width: number; height: number; mode: 'cover' | 'contain' | 'blur'; color: string }
  | { kind: 'limit'; side: number }

interface EditInput {
  file: Blob
  edit: ImageEdit
  format: ImageFormatChoice
  /** De 0 a 1. */
  quality: number
}

const fonts = textFontLoader((globalThis as { fonts?: FontFaceSet }).fonts)
const MAX_PIXELS = 100_000_000

function surfaceFrom(source: ImageBitmap | OffscreenCanvas, width = source.width, height = source.height): Surface {
  const surface = createCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)))
  surface.context.imageSmoothingQuality = 'high'
  surface.context.drawImage(source, 0, 0, surface.canvas.width, surface.canvas.height)
  return surface
}

const free = ({ canvas }: Surface) => {
  canvas.width = canvas.height = 0
}

function withPixels({ canvas, context }: Surface, work: (image: ImageData) => void): void {
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  work(image)
  context.putImageData(image, 0, 0)
}

function drawText(surface: Surface, item: TextItem): void {
  const { context, canvas } = surface
  const size = item.size * Math.min(canvas.width, canvas.height)
  const font = fontOf(item.font)
  context.save()
  context.globalAlpha = item.opacity
  context.translate(item.x * canvas.width, item.y * canvas.height)
  context.rotate((item.rotation * Math.PI) / 180)
  context.font = `${font.weight ?? (item.bold ? 800 : 500)} ${size}px ${font.family}`
  context.textBaseline = 'middle'
  context.textAlign = item.align
  const lines = item.text.split('\n')
  const step = size * 1.2
  const widest = Math.max(...lines.map((line) => context.measureText(line).width))
  const left = -widest / 2
  if (item.background) {
    const pad = size * 0.35
    context.fillStyle = item.background
    context.beginPath()
    context.roundRect(left - pad, (-lines.length * step) / 2 - pad * 0.4, widest + pad * 2, lines.length * step + pad * 0.8, size * 0.2)
    context.fill()
  }
  const x = item.align === 'left' ? left : item.align === 'right' ? -left : 0
  for (const [index, line] of lines.entries()) {
    const y = (index - (lines.length - 1) / 2) * step
    if (item.outline) {
      context.strokeStyle = item.outline
      context.lineWidth = size * 0.14
      context.lineJoin = 'round'
      context.strokeText(line, x, y)
    }
    context.fillStyle = item.color
    context.fillText(line, x, y)
  }
  context.restore()
}

async function drawWatermark(surface: Surface, edit: Extract<ImageEdit, { kind: 'watermark' }>): Promise<void> {
  const { canvas, context } = surface
  const bitmap = edit.image ? await decodeImage(edit.image) : null
  const target = canvas.width * edit.scale
  let width = target
  let height: number
  let paint: () => void
  if (bitmap) {
    height = (target * bitmap.height) / bitmap.width
    paint = () => context.drawImage(bitmap, -width / 2, -height / 2, width, height)
  } else {
    const font = fontOf(edit.font)
    const css = (size: number) => `${font.weight ?? 700} ${size}px ${font.family}`
    context.font = css(100)
    const size = Math.max(6, (100 * target) / Math.max(1, context.measureText(edit.text).width))
    height = size
    paint = () => {
      context.font = css(size)
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = edit.color
      context.fillText(edit.text, 0, 0)
    }
  }
  const angle = (edit.rotation * Math.PI) / 180
  const boxWidth = Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height
  const boxHeight = Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height
  const stamp = (x: number, y: number) => {
    context.save()
    context.globalAlpha = edit.opacity
    context.translate(x, y)
    context.rotate(-angle)
    paint()
    context.restore()
  }
  if (edit.layout === 'tile') {
    for (let row = 0, y = boxHeight * 0.8; y < canvas.height + boxHeight; row += 1, y += boxHeight * 1.8) {
      for (let x = row % 2 === 0 ? boxWidth * 0.7 : 0; x < canvas.width + boxWidth; x += boxWidth * 1.4) stamp(x, y)
    }
  } else {
    const margin = Math.min(canvas.width, canvas.height) * 0.03
    const [vertical, horizontal] = edit.place.split('-')
    const x = horizontal === 'left' ? margin + boxWidth / 2 : horizontal === 'right' ? canvas.width - margin - boxWidth / 2 : canvas.width / 2
    const y = vertical === 'top' ? margin + boxHeight / 2 : vertical === 'bottom' ? canvas.height - margin - boxHeight / 2 : canvas.height / 2
    stamp(x, y)
  }
  bitmap?.close()
}

function hideRegion({ canvas, context }: Surface, region: HideRegion, strength: number): void {
  const x = Math.max(0, Math.floor(region.x * canvas.width))
  const y = Math.max(0, Math.floor(region.y * canvas.height))
  const width = Math.min(canvas.width - x, Math.ceil(region.width * canvas.width))
  const height = Math.min(canvas.height - y, Math.ceil(region.height * canvas.height))
  if (width < 1 || height < 1) return
  const patch = createCanvas(width, height)
  if (region.mode === 'solid') {
    patch.context.fillStyle = region.color
    patch.context.fillRect(0, 0, width, height)
  } else {
    const pixels = context.getImageData(x, y, width, height)
    const side = Math.min(width, height)
    if (region.mode === 'pixelate') pixelate(pixels, Math.max(4, Math.round(side * (0.06 + strength * 0.2))))
    else {
      // O desfoque sozinho pode ser desfeito em parte: antes, um mosaico fino apaga o detalhe.
      pixelate(pixels, Math.max(3, Math.round(side * 0.05)))
      blurPixels(pixels, Math.max(2, side * (0.04 + strength * 0.14)))
    }
    patch.context.putImageData(pixels, 0, 0)
  }
  context.save()
  context.beginPath()
  if (region.ellipse) context.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2)
  else context.rect(x, y, width, height)
  context.clip()
  context.drawImage(patch.canvas, x, y)
  context.restore()
  free(patch)
}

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

function fit(surface: Surface, edit: Extract<ImageEdit, { kind: 'fit' }>, share: number): Surface {
  const width = Math.max(1, Math.round(edit.width * share))
  const height = Math.max(1, Math.round(edit.height * share))
  const out = createCanvas(width, height)
  const { context } = out
  context.imageSmoothingQuality = 'high'
  const { canvas } = surface
  const place = (scale: number) => context.drawImage(canvas, (width - canvas.width * scale) / 2, (height - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale)
  const cover = Math.max(width / canvas.width, height / canvas.height)
  const contain = Math.min(width / canvas.width, height / canvas.height)
  if (edit.mode === 'cover') place(cover)
  else if (edit.mode === 'contain') {
    context.fillStyle = edit.color
    context.fillRect(0, 0, width, height)
    place(contain)
  } else {
    // Fundo: a própria foto, pequena e borrada, cobrindo tudo.
    const small = createCanvas(96, Math.max(1, Math.round((96 * height) / width)))
    const scale = Math.max(small.canvas.width / canvas.width, small.canvas.height / canvas.height)
    small.context.drawImage(canvas, (small.canvas.width - canvas.width * scale) / 2, (small.canvas.height - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale)
    withPixels(small, (image) => blurPixels(image, 5))
    context.drawImage(small.canvas, 0, 0, width, height)
    context.fillStyle = 'rgb(0 0 0 / 0.18)'
    context.fillRect(0, 0, width, height)
    free(small)
    place(contain)
  }
  return out
}

function border(surface: Surface, edit: Extract<ImageEdit, { kind: 'border' }>): Surface {
  const { canvas } = surface
  const side = Math.min(canvas.width, canvas.height)
  const line = Math.round(side * edit.width)
  const innerWidth = edit.circle ? side : canvas.width
  const innerHeight = edit.circle ? side : canvas.height
  const out = createCanvas(innerWidth + line * 2, innerHeight + line * 2)
  const { context } = out
  const radius = edit.circle ? side / 2 : side * edit.radius
  if (line > 0) {
    context.fillStyle = edit.color
    context.beginPath()
    context.roundRect(0, 0, out.canvas.width, out.canvas.height, radius > 0 ? radius + line : 0)
    context.fill()
  }
  context.beginPath()
  context.roundRect(line, line, innerWidth, innerHeight, radius)
  context.clip()
  context.drawImage(canvas, line - (canvas.width - innerWidth) / 2, line - (canvas.height - innerHeight) / 2)
  return out
}

/** A edição sobre a superfície; devolve a nova (ou a mesma). `share`: quanto a prévia é menor que a original. */
async function apply(surface: Surface, edit: ImageEdit, share: number): Promise<{ surface: Surface; removed?: number }> {
  switch (edit.kind) {
    case 'adjust':
      withPixels(surface, (image) => adjustColor(image, { ...NEUTRAL_COLOR, ...edit }))
      return { surface }
    case 'sharpen':
      withPixels(surface, (image) => sharpen(image, edit.amount, Math.max(1, edit.radius * share)))
      return { surface }
    case 'upscale': {
      const pixels = surface.canvas.width * surface.canvas.height * edit.factor ** 2
      if (pixels > MAX_PIXELS) throw new UserError('A imagem ampliada passaria de 100 megapixels. Use um aumento menor.')
      return { surface: share < 1 ? surface : upscale(surface, edit.factor, edit.sharpen) }
    }
    case 'border':
      return { surface: border(surface, edit) }
    case 'watermark':
      await fonts(edit.font)
      await drawWatermark(surface, edit)
      return { surface }
    case 'text':
      for (const item of edit.items) {
        await fonts(item.font)
        drawText(surface, item)
      }
      return { surface }
    case 'hide':
      for (const region of edit.regions) hideRegion(surface, region, edit.strength)
      return { surface }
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
    case 'fit':
      return { surface: fit(surface, edit, share) }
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

/** "Igual ao original": o formato do arquivo, ou PNG quando ele não guarda a transparência que surgiu. */
function outputFormat(choice: ImageFormatChoice, kind: FileKind, transparent: boolean): Exclude<ImageFormatChoice, 'same'> {
  if (choice !== 'same') return choice
  if (kind === 'webp') return 'webp'
  if (transparent) return 'png'
  return kind === 'png' || kind === 'bmp' || kind === 'gif' ? 'png' : 'jpeg'
}

async function editImage({ file, edit, format, quality }: EditInput): Promise<{ blob: Blob; extension: string; width: number; height: number; removed?: number; kind: FileKind }> {
  const kind = await detectFileKind(file)
  const bitmap = await decodeImage(file)
  const source = surfaceFrom(bitmap)
  bitmap.close()
  const { surface, removed } = await apply(source, edit, 1)
  try {
    const changesAlpha = edit.kind === 'background' || edit.kind === 'border'
    const target = outputFormat(format, kind, format === 'same' && (changesAlpha || (kind !== 'jpeg' && kind !== 'heic')) && hasTransparency(surface.context, surface.canvas.width, surface.canvas.height))
    // Foto JPG não é regravada com qualidade maior que a dela: só ficaria mais pesada.
    const inspection = kind === 'jpeg' ? await inspectImageFile(file) : undefined
    const original = inspection?.ok ? inspection.image.jpegQuality : undefined
    const { blob, extension } = await encode(surface, target, original === undefined ? quality : Math.min(quality, Math.max(0.6, original / 100)))
    return { blob, extension, width: surface.canvas.width, height: surface.canvas.height, kind, ...(removed !== undefined && { removed }) }
  } finally {
    free(surface)
    if (surface !== source) free(source)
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
