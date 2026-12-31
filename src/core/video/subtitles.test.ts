import { describe, expect, it } from 'vitest'
import { decodeSubtitles, parseSubtitles } from './subtitles'

describe('legendas', () => {
  it('SRT: tempos, linhas e formatação fora', () => {
    const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Olá</i>\r\n{\\an8}mundo\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,250\r\nTchau &amp; até\r\n'
    expect(parseSubtitles(srt)).toEqual([
      { start: 1.5, end: 3, text: 'Olá\nmundo' },
      { start: 60, end: 62.25, text: 'Tchau & até' },
    ])
  })

  it('VTT: cabeçalho, identificador e posição ignorados; sem horas', () => {
    expect(parseSubtitles('WEBVTT\n\nNOTE comentário\n\nintro\n00:01.000 --> 00:02.500 align:start\nOi\n')).toEqual([{ start: 1, end: 2.5, text: 'Oi' }])
  })

  it('fora de ordem é ordenado; sem texto, invertido e lixo saem', () => {
    const cues = parseSubtitles('00:00:05,000 --> 00:00:06,000\nB\n\n00:00:01,000 --> 00:00:02,000\nA\n\n00:00:09,000 --> 00:00:08,000\nX\n\n00:00:10,000 --> 00:00:11,000\n\nqualquer coisa')
    expect(cues.map((cue) => cue.text)).toEqual(['A', 'B'])
    expect(parseSubtitles('nada aqui')).toEqual([])
  })

  it('UTF-16 (o "Unicode" do Bloco de Notas), nas duas ordens de bytes', () => {
    const encode = (text: string, little: boolean) => {
      const bytes = new Uint8Array(2 + text.length * 2)
      const view = new DataView(bytes.buffer)
      view.setUint16(0, 0xfeff, little)
      for (let index = 0; index < text.length; index += 1) view.setUint16(2 + index * 2, text.charCodeAt(index), little)
      return bytes
    }
    for (const little of [true, false]) expect(decodeSubtitles(encode('Olá, ação', little))).toBe('Olá, ação')
  })

  it('arquivo antigo em Windows-1252', () => {
    expect(decodeSubtitles(new Uint8Array([0x61, 0xe7, 0xe3, 0x6f]))).toBe('ação')
    expect(decodeSubtitles(new TextEncoder().encode('ação'))).toBe('ação')
  })
})
