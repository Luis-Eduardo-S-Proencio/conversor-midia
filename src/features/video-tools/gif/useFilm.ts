import { useEffect, useState } from 'react'
import { FILM_THUMBNAIL_HEIGHT, filmPasses } from '../../../core/video/gif-range'
import type { Thumbnails } from '../edit/settings'
import type { VideoTool } from '../shared/useVideoTool'

/**
 * As miniaturas do vídeo aberto, em duas passadas: poucas, para o filme aparecer logo, e depois todas. Criar o GIF usa o
 * mesmo Worker: o que ainda não ficou pronto é interrompido para o GIF começar na hora, e pedido de novo depois. Sem
 * elas (vídeo que falhou), o filme fica liso e tudo funciona.
 */
export function useFilm({ state, runAside }: VideoTool): Thumbnails | undefined {
  const { fileId, info, phase } = state
  const [film, setFilm] = useState<{ fileId: number; sheet: Thumbnails }>()
  const shown = film?.fileId === fileId ? film.sheet : undefined
  const count = info?.canDecodeVideo && phase !== 'processing' ? filmPasses(info).find((pass) => pass > (shown?.count ?? 0)) : undefined

  useEffect(() => {
    if (count === undefined) return
    const controller = new AbortController()
    runAside((file) => ({ kind: 'thumbnails', file, count, height: FILM_THUMBNAIL_HEIGHT }), controller.signal).then(
      (output) => {
        if (!output || controller.signal.aborted) return
        setFilm({ fileId, sheet: { url: URL.createObjectURL(output.blob), count: output.count, width: output.width, height: output.height } })
      },
      (error: unknown) => {
        if (import.meta.env.DEV && !controller.signal.aborted) console.warn('As miniaturas do vídeo não ficaram prontas.', error)
      },
    )
    return () => controller.abort()
  }, [count, fileId, runAside])

  useEffect(() => {
    if (!film) return
    return () => URL.revokeObjectURL(film.sheet.url)
  }, [film])

  return shown
}
