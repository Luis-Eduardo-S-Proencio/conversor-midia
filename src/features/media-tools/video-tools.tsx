import { useEffect, useRef } from 'react'
import { Button } from '../../components/ui/Button'
import { AUDIO_KINDS } from '../../core/file-kind'
import { SPEEDS } from '../../core/video/effects'
import { everySeconds, parsePoints, parseSeconds, parseTimeRanges } from '../../core/video/parse-points'
import { decodeSubtitles, parseSubtitles } from '../../core/video/subtitles'
import { TEXT_FONTS, type TextFontId } from '../../core/video/text'
import { formatTime } from '../../core/video/time'
import { UserError } from '../../core/user-error'
import { runMedia } from '../../workers/media-tools-client'
import { createVideoWorkerClient } from '../../workers/video-client'
import type { ProcessingJob } from '../../workers/video-protocol'
import { videoErrorMessage } from '../../core/video/messages'
import { VideoJobError } from '../../workers/video-client'
import type { FieldSpec, KitFile, RunContext, RunResult, ToolDefinition, WorkspaceProps } from '../kit/types'
import { firstItem, inspectVideo, mediaBase, videoInput, type VideoToolInfo } from './common'

/* Ferramentas de vídeo do kit. As de corte e velocidade usam o Worker de vídeo que já existia. */

const EXTENSION: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
const videoName = (file: File, suffix: string, blob: Blob) => `${mediaBase(file, 'video')}-${suffix}.${EXTENSION[blob.type] ?? 'mp4'}`

const currentTimes = new Map<string, number>()

/** Player do vídeo escolhido; lembra o momento mostrado, para "usar este momento". */
function Player({ item, onTime }: { item: KitFile<unknown>; onTime?: (seconds: number) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const element = video.current
    const url = URL.createObjectURL(item.file)
    if (element) element.src = `${url}#t=0.05`
    return () => {
      element?.removeAttribute('src')
      element?.load()
      URL.revokeObjectURL(url)
    }
  }, [item.file])
  return (
    // Vídeo da própria pessoa: não há legenda a oferecer.
    // oxlint-disable-next-line jsx-a11y/media-has-caption
    <video
      ref={video}
      controls
      playsInline
      preload="metadata"
      aria-label={item.file.name}
      onTimeUpdate={(event) => {
        currentTimes.set(item.id, event.currentTarget.currentTime)
        onTime?.(event.currentTarget.currentTime)
      }}
      className="max-h-[60dvh] w-full rounded-lg border border-border bg-bg"
    />
  )
}

function PlayerWorkspace<O>({ files: [item] }: WorkspaceProps<O, VideoToolInfo>) {
  return item ? <Player key={item.id} item={item} /> : null
}

const round = (value: number) => Math.round(value * 100) / 100

type Run<O> = (context: RunContext<O, VideoToolInfo>) => Promise<RunResult>

const single =
  <O,>(suffix: string, work: (file: File, options: O, call: { signal: AbortSignal; onProgress: (value: number) => void }, info: VideoToolInfo) => Promise<Blob>): Run<O> =>
  async ({ files, options, signal, onProgress }) => {
    const item = firstItem(files)
    if (!item.info) throw new Error('Vídeo sem dados')
    const blob = await work(item.file, options, { signal, onProgress }, item.info)
    return { files: [{ name: videoName(item.file, suffix, blob), blob }] }
  }

/** Uma tarefa do Worker de vídeo original (corte exato, velocidade). */
async function runVideoJob(job: ProcessingJob, signal: AbortSignal, onProgress: (value: number) => void): Promise<Blob> {
  const client = createVideoWorkerClient()
  try {
    const output = await client.run(job, { signal, onProgress })
    return output.blob
  } catch (error) {
    if (error instanceof VideoJobError) throw new UserError(videoErrorMessage(error.code))
    throw error
  } finally {
    client.dispose()
  }
}

/* Unir */

interface JoinOptions {
  size: 'first' | 'landscape' | 'portrait' | 'square'
  background: string
}

