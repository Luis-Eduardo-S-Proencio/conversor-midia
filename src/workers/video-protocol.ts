import type { AudioFormat } from '../core/video/audio'
import type { TrackAction, VideoMode } from '../core/video/convert'
import type { VideoFormat } from '../core/video/formats'
import type { VideoFrame } from '../core/video/frame'
import type { VideoLook } from '../core/video/look'
import type { GifFrameRate } from '../core/video/gif'
import type { VideoErrorCode } from '../core/video/messages'
import type { RenderSound } from '../core/video/project'
import type { Piece } from '../core/video/timeline'

/* Tarefas que o Worker de vídeo executa. O vídeo resultante sai no mesmo formato do original, menos ao converter. */

/** Abre o vídeo: formato, duração, medidas e o que este navegador consegue fazer com ele. */
export interface InspectJob {
  kind: 'inspect'
  file: Blob
  /** Confere também se o codificador respeita a taxa pedida (só o comprimir precisa; leva uma fração de segundo). */
  checkSizeControl?: boolean
}

/**
 * Grava o Editar vídeo de uma vez (um arquivo; a divisão em partes pede um por parte), a partir dos vídeos abertos
 * (`files`, na ordem da fila do original, core/video/clips): os pedaços na ordem em que tocam, cada um com a própria
 * velocidade, de trás para a frente ou parado num quadro; o que se desenha (textos, cor, imagens, legendas, marca
 * d'água); o enquadramento; e o som (o do vídeo, sem ele, mudo em trechos, com um som novo). Um trecho só, na
 * velocidade normal e sem nada desenhado nem enquadrado, copia a imagem sem refazer; com algo desenhado e o som como
 * está, copia o som (`saveMode` em core/video/project). Sai no formato do primeiro vídeo que toca.
 */
export interface RenderJob {
  kind: 'render'
  files: Blob[]
  pieces: Piece[]
  look?: VideoLook
  frame?: VideoFrame
  sound: RenderSound
}

/**
 * Imagens (JPG ou PNG) do vídeo editado em momentos dele (`times`, em segundos do vídeo editado), com tudo o que se
 * desenha e o enquadramento: Extrair quadros e a capa (Criar miniatura). `side` limita o maior lado (0: o do vídeo).
 */
export interface FramesJob {
  kind: 'frames'
  files: Blob[]
  pieces: Piece[]
  look?: VideoLook
  frame?: VideoFrame
  times: number[]
  format: 'jpeg' | 'png'
  side: number
}

/**
 * Cópia leve de um trecho, já de trás para a frente, com o som também
 * invertido: é o que a prévia toca nos pedaços ao contrário. MP4 (H.264 e AAC) quando o navegador gera; senão,
 * WEBM (VP9 ou VP8 e Opus), como no Firefox, que não gera AAC.
 */
export interface ReversePreviewJob {
  kind: 'reverse-preview'
  file: Blob
  start: number
  end: number
}

/**
 * Refaz o vídeo nas medidas (pares, como ele aparece, nunca maiores que as dele) e na taxa de bits pedidas;
 * o som é copiado. Serve a todos os modos do Comprimir vídeo (nível, até X MB, resolução e avançado).
 */
export interface CompressJob {
  kind: 'compress'
  file: Blob
  width: number
  height: number
  /** Taxa do vídeo, em bits por segundo. */
  bitrate: number
  /** Quadros por segundo do resultado (um de `COMPRESS_FRAME_RATES`, no modo Avançado); sem ele, os do original. */
  frameRate?: number
}

/**
 * Salva só o som, no formato pedido. Quando o formato comporta o som original (AAC em M4A, Opus em WEBM),
 * ele é copiado sem refazer; senão, é refeito (M4A em AAC, MP3).
 */
export interface ExtractAudioJob {
  kind: 'extract-audio'
  file: Blob
  format: AudioFormat
}

/**
 * Troca o formato do arquivo (MP4, MOV, WEBM ou MKV, diferente do original). O que o formato novo comporta é
 * copiado sem refazer; o resto é refeito (H.264 e AAC no MP4 e no MOV, VP9 e Opus no WEBM), pelas regras de
 * `core/video/convert.ts`.
 */
export interface ConvertJob {
  kind: 'convert'
  file: Blob
  format: VideoFormat
  /** Só muda algo para HEVC indo para MP4, MOV ou MKV: "fast" copia o HEVC; "compatible" o refaz em H.264. */
  mode: VideoMode
  /** Taxa do vídeo, em bits por segundo, usada se ele for refeito. */
  bitrate: number
  /** Taxa do som, em bits por segundo, usada se ele for refeito. */
  audioBitrate: number
}

/**
 * GIF animado de um trecho (em segundos, de no máximo `MAX_GIF_SECONDS`), nas medidas pedidas (nunca maiores
 * que as do vídeo, como ele aparece) e com `fps` quadros por segundo. Sem som: o GIF não tem.
 */
export interface GifJob {
  kind: 'gif'
  file: Blob
  start: number
  end: number
  width: number
  height: number
  fps: GifFrameRate
}

/**
 * Miniaturas para a barra do editor: `count` quadros espalhados por igual pelo vídeo (o do meio de cada
 * parte), lado a lado numa imagem só (JPG), com `height` pixels de altura e a proporção do vídeo.
 */
export interface ThumbnailsJob {
  kind: 'thumbnails'
  file: Blob
  count: number
  height: number
}

export type VideoJob = InspectJob | RenderJob | FramesJob | ReversePreviewJob | CompressJob | ExtractAudioJob | ConvertJob | GifJob | ThumbnailsJob

/** Tarefas que geram um arquivo de vídeo ou de som (todas menos abrir, as miniaturas, a prévia invertida e os quadros). */
export type ProcessingJob = Exclude<VideoJob, InspectJob | ThumbnailsJob | ReversePreviewJob | FramesJob>

