import { describeSizeChange } from '../../core/format'
import { everySeconds, parsePoints } from '../../core/video/parse-points'
import { runMedia } from '../../workers/media-tools-client'
import type { RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { AUDIO_DEFAULTS, BITRATE_CHOICES, audioFields, audioInput, audioOutput, durationLabel, firstItem, inspectAudio, mediaBase, type AudioInfo, type AudioOptions } from './common'
import { Waveform, type Range } from './Waveform'

/* Ferramentas de áudio. Todas abrem som e também o som de vídeos. */

const name = (file: File, suffix: string, target: string) => `${mediaBase(file, 'audio')}${suffix}.${target}`
const duration = (seconds: number) => ({ label: 'Duração', value: durationLabel(seconds) })

function PlainWave<O>({ files: [item], busy }: WorkspaceProps<O, AudioInfo>) {
  return item?.info ? <Waveform key={item.id} file={item.file} duration={item.info.duration} busy={busy} /> : null
}

/* Converter */

interface ConvertOptions extends AudioOptions {
  channels: 'same' | 'mono'
}

export const convert: ToolDefinition<ConvertOptions, AudioInfo> = {
  id: 'audio-convert',
  lead: 'Converta MP3, WAV, M4A, AAC, OGG e FLAC (e o som de vídeos) para o formato que precisar.',
  input: audioInput(20),
  inspect: inspectAudio,
  defaults: { ...AUDIO_DEFAULTS, channels: 'same' },
  fields: [
    ...audioFields<ConvertOptions>(),
    {
      type: 'segmented',
      key: 'channels',
      label: 'Canais',
      options: [
        { value: 'same', label: 'Como está' },
        { value: 'mono', label: 'Mono' },
      ],
    },
  ],
  action: 'Converter',
  busyLabel: 'Convertendo',
  doneLabel: 'Áudio convertido',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    for (const [index, item] of files.entries()) {
      const { blob } = await runMedia('convertAudio', { file: item.file, output: { ...audioOutput(options), mono: options.channels === 'mono' } }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      outputs.push({ name: name(item.file, '', options.target), blob })
    }
    return { files: outputs, zipName: 'audios-convertidos.zip' }
  },
}

/* Cortar */

interface TrimOptions extends AudioOptions {
  fileId: string
  range: Range
  mode: 'keep' | 'remove'
  fadeIn: number
  fadeOut: number
}

function TrimWorkspace({ files: [item], options, onChange, busy }: WorkspaceProps<TrimOptions, AudioInfo>) {
  if (!item?.info) return null
  return <Waveform key={item.id} file={item.file} duration={item.info.duration} range={options.range} onRange={(range) => onChange({ range })} removing={options.mode === 'remove'} busy={busy} />
}

const seconds = (value: number) => (value === 0 ? 'Não' : `${value.toLocaleString('pt-BR')} s`)

export const trim: ToolDefinition<TrimOptions, AudioInfo> = {
  id: 'audio-trim',
  lead: 'Fique só com um trecho (para toque de celular, por exemplo) ou tire um pedaço do meio.',
  input: audioInput(),
  inspect: inspectAudio,
  Workspace: TrimWorkspace,
  defaults: { ...AUDIO_DEFAULTS, fileId: '', range: { start: 0, end: 0 }, mode: 'keep', fadeIn: 0, fadeOut: 0 },
  onFiles: ([item], options) => (item?.info && item.id !== options.fileId ? { fileId: item.id, range: { start: 0, end: Math.round(item.info.duration * 100) / 100 } } : null),
  fields: [
    {
      type: 'segmented',
      key: 'mode',
      label: 'O trecho marcado',
      options: [
        { value: 'keep', label: 'Fica' },
        { value: 'remove', label: 'Sai' },
      ],
    },
    { type: 'slider', key: 'fadeIn', label: 'Entrada gradual', min: 0, max: 5, step: 0.5, format: seconds },
    { type: 'slider', key: 'fadeOut', label: 'Saída gradual', min: 0, max: 5, step: 0.5, format: seconds },
    ...audioFields<TrimOptions>(),
  ],
  validate(options, [item]) {
    const total = item?.info?.duration ?? 0
    const whole = options.range.start <= 0.01 && options.range.end >= total - 0.02
    if (whole && options.mode === 'remove') return 'Marque só uma parte: não dá para tirar o áudio inteiro.'
    return whole && options.fadeIn === 0 && options.fadeOut === 0 ? 'Arraste as alças para marcar o trecho.' : null
  },
  action: 'Cortar',
  busyLabel: 'Cortando',
  doneLabel: 'Áudio cortado',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstItem(files)
    const result = await runMedia('trimAudio', { file, output: audioOutput(options), start: options.range.start, end: options.range.end, remove: options.mode === 'remove', fadeIn: options.fadeIn, fadeOut: options.fadeOut }, { signal, onProgress })
    return { files: [{ name: name(file, '-cortado', options.target), blob: result.blob }], details: [duration(result.duration)] }
  },
}

