import { useEffect, useRef, useState } from 'react'
import type { Rect } from '../../../core/document/geometry'
import { detailArea, type DetailView } from '../../../core/image/detail'
import type { PixelArea } from '../../../core/image/improve'
import type { Dimensions } from '../../../core/image/resize'
import { isAbort, userMessage } from '../../../core/user-error'
import { openPdfSession } from '../../../workers/pdf-reader-client'
import type { PdfPageBox, PdfReaderTasks } from '../../../workers/pdf-reader.worker'
import type { TaskSession } from '../../../workers/rpc-client'

/** Pixels por ponto: a página na resolução de impressão (300 DPI), onde a compressão das fotos aparece. */
export const DETAIL_SCALE = 300 / 72

/** Lado da página inteira que mostra onde está o pedaço. */
const MAP_SIDE = 720

export interface PdfDetail {
  before: ImageBitmap
  after: ImageBitmap
}

export interface PdfDetailState {
  /** As páginas do original, em pontos. */
  pages: readonly PdfPageBox[]
  /** A página escolhida, em pixels na resolução do pedaço; sem ela ainda, `null`. */
  size: Dimensions | null
  /** A parte mostrada, em pixels de `size`. */
  area: PixelArea | null
  /** A página escolhida, inteira e pequena, para a marca da parte mostrada. */
  mapUrl: string | undefined
  /** O último par de pedaços pronto. */
  detail: PdfDetail | null
  /** Falta sair o pedaço da parte escolhida agora. */
  busy: boolean
  error: string
}

interface Request {
  key: string
  page: number
  area: Rect
}

const close = (detail: PdfDetail | null) => {
  detail?.before.close()
  detail?.after.close()
}

/**
 * O mesmo pedaço de uma página no PDF original e no comprimido, desenhado pelo pdf.js numa sessão com os dois
 * abertos. Um pedido por vez: enquanto um sai, só o último espera (arrastar a marca pede muitos).
 */
export function usePdfDetail(original: Blob, compressed: Blob, page: number, view: DetailView | null): PdfDetailState {
  const session = useRef<TaskSession<PdfReaderTasks> | null>(null)
  const ask = useRef<(request: Request) => void>(() => {})
  const [pages, setPages] = useState<readonly PdfPageBox[]>([])
  const [map, setMap] = useState<{ page: number; url?: string; error?: string }>()
  const [shown, setShown] = useState<{ key: string; detail: PdfDetail | null; error: string }>()

  useEffect(() => {
    const opened = openPdfSession()
    session.current = opened
    let current = true
    let last: PdfDetail | null = null
    let wanted: Request | null = null
    let running = false

    Promise.all([opened.call('open', { key: 'antes', file: original }), opened.call('open', { key: 'depois', file: compressed })]).then(
      ([overview]) => {
        if (current) setPages(overview.pages)
      },
      (error: unknown) => {
        if (current && !isAbort(error)) setShown({ key: '', detail: null, error: userMessage(error) })
      },
    )

    const draw = (key: string, request: Request) => opened.call('detail', { key, page: request.page, area: request.area, scale: DETAIL_SCALE }).then((blob) => createImageBitmap(blob))

    async function drain() {
      running = true
      while (wanted && current) {
        const request: Request = wanted
        wanted = null
        try {
          const [before, after] = await Promise.all([draw('antes', request), draw('depois', request)])
          if (!current) {
            close({ before, after })
            break
          }
          close(last) // a tela já copiou os pedaços de antes para os quadros dela
          last = { before, after }
          setShown({ key: request.key, detail: last, error: '' })
        } catch (error) {
          if (!current || isAbort(error)) break
          setShown({ key: request.key, detail: null, error: userMessage(error) })
        }
      }
      running = false
    }

    ask.current = (request) => {
      wanted = request
      if (!running) void drain()
    }

    return () => {
      current = false
      opened.dispose()
      session.current = null
      ask.current = () => {}
      close(last)
      setPages([])
      setShown(undefined)
    }
  }, [original, compressed])

  // A página inteira, pequena, de onde sai o pedaço.
  useEffect(() => {
    const opened = session.current
    if (!opened || pages.length === 0) return
    let url: string | undefined
    let current = true
    opened.call('render', { key: 'antes', page, side: MAP_SIDE }).then(
      (blob) => {
        if (!current) return
        url = URL.createObjectURL(blob)
        setMap({ page, url })
      },
      (error: unknown) => {
        if (current && !isAbort(error)) setMap({ page, error: userMessage(error) })
      },
    )
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [page, pages])

  const box = pages[page - 1]
  const size = box ? { width: Math.round(box.width * DETAIL_SCALE), height: Math.round(box.height * DETAIL_SCALE) } : null
  const area = size && view ? detailArea(size, view) : null
  const rect: Rect | null = area && { x0: area.x / DETAIL_SCALE, y0: area.y / DETAIL_SCALE, x1: (area.x + area.width) / DETAIL_SCALE, y1: (area.y + area.height) / DETAIL_SCALE }
  // Em texto: a parte mostrada é um objeto novo a cada desenho da tela, com o mesmo conteúdo.
  const key = rect && JSON.stringify({ page, area: rect })
  useEffect(() => {
    if (key === null || pages.length === 0) return
    ask.current({ key, ...(JSON.parse(key) as Omit<Request, 'key'>) })
  }, [key, pages])

  const mapNow = map?.page === page ? map : undefined
  return {
    pages,
    size,
    area,
    mapUrl: mapNow?.url,
    detail: shown?.detail ?? null,
    busy: shown?.key !== key,
    error: shown?.error || mapNow?.error || '',
  }
}
