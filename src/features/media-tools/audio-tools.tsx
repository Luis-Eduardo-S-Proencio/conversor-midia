import { describeSizeChange, formatBytes } from '../../core/format'
import { UserError, isAbort, userMessage } from '../../core/user-error'
import { runMedia } from '../../workers/media-tools-client'
import type { AudioOutputOptions } from '../../workers/media/audio-tasks'
import { MANY, type KitFile, type RunContext, type RunResult, type ToolDefinition } from '../kit/types'
import { AUDIO_DEFAULTS, audioFields, audioInput, audioOutput, availableTargets, bitrateChoices, bitrateIn, incompleteWarning, inspectAudio, mediaBase, missingTargetFields, type AudioInfo, type AudioOptions } from './common'

/* Converter e Comprimir áudio. Abrem som e também o som de vídeos. O resto está no Editar áudio (audio-edit/). */

const name = (file: File, suffix: string, target: string) => `${mediaBase(file, 'audio')}${suffix}.${target}`

interface Converted {
  file: File
  blob: Blob
}

/** Converte um por um. O que falha não derruba os outros: fica de fora, com o nome e o motivo num aviso; só quando nenhum dá certo há erro. */
async function convertEach({ files, signal, onProgress, onStep }: Pick<RunContext<unknown, AudioInfo>, 'files' | 'signal' | 'onProgress' | 'onStep'>, output: AudioOutputOptions): Promise<{ done: Converted[]; failures: string[] }> {
  const done: Converted[] = []
  const failures: string[] = []
  for (const [index, { file }] of files.entries()) {
    if (files.length > 1) onStep(`Áudio ${index + 1} de ${files.length}`)
    try {
      const { blob } = await runMedia('convertAudio', { file, output }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      done.push({ file, blob })
    } catch (error) {
      if (isAbort(error) || signal.aborted || files.length === 1) throw error
      failures.push(`${file.name} não foi processado. ${userMessage(error)}`)
    }
  }
  if (done.length === 0) throw new UserError(failures.join(' '))
  return { done, failures }
}

/* Converter */

interface ConvertOptions extends AudioOptions {
  channels: 'same' | 'mono'
}

export const convert: ToolDefinition<ConvertOptions, AudioInfo> = {
  id: 'audio-convert',
  input: audioInput(MANY),
  inspect: inspectAudio,
  defaults: { ...AUDIO_DEFAULTS, channels: 'same' },
  warning: incompleteWarning,
  fields: ({ options }) => [
    ...audioFields(options),
    {
      type: 'segmented',
      key: 'channels',
      label: 'Canais',
      options: [
        { value: 'same', label: 'Manter' },
        { value: 'mono', label: 'Mono' },
      ],
    },
  ],
  action: 'Converter',
  busyLabel: 'Convertendo',
  doneLabel: 'Áudio convertido',
  async run({ options, ...task }): Promise<RunResult> {
    const { done, failures } = await convertEach(task, { ...audioOutput(options), mono: options.channels === 'mono' })
    const larger = done.flatMap(({ file, blob }) => (blob.size > file.size * 1.1 ? [{ before: file.size, after: blob.size }] : []))
    const [first] = larger
    const notes = first
      ? [
          done.length === 1
            ? `O arquivo ficou maior que o original (de ${formatBytes(first.before)} para ${formatBytes(first.after)}), sem ganho de qualidade. Para um arquivo menor, escolha uma qualidade mais baixa.`
            : `${larger.length === 1 ? '1 arquivo ficou maior' : `${larger.length} arquivos ficaram maiores`} que o original, sem ganho de qualidade. Para arquivos menores, escolha uma qualidade mais baixa.`,
        ]
      : []
    return { files: done.map(({ file, blob }) => ({ name: name(file, '', options.target), blob })), zipName: 'audios-convertidos.zip', notes: [...failures, ...(options.target === 'wav' ? [] : notes)] }
  },
}

/* Comprimir */

interface CompressOptions extends AudioOptions {
  mono: boolean
}

type CompressFile = KitFile<AudioInfo>

const estimatedBytes = (item: CompressFile, bitrate: string) => ((item.info?.duration ?? 0) * Number(bitrate) * 1000) / 8

/** A maior qualidade do Comprimir: acima dela, quase nada diminui. */
const HIGHEST = 256
/** Nesta qualidade, o arquivo novo não sairia menor: o original seria entregue no lugar. */
const wouldKeep = (item: CompressFile, bitrate: string) => estimatedBytes(item, bitrate) >= item.file.size

/** Por que comprimir não adianta com estes arquivos; `null` quando pelo menos um deles diminui. */
function uselessReason(files: readonly CompressFile[], options: CompressOptions): string | null {
  const known = files.filter((item) => item.info)
  const keptAt = (bitrate = '') => known.every((item) => wouldKeep(item, bitrate))
  if (known.length === 0 || !keptAt(bitrateIn(options))) return null
  if (keptAt(bitrateChoices('mp3').at(-1)?.value)) return 'Este áudio já está no menor tamanho: nenhuma qualidade o reduziria. Para mudar apenas o formato, use Converter áudio.'
  if (keptAt(bitrateChoices(options.target).at(-1)?.value)) return 'Em M4A, nenhuma qualidade deixaria o arquivo menor. Escolha MP3 ou OGG.'
  return 'Nesta qualidade, o arquivo não ficaria menor. Escolha uma qualidade mais baixa.'
}

export const compress: ToolDefinition<CompressOptions, AudioInfo> = {
  id: 'audio-compress',
  input: audioInput(MANY),
  inspect: inspectAudio,
  warning: incompleteWarning,
  defaults: { target: 'mp3', bitrate: '96', mono: false },
  fields: ({ options, files }) => {
    const known = files.filter((item) => item.info)
    const before = known.reduce((sum, item) => sum + item.file.size, 0)
    // O que não diminui é entregue como está: a estimativa nunca passa do original.
    const after = known.reduce((sum, item) => sum + Math.min(item.file.size, estimatedBytes(item, bitrateIn(options))), 0)
    const change = after > 0 && after < before ? describeSizeChange(before, after) : null
    return [
      {
        type: 'segmented',
        key: 'target',
        label: 'Salvar em',
        columns: 3,
        options: availableTargets([
          { value: 'mp3', label: 'MP3' },
          { value: 'm4a', label: 'M4A' },
          { value: 'ogg', label: 'OGG' },
        ]),
      },
      ...missingTargetFields<CompressOptions>(),
      { type: 'select', key: 'bitrate', label: 'Qualidade', options: bitrateChoices(options.target, HIGHEST), shown: bitrateIn(options), hint: change ? `Cerca de ${formatBytes(after)} (${change.value}).` : undefined },
      { type: 'toggle', key: 'mono', label: 'Converter para mono', hint: 'Indicado para voz.' },
    ]
  },
  validate: (options, files) => uselessReason(files, options),
  action: 'Comprimir',
  busyLabel: 'Comprimindo',
  doneLabel: 'Áudio comprimido',
  async run({ options, ...task }): Promise<RunResult> {
    const { done, failures } = await convertEach(task, { ...audioOutput(options), mono: options.mono })
    const larger = done.filter(({ file, blob }) => blob.size >= file.size).length
    return {
      files: done.map(({ file, blob }) => (blob.size >= file.size ? { name: file.name, blob: file } : { name: name(file, '-comprimido', options.target), blob })),
      zipName: 'audios-comprimidos.zip',
      beforeBytes: done.reduce((sum, { file }) => sum + file.size, 0),
      notes: [...failures, ...(larger > 0 ? [`${larger === 1 ? '1 arquivo já era menor' : `${larger} arquivos já eram menores`} que isso e ${larger === 1 ? 'foi mantido' : 'foram mantidos'} sem alteração, no formato original. Escolha uma qualidade mais baixa.`] : [])],
    }
  },
}
