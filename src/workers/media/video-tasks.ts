/** Abrir um vídeo para os utilitários (Informações do arquivo): formato, duração, medidas, som, quadros e taxa. */
import { BlobSource, Input, MP4, QTFF, WEBM, type InputAudioTrack, type InputVideoTrack } from 'mediabunny'
import { UserError } from '../../core/user-error'
import type { VideoFormat } from '../../core/video/formats'

interface OpenedVideo {
  input: Input
  format: VideoFormat
  video: InputVideoTrack
  audio: InputAudioTrack | null
  duration: number
  width: number
  height: number
  bytes: number
}

export interface VideoToolInfo {
  duration: number
  width: number
  height: number
  hasAudio: boolean
  frameRate: number
  bitrate: number
  format: VideoFormat
}

async function openVideo(file: Blob): Promise<OpenedVideo> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] })
  try {
    const container = await input.getFormat()
    // Sem faixa nenhuma, o índice do arquivo falta ou está danificado.
    if ((await input.getTracks()).length === 0) throw new Error('Sem faixas')
    const video = await input.getPrimaryVideoTrack()
    if (!video) throw new UserError('Não há vídeo neste arquivo.')
    const audio = await input.getPrimaryAudioTrack()
    const width = await video.getSquarePixelWidth()
    const height = await video.getSquarePixelHeight()
    const upright = (await video.getRotation()) % 180 === 0
    return {
      input,
      format: container === QTFF ? 'mov' : container === WEBM ? 'webm' : 'mp4',
      video,
      audio,
      duration: await input.computeDuration(),
      width: upright ? width : height,
      height: upright ? height : width,
      bytes: file.size,
    }
  } catch (error) {
    input.dispose()
    if (error instanceof UserError) throw error
    if (import.meta.env.DEV) console.warn(error)
    throw new UserError('Não foi possível ler o vídeo. O arquivo pode estar corrompido ou incompleto.')
  }
}

async function withVideo<T>(file: Blob, work: (opened: OpenedVideo) => Promise<T>): Promise<T> {
  const opened = await openVideo(file)
  try {
    return await work(opened)
  } finally {
    opened.input.dispose()
  }
}

interface FileInput {
  file: Blob
}

export const inspectVideo = ({ file }: FileInput): Promise<VideoToolInfo> =>
  withVideo(file, async ({ duration, width, height, audio, video, bytes, format }) => {
    const stats = await video.computePacketStats(120)
    return { duration, width, height, hasAudio: audio !== null, frameRate: Math.round(stats.averagePacketRate * 100) / 100, bitrate: duration > 0 ? (bytes * 8) / duration : 0, format }
  })
