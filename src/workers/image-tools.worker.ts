/**
 * Worker das ferramentas de imagem do kit: decodifica, aplica uma edição e grava. A prévia usa as mesmas contas,
 * na imagem reduzida.
 */
import { encodePngStream } from './png-stream'
import { icoHeader } from '../core/image/encode/ico'
import { isCropWithin } from '../core/image/crop'
import { applyCutout, applyKeep, cutoutGuide, guideSize, type SubjectMask } from '../core/image/cutout'
import { difference, palette, removeBackground, type BackgroundSettings, type PaletteColor } from '../core/image/filters'
import { IMAGE_LIMITS, inspectImageFile } from '../core/image/inspect'
import { webpFallbackNote } from '../core/image/messages'
import { PREVIEW_MAX_PIXELS, framePlan, previewScale, previewSourceShare, scalePlan, type PhotoEdit } from '../core/image/photo-edit'
import { orientationOf, readMetadata, stripMetadata, type MetadataFormat, type PhotoMetadata } from '../core/image/exif'
import { detectFileKind, type FileKind } from '../core/file-kind'
import { UserError } from '../core/user-error'
import { createCanvas, decodeImage, hasTransparency, openPhoto } from './decode-image'
import { drawScaled } from './draw-scaled'
import { encodeAvif } from './encode-avif'
import { serveTasks, type TaskContext } from './rpc-host'
import { renderPhoto } from './photo/render'
import { free, surfaceFrom, withPixels, type Surface } from './photo/surface'

export type ImageFormatChoice = 'same' | 'jpeg' | 'png' | 'webp' | 'avif'

export type ImageEdit =
  /** `keep`: o que a borracha deixou (255) e apagou (0), por cima da separação pela cor. */
  | ({ kind: 'background'; fill: string | null; keep?: SubjectMask } & BackgroundSettings)
  /** Remover fundo com IA: a máscara vem do Worker do modelo (`background.worker.ts`). */
  | { kind: 'cutout'; mask: SubjectMask; fill: string | null }
  | { kind: 'limit'; side: number }

interface EditInput {
  file: Blob
  edit: ImageEdit
  format: ImageFormatChoice
  /** De 0 a 1. */
  quality: number
}

/** Acima disto, nenhum navegador desenha a imagem (ver `IMAGE_LIMITS`). */
const MAX_PIXELS = IMAGE_LIMITS.maxPixels
/** Nítida numa página da prévia do PDF na tela do computador, e leve: cerca de 80 KB e 2 MB decodificada. */
const PAPER_THUMBNAIL_SIDE = 800

/** Linhas de cada faixa do recorte pela máscara. */
const CUTOUT_ROWS = 256

/** O quadrado da máscara não passa disto (o modelo dá 1024). */
const MAX_MASK_SIDE = 4096

function checkMask(mask: SubjectMask): void {
  const valid = mask.data instanceof Uint8Array && Number.isInteger(mask.side) && mask.side > 1 && mask.side <= MAX_MASK_SIDE && mask.data.length === mask.side * mask.side
  if (!valid) throw new Error('Máscara inválida.')
}

/** O que a borracha apagou some também da separação pela cor. */
function eraseMarked({ canvas, context }: Surface, keep: SubjectMask): void {
  checkMask(keep)
  for (let top = 0; top < canvas.height; top += CUTOUT_ROWS) {
    const band = context.getImageData(0, top, canvas.width, Math.min(CUTOUT_ROWS, canvas.height - top))
    applyKeep(band, top, canvas.height, keep)
    context.putImageData(band, 0, top)
  }
}

/**
 * Recorta pela máscara do modelo: as cores do objeto e do fundo saem de uma cópia reduzida; a foto inteira é tratada
 * em faixas. Devolve quanto da foto virou fundo (de 0 a 1).
 */
