import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isAbort } from '../../../core/user-error'
import { openPdfSession } from '../../../workers/pdf-reader-client'
import type { PdfReaderTasks } from '../../../workers/pdf-reader.worker'
import type { TaskSession } from '../../../workers/rpc-client'

export interface PdfThumbnails {
  /** Endereço temporário da página já desenhada (a partir de 0). */
  urlOf: (fileId: string, page: number) => string | undefined
  /** Pede o desenho de uma página (uma vez só). */
  request: (fileId: string, page: number) => void
  isBroken: (fileId: string, page: number) => boolean
}

const keyOf = (fileId: string, page: number) => `${fileId}:${page}`
const NONE: ReadonlyMap<string, string> = new Map()
const NO_PAGES: ReadonlySet<string> = new Set()

/**
 * Miniaturas das páginas de vários PDFs, desenhadas conforme aparecem, num Worker só para todos (um por arquivo
 * pesaria demais com 30 PDFs). Cada arquivo abre quando a primeira página dele é pedida e fecha quando sai da lista;
 * os endereços temporários e o Worker são liberados ao sair.
 */
export function usePdfThumbnails(files: ReadonlyArray<{ id: string; file: Blob }>, side: number): PdfThumbnails {
  const [urls, setUrls] = useState(NONE)
  const [broken, setBroken] = useState(NO_PAGES)
  const session = useRef<TaskSession<PdfReaderTasks> | null>(null)
  const opened = useRef(new Set<string>())
  const asked = useRef(new Set<string>())
  const created = useRef(new Map<string, string>())
  const blobs = useRef(new Map<string, Blob>())
  useLayoutEffect(() => {
    blobs.current = new Map(files.map((item) => [item.id, item.file]))
  })

  useEffect(() => {
    const current = openPdfSession()
    session.current = current
    const openedFiles = opened.current
    const askedPages = asked.current
    const made = created.current
    return () => {
      current.dispose()
      if (session.current === current) session.current = null
      openedFiles.clear()
      askedPages.clear()
      for (const url of made.values()) URL.revokeObjectURL(url)
      made.clear()
      setUrls(NONE)
      setBroken(NO_PAGES)
    }
  }, [])

  // Arquivo que saiu da lista: fecha no Worker e libera as miniaturas dele.
  const ids = files.map((item) => item.id).join('\n')
  useEffect(() => {
    const present = new Set(ids.split('\n'))
    for (const id of [...opened.current]) {
      if (present.has(id)) continue
      opened.current.delete(id)
      session.current?.call('close', { key: id }).catch((error: unknown) => import.meta.env.DEV && !isAbort(error) && console.warn(error))
      for (const [key, url] of created.current) {
        if (!key.startsWith(`${id}:`)) continue
        URL.revokeObjectURL(url)
        created.current.delete(key)
        asked.current.delete(key)
      }
    }
  }, [ids])

  const request = useCallback(
    (fileId: string, page: number) => {
      const current = session.current
      const key = keyOf(fileId, page)
      const file = blobs.current.get(fileId)
      if (!current || !file || asked.current.has(key)) return
      asked.current.add(key)
      if (!opened.current.has(fileId)) {
        opened.current.add(fileId)
        // As páginas pedidas em seguida esperam este arquivo abrir; se ele não abrir, elas falham juntas.
        current.call('open', { file, key: fileId }).catch((error: unknown) => import.meta.env.DEV && !isAbort(error) && console.warn(error))
      }
      current.call('render', { key: fileId, page: page + 1, side }).then(
        (blob) => {
          if (session.current !== current || !opened.current.has(fileId)) return
          const url = URL.createObjectURL(blob)
          created.current.set(key, url)
          setUrls((previous) => new Map(previous).set(key, url))
        },
        (error: unknown) => {
          if (isAbort(error) || session.current !== current) return
          if (import.meta.env.DEV) console.warn(error)
          setBroken((previous) => new Set(previous).add(key))
        },
      )
    },
    [side],
  )

  return {
    urlOf: useCallback((fileId: string, page: number) => urls.get(keyOf(fileId, page)), [urls]),
    request,
    isBroken: useCallback((fileId: string, page: number) => broken.has(keyOf(fileId, page)), [broken]),
  }
}