export const join: ToolDefinition<JoinOptions, VideoToolInfo> = {
  id: 'video-join',
  lead: 'Junte vários vídeos num só, na ordem da lista, mesmo com tamanhos e formatos diferentes.',
  input: videoInput(20, { min: 2, ordered: true }),
  inspect: inspectVideo,
  defaults: { size: 'first', background: '#000000' },
  fields: [
    {
      type: 'select',
      key: 'size',
      label: 'Tamanho do quadro',
      options: [
        { value: 'first', label: 'O do primeiro vídeo' },
        { value: 'landscape', label: 'Deitado, 1920 × 1080' },
        { value: 'portrait', label: 'Em pé, 1080 × 1920' },
        { value: 'square', label: 'Quadrado, 1080 × 1080' },
      ],
    },
    { type: 'color', key: 'background', label: 'Cor das faixas', hint: 'Aparece em volta dos vídeos de outra proporção.' },
  ],
  caveat: 'Os vídeos são refeitos para ficarem no mesmo tamanho. Vídeos longos levam tempo e memória.',
  action: 'Unir vídeos',
  busyLabel: 'Unindo os vídeos',
  doneLabel: 'Vídeos unidos',
  async run({ files, options, signal, onProgress }) {
    const blob = await runMedia('joinVideos', { files: files.map((item) => item.file), ...options }, { signal, onProgress })
    return { files: [{ name: videoName(firstItem(files).file, 'unido', blob), blob }], details: [{ label: 'Duração', value: formatTime(files.reduce((sum, item) => sum + (item.info?.duration ?? 0), 0)) }] }
  },
}

/* Dividir */

interface SplitOptions {
  mode: 'every' | 'points' | 'half'
  every: number
  points: string
}

function splitPoints(options: SplitOptions, total: number): number[] {
  if (options.mode === 'half') return [total / 2]
  if (options.mode === 'every') return everySeconds(total, options.every)
  const result = parsePoints(options.points, total)
  return result.ok ? result.points : []
}

export const split: ToolDefinition<SplitOptions, VideoToolInfo> = {
  id: 'video-split',
  lead: 'Divida um vídeo em partes: do mesmo tamanho (30 s para status, por exemplo) ou nos tempos que você escrever.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { mode: 'every', every: 30, points: '' },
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
    { type: 'number', key: 'every', label: 'Duração de cada parte', min: 1, max: 3600, unit: 's', when: (o) => o.mode === 'every' },
    { type: 'text', key: 'points', label: 'Tempos de corte', placeholder: '1:30 3:00', when: (o) => o.mode === 'points', hint: 'Separados por espaço.' },
  ],
  validate(options, [item]) {
    const total = item?.info?.duration ?? 0
    if (options.mode === 'points') {
      const result = parsePoints(options.points, total)
      if (!result.ok) return result.message
    }
    const parts = splitPoints(options, total).length + 1
    if (parts > 60) return 'São mais de 60 partes: aumente a duração de cada uma.'
    return parts < 2 ? 'Com essa duração, o vídeo não se divide.' : null
  },
  action: 'Dividir vídeo',
  busyLabel: 'Dividindo o vídeo',
  doneLabel: 'Vídeo dividido',
  async run({ files, options, signal, onProgress }) {
    const item = firstItem(files)
    const total = item.info?.duration ?? 0
    const edges = [0, ...splitPoints(options, total), total]
    const outputs: RunResult['files'] = []
    const parts = edges.length - 1
    for (let index = 0; index < parts; index += 1) {
      const blob = await runVideoJob({ kind: 'trim', file: item.file, start: edges[index] ?? 0, end: edges[index + 1] ?? total, mode: 'exact' }, signal, (value) => onProgress((index + value) / parts))
      outputs.push({ name: videoName(item.file, `parte-${String(index + 1).padStart(String(parts).length, '0')}`, blob), blob })
    }
    return { files: outputs, zipName: `${mediaBase(item.file, 'video')}-partes.zip`, details: [{ label: 'Partes', value: `${parts} partes` }] }
  },
}

/* Proporção */

interface AspectOptions {
  ratio: '16:9' | '9:16' | '1:1' | '4:5'
  mode: 'blur' | 'color' | 'cover'
  color: string
}

