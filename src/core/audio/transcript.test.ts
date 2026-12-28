import { describe, expect, it } from 'vitest'
import {
  MAX_WORDS_LENGTH,
  SampleQueue,
  WHISPER_RATE,
  WINDOW_SECONDS,
  appendSegments,
  collapseRepeats,
  heardSpeech,
  isStuck,
  phantomKind,
  settleWindow,
  transcribeWindows,
  whisperLanguage,
  wordsHint,
  type Segment,
  type SpeechGuide,
  type WindowChunk,
} from './transcript'

const RATE = WHISPER_RATE

/** Onde há fala, como o detector diria: trechos [início, fim] em segundos. */
function speechAt(...regions: Array<[number, number]>): SpeechGuide {
  return {
    nextSpeech(from, to) {
      for (const [start, end] of regions) {
        if (end <= from) continue
        return start >= to ? null : Math.max(from, start)
      }
      return null
    },
    speechIn(start, end) {
      return regions.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(end, to) - Math.max(start, from)), 0)
    },
  }
}

async function* inBlocks(seconds: number, size = 4096): AsyncGenerator<Float32Array> {
  const total = Math.round(seconds * RATE)
  for (let at = 0; at < total; at += size) yield new Float32Array(Math.min(size, total - at))
}

describe('modelo preso num laço', () => {
  it('percebe a repetição, também a grudada; quem repete ao falar não conta', () => {
    expect(isStuck('O placar foi 20.20.1.1.1.1.1.1.1.1')).toBe(true)
    expect(isStuck('e aí e aí e aí e aí e aí e aí e aí')).toBe(true)
    expect(isStuck('Não, não, não, não! Eu disse que não.')).toBe(false)
    expect(isStuck('Ligue para 11 4002 8922, repito, 11 4002 8922.')).toBe(false)
    expect(isStuck('')).toBe(false)
  })
})

describe('limites, idioma e lista de nomes', () => {
  it('janelas de 30 s a 16 kHz', () => {
    expect(WINDOW_SECONDS).toBe(30)
    expect(WHISPER_RATE).toBe(16_000)
  })

  it('português por padrão; "detectar" deixa o modelo descobrir', () => {
    expect(whisperLanguage('pt')).toBe('pt')
    expect(whisperLanguage('en')).toBe('en')
    expect(whisperLanguage('es')).toBe('es')
    expect(whisperLanguage('auto')).toBeNull()
    expect(whisperLanguage('klingon')).toBe('pt')
    expect(whisperLanguage(undefined)).toBe('pt')
  })

  it('a lista de nomes e palavras vem arrumada e no tamanho que a dica aceita', () => {
    expect(wordsHint('  Kwiatkowski,\n  Guarapuava ')).toBe('Kwiatkowski, Guarapuava')
    expect(wordsHint(undefined)).toBe('')
    expect(wordsHint(42)).toBe('')
    expect(wordsHint('a'.repeat(1000))).toHaveLength(MAX_WORDS_LENGTH)
  })
})

describe('settleWindow', () => {
  const place = { start: 60, length: 30, last: false }

  it('a janela inteira fica, nos tempos do áudio todo, e a seguinte começa no fim dela', () => {
    const chunks: WindowChunk[] = [
      { start: 0, end: 4.5, text: ' Bom dia.' },
      { start: 5, end: 12, text: ' Hoje vamos falar  do tempo. ' },
    ]
    expect(settleWindow(chunks, place)).toEqual({
      segments: [
        { start: 60, end: 64.5, text: 'Bom dia.' },
        { start: 65, end: 72, text: 'Hoje vamos falar do tempo.' },
      ],
      next: 90,
    })
  })

  it('o trecho sem fim (cortado pela borda) sai e é ouvido de novo, inteiro, na janela seguinte', () => {
    const chunks: WindowChunk[] = [
      { start: 0, end: 20, text: 'Primeira frase.' },
      { start: 26.4, end: null, text: 'A previ' },
    ]
    expect(settleWindow(chunks, place)).toEqual({ segments: [{ start: 60, end: 80, text: 'Primeira frase.' }], next: 86.4 })
  })

  it('o trecho com o fim na própria borda também foi cortado (o Whisper marca 30,00)', () => {
    const chunks: WindowChunk[] = [
      { start: 0, end: 29.56, text: 'No fim do dia.' },
      { start: 29.56, end: 30, text: 'Aplídeo' },
    ]
    expect(settleWindow(chunks, place)).toEqual({ segments: [{ start: 60, end: 89.56, text: 'No fim do dia.' }], next: 89.56 })
  })

  it('um trecho cortado que começa no início da janela fica: a seguinte não pode repetir quase tudo', () => {
    const chunks: WindowChunk[] = [{ start: 0.4, end: null, text: 'Uma frase que não para' }]
    expect(settleWindow(chunks, place)).toEqual({ segments: [{ start: 60.4, end: 90, text: 'Uma frase que não para' }], next: 90 })
  })

  it('na última janela, tudo fica; sem fim, vale o fim do som', () => {
    const chunks: WindowChunk[] = [
      { start: 1, end: 3, text: 'Última parte.' },
      { start: 4, end: null, text: 'Obrigado.' },
    ]
    expect(settleWindow(chunks, { start: 90, length: 7.5, last: true })).toEqual({
      segments: [
        { start: 91, end: 93, text: 'Última parte.' },
        { start: 94, end: 97.5, text: 'Obrigado.' },
      ],
      next: 97.5,
    })
  })

  it('sem fim no meio da janela, vale o começo do trecho seguinte', () => {
    const chunks: WindowChunk[] = [
      { start: 2, end: null, text: 'Um.' },
      { start: 5, end: 7, text: 'Dois.' },
    ]
    expect(settleWindow(chunks, place).segments[0]).toEqual({ start: 62, end: 65, text: 'Um.' })
  })

  it('trechos vazios saem, tempos fora da janela são trazidos para dentro e ficam no milésimo', () => {
    const chunks: WindowChunk[] = [
      { start: null, end: 1.3, text: 'Começo.' },
      { start: 2, end: 2.5, text: '   ' },
      { start: 3.333_333, end: 41, text: 'Fim.' },
    ]
    expect(settleWindow(chunks, { start: 1.1, length: 30, last: true }).segments).toEqual([
      { start: 1.1, end: 2.4, text: 'Começo.' },
      { start: 4.433, end: 31.1, text: 'Fim.' },
    ])
  })
})

