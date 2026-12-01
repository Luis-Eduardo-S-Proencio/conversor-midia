import { useEffect, useRef, useState } from 'react'
import { UserError, isAbort } from '../../../core/user-error'
import { openImageSession } from '../../../workers/image-tools-client'
import type { ImageEdit, ImageToolsTasks } from '../../../workers/image-tools.worker'
import type { TaskSession } from '../../../workers/rpc-client'

export interface ImagePreview {
  url: string | null
  size: { width: number; height: number } | null
  /** Parte apagada, no remover fundo. */
  removed: number | null
  error: string
}

const EMPTY: ImagePreview = { url: null, size: null, removed: null, error: '' }

/** Espera um pouco entre mudanças seguidas (controle deslizante) antes de redesenhar. */
const DELAY_MS = 60

/**
 * Prévia da edição, desenhada pelo mesmo Worker e pelas mesmas contas do arquivo final, sobre a imagem
 * reduzida. Uma prévia por vez: enquanto uma sai, só a última mudança espera.
 */
export function useImagePreview(file: File | undefined, edit: ImageEdit | null, side = 1100): ImagePreview {
  const [preview, setPreview] = useState<ImagePreview>(EMPTY)
  const session = useRef<TaskSession<ImageToolsTasks> | null>(null)
  const ready = useRef<Promise<unknown> | null>(null)
  const url = useRef<string | null>(null)
  const serial = JSON.stringify(edit, (_key, value: unknown) => (value instanceof Blob ? `${value.size}-${value instanceof File ? value.name + value.lastModified : ''}` : value))
  const latest = useRef(edit)
  useEffect(() => {
    latest.current = edit
  })

  useEffect(() => {
    if (!file) return
    const opened = openImageSession()
    session.current = opened
    const opening = opened.call('open', { file, side })
    ready.current = opening
    opening.then(
      (size) => setPreview((current) => ({ ...current, size })),
      (error: unknown) => {
        if (!isAbort(error)) setPreview({ ...EMPTY, error: error instanceof UserError ? error.message : 'Não foi possível mostrar esta imagem.' })
      },
    )
    return () => {
      opened.dispose()
      if (session.current === opened) session.current = null
      if (url.current) URL.revokeObjectURL(url.current)
      url.current = null
      setPreview(EMPTY)
    }
  }, [file, side])

  useEffect(() => {
    let current = true
    const timer = window.setTimeout(() => {
      const opened = session.current
      if (!opened) return
      void ready.current
        ?.then(() => opened.call('preview', { edit: latest.current }))
        .then(({ blob, removed }) => {
          if (!current || session.current !== opened) return
          const next = URL.createObjectURL(blob)
          if (url.current) URL.revokeObjectURL(url.current)
          url.current = next
          setPreview((previous) => ({ ...previous, url: next, removed: removed ?? null, error: '' }))
        })
        .catch((error: unknown) => {
          if (current && !isAbort(error) && session.current === opened) setPreview((previous) => ({ ...previous, error: error instanceof UserError ? error.message : '' }))
        })
    }, DELAY_MS)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [file, serial])

  return preview
}