export const aspect: ToolDefinition<AspectOptions, VideoToolInfo> = {
  id: 'video-aspect',
  lead: 'Adapte o vídeo para 16:9, 9:16, 1:1 ou 4:5, com fundo borrado, cor ou preenchendo o quadro.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { ratio: '9:16', mode: 'blur', color: '#000000' },
  fields: [
    {
      type: 'segmented',
      key: 'ratio',
      label: 'Proporção',
      columns: 4,
      options: [
        { value: '16:9', label: '16:9' },
        { value: '9:16', label: '9:16' },
        { value: '1:1', label: '1:1' },
        { value: '4:5', label: '4:5' },
      ],
      hint: ({ ratio }) => ({ '16:9': 'YouTube e TV.', '9:16': 'Stories, Reels, TikTok e Shorts.', '1:1': 'Post quadrado.', '4:5': 'Post do Instagram.' })[ratio],
    },
    {
      type: 'segmented',
      key: 'mode',
      label: 'O que sobra',
      columns: 3,
      options: [
        { value: 'blur', label: 'Borrado' },
        { value: 'color', label: 'Cor' },
        { value: 'cover', label: 'Cortar' },
      ],
    },
    { type: 'color', key: 'color', label: 'Cor do fundo', when: (o) => o.mode === 'color' },
  ],
  action: 'Mudar proporção',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Proporção mudada',
  run: single('proporcao', (file, options, call) => {
    const [w = 1, h = 1] = options.ratio.split(':').map(Number)
    return runMedia('aspect', { file, ratio: w / h, mode: options.mode, color: options.color }, call)
  }),
}

/* Girar */

interface RotateOptions {
  turns: '0' | '1' | '2' | '3'
  flipX: boolean
  flipY: boolean
}

function RotateWorkspace({ files: [item], options }: WorkspaceProps<RotateOptions, VideoToolInfo>) {
  if (!item) return null
  const sideways = options.turns === '1' || options.turns === '3'
  return (
    <div className="grid place-items-center overflow-hidden">
      <div className="w-full transition-transform duration-(--dur-2)" style={{ transform: `scale(${options.flipX ? -1 : 1}, ${options.flipY ? -1 : 1}) rotate(${Number(options.turns) * 90}deg) scale(${sideways ? 0.56 : 1})` }}>
        <Player key={item.id} item={item} />
      </div>
    </div>
  )
}

export const rotate: ToolDefinition<RotateOptions, VideoToolInfo> = {
  id: 'video-rotate',
  lead: 'Acerte vídeos deitados ou de cabeça para baixo, e espelhe na horizontal ou na vertical.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: RotateWorkspace,
  defaults: { turns: '1', flipX: false, flipY: false },
  fields: [
    {
      type: 'segmented',
      key: 'turns',
      label: 'Girar',
      columns: 4,
      options: [
        { value: '0', label: 'Não' },
        { value: '1', label: '90°' },
        { value: '2', label: '180°' },
        { value: '3', label: '270°' },
      ],
      hint: 'No sentido do relógio.',
    },
    { type: 'toggle', key: 'flipX', label: 'Espelhar na horizontal' },
    { type: 'toggle', key: 'flipY', label: 'Espelhar na vertical' },
  ],
  validate: (o) => (o.turns === '0' && !o.flipX && !o.flipY ? 'Escolha um giro ou um espelho.' : null),
  action: 'Girar vídeo',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Vídeo girado',
  run: single('girado', (file, options, call) => runMedia('rotate', { file, turns: Number(options.turns) as 0 | 1 | 2 | 3, flipX: options.flipX, flipY: options.flipY }, call)),
}

/* Velocidade */

interface SpeedOptions {
  speed: string
}

