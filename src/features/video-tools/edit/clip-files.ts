import type { VideoClip } from '../../../core/video/clips'
import type { VideoInfo } from '../../../workers/video-protocol'

/** Um vídeo aberto no editor: o que o projeto guarda dele, o arquivo e o que o Worker disse ao abri-lo. */
export interface ClipFile {
  clip: VideoClip
  file: File
  info: VideoInfo
}

/** O que o projeto guarda de um vídeo aberto (o identificador é o do arquivo na lista). */
export const clipOf = (id: string, file: File, info: VideoInfo): VideoClip => ({ id, name: file.name, duration: info.duration, width: info.width, height: info.height, hasAudio: info.hasAudio })
