import { isPdf } from './document/signature'
import { readAscii } from './image/bytes'
import { detectImageType } from './image/signature'
import { detectCompound } from './office/legacy/compound'
import { utf16Of } from './text-encoding'
import { detectVideoType } from './video/signature'

/** O que um arquivo é de verdade, pelo conteúdo. */
export type FileKind =
  | 'pdf'
  | 'docx'
  | 'xlsx'
  /** A planilha binária do Excel: um pacote sem XML, que ninguém abre aqui. */
  | 'xlsb'
  | 'pptx'
  | 'doc'
  | 'xls'
  | 'ppt'
  | 'zip'
  /** Documento do Office com senha para abrir (de qualquer versão). */
  | 'locked-office'
  /** Outro arquivo no formato antigo do Office, que ninguém abre aqui (Publisher, mensagem do Outlook...). */
  | 'legacy-office'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'avif'
  | 'heic'
  | 'tiff'
  | 'svg'
  | 'mp4'
  | 'mov'
  | 'webm'
  | 'mkv'
  | 'avi'
  | 'mp3'
  | 'wav'
  | 'ogg'
  | 'flac'
  | 'm4a'
  | 'aac'
  | 'srt'
  | 'vtt'
  | 'unknown'

interface KindInfo {
  label: string
  /** Filtro do seletor do sistema (o conteúdo é conferido depois). */
  accept: string
}

const OFFICE_TYPE = 'application/vnd.openxmlformats-officedocument'

export const FILE_KINDS: Record<FileKind, KindInfo> = {
  pdf: { label: 'PDF', accept: 'application/pdf,.pdf' },
  docx: { label: 'DOCX', accept: `.docx,${OFFICE_TYPE}.wordprocessingml.document` },
  xlsx: { label: 'XLSX', accept: `.xlsx,${OFFICE_TYPE}.spreadsheetml.sheet` },
  xlsb: { label: 'XLSB', accept: '' },
  pptx: { label: 'PPTX', accept: `.pptx,${OFFICE_TYPE}.presentationml.presentation` },
  doc: { label: 'DOC', accept: '.doc,application/msword' },
  xls: { label: 'XLS', accept: '.xls,application/vnd.ms-excel' },
  ppt: { label: 'PPT', accept: '.ppt,application/vnd.ms-powerpoint' },
  zip: { label: 'ZIP', accept: '.zip,application/zip' },
  'locked-office': { label: 'Office com senha', accept: '' },
  'legacy-office': { label: 'Office antigo', accept: '' },
  jpeg: { label: 'JPG', accept: 'image/jpeg' },
  png: { label: 'PNG', accept: 'image/png' },
  webp: { label: 'WEBP', accept: 'image/webp' },
  gif: { label: 'GIF', accept: 'image/gif' },
  bmp: { label: 'BMP', accept: 'image/bmp' },
  avif: { label: 'AVIF', accept: 'image/avif' },
  heic: { label: 'HEIC', accept: 'image/heic,image/heif,.heic,.heif' },
  tiff: { label: 'TIFF', accept: 'image/tiff,.tif,.tiff' },
  svg: { label: 'SVG', accept: '.svg' },
  mp4: { label: 'MP4', accept: 'video/mp4' },
  mov: { label: 'MOV', accept: 'video/quicktime,.mov' },
  webm: { label: 'WEBM', accept: 'video/webm' },
  mkv: { label: 'MKV', accept: 'video/x-matroska,.mkv' },
  avi: { label: 'AVI', accept: '.avi' },
  mp3: { label: 'MP3', accept: 'audio/mpeg,.mp3' },
  wav: { label: 'WAV', accept: 'audio/wav,.wav' },
  ogg: { label: 'OGG', accept: 'audio/ogg,.ogg,.opus' },
  flac: { label: 'FLAC', accept: 'audio/flac,.flac' },
  m4a: { label: 'M4A', accept: 'audio/mp4,audio/x-m4a,.m4a' },
  aac: { label: 'AAC', accept: 'audio/aac,.aac' },
  srt: { label: 'SRT', accept: '.srt' },
  vtt: { label: 'VTT', accept: '.vtt' },
  unknown: { label: 'desconhecido', accept: '' },
}

const HEAD_BYTES = 4096
/** Os nomes de dentro do ZIP ficam no fim do arquivo. */
const TAIL_BYTES = 256 * 1024

function zipKind(names: string): FileKind {
  if (names.includes('word/document.xml')) return 'docx'
  if (names.includes('xl/workbook.xml')) return 'xlsx'
  if (names.includes('xl/workbook.bin')) return 'xlsb'
  if (names.includes('ppt/presentation.xml')) return 'pptx'
  return 'zip'
}

const OTHER_IMAGES: Record<string, FileKind> = { GIF: 'gif', BMP: 'bmp', AVIF: 'avif', HEIC: 'heic', TIFF: 'tiff', SVG: 'svg' }

