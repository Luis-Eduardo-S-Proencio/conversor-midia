/** Formatos de vídeo aceitos. O resultado sai no mesmo formato do original, menos ao converter. */
export type VideoFormat = 'mp4' | 'mov' | 'webm' | 'mkv'

export interface VideoFormatInfo {
  label: string
  mimeType: string
  extension: string
}

export const VIDEO_FORMATS: Record<VideoFormat, VideoFormatInfo> = {
  mp4: { label: 'MP4', mimeType: 'video/mp4', extension: 'mp4' },
  mov: { label: 'MOV', mimeType: 'video/quicktime', extension: 'mov' },
  webm: { label: 'WEBM', mimeType: 'video/webm', extension: 'webm' },
  mkv: { label: 'MKV', mimeType: 'video/x-matroska', extension: 'mkv' },
}

/** O que uma ferramenta de vídeo abre: os formatos, o filtro do seletor do sistema e a lista para as mensagens. */
export interface VideoInput {
  formats: readonly VideoFormat[]
  /** Filtro do seletor do sistema. Não substitui a validação pelo conteúdo. */
  accept: string
  /** Lista para as mensagens: "MP4, MOV ou WEBM". */
  labels: string
}

/** Os formatos de todas as ferramentas de vídeo. */
export const COMMON_VIDEO_INPUT: VideoInput = {
  formats: ['mp4', 'mov', 'webm'],
  accept: 'video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm',
  labels: 'MP4, MOV ou WEBM',
}

/** Converter, Comprimir e Criar GIF abrem também MKV (o Editar vídeo, ainda não). */
export const VIDEO_INPUT_WITH_MKV: VideoInput = {
  formats: ['mp4', 'mov', 'webm', 'mkv'],
  accept: `${COMMON_VIDEO_INPUT.accept},video/x-matroska,.mkv`,
  labels: 'MP4, MOV, WEBM ou MKV',
}

const CODEC_LABELS: Partial<Record<string, string>> = {
  avc: 'H.264',
  hevc: 'HEVC',
  vp8: 'VP8',
  vp9: 'VP9',
  av1: 'AV1',
  prores: 'ProRes',
}

/** Nome conhecido do codec de vídeo ("hevc" → "HEVC"), para as mensagens. */
export const codecLabel = (codec: string) => CODEC_LABELS[codec] ?? codec.toUpperCase()
