import { bitrateFor, bitratesOf } from '../../core/audio/bitrate'
import { incompleteAudio } from '../../core/audio/incomplete'
import { AUDIO_KINDS, VIDEO_KINDS } from '../../core/file-kind'
import { safeBaseName } from '../../core/file-name'
import { formatTime } from '../../core/video/time'
import { runMedia } from '../../workers/media-tools-client'
import type { AudioInfo, AudioOutputOptions } from '../../workers/media/audio-tasks'
import type { AudioTarget } from '../../workers/media/pcm'
import type { Choice, FieldSpec, Inspected, InputSpec, KitFile, Warning } from '../kit/types'
import { canSaveAudio, missingAudioNote } from './audio-support'

export type { AudioInfo }

export const audioInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: [...AUDIO_KINDS, ...VIDEO_KINDS], max, noun: { one: 'áudio', many: 'áudios' }, ...extra })

export const videoInput = (max = 1, extra: Partial<InputSpec> = {}): InputSpec => ({ kinds: VIDEO_KINDS, max, noun: { one: 'vídeo', many: 'vídeos' }, ...extra })

export async function inspectAudio(file: File, _kind: unknown, signal: AbortSignal): Promise<Inspected<AudioInfo>> {
  const info = await runMedia('inspectAudio', { file }, { signal })
  return { info, meta: [{ label: 'Duração', value: formatTime(info.duration) }] }
}

/** Aviso, antes de processar, dos áudios que não vieram inteiros. */
export function incompleteWarning(_options: unknown, files: ReadonlyArray<KitFile<AudioInfo>>): Warning | null {
  const text = incompleteAudio(files.flatMap(({ file, info }) => (info ? [{ name: file.name, ...info }] : [])))
  return text ? { title: 'Áudio incompleto', text } : null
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

const BITRATE_CHOICES = [
  { value: '320', label: '320 kbit/s (máxima)' },
  { value: '256', label: '256 kbit/s' },
  { value: '192', label: '192 kbit/s (boa)' },
  { value: '128', label: '128 kbit/s' },
  { value: '96', label: '96 kbit/s (voz)' },
  { value: '64', label: '64 kbit/s (menor)' },
]

/** As qualidades que o formato entrega (o M4A não passa de 192 nem desce de 96), da maior para a menor. */
export function bitrateChoices(target: AudioTarget, highest = Number.POSITIVE_INFINITY): Choice[] {
  const kept = bitratesOf(target, BITRATE_CHOICES.map(({ value }) => Number(value)))
  return BITRATE_CHOICES.filter(({ value }) => kept.includes(Number(value)) && Number(value) <= highest)
}

/** A qualidade que vale neste formato: a escolhida ou, se ele não a entrega, a mais próxima. A escolhida continua guardada para os outros. */
export const bitrateIn = ({ target, bitrate }: AudioOptions): string => String(bitrateFor(target, Number(bitrate) * 1000) / 1000)

export const isBitrate = (value: unknown): boolean => BITRATE_CHOICES.some((choice) => choice.value === value)

export function audioFields<O extends AudioOptions>(options: O): FieldSpec<O>[] {
  const key = (name: keyof AudioOptions) => name as Extract<keyof O, string>
  return [
    { type: 'segmented', key: key('target'), label: 'Salvar em', columns: 4, options: availableTargets(), hint: ({ target }) => TARGET_NOTES[target] },
    ...missingTargetFields<O>(),
    { type: 'select', key: key('bitrate'), label: 'Qualidade', options: bitrateChoices(options.target), shown: bitrateIn(options), when: ({ target }) => target !== 'wav' },
  ]
}

export const audioOutput = ({ target, bitrate }: AudioOptions): AudioOutputOptions => ({ target, bitrate: Number(bitrate) * 1000 })

export const durationLabel = (seconds: number) => formatTime(Math.max(0, seconds))
