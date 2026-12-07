import { formatBytes } from '../format'
import { COMMON_VIDEO_INPUT } from './formats'
import type { NonVideoCategory } from './signature'

/** Por que um vídeo foi recusado antes de abri-lo. */
export type VideoRejectionReason =
  | { code: 'empty' }
  | { code: 'too-large'; maxBytes: number }
  | { code: 'unsupported-format'; formatName?: string; category?: NonVideoCategory }

/** Falhas ao abrir ou processar o vídeo, devolvidas pelo Worker. */
export const VIDEO_ERROR_CODES = [
  'read-failed',
  'no-video',
  'no-audio',
  'codec-unsupported',
  'decode-unsupported',
  'encode-unsupported',
  'audio-encode-unsupported',
  'music-unreadable',
  'memory',
  'worker-failed',
  'unexpected',
] as const

export type VideoErrorCode = (typeof VIDEO_ERROR_CODES)[number]

/**
 * `accepted`: os formatos que a ferramenta abre, para as mensagens ("MP4, MOV ou WEBM"; com MKV no Converter,
 * no Comprimir e no Criar GIF).
 */
export function videoRejectionMessage(reason: VideoRejectionReason, accepted = COMMON_VIDEO_INPUT.labels): string {
  const choose = `Escolha um vídeo ${accepted}.`
  switch (reason.code) {
    case 'empty':
      return 'O arquivo está vazio.'
    case 'too-large':
      return `O vídeo tem mais de ${formatBytes(reason.maxBytes)}, o limite por arquivo.`
    case 'unsupported-format':
      if (reason.category === 'image') return `Este arquivo é uma imagem (${reason.formatName}). ${choose}`
      if (reason.category === 'audio') return `Este arquivo é só áudio (${reason.formatName}). ${choose}`
      return reason.formatName ? `${reason.formatName} não é aceito. Use ${accepted}.` : `Não deu para abrir: o arquivo pode estar danificado ou não ser um vídeo. Use ${accepted}.`
  }
}

const ERROR_MESSAGES: Record<VideoErrorCode, string> = {
  'read-failed': 'Não foi possível ler o vídeo. O arquivo pode estar corrompido ou incompleto.',
  'no-video': 'Não há vídeo neste arquivo.',
  'no-audio': 'Este vídeo não tem som para extrair. Escolha um vídeo com som.',
  'codec-unsupported': 'Este vídeo usa um formato de compressão que a ferramenta não lê.',
  'decode-unsupported': 'Este navegador não consegue decodificar este vídeo. Tente em outro navegador, como o Chrome, o Edge ou o Safari.',
  'encode-unsupported': 'Este navegador não consegue gerar o vídeo. Tente em outro navegador, como o Chrome, o Edge ou o Firefox.',
  'audio-encode-unsupported': 'Este navegador não consegue gerar o som deste vídeo. Tente no Chrome, no Edge ou no Safari.',
  'music-unreadable': 'Não foi possível ler o som escolhido. Ele pode estar corrompido, ou este navegador não lê esse formato. Escolha outro arquivo de som.',
  memory: 'Este aparelho não tem memória suficiente para este vídeo. Tente em um computador ou com um vídeo menor.',
  'worker-failed': 'O processamento foi interrompido inesperadamente. Tente de novo.',
  unexpected: 'Algo deu errado ao processar o vídeo. Tente de novo.',
}

export function videoErrorMessage(code: VideoErrorCode, accepted = COMMON_VIDEO_INPUT.labels): string {
  return code === 'no-video' ? `${ERROR_MESSAGES[code]} Escolha um vídeo ${accepted}.` : ERROR_MESSAGES[code]
}