export const speed: ToolDefinition<SpeedOptions, VideoToolInfo> = {
  id: 'video-speed',
  lead: 'Câmera lenta ou vídeo acelerado, com o som acompanhando sem mudar o tom.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { speed: '2' },
  fields: ({ options, files: [item] }) => [
    {
      type: 'select',
      key: 'speed',
      label: 'Velocidade',
      options: SPEEDS.filter((value) => value !== 1).map((value) => ({ value: String(value), label: `${value.toLocaleString('pt-BR')}× ${value < 1 ? '(câmera lenta)' : '(acelerado)'}` })),
      hint: item?.info ? `O vídeo ficará com ${formatTime(item.info.duration / Number(options.speed))}.` : undefined,
    },
  ],
  action: 'Mudar velocidade',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Velocidade mudada',
  run: single('velocidade', (file, options, { signal, onProgress }, info) => runVideoJob({ kind: 'join', file, ranges: [{ start: 0, end: info.duration }], speed: Number(options.speed) }, signal, onProgress)),
}

/* Ao contrário */

interface ReverseOptions {
  sound: boolean
}

export const reverse: ToolDefinition<ReverseOptions, VideoToolInfo> = {
  id: 'video-reverse',
  lead: 'Reproduza o vídeo de trás para a frente, com ou sem o som invertido.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { sound: false },
  fields: [{ type: 'toggle', key: 'sound', label: 'Inverter o som também', hint: 'Desligado, o vídeo sai sem som.' }],
  caveat: 'Vídeos de até 3 minutos. Todo o vídeo é refeito, o que pode demorar.',
  validate: (_options, [item]) => ((item?.info?.duration ?? 0) > 180 ? 'O vídeo tem mais de 3 minutos. Corte um trecho antes.' : null),
  action: 'Inverter vídeo',
  busyLabel: 'Invertendo o vídeo',
  doneLabel: 'Vídeo invertido',
  run: single('invertido', (file, options, call) => runMedia('reverse', { file, sound: options.sound }, call)),
}

/* Congelar */

interface FreezeOptions {
  at: string
  hold: number
}

const momentField = <O extends { at: string }>(label: string): FieldSpec<O> => ({ type: 'text', key: 'at' as Extract<keyof O, string>, label, placeholder: '0:05', hint: 'Em minutos e segundos, ou use o momento mostrado no vídeo.' })

function MomentWorkspace<O extends { at: string }>({ files: [item], onChange, busy }: WorkspaceProps<O, VideoToolInfo>) {
  if (!item) return null
  return (
    <div className="grid gap-3">
      <Player key={item.id} item={item} />
      <Button disabled={busy} className="justify-self-start" onClick={() => onChange({ at: formatTime(round(currentTimes.get(item.id) ?? 0)) } as Partial<O>)}>
        Usar o momento mostrado
      </Button>
    </div>
  )
}

function momentProblem(text: string, item: KitFile<VideoToolInfo> | undefined): string | null {
  const at = parseSeconds(text)
  if (at === null) return 'Escreva o momento, como 0:05.'
  return at > (item?.info?.duration ?? 0) ? 'Esse momento passa do fim do vídeo.' : null
}

export const freeze: ToolDefinition<FreezeOptions, VideoToolInfo> = {
  id: 'video-freeze',
  lead: 'Pare a imagem num momento por alguns segundos e depois siga o vídeo.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: MomentWorkspace,
  defaults: { at: '0:01', hold: 2 },
  fields: [momentField<FreezeOptions>('Momento'), { type: 'slider', key: 'hold', label: 'Tempo parado', min: 0.5, max: 15, step: 0.5, format: (v) => `${v.toLocaleString('pt-BR')} s` }],
  caveat: 'Durante a parada, o som fica em silêncio.',
  validate: (options, [item]) => momentProblem(options.at, item),
  action: 'Congelar quadro',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Quadro congelado',
  run: single('congelado', (file, options, call) => runMedia('freeze', { file, at: parseSeconds(options.at) ?? 0, hold: options.hold }, call)),
}

/* Quadros */

interface FramesOptions {
  mode: 'every' | 'count' | 'points'
  every: number
  count: number
  points: string
  format: 'jpeg' | 'png'
}

function frameTimes(options: FramesOptions, total: number): number[] {
  if (options.mode === 'points') {
    const result = parsePoints(options.points, total)
    return result.ok ? result.points : []
  }
  if (options.mode === 'count') return Array.from({ length: options.count }, (_, index) => ((index + 0.5) * total) / options.count)
  return [0, ...everySeconds(total, options.every)]
}

