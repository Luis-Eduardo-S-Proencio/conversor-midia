import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { processingErrorMessage } from '../../../core/image/messages'
import { BatchItemError } from '../shared/batch-process'
import { useImageBatch } from '../shared/useImageBatch'
import { compressFile } from './compress-file'
import { COMPRESS_LABELS, DEFAULT_COMPRESS, parseCompressMode, type CompressSettings } from './settings'

/** Comprimir imagem: as mesmas opções para todo o lote. */
export function useCompressTool() {
  const batch = useImageBatch(COMPRESS_LABELS)
  const { webpSupported, invalidateResults, run } = batch
  // Otimizar para sites, que era outra ferramenta, abre com ?modo=sites.
  const [searchParams] = useSearchParams()
  const [settings, setSettings] = useState<CompressSettings>(() => ({ ...DEFAULT_COMPRESS, mode: parseCompressMode(searchParams.get('modo')) }))
  const canEncodeWebp = webpSupported !== false

  const updateSettings = useCallback(
    (changes: Partial<CompressSettings>) => {
      setSettings((current) => ({ ...current, ...changes }))
      invalidateResults()
    },
    [invalidateResults],
  )

  const compress = useCallback(() => {
    void run(async (file, item, { client, signal }) => {
      // Itens prontos sempre têm as medidas lidas; a guarda só protege contra estado inesperado.
      if (!item.image) throw new BatchItemError(processingErrorMessage('unexpected'))
      return compressFile({ file, image: item.image, settings, canEncodeWebp, client, signal })
    })
  }, [settings, canEncodeWebp, run])

  return { batch, settings, canEncodeWebp, updateSettings, compress }
}
