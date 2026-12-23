import { AUDIO_KINDS, VIDEO_KINDS } from '../../core/file-kind'
import { safeBaseName } from '../../core/file-name'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { AudioInfo, AudioOutputOptions } from '../../workers/media/audio-tasks'
import type { AudioTarget } from '../../workers/media/pcm'
import type { Choice, FieldSpec, Inspected, InputSpec } from '../kit/types'
import { canSaveAudio, missingAudioNote } from './audio-support'

export type { AudioInfo }

export const audioInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: [...AUDIO_KINDS, ...VIDEO_KINDS], max, noun: { one: 'áudio', many: 'áudios' }, ...extra })

export const videoInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: VIDEO_KINDS, max, noun: { one: 'vídeo', many: 'vídeos' }, ...extra })

export async function inspectAudio(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<AudioInfo>> {
  const info = await runMedia('inspectAudio', { file }, { signal })
  return { info, meta: [{ label: 'Duração', value: formatTime(info.duration) }] }
}

export const mediaBase = (file: File, fallback: string) => safeBaseName(file.name, fallback)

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

/** Os formatos, com os que este navegador não gera desligados (`audio-support.ts`). */
export const availableTargets = (choices: readonly Choice[] = TARGET_CHOICES): Choice[] => choices.map((choice) => ({ ...choice, disabled: !canSaveAudio(choice.value) }))

/** A explicação dos formatos desligados, logo abaixo deles. */
export function missingTargetFields<O>(): FieldSpec<O>[] {
  const text = missingAudioNote()
  return text ? [{ type: 'note', text }] : []
}

export const TARGET_NOTES: Record<AudioTarget, string> = {
  mp3: 'Compatível com qualquer aparelho.',
  m4a: 'Boa qualidade com arquivo menor. Não disponível no Firefox.',
  wav: 'Sem perda de qualidade, mas o arquivo fica bem maior.',
  ogg: 'O menor arquivo, em Opus. Alguns aparelhos antigos não reproduzem este formato.',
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
    { type: 'segmented', key: key('target'), label: 'Salvar em', columns: 4, options: availableTargets(), hint: ({ target }) => TARGET_NOTES[target] },
    ...missingTargetFields<O>(),
    { type: 'select', key: key('bitrate'), label: 'Qualidade', options: BITRATE_CHOICES, when: ({ target }) => target !== 'wav' },
  ]
}

export const audioOutput = ({ target, bitrate }: AudioOptions): AudioOutputOptions => ({ target, bitrate: Number(bitrate) * 1000 })

export const durationLabel = (seconds: number) => formatTime(Math.max(0, seconds))
