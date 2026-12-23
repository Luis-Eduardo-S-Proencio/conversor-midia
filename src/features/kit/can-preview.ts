import type { OutputFile } from './types'

/** O arquivo aparece na tela (imagem, vídeo, áudio ou PDF); os outros mostram só o cartão com nome e tamanho. */
export const canPreview = (file: OutputFile) => /^(image|video|audio)\//.test(file.blob.type) || file.blob.type === 'application/pdf'