/* Juntar */

interface JoinOptions extends AudioOptions {
  gap: number
}

export const join: ToolDefinition<JoinOptions, AudioInfo> = {
  id: 'audio-join',
  lead: 'Junte vários sons num arquivo só, na ordem da lista, com ou sem pausa entre eles.',
  input: audioInput(30, { min: 2, ordered: true }),
  inspect: inspectAudio,
  defaults: { ...AUDIO_DEFAULTS, gap: 0 },
  fields: [{ type: 'slider', key: 'gap', label: 'Pausa entre os sons', min: 0, max: 5, step: 0.5, format: (v) => (v === 0 ? 'Nenhuma' : `${v.toLocaleString('pt-BR')} s`) }, ...audioFields<JoinOptions>()],
  action: 'Juntar',
  busyLabel: 'Juntando',
  doneLabel: 'Áudios juntados',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const result = await runMedia('joinAudio', { files: files.map((item) => item.file), output: audioOutput(options), gap: options.gap }, { signal, onProgress })
    return { files: [{ name: name(firstItem(files).file, '-junto', options.target), blob: result.blob }], details: [duration(result.duration)] }
  },
}

/* Dividir */

interface SplitOptions extends AudioOptions {
  mode: 'every' | 'points' | 'half'
  every: number
  points: string
}

function splitPoints(options: Pick<SplitOptions, 'mode' | 'every' | 'points'>, total: number): number[] {
  if (options.mode === 'half') return [total / 2]
  if (options.mode === 'every') return everySeconds(total, options.every)
  const result = parsePoints(options.points, total)
  return result.ok ? result.points : []
}

function SplitWave({ files: [item], options, busy }: WorkspaceProps<SplitOptions, AudioInfo>) {
  return item?.info ? <Waveform key={item.id} file={item.file} duration={item.info.duration} points={splitPoints(options, item.info.duration)} busy={busy} /> : null
}

export const split: ToolDefinition<SplitOptions, AudioInfo> = {
  id: 'audio-split',
  lead: 'Divida um som em partes: do mesmo tamanho ou nos tempos que você escrever.',
  input: audioInput(),
  inspect: inspectAudio,
  Workspace: SplitWave,
  defaults: { ...AUDIO_DEFAULTS, mode: 'every', every: 60, points: '' },
  fields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Como dividir',
      options: [
        { value: 'every', label: 'A cada tantos segundos' },
        { value: 'points', label: 'Nos tempos que eu escrever' },
        { value: 'half', label: 'Ao meio' },
      ],
    },
    { type: 'number', key: 'every', label: 'Duração de cada parte', min: 1, max: 7200, unit: 's', when: (o) => o.mode === 'every' },
    { type: 'text', key: 'points', label: 'Tempos de corte', placeholder: '1:30 3:00 4:45', when: (o) => o.mode === 'points', hint: 'Separados por espaço.' },
    ...audioFields<SplitOptions>(),
  ],
  validate(options, [item]) {
    const total = item?.info?.duration ?? 0
    if (options.mode === 'points') {
      const result = parsePoints(options.points, total)
      if (!result.ok) return result.message
    }
    const parts = splitPoints(options, total).length + 1
    if (parts > 100) return 'São mais de 100 partes: aumente a duração de cada uma.'
    return parts < 2 ? 'Com essa duração, o áudio não se divide.' : null
  },
  action: 'Dividir',
  busyLabel: 'Dividindo',
  doneLabel: 'Áudio dividido',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const item = firstItem(files)
    const results = await runMedia('splitAudio', { file: item.file, output: audioOutput(options), points: splitPoints(options, item.info?.duration ?? 0) }, { signal, onProgress })
    const size = String(results.length).length
    return {
      files: results.map((result, index) => ({ name: name(item.file, `-parte-${String(index + 1).padStart(size, '0')}`, options.target), blob: result.blob })),
      zipName: `${mediaBase(item.file, 'audio')}-partes.zip`,
      details: [{ label: 'Partes', value: `${results.length} partes` }],
    }
  },
}