describe('appendSegments', () => {
  const before: Segment[] = [{ start: 0, end: 5, text: 'Obrigado por ouvir.' }]

  it('não repete a frase que o modelo devolveu de novo logo em seguida', () => {
    expect(appendSegments(before, [{ start: 5.5, end: 7, text: 'obrigado por ouvir' }])).toEqual(before)
  })

  it('a mesma frase depois de uma pausa é fala de verdade', () => {
    const again = { start: 12, end: 14, text: 'Obrigado por ouvir.' }
    expect(appendSegments(before, [again])).toEqual([...before, again])
  })

  it('o resto entra em ordem', () => {
    const fresh = [
      { start: 5, end: 6, text: 'Até logo.' },
      { start: 6, end: 7, text: 'Tchau.' },
    ]
    expect(appendSegments(before, fresh)).toEqual([...before, ...fresh])
  })
})

describe('o que o modelo inventa', () => {
  it('desfaz o laço de palavras repetidas, deixando a última, com a pontuação dela', () => {
    expect(collapseRepeats('Então, e aí, e aí, e aí, e aí, e aí.')).toBe('Então, e aí.')
    expect(collapseRepeats('obrigado obrigado obrigado obrigado obrigado')).toBe('obrigado')
    expect(collapseRepeats('Vamos lá. Vamos lá. Vamos lá. Vamos lá. Começou!')).toBe('Vamos lá. Começou!')
  })

  it('repetição curta é fala de verdade e fica', () => {
    expect(collapseRepeats('Não, não, não. Assim não dá.')).toBe('Não, não, não. Assim não dá.')
    expect(collapseRepeats('  Bom   dia  ')).toBe('Bom dia')
  })

  it('reconhece créditos de legenda e despedidas de vídeo', () => {
    expect(phantomKind('Legendas pela comunidade Amara.org')).toBe('credit')
    expect(phantomKind('Legenda Adriana Zanotto')).toBe('credit')
    expect(phantomKind('Subtitles by the Amara.org community')).toBe('credit')
    expect(phantomKind('Obrigado por assistir!')).toBe('farewell')
    expect(phantomKind('Inscreva-se no canal')).toBe('farewell')
    expect(phantomKind('Thank you for watching.')).toBe('farewell')
    expect(phantomKind('Obrigado a todos pela presença.')).toBeNull()
  })

  it('só fica o trecho com fala debaixo dele', () => {
    const speech = speechAt([10, 20])
    expect(heardSpeech({ start: 12, end: 15, text: 'Bom dia.' }, speech)).toBe(true)
    // Na música depois da fala: inventado.
    expect(heardSpeech({ start: 22, end: 26, text: 'Tchau, tchau.' }, speech)).toBe(false)
    // Começa no fim da fala e segue pela música: tem fala suficiente debaixo.
    expect(heardSpeech({ start: 19, end: 23, text: 'E foi isso.' }, speech)).toBe(true)
    // Créditos nunca são fala; despedida só com fala debaixo de boa parte dela.
    expect(heardSpeech({ start: 12, end: 15, text: 'Legendas pela comunidade Amara.org' }, speech)).toBe(false)
    expect(heardSpeech({ start: 12, end: 15, text: 'Obrigado por assistir!' }, speech)).toBe(true)
    expect(heardSpeech({ start: 18, end: 26, text: 'Obrigado por assistir!' }, speech)).toBe(false)
  })
})