function cutSubject({ canvas, context }: Surface, mask: SubjectMask): number {
  checkMask(mask)
  const size = guideSize(canvas.width, canvas.height)
  const small = createCanvas(size.width, size.height)
  drawScaled(canvas, small.context, { x: 0, y: 0, ...size }, createCanvas)
  const guide = cutoutGuide(small.context.getImageData(0, 0, size.width, size.height), mask, size.width / canvas.width)
  free(small)
  let removed = 0
  for (let top = 0; top < canvas.height; top += CUTOUT_ROWS) {
    const band = context.getImageData(0, top, canvas.width, Math.min(CUTOUT_ROWS, canvas.height - top))
    removed += applyCutout(band, top, canvas.height, mask, guide)
    context.putImageData(band, 0, top)
  }
  return removed / (canvas.width * canvas.height)
}

function fillBehind({ canvas, context }: Surface, color: string): void {
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = color
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.globalCompositeOperation = 'source-over'
}

/** A edição sobre a superfície; devolve a nova (ou a mesma). `share`: quanto a prévia é menor que a original. */
async function apply(surface: Surface, edit: ImageEdit, share: number): Promise<{ surface: Surface; removed?: number }> {
  switch (edit.kind) {
    case 'background': {
      let removed = 0
      withPixels(surface, (image) => {
        removed = removeBackground(image, { ...edit, feather: edit.feather * Math.max(0.5, share) })
      })
      if (edit.keep) eraseMarked(surface, edit.keep)
      if (edit.fill) fillBehind(surface, edit.fill)
      return { surface, removed }
    }
    case 'cutout': {
      const removed = cutSubject(surface, edit.mask)
      if (edit.fill) fillBehind(surface, edit.fill)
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
  return kind === 'png' || kind === 'bmp' || kind === 'gif' || kind === 'tiff' ? 'png' : 'jpeg'
}

/** Abaixo disto, a foto original já é muito comprimida: o que se escreve ou recorta nela sairia borrado. */
const LEAST_QUALITY = 0.6

/** Foto JPG não é regravada com qualidade maior que a dela, que só a deixaria mais pesada, a não ser até `LEAST_QUALITY`. */
async function qualityFor(file: Blob, kind: FileKind, quality: number): Promise<number> {
  const inspection = kind === 'jpeg' ? await inspectImageFile(file) : undefined
  const original = inspection?.ok ? inspection.image.jpegQuality : undefined
  return original === undefined ? quality : Math.min(quality, Math.max(LEAST_QUALITY, original / 100))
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
    const transparent = format === 'same' && (edit.kind === 'background' || edit.kind === 'cutout' || mayBeTransparent(kind)) && hasTransparency(surface.context, surface.canvas.width, surface.canvas.height)
    const { blob, extension } = await encode(surface, await outputFormat(format, kind, transparent), await qualityFor(file, kind, quality))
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
    if (!isCropWithin(plan.crop, plan.oriented)) throw new UserError('A área de recorte ultrapassa a borda da foto. Ajuste o recorte e exporte novamente.')
    if (plan.output.width * plan.output.height > MAX_PIXELS) throw new UserError('A imagem ficaria maior do que um navegador consegue desenhar. Escolha um tamanho menor.')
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

let opened: { file: Blob; source: Surface; width: number; height: number; share: number } | null = null

/** A maior cópia que vale guardar aberta: a foto inteira, até a área máxima da prévia. */
const fullShare = (width: number, height: number) => Math.min(1, Math.sqrt(PREVIEW_MAX_PIXELS / (width * height)))

/** Abre (ou abre de novo, maior) a cópia da foto em `share` das medidas dela. */
async function openAt(file: Blob, side: number | null): Promise<{ width: number; height: number }> {
  const bitmap = await decodeImage(file)
  const { width, height } = bitmap
  const share = Math.min(fullShare(width, height), side === null ? 1 : side / Math.max(width, height))
  if (opened) free(opened.source)
  opened = { file, source: surfaceFrom(bitmap, width * share, height * share), width, height, share }
  bitmap.close()
  return { width, height }
}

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
  const scale = previewScale(plan, side)
  // Zoom ou recorte pequeno pedem mais detalhe que a cópia aberta: abre de novo, já na maior que vale guardar (uma vez só).
  const full = fullShare(opened.width, opened.height)
  if (Math.min(full, previewSourceShare(plan, scale)) > opened.share * 1.05) await openAt(opened.file, null)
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

const metadataFormat = (kind: FileKind): MetadataFormat => (kind === 'jpeg' || kind === 'png' || kind === 'webp' || kind === 'heic' || kind === 'tiff' ? kind : 'other')

const tasks = {
  edit: editImage,

  open: ({ file, side }: { file: Blob; side: number }) => openAt(file, side),

  preview: ({ edit }: { edit: ImageEdit | null }) => preview(edit),

  exportPhoto,

  previewPhoto: ({ edit, side }: { edit: PhotoEdit; side: number }) => previewPhoto(edit, side),

  /**
   * Miniatura e medidas, para a lista de arquivos. `onPaper`: uma cópia maior em JPG sobre branco, como a foto fica na
   * página do PDF (a prévia das páginas mostra várias de uma vez: a foto original, decodificada inteira em cada uma,
   * pesaria centenas de MB com muitas fotos).
   */
  async inspect({ file, onPaper = false }: { file: Blob; onPaper?: boolean }): Promise<{ width: number; height: number; thumbnail: Blob; replacement?: Blob }> {
    const { bitmap, replacement } = await openPhoto(file)
    const { width, height } = bitmap
    const scale = Math.min(1, (onPaper ? PAPER_THUMBNAIL_SIDE : 96) / Math.max(width, height))
    const surface = createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    if (onPaper) {
      surface.context.fillStyle = '#ffffff'
      surface.context.fillRect(0, 0, surface.canvas.width, surface.canvas.height)
    }
    drawScaled(bitmap, surface.context, { x: 0, y: 0, width: surface.canvas.width, height: surface.canvas.height }, createCanvas)
    bitmap.close()
    const thumbnail = await surface.canvas.convertToBlob(onPaper ? { type: 'image/jpeg', quality: 0.85 } : { type: 'image/png' })
    free(surface)
    return { width, height, thumbnail, ...(replacement && { replacement }) }
  },

  async palette({ file, count }: { file: Blob; count: number }): Promise<PaletteColor[]> {
    const bitmap = await decodeImage(file)
    const scale = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height))
    // Sem suavizar: a média na borda entre duas cores criaria outras, que a imagem não tem.
    const { canvas, context } = createCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
    context.imageSmoothingEnabled = false
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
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

  async compare({ a, b, threshold }: { a: Blob; b: Blob; threshold: number }): Promise<{ blob: Blob; share: number; identical: boolean; sameSize: boolean }> {
    const [first, second] = [await decodeImage(a), await decodeImage(b)]
    const scale = Math.min(1, 2400 / Math.max(first.width, first.height))
    const left = surfaceFrom(first, first.width * scale, first.height * scale)
    const right = surfaceFrom(second, left.canvas.width, left.canvas.height)
    const sameSize = first.width === second.width && first.height === second.height
    first.close()
    second.close()
    const { width, height } = left.canvas
    const { pixels, share, identical } = difference(left.context.getImageData(0, 0, width, height), right.context.getImageData(0, 0, width, height), threshold)
    left.context.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0)
    return { blob: await left.canvas.convertToBlob({ type: 'image/png' }), share, identical, sameSize }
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
    if (clean) return { blob: new Blob([clean], { type: `image/${format}` }), extension: EXTENSIONS[format] ?? format, reencoded: false }
    const { blob, extension } = await editImage({ file, edit: { kind: 'limit', side: Number.MAX_SAFE_INTEGER }, format: 'same', quality: 0.95 })
    return { blob, extension, reencoded: true }
  },
}

export type ImageToolsTasks = typeof tasks

serveTasks(tasks)