export const frames: ToolDefinition<FramesOptions, VideoToolInfo> = {
  id: 'video-frames',
  lead: 'Tire imagens do vídeo: a cada tantos segundos, uma quantidade ou em momentos exatos.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { mode: 'count', every: 1, count: 10, points: '', format: 'jpeg' },
  fields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Quais quadros',
      options: [
        { value: 'count', label: 'Uma quantidade, espalhados' },
        { value: 'every', label: 'A cada tantos segundos' },
        { value: 'points', label: 'Nos momentos que eu escrever' },
      ],
    },
    { type: 'number', key: 'count', label: 'Quantidade', min: 1, max: 300, when: (o) => o.mode === 'count' },
    { type: 'number', key: 'every', label: 'Intervalo', min: 0.1, max: 600, step: 0.1, unit: 's', when: (o) => o.mode === 'every' },
    { type: 'text', key: 'points', label: 'Momentos', placeholder: '0:05 1:30', when: (o) => o.mode === 'points', hint: 'Separados por espaço.' },
    {
      type: 'segmented',
      key: 'format',
      label: 'Formato',
      options: [
        { value: 'jpeg', label: 'JPG' },
        { value: 'png', label: 'PNG' },
      ],
    },
  ],
  validate(options, [item]) {
    const total = item?.info?.duration ?? 0
    if (options.mode === 'points') {
      const result = parsePoints(options.points, total)
      if (!result.ok) return result.message
    }
    return frameTimes(options, total).length > 300 ? 'São mais de 300 quadros: aumente o intervalo.' : null
  },
  action: 'Extrair quadros',
  busyLabel: 'Lendo os quadros',
  doneLabel: 'Quadros extraídos',
  async run({ files, options, signal, onProgress }) {
    const item = firstItem(files)
    const results = await runMedia('frames', { file: item.file, times: frameTimes(options, item.info?.duration ?? 0), format: options.format, side: 0 }, { signal, onProgress })
    const base = mediaBase(item.file, 'video')
    const size = String(results.length).length
    return { files: results.map(({ blob }, index) => ({ name: `${base}-quadro-${String(index + 1).padStart(size, '0')}.${options.format === 'jpeg' ? 'jpg' : 'png'}`, blob })), zipName: `${base}-quadros.zip`, details: [{ label: 'Quadros', value: results.length === 1 ? '1 quadro' : `${results.length} quadros` }] }
  },
}

/* Miniatura */

interface ThumbnailOptions {
  at: string
  side: '0' | '1280' | '1920'
  format: 'jpeg' | 'png'
}

export const thumbnail: ToolDefinition<ThumbnailOptions, VideoToolInfo> = {
  id: 'video-thumbnail',
  lead: 'Escolha o melhor momento e salve como capa do vídeo.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: MomentWorkspace,
  defaults: { at: '0:01', side: '0', format: 'jpeg' },
  fields: [
    momentField<ThumbnailOptions>('Momento'),
    {
      type: 'select',
      key: 'side',
      label: 'Tamanho',
      options: [
        { value: '0', label: 'O do vídeo' },
        { value: '1280', label: 'Até 1280 px (YouTube)' },
        { value: '1920', label: 'Até 1920 px' },
      ],
    },
    {
      type: 'segmented',
      key: 'format',
      label: 'Formato',
      options: [
        { value: 'jpeg', label: 'JPG' },
        { value: 'png', label: 'PNG' },
      ],
    },
  ],
  validate: (options, [item]) => momentProblem(options.at, item),
  action: 'Criar miniatura',
  busyLabel: 'Criando a miniatura',
  doneLabel: 'Miniatura pronta',
  async run({ files, options, signal, onProgress }) {
    const { file } = firstItem(files)
    const [frame] = await runMedia('frames', { file, times: [parseSeconds(options.at) ?? 0], format: options.format, side: Number(options.side) }, { signal, onProgress })
    if (!frame) throw new UserError('Esse momento não pôde ser lido.')
    return { files: [{ name: `${mediaBase(file, 'video')}-miniatura.${options.format === 'jpeg' ? 'jpg' : 'png'}`, blob: frame.blob }] }
  },
}

/* Marca d'água */

