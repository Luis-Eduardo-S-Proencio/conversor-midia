import type { GifFrameRate, GifSize } from '../../../core/video/gif'
import { PHONE_HOME } from '../../../pages/home/home-layout'
import type { VideoToolLabels } from '../shared/useVideoTool'

export const GIF_LABELS: VideoToolLabels = {
  action: 'Criar GIF',
  progress: 'Criando',
  done: 'criado',
  cancelled: 'Criação do GIF cancelada.',
  output: 'gif',
}

/** A tela do celular (o vídeo sobre a cor dele, tudo em um cartão embaixo): no celular, também deitado, e em janela estreita. */
export const CARD_LAYOUT = `(width < 48rem), ${PHONE_HOME}`

export const SIZE_NAMES: Record<GifSize, string> = { 320: 'Pequeno', 480: 'Médio', 640: 'Grande' }

export const RATE_NAMES: Record<GifFrameRate, string> = { 10: 'Normal', 15: 'Suave' }

/** Duração curta de ler: "5,0 s". */
export const secondsText = (seconds: number) => `${seconds.toFixed(1).replace('.', ',')} s`

/** O que convém saber antes de criar, no "?" da barra do alto. */
export const GIF_NOTE =
  'O GIF não tem áudio e usa no máximo 256 cores, por isso degradês, como o de um céu, podem aparecer em faixas. O arquivo costuma ser grande: para enviar por mensagem, um vídeo curto, criado no Editar vídeo, fica bem menor.'
