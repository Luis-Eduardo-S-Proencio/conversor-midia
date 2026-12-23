import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  audioChoices,
  audioOutputName,
  defaultAudioFormat,
  parseAudioFormat,
  reencodedAudioBitrate,
  type AudioChoice,
  type AudioFormat,
} from '../../../core/video/audio'
import {
  VIDEO_MODES,
  convertOutputName,
  convertPlan,
  convertedVideoBitrate,
  defaultTarget,
  defaultVideoMode,
  hasVideoModes,
  targetChoices,
  type ConvertPlan,
  type TargetChoice,
  type VideoMode,
} from '../../../core/video/convert'
import { VIDEO_INPUT_WITH_MKV, type VideoFormat } from '../../../core/video/formats'
import { useVideoTool } from '../shared/useVideoTool'
import { AUDIO_OUTPUT_LABELS, CONVERT_LABELS, parseConvertOutput, type ConvertOutput } from './settings'

export interface ModeChoice {
  mode: VideoMode
  /** Este navegador consegue converter assim. */
  available: boolean
}

/**
 * Converter vídeo: um vídeo por vez (MP4, MOV, WEBM ou MKV). Saída "Vídeo": os formatos oferecidos são os
 * diferentes do original; o que o formato novo comporta é copiado, o resto é refeito. Vídeo HEVC indo para MP4,
 * MOV ou MKV tem a escolha entre "compatível" (refaz em H.264) e "rápido" (copia o HEVC). Saída "Apenas áudio" (era o
 * Extrair áudio, ?saida=som): a cópia do som original primeiro, depois M4A e MP3 refeitos; um atalho pode pedir o
 * formato (?formato=mp3). Formato, modo e saída escolhidos continuam valendo nos próximos vídeos enquanto existirem
 * para eles.
 */
export function useConvertTool() {
  const [searchParams] = useSearchParams()
  const [output, setOutput] = useState<ConvertOutput>(() => parseConvertOutput(searchParams.get('saida')))
  const tool = useVideoTool(output === 'audio' ? AUDIO_OUTPUT_LABELS : CONVERT_LABELS, { input: VIDEO_INPUT_WITH_MKV })
  const { info, file } = tool.state
  const { invalidateResult, run } = tool
  const [pickedTarget, setPickedTarget] = useState<VideoFormat>()
  const [pickedMode, setPickedMode] = useState<VideoMode>()
  const [pickedAudio, setPickedAudio] = useState<AudioFormat | undefined>(() => parseAudioFormat(searchParams.get('formato')))

  /* Saída "Vídeo" */

  const choices = useMemo<TargetChoice[]>(() => (info ? targetChoices(info) : []), [info])
  const target = choices.some((choice) => choice.target === pickedTarget && choice.available) ? pickedTarget : defaultTarget(choices)

  const modeChoices = useMemo<ModeChoice[]>(() => {
    if (!info || !target || !hasVideoModes(info, target)) return []
    return VIDEO_MODES.map((mode) => ({ mode, available: convertPlan(info, target, mode).blocked === null }))
  }, [info, target])
  const keepPicked = pickedMode !== undefined && modeChoices.some((choice) => choice.mode === pickedMode && choice.available)
  const mode: VideoMode = keepPicked ? pickedMode : info && target ? defaultVideoMode(info, target) : 'compatible'

  const plan = useMemo<ConvertPlan | undefined>(() => (info && target ? convertPlan(info, target, mode) : undefined), [info, target, mode])

  /** Planos dos formatos desligados, para explicar o motivo de cada um. */
  const unavailablePlans = useMemo<ConvertPlan[]>(
    () =>
      info
        ? choices.filter((choice) => !choice.available).map((choice) => convertPlan(info, choice.target, defaultVideoMode(info, choice.target)))
        : [],
    [info, choices],
  )

  const bitrate = useMemo(() => {
    if (!info || !file || !target) return undefined
    const source = { original: info, originalBytes: file.size, duration: info.duration, audioBitrate: info.audioBitrate, codec: info.codec }
    return convertedVideoBitrate(source, target)
  }, [info, file, target])
  const audioBitrate = reencodedAudioBitrate(info?.audioBitrate ?? null)

  /* Saída "Apenas áudio" */

  const audioOptions = useMemo<AudioChoice[]>(() => (info ? audioChoices(info) : []), [info])
  const audioFormat = audioOptions.some((choice) => choice.format === pickedAudio && choice.available) ? pickedAudio : defaultAudioFormat(audioOptions)
  const audioChoice = audioOptions.find((item) => item.format === audioFormat)

  const changeOutput = useCallback(
    (next: ConvertOutput) => {
      setOutput(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  const changeTarget = useCallback(
    (next: VideoFormat) => {
      setPickedTarget(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  const changeMode = useCallback(
    (next: VideoMode) => {
      setPickedMode(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  const changeAudioFormat = useCallback(
    (next: AudioFormat | undefined) => {
      setPickedAudio(next)
      invalidateResult()
    },
    [invalidateResult],
  )

  /** Atalho da tela vazia ("Extrair o áudio em"): escolher MP3 ou M4A leva à saída "Apenas áudio"; tocar de novo desfaz. */
  const pickAudioShortcut = useCallback((next: AudioFormat | undefined) => {
    setPickedAudio(next)
    setOutput(next ? 'audio' : 'video')
  }, [])

  /** O mesmo para o vídeo ("Converter para"): escolher o formato antes de abrir. */
  const pickVideoShortcut = useCallback((next: VideoFormat | undefined) => {
    setPickedTarget(next)
    setOutput('video')
  }, [])

  const canStart = output === 'audio' ? Boolean(info?.hasAudio && audioChoice?.available) : plan?.blocked === null

  const apply = useCallback(() => {
    if (output === 'audio') {
      if (!audioFormat) return
      void run(
        (chosen) => ({ kind: 'extract-audio', file: chosen, format: audioFormat }),
        (result, original) => ({ blob: result.blob, name: audioOutputName(original.name, audioFormat) }),
      )
      return
    }
    if (!plan || plan.blocked !== null || bitrate === undefined) return
    const format = plan.target
    void run(
      (chosen) => ({ kind: 'convert', file: chosen, format, mode, bitrate, audioBitrate }),
      (result, original) => ({ blob: result.blob, name: convertOutputName(original.name, format) }),
    )
  }, [output, audioFormat, plan, mode, bitrate, audioBitrate, run])

  return {
    tool,
    output,
    choices,
    plan,
    unavailablePlans,
    modeChoices,
    mode,
    audioBitrate,
    audioOptions,
    audioChoice,
    pickedAudio,
    pickedTarget,
    canStart,
    changeOutput,
    changeTarget,
    changeMode,
    changeAudioFormat,
    pickAudioShortcut,
    pickVideoShortcut,
    apply,
  }
}