interface MarkOptions {
  mark: 'text' | 'image'
  text: string
  image: File | null
  font: TextFontId
  color: string
  opacity: number
  scale: number
  place: string
}

const FONTS = TEXT_FONTS.map((font) => ({ value: font.id, label: font.name }))

export const watermark: ToolDefinition<MarkOptions, VideoToolInfo> = {
  id: 'video-watermark',
  lead: 'Ponha um texto ou logo sobre o vídeo inteiro.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { mark: 'text', text: '@seuperfil', image: null, font: 'inter', color: '#ffffff', opacity: 80, scale: 25, place: 'bottom-right' },
  fields: [
    {
      type: 'segmented',
      key: 'mark',
      label: 'Marca',
      options: [
        { value: 'text', label: 'Texto' },
        { value: 'image', label: 'Logo' },
      ],
    },
    { type: 'text', key: 'text', label: 'Texto', maxLength: 60, when: (o) => o.mark === 'text' },
    { type: 'select', key: 'font', label: 'Letra', options: FONTS, when: (o) => o.mark === 'text' },
    { type: 'color', key: 'color', label: 'Cor', when: (o) => o.mark === 'text' },
    { type: 'file', key: 'image', label: 'Logo', kinds: ['png', 'jpeg', 'webp'], button: 'Escolher logo', hint: 'PNG com fundo transparente fica melhor.', when: (o) => o.mark === 'image' },
    { type: 'slider', key: 'scale', label: 'Tamanho', min: 5, max: 100, format: (v) => `${v}% da largura` },
    { type: 'slider', key: 'opacity', label: 'Opacidade', min: 10, max: 100, format: (v) => `${v}%` },
    {
      type: 'select',
      key: 'place',
      label: 'Lugar',
      options: [
        { value: 'bottom-right', label: 'Embaixo, à direita' },
        { value: 'bottom-left', label: 'Embaixo, à esquerda' },
        { value: 'bottom-center', label: 'Embaixo, no centro' },
        { value: 'middle-center', label: 'No centro' },
        { value: 'top-right', label: 'Em cima, à direita' },
        { value: 'top-left', label: 'Em cima, à esquerda' },
        { value: 'top-center', label: 'Em cima, no centro' },
      ],
    },
  ],
  validate: (o) => (o.mark === 'text' ? (o.text.trim() === '' ? 'Escreva o texto da marca.' : null) : o.image ? null : 'Escolha o logo.'),
  action: 'Aplicar marca d’água',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Marca d’água aplicada',
  run: single('marca', (file, o, call) => runMedia('watermark', { file, text: o.mark === 'text' ? o.text : '', image: o.mark === 'image' ? o.image : null, font: o.font, color: o.color, opacity: o.opacity / 100, scale: o.scale / 100, place: o.place, range: null }, call)),
}

/* Legendas */

interface SubtitleOptions {
  subtitle: File | null
  shift: number
  size: number
  color: string
  background: 'none' | 'box'
  position: 'top' | 'bottom'
  font: TextFontId
}

