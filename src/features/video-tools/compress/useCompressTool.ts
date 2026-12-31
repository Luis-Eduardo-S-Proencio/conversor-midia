import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import type { SizeDestinationId } from '../../../app/destinations'
import { DEFAULT_ADVANCED, DEFAULT_COMPRESSION, KEPT_ORIGINAL_VIDEO_NOTE, keepsOriginal, overLimitNote } from '../../../core/video/compress'
import { VIDEO_FORMATS, VIDEO_INPUT_WITH_MKV } from '../../../core/video/formats'
import { videoOutputName } from '../../../core/video/output-name'
import { useVideoTool, type Delivery } from '../shared/useVideoTool'
import { compressionPlan, type CompressChoices, type CompressionPlan } from './plan'
import { MODE_LABELS, parseCompressAddress, type CompressMode } from './settings'

/**
 * Comprimir vídeo: um vídeo por vez (MP4, MOV, WEBM ou MKV, que sai no mesmo formato), em quatro modos: Nível,
 * Até X MB (destino ou tamanho escrito), Resolução (era Mudar resolução) e Avançado (era FPS e bitrate). Todos
 * refazem o vídeo pela mesma tarefa do Worker (`compress`), com o som copiado. O endereço pode trazer o modo
 * (?modo=resolucao, ?modo=avancado) ou o destino (?destino=whatsapp). As escolhas de cada modo continuam valendo
 * ao trocar de modo e nos próximos vídeos.
 */
export function useCompressTool() {
  const [searchParams] = useSearchParams()
  const [choices, setChoices] = useState<CompressChoices>(() => {
    const { mode, size } = parseCompressAddress(searchParams)
    return { mode, level: DEFAULT_COMPRESSION, size, megabytes: '', advanced: DEFAULT_ADVANCED }
  })
  const labels = MODE_LABELS[choices.mode]
  const tool = useVideoTool(labels, { checkSizeControl: true, input: VIDEO_INPUT_WITH_MKV })
  const { info, file } = tool.state
  const { invalidateResult, run } = tool

  const plan = useMemo<CompressionPlan | undefined>(() => {
    if (!info || !file) return undefined
    const source = { ...info, originalBytes: file.size, controlsSize: info.controlsSize === true }
    return compressionPlan(source, choices)
  }, [info, file, choices])

  /** Toda mudança descarta o resultado anterior: ele sempre reflete as opções da tela. */
  const change = useCallback(
    (next: Partial<CompressChoices>) => {
      setChoices((current) => ({ ...current, ...next }))
      invalidateResult()
    },
    [invalidateResult],
  )

  /** Atalho da tela vazia ("Ajustar para enviar por"): escolher abre "Até X MB" no destino; tocar de novo volta ao nível. */
  const changeDestination = useCallback(
    (next: SizeDestinationId | undefined) => change(next ? { mode: 'size', size: next } : { mode: 'level' }),
    [change],
  )

  /**
   * O que o navegador não deixa fazer neste modo. Nível e Até X MB prometem um tamanho: precisam de um codificador
   * que respeite a taxa. Resolução e Avançado não prometem: basta refazer o vídeo.
   */
  const blocker: 'no-transcode' | 'no-size-control' | undefined = !info
    ? undefined
    : !info.canTranscodeVideo
      ? 'no-transcode'
      : (choices.mode === 'level' || choices.mode === 'size') && !info.controlsSize
        ? 'no-size-control'
        : undefined

  const apply = useCallback(() => {
    if (!plan || plan.blocked || blocker || !info) return
    const { size, bitrate, frameRate, suffix, keepSmaller, target } = plan
    const { format } = info
    /** Nunca entrega algo maior ao comprimir: se a versão nova não ganhar espaço, o original volta intacto, com o motivo. */
    const deliver = (output: { blob: Blob }, original: File): Delivery =>
      keepSmaller && keepsOriginal(output.blob.size, original.size)
        ? { blob: new Blob([original], { type: VIDEO_FORMATS[format].mimeType }), name: videoOutputName(original.name, format, ''), note: KEPT_ORIGINAL_VIDEO_NOTE }
        : { blob: output.blob, name: videoOutputName(original.name, format, suffix), note: overLimitNote(output.blob.size, target) }
    void run((chosen) => ({ kind: 'compress', file: chosen, width: size.width, height: size.height, bitrate, ...(frameRate !== undefined && { frameRate }) }), deliver)
  }, [plan, blocker, info, run])

  const ready = Boolean(plan) && !plan?.blocked && !blocker

  const changeMode = useCallback((mode: CompressMode) => change({ mode }), [change])

  return { tool, labels, choices, plan, blocker, ready, change, changeMode, changeDestination, apply }
}