/* Volume */

interface VolumeOptions extends AudioOptions {
  mode: 'manual' | 'normalize'
  gain: number
}

export const volume: ToolDefinition<VolumeOptions, AudioInfo> = {
  id: 'audio-volume',
  lead: 'Aumente ou diminua o volume, ou nivele para o padrão de músicas e podcasts.',
  input: audioInput(20),
  inspect: inspectAudio,
  Workspace: PlainWave,
  defaults: { ...AUDIO_DEFAULTS, mode: 'manual', gain: 6 },
  fields: [
    {
      type: 'segmented',
      key: 'mode',
      label: 'Ajuste',
      options: [
        { value: 'manual', label: 'Eu escolho' },
        { value: 'normalize', label: 'Nivelar' },
      ],
      hint: ({ mode }) => (mode === 'normalize' ? 'Mede o som e leva a média ao nível comum de podcasts (−16 dB).' : undefined),
    },
    { type: 'slider', key: 'gain', label: 'Volume', min: -30, max: 24, format: (v) => `${v > 0 ? '+' : ''}${v} dB (${Math.round(10 ** (v / 20) * 100)}%)`, when: (o) => o.mode === 'manual' },
    ...audioFields<VolumeOptions>(),
  ],
  caveat: 'Os picos são limitados com suavidade, para o som aumentado não estalar.',
  validate: (options) => (options.mode === 'manual' && options.gain === 0 ? 'Mude o volume.' : null),
  action: 'Aplicar volume',
  busyLabel: 'Ajustando o volume',
  doneLabel: 'Volume ajustado',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    const gains: number[] = []
    for (const [index, item] of files.entries()) {
      const { blob, gain } = await runMedia('changeVolume', { file: item.file, output: audioOutput(options), gainDb: options.gain, normalize: options.mode === 'normalize' }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      outputs.push({ name: name(item.file, '-volume', options.target), blob })
      gains.push(gain)
    }
    const [only] = gains
    return { files: outputs, zipName: 'audios-volume.zip', ...(gains.length === 1 && only !== undefined && { details: [{ label: 'Mudança', value: `${only > 0 ? '+' : ''}${only.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dB` }] }) }
  },
}

/* Velocidade */

interface SpeedOptions extends AudioOptions {
  speed: number
  keepPitch: boolean
}

export const speed: ToolDefinition<SpeedOptions, AudioInfo> = {
  id: 'audio-speed',
  lead: 'Deixe o som mais rápido ou mais lento, mantendo o tom da voz ou mudando junto.',
  input: audioInput(),
  inspect: inspectAudio,
  Workspace: PlainWave,
  defaults: { ...AUDIO_DEFAULTS, speed: 1.25, keepPitch: true },
  fields: [
    { type: 'slider', key: 'speed', label: 'Velocidade', min: 0.25, max: 4, step: 0.05, format: (v) => `${v.toLocaleString('pt-BR')}×` },
    { type: 'toggle', key: 'keepPitch', label: 'Manter o tom', hint: 'Desligado, mais rápido fica agudo e mais lento fica grave.' },
    ...audioFields<SpeedOptions>(),
  ],
  validate: (options) => (options.speed === 1 ? 'Escolha uma velocidade diferente de 1×.' : null),
  action: 'Mudar velocidade',
  busyLabel: 'Mudando a velocidade',
  doneLabel: 'Velocidade mudada',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstItem(files)
    const result = await runMedia('changeSpeed', { file, output: audioOutput(options), speed: options.speed, keepPitch: options.keepPitch }, { signal, onProgress })
    return { files: [{ name: name(file, '-velocidade', options.target), blob: result.blob }], details: [duration(result.duration)] }
  },
}

/* Remover silêncio */

interface SilenceOptions extends AudioOptions {
  threshold: number
  minimum: number
  pause: number
}