export const subtitles: ToolDefinition<SubtitleOptions, VideoToolInfo> = {
  id: 'video-subtitles',
  lead: 'Grave as legendas de um arquivo SRT ou VTT no próprio vídeo, para aparecerem em qualquer lugar.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { subtitle: null, shift: 0, size: 6, color: '#ffffff', background: 'none', position: 'bottom', font: 'inter' },
  fields: [
    { type: 'file', key: 'subtitle', label: 'Arquivo de legenda', kinds: ['srt', 'vtt'], button: 'Escolher SRT ou VTT' },
    { type: 'number', key: 'shift', label: 'Atrasar (ou adiantar, com −)', min: -600, max: 600, step: 0.1, unit: 's' },
    { type: 'slider', key: 'size', label: 'Tamanho', min: 3, max: 14, step: 0.5, format: (v) => `${v.toLocaleString('pt-BR')}%` },
    { type: 'select', key: 'font', label: 'Letra', options: FONTS },
    { type: 'color', key: 'color', label: 'Cor' },
    {
      type: 'segmented',
      key: 'background',
      label: 'Destaque',
      options: [
        { value: 'none', label: 'Contorno' },
        { value: 'box', label: 'Tarja' },
      ],
    },
    {
      type: 'segmented',
      key: 'position',
      label: 'Lugar',
      options: [
        { value: 'bottom', label: 'Embaixo' },
        { value: 'top', label: 'Em cima' },
      ],
    },
  ],
  validate: (options) => (options.subtitle ? null : 'Escolha o arquivo de legenda.'),
  action: 'Gravar legendas',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Legendas gravadas',
  async run(context) {
    const { options } = context
    if (!options.subtitle) throw new UserError('Escolha o arquivo de legenda.')
    const cues = parseSubtitles(decodeSubtitles(new Uint8Array(await options.subtitle.arrayBuffer())))
    if (cues.length === 0) throw new UserError('Nenhuma legenda foi encontrada nesse arquivo.')
    const result = await single<SubtitleOptions>('legendado', (file, o, call) => runMedia('subtitles', { file, cues, shift: o.shift, size: o.size / 100, color: o.color, background: o.background, position: o.position, font: o.font }, call))(context)
    return { ...result, details: [{ label: 'Legendas', value: cues.length === 1 ? '1 legenda' : `${cues.length} legendas` }] }
  },
}

/* Som */

const needsSound = (_options: unknown, [item]: ReadonlyArray<KitFile<VideoToolInfo>>) => (item?.info && !item.info.hasAudio ? 'Este vídeo não tem som.' : null)

export const mute: ToolDefinition<object, VideoToolInfo> = {
  id: 'video-mute',
  lead: 'Tire todo o som do vídeo. A imagem é copiada sem perder qualidade.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: {},
  validate: needsSound,
  action: 'Remover áudio',
  busyLabel: 'Removendo o som',
  doneLabel: 'Áudio removido',
  run: single('sem-audio', (file, _options, call) => runMedia('mute', { file }, call)),
}

interface AddAudioOptions {
  audio: File | null
  mode: 'replace' | 'mix'
  volume: number
  originalVolume: number
  loop: boolean
  start: number
  fadeOut: boolean
}

export const addAudio: ToolDefinition<AddAudioOptions, VideoToolInfo> = {
  id: 'video-add-audio',
  lead: 'Ponha música ou narração no vídeo, no lugar do som original ou junto com ele.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { audio: null, mode: 'replace', volume: 100, originalVolume: 60, loop: true, start: 0, fadeOut: true },
  fields: ({ files: [item] }) => [
    { type: 'file', key: 'audio', label: 'Áudio', kinds: AUDIO_KINDS, button: 'Escolher áudio' },
    {
      type: 'segmented',
      key: 'mode',
      label: 'Som original',
      options: [
        { value: 'replace', label: 'Substituir' },
        { value: 'mix', label: 'Misturar', disabled: item?.info?.hasAudio === false },
      ],
    },
    { type: 'slider', key: 'volume', label: 'Volume do áudio novo', min: 5, max: 200, step: 5, format: (v) => `${v}%` },
    { type: 'slider', key: 'originalVolume', label: 'Volume do som original', min: 0, max: 200, step: 5, format: (v) => `${v}%`, when: (o) => o.mode === 'mix' },
    { type: 'number', key: 'start', label: 'Começar em', min: 0, max: 36000, step: 0.1, unit: 's' },
    { type: 'toggle', key: 'loop', label: 'Repetir até o fim' },
    { type: 'toggle', key: 'fadeOut', label: 'Terminar baixando o volume' },
  ],
  caveat: 'A imagem é copiada sem refazer.',
  validate: (options, [item]) => (!options.audio ? 'Escolha o áudio.' : options.start >= (item?.info?.duration ?? Number.POSITIVE_INFINITY) ? 'O começo passa do fim do vídeo.' : null),
  action: 'Aplicar áudio',
  busyLabel: 'Gravando o som',
  doneLabel: 'Áudio aplicado',
  run: single('com-audio', (file, o, call) => {
    if (!o.audio) throw new UserError('Escolha o áudio.')
    return runMedia('addAudio', { file, audio: o.audio, mode: o.mode, volume: o.volume / 100, originalVolume: o.originalVolume / 100, loop: o.loop, start: o.start, fadeOut: o.fadeOut }, call)
  }),
}

