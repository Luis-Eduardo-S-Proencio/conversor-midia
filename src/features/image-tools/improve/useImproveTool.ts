import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useMediaQuery } from '../../../components/ui/useMediaQuery'
import { UPSCALE_MODEL, type UpscaleDevice } from '../../../core/image/upscale-model'
import { processingErrorMessage } from '../../../core/image/messages'
import { PHONE_HOME } from '../../../pages/home/home-layout'
import { canUseGpu } from '../../../workers/models/gpu'
import { bytesToDownload, downloadsFor } from '../../../workers/models/model-store'
import { upscaleSession } from '../../../workers/upscale-client'
import { BatchItemError } from '../shared/batch-process'
import { useImageBatch } from '../shared/useImageBatch'
import { improveFile } from './improve-file'
import { IMPROVE_LABELS, improveDefaults, improveProblem, parseImproveMode, presetFor, upscalesWithAi, type ImproveMode, type ImproveOptionValues } from './settings'

const DOWNLOAD_STAGE = 'Baixando o modelo'

/** O modelo e o motor, como se nada estivesse guardado: o tamanho do aviso e da pergunta quando não dá para saber. */
export const upscaleDownloadBytes = (device: UpscaleDevice) => downloadsFor([UPSCALE_MODEL], device).reduce((sum, item) => sum + item.bytes, 0)

const findDevice = async (): Promise<UpscaleDevice> => ((await canUseGpu()) ? 'gpu' : 'cpu')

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
  const [chosen, setValues] = useState<ImproveOptionValues>(() => improveDefaults(parseImproveMode(searchParams.get('modo'))))
  const [download, setDownload] = useState<UpscaleDownload>()
  const canEncodeWebp = webpSupported !== false
  // No celular, o modelo é pesado demais: a ampliação é sempre por cálculo, e a escolha nem aparece (19/12/2026).
  const phone = useMediaQuery(PHONE_HOME)
  const values = useMemo<ImproveOptionValues>(() => (phone ? { ...chosen, method: 'math' } : chosen), [phone, chosen])
  // Só para os textos da tela; ao começar, `findDevice` responde de novo (a mesma resposta, sem esperar a tela).
  const [device, setDevice] = useState<UpscaleDevice>('cpu')
  useEffect(() => {
    if (!phone) void findDevice().then(setDevice)
  }, [phone])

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
      const runsOn = upscaler && (await findDevice())
      if (upscaler && runsOn && !prepared) {
        // Baixa o que falta (nada, quando já está guardado) antes da primeira foto.
        if ((await bytesToDownload([UPSCALE_MODEL], runsOn)).bytes > 0) {
          onProgress(0, DOWNLOAD_STAGE)
          await upscaler.call('prepareModel', { device: runsOn }, { signal, onProgress: (share) => onProgress(share, DOWNLOAD_STAGE) })
          onProgress(0)
        }
        prepared = true
      }
      return improveFile({ file, image: item.image, values, canEncodeWebp, client, upscaler, device: runsOn, signal, onProgress })
    }).finally(() => upscaler?.dispose())
  }, [values, canEncodeWebp, run])

  /** Antes do primeiro uso da inteligência artificial, a pergunta com o tamanho do que vai ser baixado. */
  const improve = useCallback(() => {
    if (!upscalesWithAi(values)) return start()
    void findDevice()
      .then((runsOn) =>
        bytesToDownload([UPSCALE_MODEL], runsOn).catch((error: unknown) => {
          // Sem saber o que está guardado, pergunta como se faltasse tudo.
          if (import.meta.env.DEV) console.warn(error)
          return { bytes: upscaleDownloadBytes(runsOn), stored: false }
        }),
      )
      .then((missing) => (missing.bytes > 0 ? setDownload(missing) : start()))
  }, [values, start])

  const declineDownload = useCallback(() => setDownload(undefined), [])

  return { batch, mode, values, aiAvailable: !phone, device, images, problem, updateValues, startWith, improve, download, confirmDownload: start, declineDownload }
}
