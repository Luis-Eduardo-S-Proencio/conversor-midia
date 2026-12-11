import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { UPSCALE_MODEL } from '../../../core/image/upscale-model'
import { processingErrorMessage } from '../../../core/image/messages'
import { bytesToDownload, downloadsFor } from '../../../workers/models/model-store'
import { upscaleSession } from '../../../workers/upscale-client'
import { BatchItemError } from '../shared/batch-process'
import { useImageBatch } from '../shared/useImageBatch'
import { improveFile } from './improve-file'
import { IMPROVE_LABELS, improveDefaults, improveProblem, parseImproveMode, presetFor, upscalesWithAi, type ImproveMode, type ImproveOptionValues } from './settings'

const DOWNLOAD_STAGE = 'Baixando o modelo'

/** O modelo e o motor, como se nada estivesse guardado: o tamanho do aviso e da pergunta quando não dá para saber. */
export const UPSCALE_DOWNLOAD_BYTES = downloadsFor([UPSCALE_MODEL]).reduce((sum, item) => sum + item.bytes, 0)

/** O que a pergunta antes de baixar precisa saber. */
export interface UpscaleDownload {
  bytes: number
  /** Se o navegador guarda o modelo (numa janela anônima, às vezes não). */
  stored: boolean
}

/** Melhorar imagem: nitidez, ruído e ampliação juntos, numa gravação só; a ampliação, pela inteligência artificial ou por cálculo. */
export function useImproveTool() {
  const batch = useImageBatch(IMPROVE_LABELS)
  const { items, webpSupported, invalidateResults, run } = batch
  // As ferramentas de antes abrem no começo certo: Ampliar com ?modo=ampliar, Melhorar nitidez com ?modo=nitidez.
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<ImproveMode | undefined>(() => parseImproveMode(searchParams.get('modo')))
  const [values, setValues] = useState<ImproveOptionValues>(() => improveDefaults(parseImproveMode(searchParams.get('modo'))))
  const [download, setDownload] = useState<UpscaleDownload>()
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

  /** Com a inteligência artificial, um Worker do modelo para o lote inteiro: carregado uma vez, encerrado no fim ou ao cancelar. */
  const start = useCallback(() => {
    setDownload(undefined)
    const upscaler = upscalesWithAi(values) ? upscaleSession() : undefined
    let prepared = false
    void run(async (file, item, { client, signal, onProgress }) => {
      // Itens prontos sempre têm as medidas lidas; a guarda só protege contra estado inesperado.
      if (!item.image) throw new BatchItemError(processingErrorMessage('unexpected'))
      if (upscaler && !prepared) {
        // Baixa o que falta (nada, quando já está guardado) antes da primeira foto.
        if ((await bytesToDownload([UPSCALE_MODEL])).bytes > 0) {
          onProgress(0, DOWNLOAD_STAGE)
          await upscaler.call('prepareModel', {}, { signal, onProgress: (share) => onProgress(share, DOWNLOAD_STAGE) })
          onProgress(0)
        }
        prepared = true
      }
      return improveFile({ file, image: item.image, values, canEncodeWebp, client, upscaler, signal, onProgress })
    }).finally(() => upscaler?.dispose())
  }, [values, canEncodeWebp, run])

  /** Antes do primeiro uso da inteligência artificial, a pergunta com o tamanho do que vai ser baixado. */
  const improve = useCallback(() => {
    if (!upscalesWithAi(values)) return start()
    void bytesToDownload([UPSCALE_MODEL])
      .catch((error: unknown) => {
        // Sem saber o que está guardado, pergunta como se faltasse tudo.
        if (import.meta.env.DEV) console.warn(error)
        return { bytes: UPSCALE_DOWNLOAD_BYTES, stored: false }
      })
      .then((missing) => (missing.bytes > 0 ? setDownload(missing) : start()))
  }, [values, start])

  const declineDownload = useCallback(() => setDownload(undefined), [])

  return { batch, mode, values, images, problem, updateValues, startWith, improve, download, confirmDownload: start, declineDownload }
}
