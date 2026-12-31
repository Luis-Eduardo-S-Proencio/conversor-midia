/** Legendas SRT e WebVTT: leitura do texto do arquivo, já com tempos em segundos. */
import { utf16Of } from '../text-encoding'

export interface Cue {
  start: number
  end: number
  text: string
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/

function seconds(text: string): number | null {
  const match = TIME.exec(text)
  if (!match) return null
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number((match[4] ?? '0').padEnd(3, '0')) / 1000
}

/** Sem as marcas de formatação (<i>, {\an8}, <c.cor>), que não são texto. */
const clean = (line: string) =>
  line
    .replace(/<[^>]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim()

export function parseSubtitles(source: string): Cue[] {
  const cues: Cue[] = []
  const blocks = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
  for (const block of blocks) {
    const lines = block.split('\n')
    const at = lines.findIndex((line) => line.includes('-->'))
    if (at < 0) continue
    const [from = '', to = ''] = (lines[at] ?? '').split('-->')
    const start = seconds(from)
    const end = seconds(to)
    const text = lines.slice(at + 1).map(clean).filter(Boolean).join('\n')
    if (start === null || end === null || end <= start || text === '') continue
    cues.push({ start, end, text })
  }
  return cues.toSorted((a, b) => a.start - b.start)
}

/** UTF-8, UTF-16 (com a marca no começo) ou, nos arquivos antigos, Windows-1252: o que não for UTF-8 válido é lido assim. */
export function decodeSubtitles(bytes: Uint8Array): string {
  const utf16 = utf16Of(bytes)
  if (utf16) return new TextDecoder(utf16).decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
