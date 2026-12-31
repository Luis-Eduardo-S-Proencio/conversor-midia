/** Worker das ferramentas de som e de vídeo do kit (Mediabunny): cada tarefa está num módulo de `media/`. */
import { watchDecoders } from './decode-errors'
import * as audio from './media/audio-tasks'
import * as audioEdit from './media/render-audio'
import * as video from './media/video-tasks'
import { serveTasks } from './rpc-host'

const tasks = {
  inspectAudio: audio.inspectAudio,
  convertAudio: audio.convertAudio,
  audioLevels: audioEdit.audioLevels,
  noiseProfile: audioEdit.noiseProfile,
  renderAudio: audioEdit.renderAudio,
  openPreview: audioEdit.openPreview,
  readPreview: audioEdit.readPreview,
  inspectVideo: video.inspectVideo,
}

export type MediaTasks = typeof tasks

watchDecoders()
serveTasks(tasks)
