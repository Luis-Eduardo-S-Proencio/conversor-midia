import type { ComponentType } from 'react'
import type { RouteObject } from 'react-router'
import { LegacyRedirect } from '../components/layout/LegacyRedirect'
import type { RouteHandle } from '../components/layout/route-handle'
import type { AnyTool } from '../features/kit/types'
import { legacyRedirects } from './tool-addresses'
import { ALL_TOOLS } from './tool-catalog'

const TOOL = { layout: 'tool' } satisfies RouteHandle

type LoadPage = () => Promise<{ Component: ComponentType }>

/** Ferramenta com página própria. */
const page =
  <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): LoadPage =>
  async () => ({ Component: (await load())[name] })

/** Ferramenta do kit: a definição dela mais a tela padrão. */
const kit =
  (load: () => Promise<{ tool: AnyTool }>): LoadPage =>
  async () => {
    const [{ tool }, { KitToolPage }] = await Promise.all([load(), import('../features/kit/KitToolPage')])
    return { Component: () => <KitToolPage tool={tool} /> }
  }

/** Várias ferramentas do kit no mesmo módulo. */
const kitNamed = <K extends string>(load: () => Promise<Record<K, AnyTool>>, name: K): LoadPage => kit(async () => ({ tool: (await load())[name] }))

/**
 * Como cada ferramenta carrega, sob demanda: o código e o Worker dela não pesam na página inicial.
 * A chave é o identificador no catálogo, que dá o endereço.
 */
