import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort } from '../../core/user-error'
import { openPdfSession } from '../../workers/pdf-reader-client'
import type { PdfReaderTasks, PdfPageBox } from '../../workers/pdf-reader.worker'
import type { TaskSession } from '../../workers/rpc-client'

export interface PdfPages {
  pages: readonly PdfPageBox[]
  /** Endereços temporários das páginas já desenhadas, pelo número (a partir de 1). */
  urls: ReadonlyMap<number, string>
  /** Pede o desenho de uma página (uma vez só). */
  request: (page: number) => void
  /** Páginas que não puderam ser desenhadas, pelo número (a partir de 1). */
  broken: ReadonlySet<number>
  failed: boolean
}

const NONE: ReadonlyMap<number, string> = new Map()
const NO_PAGES: ReadonlySet<number> = new Set()

/**
 * Páginas de um PDF desenhadas conforme são pedidas, num Worker aberto enquanto a tela precisar.
 * Os endereços temporários e o Worker são liberados ao trocar de arquivo ou sair.
 */
export function usePdfPages(file: Blob | undefined, side: number, password?: string): PdfPages {
  const [pages, setPages] = useState<readonly PdfPageBox[]>([])
  const [urls, setUrls] = useState<ReadonlyMap<number, string>>(NONE)
  const [broken, setBroken] = useState(NO_PAGES)
  const [failed, setFailed] = useState(false)
  const session = useRef<TaskSession<PdfReaderTasks> | null>(null)
  const asked = useRef(new Set<number>())

  useEffect(() => {
    if (!file) return
    const opened = openPdfSession()
    const created: string[] = []
    session.current = opened
    asked.current = new Set()
    let current = true
    opened.call('open', { file, password }).then(
      (overview) => {
        if (current) setPages(overview.pages)
      },
      (error: unknown) => {
        if (current && !isAbort(error)) setFailed(true)
      },
    )
    const held = asked.current
    urlsOf.set(opened, created)
    return () => {
      current = false
      opened.dispose()
      if (session.current === opened) session.current = null
      held.clear()
      for (const url of created) URL.revokeObjectURL(url)
      setPages([])
      setUrls(NONE)
      setBroken(NO_PAGES)
      setFailed(false)
    }
  }, [file, password])

  const request = useCallback(
    (page: number) => {
      const opened = session.current
      if (!opened || asked.current.has(page)) return
      asked.current.add(page)
      opened.call('render', { page, side }).then(
        (blob) => {
          if (session.current !== opened) return
          const url = URL.createObjectURL(blob)
          urlsOf.get(opened)?.push(url)
          setUrls((previous) => new Map(previous).set(page, url))
        },
        (error: unknown) => {
          if (isAbort(error) || session.current !== opened) return
          // Página que não desenha fica sem imagem, com aviso; o arquivo continua utilizável.
          if (import.meta.env.DEV) console.warn(error)
          setBroken((previous) => new Set(previous).add(page))
        },
      )
    },
    [side],
  )

  return { pages, urls, request, broken, failed }
}

/** Endereços criados por sessão, para liberar todos juntos. */
const urlsOf = new WeakMap<TaskSession<PdfReaderTasks>, string[]>()
