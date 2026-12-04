import { AUDIO_KINDS, FILE_KINDS, IMAGE_KINDS, VIDEO_KINDS, kindFromBytes, type FileKind } from './file-kind'

/** O que o Media Tools sabe abrir: imagem, vídeo, documento (PDF e Office) ou som. */
export type MediaKind = 'image' | 'video' | 'document' | 'audio'

/** Bytes do começo do arquivo que bastam para reconhecer imagem, vídeo, som ou PDF. */
export const MEDIA_SIGNATURE_BYTES = 4096

const DOCUMENT_KINDS: readonly FileKind[] = ['pdf', 'docx', 'xlsx', 'pptx']

/** Vídeo que só algumas ferramentas abrem (Converter, Comprimir e Criar GIF): o catálogo diz quais (`opens`). */
const SOME_VIDEO_KINDS: readonly FileKind[] = ['mkv']

/** A que grupo de ferramentas pertence um arquivo; `null` quando nenhuma o abre. */
export function mediaKindOf(kind: FileKind): MediaKind | null {
  if (IMAGE_KINDS.includes(kind)) return 'image'
  if (VIDEO_KINDS.includes(kind) || SOME_VIDEO_KINDS.includes(kind)) return 'video'
  if (AUDIO_KINDS.includes(kind)) return 'audio'
  return DOCUMENT_KINDS.includes(kind) ? 'document' : null
}

/**
 * Arquivo que alguma ferramenta abre, pelo conteúdo (nunca pela extensão nem pelo tipo informado);
 * `null` para todo o resto. Só encaminha o arquivo: a ferramenta escolhida faz a validação completa.
 */
export const detectMediaKind = (bytes: Uint8Array): MediaKind | null => mediaKindOf(kindFromBytes(bytes))

export interface DetectedMedia {
  kind: MediaKind
  fileKind: FileKind
  /** Nome do formato para mostrar ("JPG", "MP4"). */
  formatLabel: string
}

export function describeMedia(fileKind: FileKind): DetectedMedia | null {
  const kind = mediaKindOf(fileKind)
  return kind && { kind, fileKind, formatLabel: FILE_KINDS[fileKind].label }
}

/** Tipo e formato pelo conteúdo, com o nome do formato para mostrar. */
export const detectMedia = (bytes: Uint8Array): DetectedMedia | null => describeMedia(kindFromBytes(bytes))

export interface ChosenMedia {
  name: string
  kind: MediaKind | null
  fileKind?: FileKind
}

export type OpeningPlan = { ok: true; kind: MediaKind; count: number } | { ok: false; message: string }

const MIXED = 'Escolha arquivos de um tipo só: cada ferramenta trabalha com imagens, vídeos, sons ou documentos.'

/**
 * Decide o que fazer com os arquivos escolhidos no Início: vários do mesmo tipo seguem juntos (as ferramentas
 * de unir e de lote os recebem). Misturar não dá: cada ferramenta é de um tipo.
 */
export function planOpening(chosen: readonly ChosenMedia[]): OpeningPlan {
  const [first] = chosen
  if (!first) return { ok: false, message: 'Nenhum arquivo foi escolhido.' }
  const unknown = chosen.find((item) => item.kind === null)
  if (unknown) {
    return {
      ok: false,
      message: `"${unknown.name}" não é de um formato que o Media Tools abre. Escolha uma imagem, um vídeo, um áudio, um PDF ou um documento do Word, Excel ou PowerPoint (DOCX, XLSX, PPTX).`,
    }
  }
  if (!first.kind || chosen.some((item) => item.kind !== first.kind)) return { ok: false, message: MIXED }
  const office = chosen.some((item) => item.fileKind !== undefined && item.fileKind !== 'pdf')
  if (first.kind === 'document' && chosen.length > 1 && office) return { ok: false, message: 'Documentos do Word, Excel e PowerPoint são abertos um de cada vez.' }
  return { ok: true, kind: first.kind, count: chosen.length }
}
