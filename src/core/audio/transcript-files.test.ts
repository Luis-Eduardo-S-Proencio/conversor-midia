import { describe, expect, it } from 'vitest'
import { parseSubtitles } from '../video/subtitles'
import type { Segment } from './transcript'
import { formatSrt, formatVtt, LINE_CHARS, speakerCount, subtitleCues, subtitleTime, transcriptText, wrapWords } from './transcript-files'

const BOM = String.fromCharCode(0xfeff)

describe('texto corrido', () => {
  it('junta trechos próximos e abre parágrafo em pausas de 2 s ou mais', () => {
    const segments: Segment[] = [
      { start: 0, end: 2, text: 'Bom dia.' },
      { start: 2.5, end: 4, text: 'Tudo bem?' },
      { start: 6, end: 8, text: 'Vamos começar.' },
    ]
    expect(transcriptText(segments)).toBe('Bom dia. Tudo bem?\n\nVamos começar.')
  })

  it('o parágrafo que o modelo deixou sem ponto termina com um; pontuação que já existe fica', () => {
    expect(transcriptText([{ start: 0, end: 2, text: 'Até amanhã' }, { start: 5, end: 6, text: 'Certo?' }, { start: 9, end: 10, text: 'São 10' }])).toBe('Até amanhã.\n\nCerto?\n\nSão 10.')
  })

  it('sem trechos, fica vazio', () => {
    expect(transcriptText([])).toBe('')
  })

  it('com quem fala separado, abre parágrafo a cada troca e começa pelo nome', () => {
    const segments: Segment[] = [
      { start: 0, end: 2, text: 'Oi, tudo bem?', speaker: 1 },
      { start: 2.2, end: 3, text: 'Tudo ótimo.', speaker: 2 },
      { start: 3.1, end: 5, text: 'E com você?', speaker: 2 },
      { start: 5.2, end: 7, text: 'Também.', speaker: 1 },
    ]
    expect(transcriptText(segments)).toBe('Pessoa 1: Oi, tudo bem?\n\nPessoa 2: Tudo ótimo. E com você?\n\nPessoa 1: Também.')
  })

  it('conta as pessoas só quando foram separadas', () => {
    expect(speakerCount([{ start: 0, end: 1, text: 'a' }])).toBe(0)
    expect(
      speakerCount([
        { start: 0, end: 1, text: 'a', speaker: 2 },
        { start: 1, end: 2, text: 'b', speaker: 1 },
        { start: 2, end: 3, text: 'c', speaker: 2 },
      ]),
    ).toBe(2)
  })
})

describe('legendas', () => {
  it('quebra sem partir palavras, em linhas de até 42 letras', () => {
    const lines = wrapWords('Esta é uma frase comprida o bastante para precisar de mais de uma linha na legenda.')
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(LINE_CHARS)
    expect(lines.join(' ')).toBe('Esta é uma frase comprida o bastante para precisar de mais de uma linha na legenda.')
    expect(wrapWords('  espaços   demais  ')).toEqual(['espaços demais'])
    expect(wrapWords('a'.repeat(50))).toEqual(['a'.repeat(50)])
  })

  it('trecho curto vira uma legenda com o tempo dele', () => {
    expect(subtitleCues([{ start: 1.2344, end: 3.5, text: 'Bom dia.' }])).toEqual([{ start: 1.234, end: 3.5, lines: ['Bom dia.'] }])
  })

  it('trecho longo vira legendas seguidas de até duas linhas, com o tempo repartido', () => {
    const text = 'Primeira parte da fala que é bem comprida, segunda parte da fala que continua, terceira parte que ainda não acabou e vai mais longe.'
    const cues = subtitleCues([{ start: 10, end: 20, text }])
    expect(cues.length).toBeGreaterThan(1)
    for (const cue of cues) expect(cue.lines.length).toBeLessThanOrEqual(2)
    expect(cues[0]?.start).toBe(10)
    expect(cues.at(-1)?.end).toBe(20)
    for (const [index, cue] of cues.entries()) {
      expect(cue.end).toBeGreaterThan(cue.start)
      const next = cues[index + 1]
      if (next) expect(cue.end).toBeLessThanOrEqual(next.start)
    }
    expect(cues.flatMap((cue) => cue.lines).join(' ')).toBe(text)
  })

  it('legenda rápida demais dura 0,3 s, sem cobrir a seguinte', () => {
    const cues = subtitleCues([
      { start: 0, end: 0.1, text: 'Oi.' },
      { start: 0.2, end: 1, text: 'Tudo bem?' },
    ])
    expect(cues[0]).toMatchObject({ start: 0, end: 0.2 })
    expect(cues[1]).toMatchObject({ start: 0.2, end: 1 })
  })

  it('diz o nome de quem fala na primeira legenda depois da troca', () => {
    const cues = subtitleCues([
      { start: 0, end: 2, text: 'Oi.', speaker: 1 },
      { start: 2, end: 4, text: 'Como vai?', speaker: 1 },
      { start: 4, end: 6, text: 'Bem.', speaker: 2 },
    ])
    expect(cues.map((cue) => cue.lines.join(' '))).toEqual(['Pessoa 1: Oi.', 'Como vai?', 'Pessoa 2: Bem.'])
    expect(cues.map((cue) => cue.speaker)).toEqual([1, 1, 2])
  })

  it('escreve os tempos dos dois formatos', () => {
    expect(subtitleTime(0, ',')).toBe('00:00:00,000')
    expect(subtitleTime(3723.456, ',')).toBe('01:02:03,456')
    expect(subtitleTime(59.9996, '.')).toBe('00:01:00.000')
    expect(subtitleTime(-1, '.')).toBe('00:00:00.000')
  })

  it('o SRT é lido de volta pelo leitor de legendas do Editar vídeo, com o BOM', () => {
    const cues = subtitleCues([
      { start: 0.5, end: 2, text: 'Olá, ação & reação.' },
      { start: 2.5, end: 4, text: 'Fim --> do teste.' },
    ])
    const srt = formatSrt(cues)
    expect(srt).toBe('1\n00:00:00,500 --> 00:00:02,000\nOlá, ação & reação.\n\n2\n00:00:02,500 --> 00:00:04,000\nFim -> do teste.\n')
    expect(parseSubtitles(BOM + srt)).toEqual([
      { start: 0.5, end: 2, text: 'Olá, ação & reação.' },
      { start: 2.5, end: 4, text: 'Fim -> do teste.' },
    ])
  })

  it('o VTT escapa a marcação e é lido de volta', () => {
    const cues = subtitleCues([{ start: 1, end: 2, text: 'a < b & c > d' }])
    const vtt = formatVtt(cues)
    expect(vtt).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\na &lt; b &amp; c &gt; d\n')
    expect(parseSubtitles(vtt)).toEqual([{ start: 1, end: 2, text: 'a < b & c > d' }])
  })

  it('com quem fala separado, o VTT leva a marca de voz em cada legenda', () => {
    const cues = subtitleCues([
      { start: 0, end: 1, text: 'Oi.', speaker: 1 },
      { start: 1, end: 2, text: 'Olá.', speaker: 2 },
    ])
    const vtt = formatVtt(cues)
    expect(vtt).toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n<v Pessoa 1>Pessoa 1: Oi.\n\n00:00:01.000 --> 00:00:02.000\n<v Pessoa 2>Pessoa 2: Olá.\n')
    expect(parseSubtitles(vtt).map((cue) => cue.text)).toEqual(['Pessoa 1: Oi.', 'Pessoa 2: Olá.'])
  })
})
