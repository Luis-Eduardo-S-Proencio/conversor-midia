import { useCallback, useRef, useState } from 'react'
import { detectFileKind, type FileKind } from '../../core/file-kind'
import { keepFile } from '../../core/local-file'
import { userMessage } from '../../core/user-error'
import { describeMedia, planOpening, type ChosenMedia, type MediaKind } from '../../core/media-kind'

/** Arquivos abertos numa tela de entrada (Início, Imagens, Vídeos), à espera da ferramenta escolhida. */
export interface OpenedMedia {
  kind: MediaKind
  files: readonly File[]
  /** Formato do primeiro arquivo, pelo conteúdo ("JPG", "MP4"). */
  formatLabel: string
  fileKind?: FileKind
}

async function readMedia(file: File): Promise<ChosenMedia & { formatLabel?: string }> {
  const fileKind = await detectFileKind(file)
  return { name: file.name, kind: null, fileKind, ...describeMedia(fileKind) }
}

/**
 * Abre uma foto, várias fotos ou um vídeo: reconhece o tipo pelos primeiros bytes (nunca pela extensão)
 * e decide se dá para seguir. O arquivo fica só na memória da aba.
 */
export function useOpenMedia() {
  const [opened, setOpened] = useState<OpenedMedia | null>(null)
  const [error, setError] = useState('')
  const request = useRef(0)

  const open = useCallback((incoming: File[]) => {
    const current = ++request.current
    // Copiados ao escolher: o Android pode recusar as leituras seguintes, já na ferramenta (ver `local-file.ts`).
    const reading = Promise.all(incoming.map((file) => keepFile(file))).then(async (files) => ({ files, detected: await Promise.all(files.map(readMedia)) }))
    void reading.then(({ files, detected }) => {
      if (current !== request.current) return // outro arquivo foi escolhido no meio da leitura
      const plan = planOpening(detected)
      if (!plan.ok) {
        setOpened(null)
        setError(plan.message)
        return
      }
      setError('')
      setOpened({ kind: plan.kind, files, formatLabel: detected[0]?.formatLabel ?? '', fileKind: detected[0]?.fileKind ?? 'unknown' })
    }, (failure: unknown) => {
      if (current !== request.current) return
      if (import.meta.env.DEV) console.error(failure)
      setOpened(null)
      setError(userMessage(failure))
    })
  }, [])

  const close = useCallback(() => setOpened(null), [])

  return { opened, error, open, close }
}
