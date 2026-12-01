import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { processingErrorMessage } from '../../../core/image/messages'
import { BatchItemError } from '../shared/batch-process'
import { useImageBatch } from '../shared/useImageBatch'
import { improveFile } from './improve-file'
import { IMPROVE_LABELS, improveDefaults, improveProblem, parseImproveMode, presetFor, type ImproveMode, type ImproveOptionValues } from './settings'

/** Melhorar imagem: nitidez, ruído e ampliação juntos, numa gravação só. */
export function useImproveTool() {
  const batch = useImageBatch(IMPROVE_LABELS)
  const { items, webpSupported, invalidateResults, run } = batch
  // As ferramentas de antes abrem no começo certo: Ampliar com ?modo=ampliar, Melhorar nitidez com ?modo=nitidez.
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<ImproveMode | undefined>(() => parseImproveMode(searchParams.get('modo')))
  const [values, setValues] = useState<ImproveOptionValues>(() => improveDefaults(parseImproveMode(searchParams.get('modo'))))
  const canEncodeWebp = webpSupported !== false

  const updateValues = useCallback(
    (changes: Partial<ImproveOptionValues>) => {
      setValues((current) => ({ ...current, ...changes }))
      invalidateResults()
    },
    [invalidateResults],
  )

  /** Tocar de novo no começo marcado volta ao de sempre. */
  const startWith = useCallback(
    (next: ImproveMode | undefined) => {
      setMode(next)
      updateValues(presetFor(next ?? 'sharpen'))
    },
    [updateValues],
  )

  const images = useMemo(() => items.flatMap(({ status, image }) => (image && status !== 'rejected' ? [image] : [])), [items])
  const problem = improveProblem(values, images)

  const improve = useCallback(() => {
    void run(async (file, item, { client, signal }) => {
      // Itens prontos sempre têm as medidas lidas; a guarda só protege contra estado inesperado.
      if (!item.image) throw new BatchItemError(processingErrorMessage('unexpected'))
      return improveFile({ file, image: item.image, values, canEncodeWebp, client, signal })
    })
  }, [values, canEncodeWebp, run])

  return { batch, mode, values, images, problem, updateValues, startWith, improve }
}
