import { ENCODED_AUDIO_CODEC, ENCODED_VIDEO_CODEC, type ConvertPlan } from '../../../core/video/convert'
import { VIDEO_FORMATS, codecLabel } from '../../../core/video/formats'
import type { VideoToolLabels } from '../shared/useVideoTool'

export const CONVERT_LABELS: VideoToolLabels = {
  action: 'Converter',
  progress: 'Convertendo',
  done: 'convertido',
  cancelled: 'Conversão cancelada.',
}

/** Os do Extrair áudio, a ferramenta que virou a saída "Apenas áudio". */
export const AUDIO_OUTPUT_LABELS: VideoToolLabels = {
  action: 'Extrair áudio',
  progress: 'Extraindo',
  done: 'extraído',
  cancelled: 'Extração cancelada.',
  output: 'audio',
}

/** O que sai: o vídeo em outro formato ou só o som (era a ferramenta Extrair áudio). */
export type ConvertOutput = 'video' | 'audio'

export const OUTPUT_OPTIONS: ReadonlyArray<{ value: ConvertOutput; label: string }> = [
  { value: 'video', label: 'Vídeo' },
  { value: 'audio', label: 'Apenas áudio' },
]

/** Saída pedida no endereço: o Extrair áudio de antes abre com ?saida=som. */
export const parseConvertOutput = (text: string | null): ConvertOutput => (text === 'som' ? 'audio' : 'video')

/** A descrição da página muda com a saída (a de "Apenas áudio" era a do Extrair áudio). */
export const OUTPUT_DESCRIPTIONS: Record<ConvertOutput, string> = {
  video: 'Converta entre MP4, MOV, WEBM e MKV ou extraia apenas o áudio. Sempre que possível, o conteúdo é copiado sem recompressão: a conversão é rápida e sem perda de qualidade.',
  audio: 'Extraia o áudio do vídeo em M4A, MP3 ou WEBM.',
}

const AUDIO_CODEC_LABELS = { aac: 'AAC', opus: 'Opus' } as const

export const TRY_OTHER_BROWSER = 'Use o Chrome, o Edge ou o Safari.'

/** O que acontece com o vídeo, em poucas palavras ("Refeito em H.264"). */
export const videoActionLabel = ({ video, target }: ConvertPlan) =>
  video === 'copy' ? 'Copiado sem perda de qualidade' : `Recodificado em ${codecLabel(ENCODED_VIDEO_CODEC[target])}`

/** O que acontece com o som; `null` sem som. `audioBitrate`: a taxa do som refeito, em bits por segundo. */
export const audioActionLabel = ({ audio, target }: ConvertPlan, audioBitrate: number) =>
  audio === null
    ? null
    : audio === 'copy'
      ? 'Copiado sem perda de qualidade'
      : `Recodificado em ${AUDIO_CODEC_LABELS[ENCODED_AUDIO_CODEC[target]]} a ${Math.round(audioBitrate / 1000)} kbit/s`

/** Por que este navegador não consegue: o que precisaria ser refeito (só para planos bloqueados). */
function blockedReason({ blocked, target }: ConvertPlan, sourceCodec: string): string {
  if (blocked === 'audio') return `seria necessário recodificar o áudio em ${AUDIO_CODEC_LABELS[ENCODED_AUDIO_CODEC[target]]}, e este navegador não oferece esse codificador`
  return `seria necessário recodificar o vídeo em ${codecLabel(ENCODED_VIDEO_CODEC[target])}, e este navegador não processa vídeos ${codecLabel(sourceCodec)}`
}

/** Observação de um formato desligado: "MOV indisponível: o som precisa ser refeito em AAC...". */
export const unavailableNote = (plan: ConvertPlan, sourceCodec: string) =>
  `${VIDEO_FORMATS[plan.target].label} indisponível: ${blockedReason(plan, sourceCodec)}. ${TRY_OTHER_BROWSER}`

/**
 * Explicação quando nenhum formato funciona: "Para MP4 e MOV, o som precisa ser refeito em AAC...".
 * Formatos com o mesmo motivo ficam juntos.
 */
export function noTargetExplanation(plans: readonly ConvertPlan[], sourceCodec: string): string {
  const groups = new Map<string, string[]>()
  for (const plan of plans) {
    const reason = blockedReason(plan, sourceCodec)
    groups.set(reason, [...(groups.get(reason) ?? []), VIDEO_FORMATS[plan.target].label])
  }
  const sentences = [...groups].map(([reason, labels]) => `Para ${labels.join(' e ')}, ${reason}.`)
  return `${sentences.join(' ')} ${TRY_OTHER_BROWSER}`
}