/* Resultados, um por tipo de tarefa. */

export interface VideoInfo {
  format: VideoFormat
  /** Em segundos; num arquivo incompleto, só o que dá para ler. */
  duration: number
  /** Só num arquivo incompleto (ex.: um envio que parou no meio): a duração que o cabeçalho dele anuncia. */
  declaredDuration?: number
  /** Medidas do quadro como ele aparece: rotação e proporção de pixel já aplicadas. */
  width: number
  height: number
  /** Quadros por segundo, pela média dos primeiros quadros (mostrado no Comprimir › Avançado). */
  frameRate: number
  /** Codec do vídeo como o Mediabunny o nomeia ("avc", "hevc", "vp9"...). */
  codec: string
  hasAudio: boolean
  /** Taxa média do som, em bits por segundo (`null` sem som): entra na estimativa do tamanho comprimido. */
  audioBitrate: number | null
  /** O navegador decodifica o vídeo e codifica o resultado: sem isso, só dá para copiar (corte rápido). */
  canTranscodeVideo: boolean
  /** O navegador decodifica o vídeo (ler os quadros basta para criar GIF). */
  canDecodeVideo: boolean
  /**
   * O navegador decodifica o som e o codifica no formato de som do arquivo (AAC no MP4, no MOV e no MKV, Opus
   * no WEBM); sempre verdadeiro sem som. Recodificam o som: remover partes e o corte exato de WEBM.
   */
  canTranscodeAudio: boolean
  /** Codec do som como o Mediabunny o nomeia ("aac", "opus", "pcm-s16"...); `null` sem som. */
  audioCodec: string | null
  /** O navegador decodifica o som (falso sem som): é preciso para refazê-lo em outro formato. */
  canDecodeAudio: boolean
  /** O navegador decodifica o som e gera AAC (extrair em M4A refeito). O Firefox não gera AAC. */
  canEncodeAac: boolean
  /**
   * O navegador gera o som do formato do arquivo (AAC no MP4, no MOV e no MKV, Opus no WEBM), mesmo sem som no
   * vídeo: é o que o Editar vídeo precisa para pôr um som novo ou refazer o som.
   */
  canEncodeSound: boolean
  /** O navegador decodifica o som e roda o codificador próprio de MP3 (WebAssembly). */
  canEncodeMp3: boolean
  /** Tem rotação gravada (ex.: celular em pé). O WEBM e o MKV não a guardam: converter para eles refaz o vídeo. */
  rotated: boolean
  /**
   * Para cada formato, se o navegador consegue refazer o vídeo e o som nos codecs dele (H.264 e AAC no MP4,
   * no MOV e no MKV, VP9 e Opus no WEBM): é o que o Converter vídeo precisa quando não dá para copiar. Som: falso sem som.
   */
  reencodable: Record<VideoFormat, { video: boolean; audio: boolean }>
  /** Há mais de uma faixa de vídeo ou de áudio: o resultado fica só com as principais. */
  extraTracks: boolean
  /**
   * O codificador deste navegador gera arquivos menores quando a taxa pedida é menor (o do Firefox,
   * ao menos no Playwright, ignora a taxa no H.264). Só vem quando pedido em `checkSizeControl`.
   */
  controlsSize?: boolean
  /**
   * A menor taxa (bits por segundo, nas medidas do original) a que o codificador chegou num trecho deste vídeo,
   * quando não alcança a pedida: imagem com muito granulado ou ruído. Só vem com `checkSizeControl`.
   */
  minVideoBitrate?: number
}

export interface InspectOutput {
  kind: 'inspect'
  info: VideoInfo
}

export interface RenderOutput {
  kind: 'render'
  blob: Blob
  /** A imagem foi copiada sem refazer. */
  copied: boolean
}

export interface FramesOutput {
  kind: 'frames'
  /** Na ordem pedida; um momento que não pôde ser lido fica de fora. */
  images: { blob: Blob; time: number }[]
  /** Medidas das imagens, em pixels. */
  width: number
  height: number
}

export interface ReversePreviewOutput {
  kind: 'reverse-preview'
  blob: Blob
}

export interface CompressOutput {
  kind: 'compress'
  blob: Blob
}

export interface ExtractAudioOutput {
  kind: 'extract-audio'
  blob: Blob
  /** O som foi copiado como estava, sem refazer. */
  copied: boolean
}

export interface ConvertOutput {
  kind: 'convert'
  blob: Blob
  video: TrackAction
  /** `null` sem som. */
  audio: TrackAction | null
}

export interface GifOutput {
  kind: 'gif'
  blob: Blob
  /** Quadros gravados. */
  frames: number
}

export interface ThumbnailsOutput {
  kind: 'thumbnails'
  /** As miniaturas lado a lado, da primeira à última. */
  blob: Blob
  count: number
  /** Medidas de cada miniatura, em pixels. */
  width: number
  height: number
}

export type VideoJobOutput =
  | InspectOutput
  | RenderOutput
  | FramesOutput
  | ReversePreviewOutput
  | CompressOutput
  | ExtractAudioOutput
  | ConvertOutput
  | GifOutput
  | ThumbnailsOutput

export type VideoOutputFor<J extends VideoJob> = Extract<VideoJobOutput, { kind: J['kind'] }>

/* Mensagens trocadas com o Worker: todo pedido termina com uma resposta de sucesso ou de erro. */

export type VideoWorkerRequest = VideoJob & { id: number }

export type VideoWorkerResponse =
  /** De 0 a 1, enquanto processa. */
  | { id: number; type: 'progress'; value: number }
  | { id: number; type: 'done'; output: VideoJobOutput }
  | { id: number; type: 'error'; code: VideoErrorCode }
