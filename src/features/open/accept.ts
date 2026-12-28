import { AUDIO_KINDS, IMAGE_KINDS, OFFICE_KINDS, VIDEO_KINDS, acceptOf } from '../../core/file-kind'

/** Filtros do seletor do sistema; o tipo de verdade é conferido pelo conteúdo. */
export const IMAGE_ACCEPT = acceptOf(IMAGE_KINDS)
/** Com o MKV, que só algumas ferramentas de vídeo abrem (o painel "O que fazer" mostra só elas). */
export const VIDEO_ACCEPT = acceptOf([...VIDEO_KINDS, 'mkv'])
export { AUDIO_ACCEPT } from '../../core/file-kind'
export const PDF_ACCEPT = acceptOf(['pdf'])
export const OPEN_ACCEPT = acceptOf([...IMAGE_KINDS, ...VIDEO_KINDS, 'mkv', ...AUDIO_KINDS, 'pdf', ...OFFICE_KINDS])