const LOADERS: Record<string, LoadPage> = {
  'image-convert': page(() => import('../features/image-tools/convert/ConvertPage'), 'ConvertPage'),
  'image-compress': page(() => import('../features/image-tools/compress/CompressPage'), 'CompressPage'),
  'image-resize': page(() => import('../features/image-tools/resize/ResizePage'), 'ResizePage'),
  'image-rotate-flip': page(() => import('../features/image-tools/rotate/RotatePage'), 'RotatePage'),
  'image-crop': page(() => import('../features/image-tools/crop/CropPage'), 'CropPage'),
  'image-collage': page(() => import('../features/image-tools/collage/CollagePage'), 'CollagePage'),

  'video-edit': page(() => import('../features/video-tools/edit/EditPage'), 'EditPage'),
  'video-compress': page(() => import('../features/video-tools/compress/CompressPage'), 'CompressPage'),
  'video-crop': page(() => import('../features/video-tools/crop/VideoCropPage'), 'VideoCropPage'),
  'video-resize': page(() => import('../features/video-tools/resize/ResizePage'), 'ResizePage'),
  'video-audio': page(() => import('../features/video-tools/audio/ExtractAudioPage'), 'ExtractAudioPage'),
  'video-convert': page(() => import('../features/video-tools/convert/ConvertPage'), 'ConvertPage'),
  'video-gif': page(() => import('../features/video-tools/gif/GifPage'), 'GifPage'),

  'document-pdf-to-word': page(() => import('../features/document-tools/pdf-to-word/PdfToWordPage'), 'PdfToWordPage'),
  'pdf-to-excel': kit(() => import('../features/pdf-tools/to-excel')),
  'pdf-to-powerpoint': kit(() => import('../features/pdf-tools/to-powerpoint')),
  'pdf-to-image': kit(() => import('../features/pdf-tools/to-image')),
  'pdf-text': kit(() => import('../features/pdf-tools/extract-text')),
  'pdf-images': kit(() => import('../features/pdf-tools/extract-images')),
  'pdf-tables': kit(() => import('../features/pdf-tools/extract-tables')),
  'pdf-merge': kitNamed(() => import('../features/pdf-tools/page-tools'), 'merge'),
  'pdf-split': kitNamed(() => import('../features/pdf-tools/page-tools'), 'split'),
  'pdf-organize': kitNamed(() => import('../features/pdf-tools/page-tools'), 'organize'),
  'pdf-extract-pages': kitNamed(() => import('../features/pdf-tools/page-tools'), 'extract'),
  'pdf-delete-pages': kitNamed(() => import('../features/pdf-tools/page-tools'), 'remove'),
  'pdf-rotate': kitNamed(() => import('../features/pdf-tools/page-tools'), 'rotate'),
  'pdf-edit': kitNamed(() => import('../features/pdf-tools/edit-tools'), 'edit'),
  'pdf-sign': kitNamed(() => import('../features/pdf-tools/edit-tools'), 'sign'),
  'pdf-form': kitNamed(() => import('../features/pdf-tools/edit-tools'), 'form'),
  'pdf-numbers': kitNamed(() => import('../features/pdf-tools/stamp-tools'), 'numbers'),
  'pdf-header': kitNamed(() => import('../features/pdf-tools/stamp-tools'), 'header'),
  'pdf-watermark': kitNamed(() => import('../features/pdf-tools/stamp-tools'), 'watermark'),
  'pdf-compress': kitNamed(() => import('../features/pdf-tools/file-tools'), 'compress'),
  'pdf-repair': kitNamed(() => import('../features/pdf-tools/file-tools'), 'repair'),
  'pdf-protect': kitNamed(() => import('../features/pdf-tools/file-tools'), 'protect'),
  'pdf-unlock': kitNamed(() => import('../features/pdf-tools/file-tools'), 'unlock'),
  'pdf-metadata': kitNamed(() => import('../features/pdf-tools/file-tools'), 'metadata'),
  'images-to-pdf': kitNamed(() => import('../features/pdf-tools/file-tools'), 'imagesToPdf'),
  'word-to-pdf': kitNamed(() => import('../features/pdf-tools/office-tools'), 'word'),
  'powerpoint-to-pdf': kitNamed(() => import('../features/pdf-tools/office-tools'), 'powerpoint'),
  'excel-to-pdf': kitNamed(() => import('../features/pdf-tools/office-tools'), 'excel'),
  'pdf-ocr': kitNamed(() => import('../features/pdf-tools/ocr-tools'), 'searchable'),
  'pdf-scan-to-word': kitNamed(() => import('../features/pdf-tools/ocr-tools'), 'toWord'),
  'image-adjust': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'adjust'),
  'image-sharpen': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'sharpen'),
  'image-upscale': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'upscale'),
  'image-border': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'borders'),
  'image-watermark': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'watermark'),
  'image-background': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'background'),
  'image-web': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'web'),
  'image-social': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'social'),
  'image-hide': kitNamed(() => import('../features/image-tools/kit/stage-tools'), 'hide'),
  'image-text': kitNamed(() => import('../features/image-tools/kit/stage-tools'), 'text'),
  'image-colors': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'colors'),
  'image-favicon': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'favicon'),
  'image-metadata': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'metadata'),
  'image-compare': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'compare'),
  'audio-convert': kitNamed(() => import('../features/media-tools/audio-tools'), 'convert'),
  'audio-trim': kitNamed(() => import('../features/media-tools/audio-tools'), 'trim'),
  'audio-join': kitNamed(() => import('../features/media-tools/audio-tools'), 'join'),
  'audio-split': kitNamed(() => import('../features/media-tools/audio-tools'), 'split'),
  'audio-volume': kitNamed(() => import('../features/media-tools/audio-tools'), 'volume'),
  'audio-speed': kitNamed(() => import('../features/media-tools/audio-tools'), 'speed'),
  'audio-silence': kitNamed(() => import('../features/media-tools/audio-tools'), 'silence'),
  'audio-denoise': kitNamed(() => import('../features/media-tools/audio-tools'), 'denoise'),
  'audio-compress': kitNamed(() => import('../features/media-tools/audio-tools'), 'compress'),
  'audio-record': kitNamed(() => import('../features/media-tools/record-tools'), 'record'),
  'video-join': kitNamed(() => import('../features/media-tools/video-tools'), 'join'),
  'video-split': kitNamed(() => import('../features/media-tools/video-tools'), 'split'),
  'video-aspect': kitNamed(() => import('../features/media-tools/video-tools'), 'aspect'),
  'video-rotate': kitNamed(() => import('../features/media-tools/video-tools'), 'rotate'),
  'video-speed': kitNamed(() => import('../features/media-tools/video-tools'), 'speed'),
  'video-reverse': kitNamed(() => import('../features/media-tools/video-tools'), 'reverse'),
  'video-freeze': kitNamed(() => import('../features/media-tools/video-tools'), 'freeze'),
  'video-frames': kitNamed(() => import('../features/media-tools/video-tools'), 'frames'),
  'video-thumbnail': kitNamed(() => import('../features/media-tools/video-tools'), 'thumbnail'),
  'video-watermark': kitNamed(() => import('../features/media-tools/video-tools'), 'watermark'),
  'video-subtitles': kitNamed(() => import('../features/media-tools/video-tools'), 'subtitles'),
  'video-mute': kitNamed(() => import('../features/media-tools/video-tools'), 'mute'),
  'video-add-audio': kitNamed(() => import('../features/media-tools/video-tools'), 'addAudio'),
  'video-silence': kitNamed(() => import('../features/media-tools/video-tools'), 'silence'),
  'video-bitrate': kitNamed(() => import('../features/media-tools/video-tools'), 'bitrate'),
  'util-qr': kitNamed(() => import('../features/utility-tools/generate-tools'), 'qr'),
  'util-barcode': kitNamed(() => import('../features/utility-tools/generate-tools'), 'barcode'),
  'util-password': kitNamed(() => import('../features/utility-tools/generate-tools'), 'password'),
  'util-file-info': kitNamed(() => import('../features/utility-tools/file-tools'), 'fileInfo'),
  'util-zip': kitNamed(() => import('../features/utility-tools/file-tools'), 'zip'),
  'util-unzip': kitNamed(() => import('../features/utility-tools/file-tools'), 'unzip'),
  'util-units': kitNamed(() => import('../features/utility-tools/file-tools'), 'units'),
}

/** Só entra no site a ferramenta que tem como carregar: o teste confere que são todas as do catálogo. */
export const TOOL_IDS = Object.keys(LOADERS)

export const toolRoutes: RouteObject[] = [
  ...ALL_TOOLS.flatMap((tool) => {
    const load = LOADERS[tool.id]
    return load ? [{ path: tool.to.slice(1), handle: TOOL, lazy: load }] : []
  }),
  // Ferramentas que entraram em outra: links salvos, favoritos e recentes continuam funcionando.
  ...legacyRedirects().map(({ from, to }) => ({ path: from.slice(1), handle: TOOL, element: <LegacyRedirect to={to} /> })),
]
