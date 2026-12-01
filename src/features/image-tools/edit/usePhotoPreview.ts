import { useEffect, useRef, useState } from 'react'
import type { PhotoEdit } from '../../../core/image/photo-edit'
import { UserError, isAbort } from '../../../core/user-error'
import { openImageSession } from '../../../workers/image-tools-client'

/** Maior lado da prévia e da cópia da foto que fica aberta (com folga, para o recorte não borrar). */
const PREVIEW_SIDE = 1400
const SOURCE_SIDE = 2000

export interface PhotoPreview {
  bitmap: ImageBitmap | null
  /** A receita que está desenhada no `bitmap`: pode estar um passo atrás da de agora. */
  shown: PhotoEdit | null
  error: string
}

const EMPTY: PhotoPreview = { bitmap: null, shown: null, error: '' }

interface Renderer {
  draw: (edit: PhotoEdit) => void
  dispose: () => void
}

/** Uma prévia por vez: enquanto uma sai, só a última mudança espera. */
function createRenderer(file: File, show: (bitmap: ImageBitmap, edit: PhotoEdit) => void, fail: (message: string) => void): Renderer {
  const session = openImageSession()
  const opening = session.call('open', { file, side: SOURCE_SIDE })
  let wanted: PhotoEdit | null = null
  let busy = false
  let disposed = false

  async function run() {
    busy = true
    try {
      await opening
      while (wanted && !disposed) {
        const edit = wanted
        wanted = null
        const { bitmap } = await session.call('previewPhoto', { edit, side: PREVIEW_SIDE })
        if (disposed) bitmap.close()
        else show(bitmap, edit)
      }
    } catch (error) {
      if (!disposed && !isAbort(error)) fail(error instanceof UserError ? error.message : 'Não foi possível mostrar esta imagem.')
    } finally {
      busy = false
    }
  }

  return {
    draw(edit) {
      wanted = edit
      if (!busy) void run()
    },
    dispose() {
      disposed = true
      session.dispose()
    },
  }
}

/** Prévia da foto editada, pelo mesmo motor do arquivo final, na foto reduzida. */
export function usePhotoPreview(file: File, edit: PhotoEdit): PhotoPreview {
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

  useEffect(() => renderer.current?.draw(edit), [file, edit])

  return preview
}
