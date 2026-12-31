import { COMMON_VIDEO_INPUT } from './formats'
import { formatDuration } from './time'
import type { NonVideoCategory } from './signature'

/** Por que um vídeo foi recusado antes de abri-lo. */
export type VideoRejectionReason =
  | { code: 'empty' }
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
  'damaged',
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
    case 'unsupported-format':
      if (reason.category === 'image') return `Este arquivo é uma imagem (${reason.formatName}). ${choose}`
      if (reason.category === 'audio') return `Este arquivo contém apenas áudio (${reason.formatName}). ${choose}`
      return reason.formatName ? `${reason.formatName} não é aceito. Use ${accepted}.` : `Não foi possível abrir o arquivo: ele pode estar danificado ou não ser um vídeo. Use ${accepted}.`
  }
}

/** O arquivo não veio inteiro (um envio que parou no meio): quanto dele dá para usar; `null` quando está completo. */
export function incompleteNotice({ duration, declaredDuration }: { duration: number; declaredDuration?: number }, name = 'Este arquivo'): string | null {
  if (declaredDuration === undefined) return null
  // O que dá para usar, como na linha do arquivo (segundos completos); a anunciada, arredondada (9,98 s são 0:10).
  const usable = formatDuration(Math.max(1, duration))
  return `${name} está incompleto: apenas os primeiros ${usable} de ${formatDuration(Math.round(declaredDuration))} podem ser usados. Se possível, use outra cópia do vídeo.`
}

const ERROR_MESSAGES: Record<VideoErrorCode, string> = {
  'read-failed': 'Não foi possível ler o vídeo. O arquivo pode estar corrompido ou incompleto.',
  'no-video': 'Não há vídeo neste arquivo.',
  'no-audio': 'Este vídeo não tem áudio para extrair. Escolha um vídeo com áudio.',
  'codec-unsupported': 'Este vídeo usa um formato de compressão que a ferramenta não consegue ler.',
  'decode-unsupported': 'Este navegador não consegue decodificar este vídeo. Use o Chrome, o Edge ou o Safari.',
  'encode-unsupported': 'Este navegador não consegue gerar o vídeo. Use o Chrome, o Edge ou o Firefox.',
  'audio-encode-unsupported': 'Este navegador não consegue gerar o áudio deste vídeo. Use o Chrome, o Edge ou o Safari.',
  'music-unreadable': 'Não foi possível ler o áudio escolhido. O arquivo pode estar corrompido, ou este navegador não lê esse formato. Escolha outro arquivo de áudio.',
  damaged: 'Uma parte deste arquivo está danificada, e não é possível ler a imagem ou o áudio dela. Use outra cópia do vídeo.',
  memory: 'Este aparelho não tem memória suficiente para processar este vídeo. Tente em um computador ou com um vídeo menor.',
  'worker-failed': 'O processamento foi interrompido inesperadamente. Tente novamente.',
  unexpected: 'Ocorreu um erro ao processar o vídeo. Tente novamente.',
}

export function videoErrorMessage(code: VideoErrorCode, accepted = COMMON_VIDEO_INPUT.labels): string {
  return code === 'no-video' ? `${ERROR_MESSAGES[code]} Escolha um vídeo ${accepted}.` : ERROR_MESSAGES[code]
}