interface SilenceOptions {
  ranges: string
  mode: 'silence' | 'beep'
}

export const silence: ToolDefinition<SilenceOptions, VideoToolInfo> = {
  id: 'video-silence',
  lead: 'Deixe mudo (ou com um bip) só em partes do vídeo.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { ranges: '', mode: 'silence' },
  fields: [
    { type: 'text', key: 'ranges', label: 'Trechos', placeholder: '0:10-0:15; 1:02-1:04', multiline: true, hint: 'Separados por ponto e vírgula ou um por linha.' },
    {
      type: 'segmented',
      key: 'mode',
      label: 'No lugar do som',
      options: [
        { value: 'silence', label: 'Silêncio' },
        { value: 'beep', label: 'Bip' },
      ],
    },
  ],
  caveat: 'A imagem é copiada sem refazer.',
  validate(options, files) {
    const problem = needsSound(options, files)
    if (problem) return problem
    const result = parseTimeRanges(options.ranges, files[0]?.info?.duration ?? 0)
    return result.ok ? null : result.message
  },
  action: 'Silenciar trechos',
  busyLabel: 'Silenciando',
  doneLabel: 'Trechos silenciados',
  run: single('silenciado', (file, options, call, info) => {
    const result = parseTimeRanges(options.ranges, info.duration)
    if (!result.ok) throw new UserError(result.message)
    return runMedia('silenceParts', { file, ranges: result.ranges, mode: options.mode }, call)
  }),
}

/* FPS e bitrate */

interface BitrateOptions {
  frameRate: '0' | '60' | '30' | '25' | '24' | '15'
  custom: boolean
  bitrate: number
}

export const bitrate: ToolDefinition<BitrateOptions, VideoToolInfo> = {
  id: 'video-bitrate',
  lead: 'Escolha os quadros por segundo e a taxa de bits do vídeo.',
  input: videoInput(),
  inspect: inspectVideo,
  Workspace: PlayerWorkspace,
  defaults: { frameRate: '30', custom: false, bitrate: 2500 },
  fields: ({ options, files: [item] }) => {
    const info = item?.info
    const mb = info && options.custom ? ((options.bitrate * 1000 + (info.hasAudio ? 128_000 : 0)) * info.duration) / 8 / 1024 / 1024 : null
    return [
      ...(info ? [{ type: 'note' as const, text: `Original: ${info.frameRate.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} quadros por segundo e ${Math.round(info.bitrate / 1000).toLocaleString('pt-BR')} kbit/s.` }] : []),
      {
        type: 'select',
        key: 'frameRate',
        label: 'Quadros por segundo',
        options: [
          { value: '0', label: 'Manter' },
          { value: '60', label: '60' },
          { value: '30', label: '30' },
          { value: '25', label: '25' },
          { value: '24', label: '24 (cinema)' },
          { value: '15', label: '15 (menor)' },
        ],
        hint: 'Aumentar repete quadros: não deixa mais fluido.',
      },
      { type: 'toggle', key: 'custom', label: 'Escolher a taxa de bits', hint: 'Desligado, a taxa acompanha a qualidade do original.' },
      { type: 'number', key: 'bitrate', label: 'Taxa do vídeo', min: 100, max: 50000, unit: 'kbit/s', when: (o) => o.custom, hint: mb === null ? undefined : `Cerca de ${mb.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB.` },
    ]
  },
  validate: (o) => (o.frameRate === '0' && !o.custom ? 'Mude os quadros por segundo ou a taxa.' : null),
  action: 'Aplicar',
  busyLabel: 'Refazendo o vídeo',
  doneLabel: 'Vídeo pronto',
  async run(context) {
    const result = await single<BitrateOptions>('fps', (file, o, call) => runMedia('changeBitrate', { file, frameRate: o.frameRate === '0' ? null : Number(o.frameRate), bitrate: o.custom ? o.bitrate * 1000 : null }, call))(context)
    return { ...result, beforeBytes: firstItem(context.files).file.size }
  },
}
