import type { ComponentType } from 'react'
import { useLocation, type RouteObject } from 'react-router'
import { LegacyRedirect } from '../components/layout/LegacyRedirect'
import type { RouteHandle } from '../components/layout/route-handle'
import type { AnyTool } from '../features/kit/types'
import { LoadError } from './load-error'
import { legacyRedirects } from './tool-addresses'
import { ALL_TOOLS } from './tool-catalog'

/** O código da ferramenta que não chega (internet parada no meio) não pode deixar a tela carregando para sempre. */
const LOAD_TIMEOUT_MS = 60_000

function inTime<T>(loading: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new LoadError()), LOAD_TIMEOUT_MS)
    loading.then(resolve, (error: unknown) => reject(error instanceof TypeError ? new LoadError() : error)).finally(() => clearTimeout(timer))
  })
}

const TOOL = { layout: 'tool' } satisfies RouteHandle

type LoadPage = () => Promise<{ Component: ComponentType }>

/** Ferramenta com página própria. */
const page =
  <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): LoadPage =>
  async () => ({ Component: (await load())[name] })

/** Ferramenta do kit: a definição dela mais a tela padrão, que recomeça quando o endereço pede outra função dela (de `?para=word` para `?de=word`). */
const kit =
  (load: () => Promise<{ tool: AnyTool }>): LoadPage =>
  async () => {
    const [{ tool }, { KitToolPage }] = await Promise.all([load(), import('../features/kit/KitToolPage')])
    return {
      Component: function KitRoute() {
        const { search } = useLocation()
        return <KitToolPage key={search} tool={tool} />
      },
    }
  }

/** Várias ferramentas do kit no mesmo módulo. */
const kitNamed = <K extends string>(load: () => Promise<Record<K, AnyTool>>, name: K): LoadPage => kit(async () => ({ tool: (await load())[name] }))

/** Ferramenta que salva áudio: antes de aparecer, já sabe quais formatos este navegador gera. */
const savesAudio =
  (load: LoadPage): LoadPage =>
  async () => {
    const [loaded] = await Promise.all([load(), import('../features/media-tools/audio-support').then(({ detectAudioSupport }) => detectAudioSupport())])
    return loaded
  }

/**
 * Como cada ferramenta carrega, sob demanda: o código e o Worker dela não pesam na página inicial.
 * A chave é o identificador no catálogo, que dá o endereço.
 */
const LOADERS: Record<string, LoadPage> = {
  'image-edit': page(() => import('../features/image-tools/edit/ImageEditPage'), 'ImageEditPage'),
  'image-convert': page(() => import('../features/image-tools/convert/ConvertPage'), 'ConvertPage'),
  'image-compress': page(() => import('../features/image-tools/compress/CompressPage'), 'CompressPage'),
  'image-improve': page(() => import('../features/image-tools/improve/ImprovePage'), 'ImprovePage'),
  'image-collage': page(() => import('../features/image-tools/collage/CollagePage'), 'CollagePage'),

  'video-edit': page(() => import('../features/video-tools/edit/EditPage'), 'EditPage'),
  'video-compress': page(() => import('../features/video-tools/compress/CompressPage'), 'CompressPage'),
  'video-convert': page(() => import('../features/video-tools/convert/ConvertPage'), 'ConvertPage'),
  'video-gif': page(() => import('../features/video-tools/gif/GifPage'), 'GifPage'),

  'pdf-convert': kit(() => import('../features/pdf-tools/convert/convert-tools')),
  'pdf-ocr': kit(() => import('../features/pdf-tools/ocr-tools')),
  'pdf-protect': kit(() => import('../features/pdf-tools/protect-tools')),
  'pdf-organize': kit(() => import('../features/pdf-tools/organize/organize-tools')),
  'pdf-edit': page(() => import('../features/pdf-tools/edit/PdfEditPage'), 'PdfEditPage'),
  'pdf-sign': page(() => import('../features/pdf-tools/edit/PdfEditPage'), 'PdfSignPage'),
  'pdf-compress': kitNamed(() => import('../features/pdf-tools/file-tools'), 'compress'),
  'pdf-repair': kitNamed(() => import('../features/pdf-tools/file-tools'), 'repair'),
  'sheet-merge': kitNamed(() => import('../features/sheet-tools/merge-tools'), 'merge'),
  'sheet-dedupe': kitNamed(() => import('../features/sheet-tools/dedupe-tools'), 'dedupe'),
  'image-background': kitNamed(() => import('../features/image-tools/kit/edit-tools'), 'background'),
  'image-colors': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'colors'),
  'image-favicon': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'favicon'),
  'image-compare': kitNamed(() => import('../features/image-tools/kit/info-tools'), 'compare'),
  'audio-edit': savesAudio(page(() => import('../features/media-tools/audio-edit/AudioEditPage'), 'AudioEditPage')),
  'audio-convert': savesAudio(kitNamed(() => import('../features/media-tools/audio-tools'), 'convert')),
  'audio-compress': savesAudio(kitNamed(() => import('../features/media-tools/audio-tools'), 'compress')),
  'audio-record': savesAudio(kitNamed(() => import('../features/media-tools/record-tools'), 'record')),
  'audio-transcribe': kitNamed(() => import('../features/media-tools/transcribe-tools'), 'transcribe'),
  'util-qr': kitNamed(() => import('../features/utility-tools/generate-tools'), 'qr'),
  'util-barcode': kitNamed(() => import('../features/utility-tools/generate-tools'), 'barcode'),
  'util-password': kitNamed(() => import('../features/utility-tools/generate-tools'), 'password'),
  'util-file-info': kitNamed(() => import('../features/utility-tools/file-tools'), 'fileInfo'),
  'util-zip': kitNamed(() => import('../features/utility-tools/file-tools'), 'zip'),
  'util-units': kitNamed(() => import('../features/utility-tools/file-tools'), 'units'),
}

/** Só entra no site a ferramenta que tem como carregar: o teste confere que são todas as do catálogo. */
export const TOOL_IDS = Object.keys(LOADERS)

export const toolRoutes: RouteObject[] = [
  ...ALL_TOOLS.flatMap((tool) => {
    const load = LOADERS[tool.id]
    return load ? [{ path: tool.to.slice(1), handle: TOOL, lazy: () => inTime(load()) }] : []
  }),
  // Ferramentas que entraram em outra: links salvos, favoritos e recentes continuam funcionando.
  ...legacyRedirects().map(({ from, to }) => ({ path: from.slice(1), handle: TOOL, element: <LegacyRedirect to={to} /> })),
]