/** Quadro de som MPEG (MP3, AAC ADTS): o sincronismo e os campos que não podem ter qualquer valor. */
function mpegAudio(bytes: Uint8Array): FileKind | null {
  const [a = 0, b = 0, c = 0] = bytes
  if (a !== 0xff || (b & 0xe0) !== 0xe0) return null
  if ((b & 0x06) === 0) return (b & 0xf6) === 0xf0 ? 'aac' : null
  return (b & 0x18) !== 0x08 && c >> 4 !== 0xf && ((c >> 2) & 3) !== 3 ? 'mp3' : null
}

function textKind(bytes: Uint8Array): FileKind {
  const text = new TextDecoder(utf16Of(bytes) ?? 'utf-8').decode(bytes.subarray(0, 2048)).trimStart()
  if (text.startsWith('WEBVTT')) return 'vtt'
  return /^\d+\s*\r?\n\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(text) ? 'srt' : 'unknown'
}

/** Pelos primeiros bytes; `names` são os nomes guardados no fim do ZIP, quando é um. */
export function kindFromBytes(bytes: Uint8Array, names = ''): FileKind {
  if (readAscii(bytes, 0, 2) === 'PK' && (bytes[2] === 3 || bytes[2] === 5)) return zipKind(names + readAscii(bytes, 0, bytes.length))
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return 'legacy-office'
  const head = readAscii(bytes, 0, 4)
  if (head === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') return 'wav'
  if (head === 'RIFF' && readAscii(bytes, 8, 4) === 'AVI ') return 'avi'
  if (head === 'OggS') return 'ogg'
  if (head === 'fLaC') return 'flac'
  if (readAscii(bytes, 4, 4) === 'ftyp' && /^(M4A |M4B |F4A )/.test(readAscii(bytes, 8, 4))) return 'm4a'
  const image = detectImageType(bytes)
  if (image.kind === 'supported') return image.format
  const other = image.kind === 'unsupported' ? OTHER_IMAGES[image.name] : undefined
  if (other) return other
  const video = detectVideoType(bytes)
  if (video.kind === 'supported') return video.format
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'mkv'
  if (isPdf(bytes)) return 'pdf'
  if (readAscii(bytes, 0, 3) === 'ID3') return 'mp3'
  // A marca do UTF-16 (FF FE) também serviria de começo a um quadro de MP3: o texto é conferido antes.
  const text = utf16Of(bytes) ? textKind(bytes) : 'unknown'
  return text === 'unknown' ? (mpegAudio(bytes) ?? textKind(bytes)) : text
}

/**
 * Os gravadores de celular salvam o M4A com a marca de um MP4 comum (e a gravação antiga, em 3GP): por dentro, os dois
 * são iguais, e só o nome e o tipo dizem que é áudio. A única dúvida que o conteúdo não resolve.
 */
const saysAudio = (file: Blob): boolean => file.type.startsWith('audio/') || (file instanceof File && /\.(m4a|m4b)$/i.test(file.name))

/** Tipo do arquivo pelo conteúdo, nunca pela extensão. */
export async function detectFileKind(file: Blob): Promise<FileKind> {
  const bytes = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer())
  if (readAscii(bytes, 0, 2) !== 'PK') {
    const kind = kindFromBytes(bytes)
    // Word, Excel e PowerPoint de 97 a 2003 começam igual: quem diz qual é são os nomes de dentro.
    if (kind === 'mp4' && saysAudio(file)) return 'm4a'
    return kind === 'legacy-office' ? detectCompound(file) : kind
  }
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - TAIL_BYTES)).arrayBuffer())
  return kindFromBytes(bytes, new TextDecoder('latin1').decode(tail))
}

export const IMAGE_KINDS: readonly FileKind[] = ['jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'bmp', 'tiff']
export const VIDEO_KINDS: readonly FileKind[] = ['mp4', 'mov', 'webm']
export const AUDIO_KINDS: readonly FileKind[] = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac']
/** Cada programa do Office: o formato de 97 a 2003 e o atual. */
export const WORD_KINDS: readonly FileKind[] = ['doc', 'docx']
export const EXCEL_KINDS: readonly FileKind[] = ['xls', 'xlsx']
export const POWERPOINT_KINDS: readonly FileKind[] = ['ppt', 'pptx']
export const OFFICE_KINDS: readonly FileKind[] = [...WORD_KINDS, ...EXCEL_KINDS, ...POWERPOINT_KINDS]

export const acceptOf = (kinds: readonly FileKind[]): string => kinds.map((kind) => FILE_KINDS[kind].accept).filter(Boolean).join(',')

/**
 * Filtro do seletor para escolher um áudio. `audio/*` primeiro: o Android então oferece o gravador e os aplicativos de
 * música, e não esconde a gravação que ele registra com outro tipo.
 */
export const AUDIO_ACCEPT = `audio/*,${acceptOf(AUDIO_KINDS)}`

/** "JPG, PNG ou WEBP". */
export function kindList(kinds: readonly FileKind[]): string {
  const labels = kinds.map((kind) => FILE_KINDS[kind].label)
  return labels.length < 2 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} ou ${labels.at(-1)}`
}
