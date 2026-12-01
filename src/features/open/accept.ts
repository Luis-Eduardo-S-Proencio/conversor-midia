import { AUDIO_KINDS, IMAGE_KINDS, VIDEO_KINDS, acceptOf } from '../../core/file-kind'

/** Filtros do seletor do sistema; o tipo de verdade é conferido pelo conteúdo. */
export const IMAGE_ACCEPT = acceptOf(IMAGE_KINDS)
export const VIDEO_ACCEPT = acceptOf(VIDEO_KINDS)
export const AUDIO_ACCEPT = acceptOf(AUDIO_KINDS)
export const PDF_ACCEPT = acceptOf(['pdf'])
export const OPEN_ACCEPT = acceptOf([...IMAGE_KINDS, ...VIDEO_KINDS, ...AUDIO_KINDS, 'pdf', 'docx', 'xlsx', 'pptx'])
