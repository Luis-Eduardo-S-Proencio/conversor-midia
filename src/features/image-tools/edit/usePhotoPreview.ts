import { useEffect, useRef, useState } from 'react'
import type { PhotoEdit } from '../../../core/image/photo-edit'
import { UserError, isAbort } from '../../../core/user-error'
import { openImageSession } from '../../../workers/image-tools-client'

/**
 * Maior lado da prévia e da cópia da foto que fica aberta ao começar (com folga, para o recorte não borrar). Com zoom,
 * a prévia cresce com o que aparece na tela (`detail`), em passos de 200 px para não refazer a cada pixel de diferença,
 * até a resolução da própria foto: o Worker abre a foto de novo, maior, quando precisa (`previewSourceShare`).
 */
const PREVIEW_SIDE = 1400
const SOURCE_SIDE = 2000
const sideFor = (detail: number) => Math.max(PREVIEW_SIDE, Math.ceil(detail / 200) * 200)

/** Na pinça, o tamanho muda a cada quadro: a prévia nova é pedida quando ele para. */
const SIDE_DELAY = 250

export interface PhotoPreview {
  bitmap: ImageBitmap | null
  /** A receita que está desenhada no `bitmap`: pode estar um passo atrás da de agora. */
  shown: PhotoEdit | null
  error: string
}

const EMPTY: PhotoPreview = { bitmap: null, shown: null, error: '' }

interface Renderer {
  draw: (edit: PhotoEdit, side: number) => void
  dispose: () => void
}

/** Uma prévia por vez: enquanto uma sai, só a última mudança espera. */
function createRenderer(file: File, show: (bitmap: ImageBitmap, edit: PhotoEdit) => void, fail: (message: string) => void): Renderer {
  const session = openImageSession()
  const opening = session.call('open', { file, side: SOURCE_SIDE })
  let wanted: { edit: PhotoEdit; side: number } | null = null
  let busy = false
  let disposed = false

  async function run() {
    busy = true
    try {
      await opening
      while (wanted && !disposed) {
        const { edit, side } = wanted
        wanted = null
        const { bitmap } = await session.call('previewPhoto', { edit, side })
        if (disposed) bitmap.close()
        else show(bitmap, edit)
      }
    } catch (error) {
      if (!disposed && !isAbort(error)) fail(error instanceof UserError ? error.message : 'Não foi possível exibir esta imagem.')
    } finally {
      busy = false
    }
  }

  return {
    draw(edit, side) {
      wanted = { edit, side }
      if (!busy) void run()
    },
    dispose() {
      disposed = true
      session.dispose()
    },
  }
}

/** Prévia da foto editada, pelo mesmo motor do arquivo final, na foto reduzida. `detail`: maior lado em que aparece. */
export function usePhotoPreview(file: File, edit: PhotoEdit, detail = 0): PhotoPreview {
  const wanted = sideFor(detail)
  const [side, setSide] = useState(wanted)
  const [preview, setPreview] = useState(EMPTY)
  const renderer = useRef<Renderer | null>(null)

  useEffect(() => {
    let current: ImageBitmap | null = null
    const opened = createRenderer(
      file,
      (bitmap, shown) => {
        current?.close()
        current = bitmap
        setPreview({ bitmap, shown, error: '' })
      },
      (error) => setPreview((previous) => ({ ...previous, error })),
    )
    renderer.current = opened
    return () => {
      opened.dispose()
      current?.close()
      setPreview(EMPTY)
    }
  }, [file])

  useEffect(() => {
    if (wanted === side) return
    const timer = setTimeout(() => setSide(wanted), SIDE_DELAY)
    return () => clearTimeout(timer)
  }, [wanted, side])

  useEffect(() => renderer.current?.draw(edit, side), [file, edit, side])

  // A imagem pronta também mora na placa de vídeo, que o celular esvazia em segundo plano: ao voltar, sai outra.
  useEffect(() => {
    let hidden = false
    const change = () => {
      if (document.visibilityState === 'hidden') hidden = true
      else if (hidden) {
        hidden = false
        renderer.current?.draw(edit, side)
      }
    }
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [edit, side])

  return preview
}
