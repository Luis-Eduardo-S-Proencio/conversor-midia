import { describeSizeChange, formatBytes } from '../../core/format'
import { runMedia } from '../../workers/media-tools-client'
import { MANY, type KitFile, type RunResult, type ToolDefinition } from '../kit/types'
import { AUDIO_DEFAULTS, BITRATE_CHOICES, audioFields, audioInput, audioOutput, availableTargets, inspectAudio, mediaBase, missingTargetFields, type AudioInfo, type AudioOptions } from './common'

/* Converter e Comprimir áudio. Abrem som e também o som de vídeos. O resto está no Editar áudio (audio-edit/). */

const name = (file: File, suffix: string, target: string) => `${mediaBase(file, 'audio')}${suffix}.${target}`

/* Converter */

interface ConvertOptions extends AudioOptions {
  channels: 'same' | 'mono'
}

export const convert: ToolDefinition<ConvertOptions, AudioInfo> = {
  id: 'audio-convert',
  input: audioInput(MANY),
  inspect: inspectAudio,
  defaults: { ...AUDIO_DEFAULTS, channels: 'same' },
  fields: () => [
    ...audioFields<ConvertOptions>(),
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
  async run({ files, options, signal, onProgress, onStep }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    for (const [index, item] of files.entries()) {
      if (files.length > 1) onStep(`Áudio ${index + 1} de ${files.length}`)
      const { blob } = await runMedia('convertAudio', { file: item.file, output: { ...audioOutput(options), mono: options.channels === 'mono' } }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      outputs.push({ name: name(item.file, '', options.target), blob })
    }
    const larger = outputs.flatMap(({ blob }, index) => {
      const before = files[index]?.file.size ?? 0
      return blob.size > before * 1.1 ? [{ before, after: blob.size }] : []
    })
    const [first] = larger
    const notes = first
      ? [
          files.length === 1
            ? `O arquivo ficou maior que o original (de ${formatBytes(first.before)} para ${formatBytes(first.after)}), sem ganho de qualidade. Para um arquivo menor, escolha uma qualidade mais baixa.`
            : `${larger.length === 1 ? '1 arquivo ficou maior' : `${larger.length} arquivos ficaram maiores`} que o original, sem ganho de qualidade. Para arquivos menores, escolha uma qualidade mais baixa.`,
        ]
      : []
    return { files: outputs, zipName: 'audios-convertidos.zip', notes: options.target === 'wav' ? [] : notes }
  },
}

/* Comprimir */

interface CompressOptions extends AudioOptions {
  mono: boolean
}

type CompressFile = KitFile<AudioInfo>

const estimatedBytes = (item: CompressFile, bitrate: string) => ((item.info?.duration ?? 0) * Number(bitrate) * 1000) / 8
/** Nesta qualidade, o arquivo novo não sairia menor: o original seria entregue no lugar. */
const wouldKeep = (item: CompressFile, bitrate: string) => estimatedBytes(item, bitrate) >= item.file.size

/** Por que comprimir não adianta com estes arquivos; `null` quando pelo menos um deles diminui. */
function uselessReason(files: readonly CompressFile[], bitrate: string): string | null {
  const known = files.filter((item) => item.info)
  if (known.length === 0 || !known.every((item) => wouldKeep(item, bitrate))) return null
  const lowest = BITRATE_CHOICES.at(-1)?.value ?? bitrate
  return known.every((item) => wouldKeep(item, lowest))
    ? 'Este áudio já está no menor tamanho: nenhuma qualidade o reduziria. Para mudar apenas o formato, use Converter áudio.'
    : 'Nesta qualidade, o arquivo não ficaria menor. Escolha uma qualidade mais baixa.'
}

export const compress: ToolDefinition<CompressOptions, AudioInfo> = {
  id: 'audio-compress',
  input: audioInput(MANY),
  inspect: inspectAudio,
  defaults: { target: 'mp3', bitrate: '96', mono: false },
  fields: ({ options, files }) => {
    const known = files.filter((item) => item.info)
    const before = known.reduce((sum, item) => sum + item.file.size, 0)
    // O que não diminui é entregue como está: a estimativa nunca passa do original.
    const after = known.reduce((sum, item) => sum + Math.min(item.file.size, estimatedBytes(item, options.bitrate)), 0)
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
      { type: 'select', key: 'bitrate', label: 'Qualidade', options: BITRATE_CHOICES.slice(1), hint: change ? `Cerca de ${formatBytes(after)} (${change.value}).` : undefined },
      { type: 'toggle', key: 'mono', label: 'Converter para mono', hint: 'Indicado para voz.' },
    ]
  },
  validate: ({ bitrate }, files) => uselessReason(files, bitrate),
  action: 'Comprimir',
  busyLabel: 'Comprimindo',
  doneLabel: 'Áudio comprimido',
  async run({ files, options, signal, onProgress, onStep }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    let larger = 0
    for (const [index, item] of files.entries()) {
      if (files.length > 1) onStep(`Áudio ${index + 1} de ${files.length}`)
      const { blob } = await runMedia('convertAudio', { file: item.file, output: { ...audioOutput(options), mono: options.mono } }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      const keep = blob.size >= item.file.size
      if (keep) larger += 1
      outputs.push(keep ? { name: item.file.name, blob: item.file } : { name: name(item.file, '-comprimido', options.target), blob })
    }
    return {
      files: outputs,
      zipName: 'audios-comprimidos.zip',
      beforeBytes: files.reduce((sum, item) => sum + item.file.size, 0),
      notes: larger > 0 ? [`${larger === 1 ? '1 arquivo já era menor' : `${larger} arquivos já eram menores`} que isso e ${larger === 1 ? 'foi mantido' : 'foram mantidos'} sem alteração, no formato original. Escolha uma qualidade mais baixa.`] : [],
    }
  },
}
