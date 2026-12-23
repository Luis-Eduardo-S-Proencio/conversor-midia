import { useCallback, useEffect, useRef, useState } from 'react'
import { bandDepth, freeMargin, type InkBand } from '../../../core/pdf/free-spot'
import type { Size, TextStamp } from '../../../core/pdf/stamps'
import { abortError, isAbort } from '../../../core/user-error'
import { openPdfSession } from '../../../workers/pdf-reader-client'
import type { PdfReaderTasks } from '../../../workers/pdf-reader.worker'
import type { TaskSession } from '../../../workers/rpc-client'
import { measureText } from './page-items'

export interface MarginPage {
  /** Página do arquivo, a partir de 0; -1 é em branco. */
  source: number
  rotation: number
  /** Como ela aparece. */
  size: Size
}

export interface FreeMargins {
  /** Páginas (a partir de 1) em que o número mudou de distância. */
  margins: Record<number, number>
  /** Páginas sem lugar livre: o número fica sobre o conteúdo. */
  blocked: number[]
}

export const NO_MARGINS: FreeMargins = { margins: {}, blocked: [] }

/** Intervalo entre avisos da busca, em páginas: a prévia não se refaz a cada uma. */
const REPORT_EVERY = 8

/** Procura lugar livre para o número em cada página. A leitura de cada borda é guardada: mudar a cor ou o tamanho não lê de novo. */
class MarginFinder {
  private session: TaskSession<PdfReaderTasks> | null = null
  private readonly bands = new Map<string, { depth: number; band: Promise<InkBand> }>()
  private readonly file: File

  constructor(file: File) {
    this.file = file
  }

  private band(page: MarginPage, edge: 'top' | 'bottom', depth: number): Promise<InkBand> {
    if (!this.session) {
      this.session = openPdfSession()
      this.session.call('open', { file: this.file }).catch(() => undefined) // quem pede a página recebe o erro
    }
    const key = `${page.source}:${page.rotation}:${edge}`
    const known = this.bands.get(key)
    if (known && known.depth >= depth) return known.band
    const band = this.session.call('band', { page: page.source + 1, rotation: page.rotation, edge, depth })
    this.bands.set(key, { depth, band })
    band.catch(() => this.bands.delete(key))
    return band
  }

  async find(stamp: TextStamp, pages: readonly MarginPage[], first: number, signal: AbortSignal, onPart?: (found: FreeMargins) => void): Promise<FreeMargins> {
    const found: FreeMargins = { margins: {}, blocked: [] }
    const edge = stamp.items[0]?.vertical ?? 'bottom'
    const depth = bandDepth(stamp)
    const measure = (text: string, size: number) => measureText(text, size, stamp.family, stamp.bold)
    // A página à mostra primeiro.
    const order = stamp.pages.map((position, index) => ({ position, index })).toSorted((a, b) => Number(b.position === first) - Number(a.position === first))
    for (const [done, { position, index }] of order.entries()) {
      const page = pages[position - 1]
      if (page && page.source >= 0) {
        const margin = freeMargin(stamp, index, page.size, await this.band(page, edge, depth), measure)
        if (margin === null) found.blocked.push(position)
        else if (margin !== stamp.margin) found.margins[position] = margin
      }
      if (signal.aborted) throw abortError()
      if (done === 0 || done % REPORT_EVERY === 0) onPart?.({ margins: { ...found.margins }, blocked: [...found.blocked] })
    }
    found.blocked.sort((a, b) => a - b)
    return found
  }

  dispose(): void {
    this.session?.dispose()
    this.session = null
    this.bands.clear()
  }
}

/**
 * Onde a numeração precisa mudar de distância para não cobrir o conteúdo, para a prévia (aos poucos, depois de uma
 * pausa nas mudanças) e para o arquivo (`settle`, que espera a busca inteira).
 */
export function useFreeMargins(file: File, stamp: TextStamp | null, pages: readonly MarginPage[], first: number): { found: FreeMargins; settle: (signal: AbortSignal) => Promise<FreeMargins> } {
  const [found, setFound] = useState(NO_MARGINS)
  const finder = useRef<MarginFinder | null>(null)
  useEffect(() => {
    const current = new MarginFinder(file)
    finder.current = current
    return () => {
      current.dispose()
      if (finder.current === current) finder.current = null
    }
  }, [file])

  useEffect(() => {
    if (!stamp) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      finder.current?.find(stamp, pages, first, controller.signal, (part) => !controller.signal.aborted && setFound(part)).then(
        (all) => !controller.signal.aborted && setFound(all),
        (error: unknown) => {
          // Sem a leitura da página, o número fica na distância pedida.
          if (!isAbort(error) && import.meta.env.DEV) console.warn(error)
        },
      )
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [stamp, pages, first])

  const settle = useCallback(
    async (signal: AbortSignal) => {
      if (!stamp || !finder.current) return NO_MARGINS
      try {
        return await finder.current.find(stamp, pages, first, signal)
      } catch (error) {
        if (isAbort(error)) throw error
        if (import.meta.env.DEV) console.warn(error)
        return NO_MARGINS
      }
    },
    [stamp, pages, first],
  )
  return { found: stamp ? found : NO_MARGINS, settle }
}