describe('SampleQueue', () => {
  it('lê trechos que atravessam os blocos e esquece o que ficou para trás', () => {
    const queue = new SampleQueue()
    queue.push(Float32Array.of(0, 1, 2))
    queue.push(Float32Array.of(3, 4))
    queue.push(new Float32Array(0))
    queue.push(Float32Array.of(5, 6, 7))
    expect(queue.end).toBe(8)
    expect([...queue.read(2, 4)]).toEqual([2, 3, 4, 5])
    queue.drop(4)
    expect([...queue.read(4, 10)]).toEqual([4, 5, 6, 7])
    // O que foi esquecido não volta: o trecho começa no que ainda existe.
    expect([...queue.read(0, 6)]).toEqual([4, 5])
    expect([...queue.read(9, 3)]).toEqual([])
  })
})

describe('transcribeWindows', () => {
  /** Um modelo de mentira: devolve um trecho por frase que cabe na janela, sem fim quando a borda a corta. */
  function fakeModel(phrases: ReadonlyArray<readonly [start: number, end: number, text: string]>) {
    const heard: Array<{ start: number; length: number }> = []
    const hear = async (samples: Float32Array, start: number): Promise<WindowChunk[]> => {
      const length = samples.length / RATE
      heard.push({ start, length })
      return phrases
        .filter(([from, to]) => to > start && from < start + length && from >= start)
        .map(([from, to, text]) => ({ start: from - start, end: to <= start + length ? to - start : null, text }))
    }
    return { hear, heard }
  }

  it('emenda as janelas: a frase cortada pela borda é ouvida de novo, inteira, na seguinte', async () => {
    const { hear, heard } = fakeModel([
      [0, 12, 'Primeira.'],
      [12, 27, 'Segunda.'],
      [27, 33, 'Cortada pela borda.'],
      [33, 58, 'Quarta.'],
      [58, 70, 'Última.'],
    ])
    const segments = await transcribeWindows(inBlocks(70), { hear, speech: speechAt([0, 70]) })
    expect(segments.map((segment) => segment.text)).toEqual(['Primeira.', 'Segunda.', 'Cortada pela borda.', 'Quarta.', 'Última.'])
    expect(segments.map((segment) => [segment.start, segment.end])).toEqual([
      [0, 12],
      [12, 27],
      [27, 33],
      [33, 58],
      [58, 70],
    ])
    // A terceira janela corta a quarta frase (33 a 58 s): a última começa nela.
    expect(heard).toEqual([
      { start: 0, length: 30 },
      { start: 27, length: 30 },
      { start: 33, length: 30 },
      { start: 58, length: 12 },
    ])
  })

  it('o que não é fala não chega ao modelo, e os tempos continuam os do áudio inteiro', async () => {
    const { hear, heard } = fakeModel([[40, 45, 'Depois da música.']])
    const segments = await transcribeWindows(inBlocks(80), { hear, speech: speechAt([39.8, 45.2]) })
    expect(segments).toEqual([{ start: 40, end: 45, text: 'Depois da música.' }])
    expect(heard).toHaveLength(1)
    expect(heard[0]?.start).toBeCloseTo(39.8, 5)
  })

  it('o que o modelo escreve na música depois da fala é descartado', async () => {
    const { hear } = fakeModel([
      [0, 4, 'Bom dia.'],
      [10, 20, 'Legendas pela comunidade Amara.org'],
      [21, 25, 'Frase inventada na música.'],
    ])
    const segments = await transcribeWindows(inBlocks(30), { hear, speech: speechAt([0, 4.2]) })
    expect(segments).toEqual([{ start: 0, end: 4, text: 'Bom dia.' }])
  })

  it('sem fala nenhuma (só música ou silêncio), nada é ouvido', async () => {
    const { hear, heard } = fakeModel([[0, 60, 'Inventado.']])
    expect(await transcribeWindows(inBlocks(65), { hear, speech: speechAt() })).toEqual([])
    expect(heard).toEqual([])
  })

  it('avisa até onde já ouviu, sempre para a frente, até o fim', async () => {
    const { hear } = fakeModel([[0, 50, 'Uma fala longa.']])
    const advances: number[] = []
    await transcribeWindows(inBlocks(50), { hear, speech: speechAt([0, 50]), onAdvance: (seconds) => advances.push(seconds) })
    expect(advances.at(-1)).toBe(50)
    expect(advances).toEqual([...advances].sort((a, b) => a - b))
  })

  it('desfaz o laço de repetição no texto que fica', async () => {
    const { hear } = fakeModel([[0, 5, 'Sim, sim, sim, sim, sim.']])
    expect(await transcribeWindows(inBlocks(5), { hear, speech: speechAt([0, 5]) })).toEqual([{ start: 0, end: 5, text: 'Sim.' }])
  })
})
