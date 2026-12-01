/** Worker das ferramentas de som e de vídeo do kit (Mediabunny): cada tarefa está num módulo de `media/`. */
import * as audio from './media/audio-tasks'
import * as video from './media/video-tasks'
import { serveTasks } from './rpc-host'

const tasks = {
  inspectAudio: audio.inspectAudio,
  peaks: audio.peaks,
  convertAudio: audio.convertAudio,
  trimAudio: audio.trimAudio,
  joinAudio: audio.joinAudio,
  splitAudio: audio.splitAudio,
  changeVolume: audio.changeVolume,
  changeSpeed: audio.changeSpeed,
  removeSilence: audio.removeSilence,
  denoise: audio.denoise,
  inspectVideo: video.inspectVideo,
  aspect: video.aspect,
  rotate: video.rotate,
  watermark: video.watermark,
  subtitles: video.subtitles,
  mute: video.mute,
  addAudio: video.addAudio,
  silenceParts: video.silenceParts,
  changeBitrate: video.changeBitrate,
  joinVideos: video.joinVideos,
  reverse: video.reverse,
  freeze: video.freeze,
  frames: video.frames,
}

export type MediaTasks = typeof tasks

serveTasks(tasks)