export const silence: ToolDefinition<SilenceOptions, AudioInfo> = {
  id: 'audio-silence',
  lead: 'Tire as pausas longas de aulas, podcasts e gravações de voz.',
  input: audioInput(),
  inspect: inspectAudio,
  Workspace: PlainWave,
  defaults: { ...AUDIO_DEFAULTS, threshold: -42, minimum: 0.6, pause: 0.2 },
  fields: [
    { type: 'slider', key: 'threshold', label: 'É silêncio abaixo de', min: -70, max: -20, format: (v) => `${v} dB`, hint: 'Mais perto de −20 tira também sons baixos.' },
    { type: 'slider', key: 'minimum', label: 'Pausas a partir de', min: 0.2, max: 5, step: 0.1, format: (v) => `${v.toLocaleString('pt-BR')} s` },
    { type: 'slider', key: 'pause', label: 'Deixar em cada pausa', min: 0, max: 1, step: 0.05, format: (v) => `${v.toLocaleString('pt-BR')} s` },
    ...audioFields<SilenceOptions>(),
  ],
  action: 'Remover silêncio',
  busyLabel: 'Procurando silêncios',
  doneLabel: 'Silêncios removidos',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstItem(files)
    const result = await runMedia('removeSilence', { file, output: audioOutput(options), thresholdDb: options.threshold, minimum: options.minimum, pause: options.pause }, { signal, onProgress })
    return {
      files: [{ name: name(file, '-sem-silencio', options.target), blob: result.blob }],
      details: [duration(result.duration), { label: 'Tirado', value: `${durationLabel(result.removed)} em ${result.cuts === 1 ? '1 pausa' : `${result.cuts} pausas`}` }],
      notes: result.cuts === 0 ? ['Nenhuma pausa foi encontrada com esses ajustes. Aumente o limite de volume ou diminua a duração mínima.'] : [],
    }
  },
}

/* Reduzir ruído */

interface DenoiseOptions extends AudioOptions {
  strength: number
}

export const denoise: ToolDefinition<DenoiseOptions, AudioInfo> = {
  id: 'audio-denoise',
  lead: 'Diminua chiado, ventilador e zumbido constantes de uma gravação.',
  input: audioInput(),
  inspect: inspectAudio,
  Workspace: PlainWave,
  defaults: { ...AUDIO_DEFAULTS, strength: 55 },
  fields: [{ type: 'slider', key: 'strength', label: 'Intensidade', min: 10, max: 100, format: (v) => `${v}%`, hint: 'Muito forte deixa a voz metálica.' }, ...audioFields<DenoiseOptions>()],
  caveat: 'O ruído é aprendido nos momentos mais quietos da gravação. Funciona com barulho constante; vozes ao fundo, latidos e trânsito não saem.',
  action: 'Reduzir ruído',
  busyLabel: 'Reduzindo o ruído',
  doneLabel: 'Ruído reduzido',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const { file } = firstItem(files)
    const result = await runMedia('denoise', { file, output: audioOutput(options), strength: options.strength / 100 }, { signal, onProgress })
    return { files: [{ name: name(file, '-limpo', options.target), blob: result.blob }], details: [duration(result.duration)] }
  },
}

/* Comprimir */

interface CompressOptions extends AudioOptions {
  mono: boolean
}

export const compress: ToolDefinition<CompressOptions, AudioInfo> = {
  id: 'audio-compress',
  lead: 'Diminua o arquivo escolhendo a qualidade. O tamanho aproximado aparece antes.',
  input: audioInput(20),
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
        options: [
          { value: 'mp3', label: 'MP3' },
          { value: 'm4a', label: 'M4A' },
          { value: 'ogg', label: 'OGG' },
        ],
      },
      { type: 'select', key: 'bitrate', label: 'Qualidade', options: BITRATE_CHOICES.slice(1), hint: change ? `Cerca de ${(after / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB (${change.value}).` : undefined },
      { type: 'toggle', key: 'mono', label: 'Juntar os canais (mono)', hint: 'Bom para voz.' },
    ]
  },
  action: 'Comprimir',
  busyLabel: 'Comprimindo',
  doneLabel: 'Áudio comprimido',
  async run({ files, options, signal, onProgress }): Promise<RunResult> {
    const outputs: RunResult['files'] = []
    let larger = 0
    for (const [index, item] of files.entries()) {
      const { blob } = await runMedia('convertAudio', { file: item.file, output: { ...audioOutput(options), mono: options.mono } }, { signal, onProgress: (value) => onProgress((index + value) / files.length) })
      const keep = blob.size >= item.file.size
      if (keep) larger += 1
      outputs.push(keep ? { name: item.file.name, blob: item.file } : { name: name(item.file, '-comprimido', options.target), blob })
    }
    return {
      files: outputs,
      zipName: 'audios-comprimidos.zip',
      beforeBytes: files.reduce((sum, item) => sum + item.file.size, 0),
      notes: larger > 0 ? [`${larger === 1 ? '1 arquivo já era menor' : `${larger} arquivos já eram menores`} que isso e ${larger === 1 ? 'foi mantido' : 'foram mantidos'} como estava. Escolha uma qualidade mais baixa.`] : [],
    }
  },
}
