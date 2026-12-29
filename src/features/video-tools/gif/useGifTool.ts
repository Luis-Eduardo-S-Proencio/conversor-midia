import { useCallback, useMemo, useState } from 'react'
import type { Dimensions } from '../../../core/image/resize'
import {
  defaultGifFields,
  defaultGifSize,
  gifDimensions,
  gifOutputName,
  gifSizeChoices,
  validateGifRange,
  type GifFrameRate,
  type GifSize,
  type GifSizeChoice,
} from '../../../core/video/gif'
import { fieldsOfRange, type TrimError, type TrimField, type TrimFields, type TrimRange } from '../../../core/video/trim'
import { VIDEO_INPUT_WITH_MKV } from '../../../core/video/formats'
import { useVideoTool } from '../shared/useVideoTool'
import { GIF_LABELS } from './settings'

export interface GifPlan {
  fields: TrimFields
  /** O trecho mostrado: o dos campos ou, enquanto eles estão errados, o último certo. */
  range: TrimRange
  /** A pessoa já mexeu no trecho deste vídeo. */
  touched: boolean
  /** Erro dos campos, quando já deve aparecer. */
  error?: TrimError
  sizeChoices: GifSizeChoice[]
  /** `undefined` quando o vídeo é menor que todos os tamanhos: o GIF fica do tamanho dele. */
  size?: GifSize
  dimensions: Dimensions
  fps: GifFrameRate
}

/**
 * Criar GIF: um vídeo por vez. O trecho (no máximo 15 s) é arrastado no filme ou digitado; tamanho e fluidez continuam
 * valendo nos próximos vídeos (o tamanho, enquanto couber neles).
 */
export function useGifTool() {
  const tool = useVideoTool(GIF_LABELS, { input: VIDEO_INPUT_WITH_MKV })
  const { info, fileId } = tool.state
  const { invalidateResult, run } = tool
  const [edit, setEdit] = useState<{ fileId: number; fields: TrimFields; range: TrimRange }>()
  const [pickedSize, setPickedSize] = useState<GifSize>()
  const [fps, setFps] = useState<GifFrameRate>(10)
  // A tentativa de criar com problema vale só para o vídeo atual.
  const [attemptedFile, setAttemptedFile] = useState<number>()

  const plan = useMemo<GifPlan | undefined>(() => {
    if (!info) return undefined
    const current = edit?.fileId === fileId ? edit : undefined
    const fields = current?.fields ?? defaultGifFields(info.duration)
    const validation = validateGifRange(fields, info.duration)
    const sizeChoices = gifSizeChoices(info)
    const size = sizeChoices.some((choice) => choice.size === pickedSize && choice.available) ? pickedSize : defaultGifSize(sizeChoices)
    // Valor errado aparece já ao digitar; campo vazio, só depois de tentar.
    const showError = !validation.ok && (attemptedFile === fileId || !validation.error.missing)
    return {
      fields,
      range: validation.ok ? validation.range : (current?.range ?? { start: 0, end: info.duration }),
      touched: current !== undefined,
      error: showError && !validation.ok ? validation.error : undefined,
      sizeChoices,
      size,
      dimensions: gifDimensions(info, size),
      fps,
    }
  }, [info, fileId, edit, pickedSize, fps, attemptedFile])

  const changeField = useCallback(
    (field: TrimField, text: string) => {
      if (!plan || !info) return
      const fields = { ...plan.fields, [field]: text }
      const validation = validateGifRange(fields, info.duration)
      setEdit({ fileId, fields, range: validation.ok ? validation.range : plan.range })
      invalidateResult()
    },
    [plan, info, fileId, invalidateResult],
  )

  /** Um trecho arrastado ou de duração pronta, já dentro das regras (`core/video/gif-range`). */
  const changeRange = useCallback(
    (range: TrimRange) => {
      setEdit({ fileId, fields: fieldsOfRange(range), range })
      invalidateResult()
    },
    [fileId, invalidateResult],
  )

  const changeSize = useCallback(
    (next: GifSize) => {
      setPickedSize(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  const changeFps = useCallback(
    (next: GifFrameRate) => {
      setFps(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  /** Cria o GIF; com os campos errados, não começa e devolve o campo que precisa de atenção. */
  const apply = useCallback((): TrimField | undefined => {
    if (!plan || !info) return
    const validation = validateGifRange(plan.fields, info.duration)
    if (!validation.ok) {
      setAttemptedFile(fileId)
      return validation.error.fields[0] ?? 'start'
    }
    const { start, end } = validation.range
    const { width, height } = plan.dimensions
    void run(
      (file) => ({ kind: 'gif', file, start, end, width, height, fps: plan.fps }),
      (output, original) => ({ blob: output.blob, name: gifOutputName(original.name) }),
    )
  }, [plan, info, fileId, run])

  return { tool, plan, changeField, changeRange, changeSize, changeFps, apply }
}

export type GifTool = ReturnType<typeof useGifTool>
