/**
 * Os arquivos do Transcrever áudio: o texto corrido (TXT) e as legendas (SRT e VTT), com "Pessoa 1:", "Pessoa 2:"
 * quando a pessoa pediu para separar quem fala. Funções puras, sem DOM.
 */
import { toMs, type Segment } from './transcript'

/** Pausa a partir da qual o texto corrido abre outro parágrafo. */
const PARAGRAPH_GAP = 2

export const speakerName = (speaker: number) => `Pessoa ${speaker}`

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Quantas pessoas falam no texto (0 quando não foram separadas). */
export const speakerCount = (segments: readonly Segment[]) => new Set(segments.flatMap((segment) => (segment.speaker === undefined ? [] : [segment.speaker]))).size

/** O texto corrido: um parágrafo a cada pausa de 2 s ou mais e a cada troca de quem fala, que abre o parágrafo com o nome. */
/** O modelo às vezes esquece o ponto da última frase do parágrafo. */
const ended = (text: string) => text.replace(/[\p{L}\p{N}]$/u, '$&.')

export function transcriptText(segments: readonly Segment[]): string {
  const paragraphs: Array<{ speaker?: number; texts: string[] }> = []
  let previous: Segment | undefined
  for (const segment of segments) {
    if (!previous || segment.start - previous.end >= PARAGRAPH_GAP || segment.speaker !== previous.speaker) paragraphs.push({ speaker: segment.speaker, texts: [] })
    paragraphs.at(-1)?.texts.push(segment.text)
    previous = segment
  }
  return paragraphs.map(({ speaker, texts }) => `${speaker === undefined ? '' : `${speakerName(speaker)}: `}${ended(texts.join(' '))}`).join('\n\n')
}

/** Uma legenda: até duas linhas de até 42 letras, o padrão de legibilidade das legendas de TV e streaming. */
export interface SubtitleCue {
  start: number
  end: number
  lines: string[]
  speaker?: number
}

export const LINE_CHARS = 42
const CUE_LINES = 2
/** Uma legenda some rápido demais abaixo disto. */
const MIN_CUE_SECONDS = 0.3

/** Quebra o texto em linhas de até `width` letras, sem partir palavras (uma palavra maior fica sozinha na linha). */
export function wrapWords(text: string, width = LINE_CHARS): string[] {
  const lines: string[] = []
  for (const word of tidy(text).split(' ')) {
    if (word === '') continue
    const current = lines.at(-1)
    if (current !== undefined && current.length + 1 + word.length <= width) lines[lines.length - 1] = `${current} ${word}`
    else lines.push(word)
  }
  return lines
}

/**
 * As legendas de cada trecho: o que não cabe em duas linhas vira várias legendas seguidas, com o tempo do trecho
 * repartido pelo número de letras de cada uma. Quando quem fala muda, a primeira legenda diz o nome, como na TV.
 */
export function subtitleCues(segments: readonly Segment[]): SubtitleCue[] {
  const cues: SubtitleCue[] = []
  let previousSpeaker: number | undefined
  for (const segment of segments) {
    const named = segment.speaker !== undefined && segment.speaker !== previousSpeaker
    previousSpeaker = segment.speaker
    const lines = wrapWords(named && segment.speaker !== undefined ? `${speakerName(segment.speaker)}: ${segment.text}` : segment.text)
    const groups: string[][] = []
    for (let index = 0; index < lines.length; index += CUE_LINES) groups.push(lines.slice(index, index + CUE_LINES))
    const letters = groups.map((group) => group.join(' ').length)
    const total = letters.reduce((sum, count) => sum + count, 0)
    const duration = Math.max(segment.end - segment.start, MIN_CUE_SECONDS * groups.length)
    let start = segment.start
    for (const [index, group] of groups.entries()) {
      const share = index === groups.length - 1 ? segment.start + duration - start : (duration * (letters[index] ?? 0)) / Math.max(1, total)
      const end = start + Math.max(share, MIN_CUE_SECONDS)
      cues.push({ start: toMs(start), end: toMs(end), lines: group, ...(segment.speaker === undefined ? {} : { speaker: segment.speaker }) })
      start = end
    }
  }
  // A duração mínima não pode cobrir a legenda seguinte: duas na tela ao mesmo tempo se embaralham.
  for (const [index, cue] of cues.entries()) {
    const next = cues[index + 1]
    if (next && cue.end > next.start) cue.end = Math.max(next.start, toMs(cue.start + 0.001))
  }
  return cues
}

const pad = (value: number, size: number) => String(value).padStart(size, '0')

/** "01:02:03,456" (SRT) ou "01:02:03.456" (VTT). */
export function subtitleTime(seconds: number, separator: ',' | '.'): string {
  const total = Math.max(0, Math.round(seconds * 1000))
  const hours = Math.floor(total / 3_600_000)
  const minutes = Math.floor(total / 60_000) % 60
  const rest = Math.floor(total / 1000) % 60
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(rest, 2)}${separator}${pad(total % 1000, 3)}`
}

/** A seta separa os tempos nos dois formatos: no texto, ela confundiria o leitor da legenda. */
const noArrow = (line: string) => line.replaceAll('-->', '->')

export function formatSrt(cues: readonly SubtitleCue[]): string {
  return cues.map((cue, index) => `${index + 1}\n${subtitleTime(cue.start, ',')} --> ${subtitleTime(cue.end, ',')}\n${cue.lines.map(noArrow).join('\n')}\n`).join('\n')
}

/** No WebVTT, `&`, `<` e `>` são marcação: no texto, entram como entidades. */
const vttText = (line: string) => noArrow(line).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** Com quem fala separado, cada legenda leva também a marca de voz do WebVTT (`<v Pessoa 1>`), que os leitores entendem. */
export function formatVtt(cues: readonly SubtitleCue[]): string {
  const body = cues
    .map((cue) => {
      const text = cue.lines.map(vttText).join('\n')
      return `${subtitleTime(cue.start, '.')} --> ${subtitleTime(cue.end, '.')}\n${cue.speaker === undefined ? '' : `<v ${speakerName(cue.speaker)}>`}${text}\n`
    })
    .join('\n')
  return `WEBVTT\n\n${body}`
}
