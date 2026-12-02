import { AUDIO_KINDS, VIDEO_KINDS } from '../../core/file-kind'
import { safeBaseName } from '../../core/file-name'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { AudioInfo, AudioOutputOptions } from '../../workers/media/audio-tasks'
import type { AudioTarget } from '../../workers/media/pcm'
import type { VideoToolInfo } from '../../workers/media/video-tasks'
import type { FieldSpec, Inspected, InputSpec, KitFile } from '../kit/types'

export type { AudioInfo, VideoToolInfo }

const AUDIO_MAX_BYTES = 300 * 1024 * 1024
const VIDEO_MAX_BYTES = 1024 * 1024 * 1024

export const audioInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: [...AUDIO_KINDS, ...VIDEO_KINDS], max, maxBytes: AUDIO_MAX_BYTES, noun: { one: 'áudio', many: 'áudios' }, ...extra })

export const videoInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: VIDEO_KINDS, max, maxBytes: VIDEO_MAX_BYTES, noun: { one: 'vídeo', many: 'vídeos' }, ...extra })

export async function inspectAudio(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<AudioInfo>> {
  const info = await runMedia('inspectAudio', { file }, { signal })
  return { info, meta: [{ label: 'Duração', value: formatTime(info.duration) }] }
}

export async function inspectVideo(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<VideoToolInfo>> {
  const info = await runMedia('inspectVideo', { file }, { signal })
  return {
    info,
    meta: [
      { label: 'Resolução', value: `${info.width} × ${info.height}` },
      { label: 'Duração', value: formatTime(info.duration) },
    ],
  }
}

export const mediaBase = (file: File, fallback: string) => safeBaseName(file.name, fallback)

export function firstItem<I>(files: ReadonlyArray<KitFile<I>>): KitFile<I> {
  const [first] = files
  if (!first) throw new Error('Nenhum arquivo')
  return first
}

/* Saída de áudio: o mesmo conjunto de opções em todas as ferramentas */

export interface AudioOptions {
  target: AudioTarget
  bitrate: string
}

export const AUDIO_DEFAULTS: AudioOptions = { target: 'mp3', bitrate: '192' }

export const TARGET_CHOICES = [
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A' },
  { value: 'wav', label: 'WAV' },
  { value: 'ogg', label: 'OGG' },
]

export const TARGET_NOTES: Record<AudioTarget, string> = {
  mp3: 'Toca em qualquer aparelho.',
  m4a: 'Bom som com arquivo menor. Não disponível no Firefox.',
  wav: 'Sem perdas: o arquivo fica bem maior.',
  ogg: 'O menor arquivo, em Opus. Alguns aparelhos antigos não tocam.',
}

export const BITRATE_CHOICES = [
  { value: '320', label: '320 kbit/s (máxima)' },
  { value: '256', label: '256 kbit/s' },
  { value: '192', label: '192 kbit/s (boa)' },
  { value: '128', label: '128 kbit/s' },
  { value: '96', label: '96 kbit/s (voz)' },
  { value: '64', label: '64 kbit/s (menor)' },
]

export function audioFields<O extends AudioOptions>(): FieldSpec<O>[] {
  const key = (name: keyof AudioOptions) => name as Extract<keyof O, string>
  return [
    { type: 'segmented', key: key('target'), label: 'Salvar em', columns: 4, options: TARGET_CHOICES, hint: ({ target }) => TARGET_NOTES[target] },
    { type: 'select', key: key('bitrate'), label: 'Qualidade', options: BITRATE_CHOICES, when: ({ target }) => target !== 'wav' },
  ]
}

export const audioOutput = ({ target, bitrate }: AudioOptions): AudioOutputOptions => ({ target, bitrate: Number(bitrate) * 1000 })

export const durationLabel = (seconds: number) => formatTime(Math.max(0, seconds))
