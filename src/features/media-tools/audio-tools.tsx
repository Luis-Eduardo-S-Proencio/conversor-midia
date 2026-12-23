import { describeSizeChange, formatBytes } from '../../core/format'
import { runMedia } from '../../workers/media-tools-client'
import { MANY, type RunResult, type ToolDefinition } from '../kit/types'
import { AUDIO_DEFAULTS, BITRATE_CHOICES, audioFields, audioInput, audioOutput, availableTargets, inspectAudio, mediaBase, missingTargetFields, type AudioInfo, type AudioOptions } from './common'

/* Converter e Comprimir áudio. Abrem som e também o som de vídeos. O resto está no Editar áudio (audio-edit/). */

const name = (file: File, suffix: string, target: string) => `${mediaBase(file, 'audio')}${suffix}.${target}`

/* Converter */

interface ConvertOptions extends AudioOptions {
  channels: 'same' | 'mono'
}

export const convert: ToolDefinition<ConvertOptions, AudioInfo> = {
  id: 'audio-convert',
  lead: 'Converta MP3, WAV, M4A, AAC, OGG e FLAC (e o áudio de vídeos) para o formato desejado.',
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
    return { files: outputs, zipName: 'audios-convertidos.zip' }
  },
}

/* Comprimir */

interface CompressOptions extends AudioOptions {
  mono: boolean
}

export const compress: ToolDefinition<CompressOptions, AudioInfo> = {
  id: 'audio-compress',
  lead: 'Reduza o tamanho do arquivo escolhendo a qualidade. O tamanho aproximado é exibido antes.',
  input: audioInput(MANY),
  inspect: inspectAudio,
  defaults: { target: 'mp3', bitrate: '96', mono: false },
  fields: ({ options, files }) => {
    const bits = files.reduce((sum, item) => sum + (item.info?.duration ?? 0), 0) * Number(options.bitrate) * 1000
    const before = files.reduce((sum, item) => sum + item.file.size, 0)
    const after = bits / 8
    const change = before > 0 && after > 0 ? describeSizeChange(before, after) : null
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
      notes: larger > 0 ? [`${larger === 1 ? '1 arquivo já era menor' : `${larger} arquivos já eram menores`} que isso e ${larger === 1 ? 'foi mantido' : 'foram mantidos'} sem alteração. Escolha uma qualidade mais baixa.`] : [],
    }
  },
}
