import { COMMON_VIDEO_INPUT, VIDEO_FORMATS, type VideoFormat } from './formats'
import type { VideoRejectionReason } from './messages'
import { detectVideoType } from './signature'

/** O início basta para o cabeçalho EBML e para os pacotes de TS. */
const SIGNATURE_BYTES = 4096

export type VideoCheck = { ok: true; format: VideoFormat } | { ok: false; reason: VideoRejectionReason }

const reject = (reason: VideoRejectionReason): VideoCheck => ({ ok: false, reason })

/**
 * Primeira barreira, antes de abrir o vídeo no Worker: vazio e formato pelo conteúdo. Sem limite de tamanho (decisão do
 * usuário em 11/12/2026: o aparelho decide até onde vai). Lê só o início do arquivo; a leitura completa (faixas,
 * duração, codecs) fica com o Worker. `formats`: os que a ferramenta abre (o MKV só em algumas); os outros são
 * recusados pelo nome.
 */
export async function checkVideoFile(file: Blob, formats: readonly VideoFormat[] = COMMON_VIDEO_INPUT.formats): Promise<VideoCheck> {
  if (file.size === 0) return reject({ code: 'empty' })

  const bytes = new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer())
  const detected = detectVideoType(bytes)
  if (detected.kind === 'supported') {
    return formats.includes(detected.format) ? { ok: true, format: detected.format } : reject({ code: 'unsupported-format', formatName: VIDEO_FORMATS[detected.format].label })
  }
  if (detected.kind === 'unsupported') {
    return reject({ code: 'unsupported-format', formatName: detected.name, ...(detected.category && { category: detected.category }) })
  }
  return reject({ code: 'unsupported-format' })
}
