/**
 * Transcrever áudio, sem o modelo: as janelas de 30 s, o que se aproveita de cada uma e onde começa a seguinte, o que
 * não é fala (nem chega ao modelo) e o que o modelo inventa (sai do texto). Os arquivos que saem ficam em
 * `transcript-files.ts`. Funções puras, sem DOM.
 */

/** O Whisper ouve 16 mil amostras por segundo, 30 s por vez. */
export const WHISPER_RATE = 16_000
export const WINDOW_SECONDS = 30
/** A lista de nomes e palavras vira uma dica para o modelo, que só aceita uma dica curta. */
export const MAX_WORDS_LENGTH = 300

export type TranscribeLanguage = 'pt' | 'en' | 'es' | 'auto'

/** Os idiomas oferecidos e o código que o Whisper entende (sem código: ele descobre ouvindo o começo da fala). */
export const LANGUAGES: ReadonlyArray<{ value: TranscribeLanguage; label: string; whisper?: string }> = [
  { value: 'pt', label: 'Português', whisper: 'pt' },
  { value: 'en', label: 'Inglês', whisper: 'en' },
  { value: 'es', label: 'Espanhol', whisper: 'es' },
  { value: 'auto', label: 'Detectar automaticamente' },
]

/** O código do idioma para o Whisper, ou `null` para descobrir; valor desconhecido (vindo de fora do Worker) vira português. */
export function whisperLanguage(value: unknown): string | null {
  const language = LANGUAGES.find((item) => item.value === value)
  return language ? (language.whisper ?? null) : 'pt'
}

/** A lista de nomes e palavras escrita pela pessoa, arrumada e no tamanho que a dica aceita. */
export function wordsHint(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_WORDS_LENGTH)
}

/** Um trecho do texto, com o tempo em segundos do áudio inteiro; `speaker` (1, 2…) quando a pessoa pediu para separar. */
export interface Segment {
  start: number
  end: number
  text: string
  speaker?: number
}

/** Um trecho como o modelo o devolve, em segundos dentro da janela; sem fim quando a fala foi cortada pela borda. */
export interface WindowChunk {
  start: number | null
  end: number | null
  text: string
}

export interface WindowPlace {
  /** Onde a janela começa no áudio inteiro, em segundos. */
  start: number
  /** Quanto som ela tem (30 s, menos na última). */
  length: number
  /** Não vem mais som depois dela. */
  last: boolean
}

/** Avançar menos que isto faria a janela seguinte repetir quase tudo desta: ela começa depois desta, inteira. */
const MIN_ADVANCE = 1
/**
 * Trecho que acaba a menos disto da borda foi cortado por ela: com a fala seguindo depois da janela, o modelo marca o
 * fim na própria borda (30,00 s, visto com o Whisper base) ou não marca fim nenhum.
 */
const EDGE_SECONDS = 0.5

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
/** Tempos ao milésimo, a precisão das legendas (somas de frações deixariam 35,019999…). */
export const toMs = (seconds: number) => Math.round(seconds * 1000) / 1000

/**
 * O que fica de uma janela e onde começa a seguinte, como o próprio Whisper faz com áudio longo: o trecho cortado pela
 * borda (sem fim, ou com o fim nela) sai daqui e é ouvido de novo, inteiro, na janela seguinte, que começa onde ele
 * começa. Sem trecho cortado, a seguinte começa onde esta acaba. Na última janela, tudo fica.
 */
export function settleWindow(chunks: readonly WindowChunk[], { start, length, last }: WindowPlace): { segments: Segment[]; next: number } {
  const kept = chunks
    .map((chunk) => ({ start: clamp(chunk.start ?? 0, 0, length), end: chunk.end === null ? null : clamp(chunk.end, 0, length), text: tidy(chunk.text) }))
    .filter((chunk) => chunk.text !== '')
  let next = start + length
  const tail = kept.at(-1)
  const cut = tail !== undefined && (tail.end === null || tail.end >= length - EDGE_SECONDS)
  if (!last && tail && cut && tail.start >= MIN_ADVANCE) {
    kept.pop()
    next = start + tail.start
  }
  const segments = kept.map((chunk, index) => {
    const end = chunk.end ?? kept[index + 1]?.start ?? length
    return { start: toMs(start + chunk.start), end: toMs(start + Math.max(chunk.start, end)), text: chunk.text }
  })
  return { segments, next }
}

const comparable = (text: string) =>
  text
    .toLocaleLowerCase('pt-BR')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Pausa abaixo da qual o mesmo texto repetido é o laço do modelo (que às vezes repete a última frase), não fala. */
const LOOP_GAP = 2

/** Os trechos novos depois dos de antes, sem o mesmo texto colado no anterior. */
export function appendSegments(previous: readonly Segment[], fresh: readonly Segment[]): Segment[] {
  const all = [...previous]
  for (const segment of fresh) {
    const before = all.at(-1)
    if (before && comparable(before.text) === comparable(segment.text) && segment.start - before.end < LOOP_GAP) continue
    all.push(segment)
  }
  return all
}

/** A mesma sequência de palavras repetida tantas vezes seguidas é o modelo preso num laço, não fala. */
const LOOP_REPEATS = 4
const LOOP_LONGEST = 8

/** Desfaz o laço do modelo ("e aí e aí e aí e aí…"): fica uma vez só, a última, com a pontuação dela. */
export function collapseRepeats(text: string): string {
  let words = tidy(text).split(' ')
  for (let size = 1; size <= LOOP_LONGEST; size += 1) {
    const keyAt = (from: number) => words.slice(from, from + size).map(comparable).join(' ')
    const out: string[] = []
    let at = 0
    while (at < words.length) {
      const key = keyAt(at)
      let runs = 1
      while (key !== '' && at + (runs + 1) * size <= words.length && keyAt(at + runs * size) === key) runs += 1
      if (runs >= LOOP_REPEATS) {
        const kept = words.slice(at + (runs - 1) * size, at + runs * size)
        // Fica a maiúscula do começo de frase, se a primeira vez tinha.
        const first = words[at] ?? ''
        if (first !== first.toLocaleLowerCase('pt-BR') && kept[0]) kept[0] = kept[0].charAt(0).toLocaleUpperCase('pt-BR') + kept[0].slice(1)
        out.push(...kept)
        at += runs * size
      } else {
        out.push(words[at] ?? '')
        at += 1
      }
    }
    words = out
  }
  return words.join(' ')
}

/** Repetições seguidas que só o modelo preso faz: uma pessoa repete uma palavra três ou quatro vezes, não seis. */
const STUCK_REPEATS = 6

/**
 * O modelo se prendeu num laço nesta janela ("20.20.1.1.1.1…", "e aí e aí e aí…"): além de escrever o que ninguém disse,
 * ele deixou de ouvir o resto dela. Olha também dentro das "palavras": a repetição de números sai toda grudada.
 */
export function isStuck(text: string): boolean {
  const words = comparable(text).split(' ')
  for (let size = 1; size <= LOOP_LONGEST; size += 1) {
    let same = 0
    for (let at = size; at < words.length; at += 1) {
      same = words[at] === words[at - size] ? same + 1 : 0
      if (same >= size * (STUCK_REPEATS - 1)) return true
    }
  }
  return false
}

/**
 * Frases que o Whisper escreve sem ninguém dizer, aprendidas das legendas de vídeos da internet: créditos de legenda
 * (nunca são fala) e despedidas de vídeo (só descartadas quando quase não há fala debaixo delas).
 */
const CREDITS = [/amara\s*org/, /legendas? pela comunidade/, /legendas? adriana zanotto/, /subt[ií]tulos realizados por/, /subtitles by the/]
const FAREWELLS = [/^obrigad[oa] por assistir/, /^inscreva se no canal/, /^n[aã]o se esque[cç]a de se inscrever/, /^thank you for watching/, /^thanks for watching/, /^gracias por ver/]

export function phantomKind(text: string): 'credit' | 'farewell' | null {
  const plain = comparable(text)
  if (CREDITS.some((pattern) => pattern.test(plain))) return 'credit'
  if (FAREWELLS.some((pattern) => pattern.test(plain))) return 'farewell'
  return null
}

/** Onde há fala no som (o detector), para decidir o que ouvir e o que guardar. */
export interface SpeechGuide {
  /** Onde começa a fala a partir de `from`, antes de `to` (segundos); `null` se não há fala. */
  nextSpeech(from: number, to: number): number | null
  /** Quantos segundos de [start, end] são fala. */
  speechIn(start: number, end: number): number
}

/** Fala longe do começo da janela: a janela anda até ela (o Whisper inventa frases no silêncio e na música). */
const LEAD_SECONDS = 1
/** Debaixo de um trecho guardado, pelo menos isto de fala (ou um quarto dele, se for curto). */
const MIN_SPEECH_UNDER = 0.3

/** O trecho tem fala de verdade debaixo dele (senão, o modelo o inventou na música, no barulho ou no silêncio). */
export function heardSpeech(segment: Segment, speech: SpeechGuide): boolean {
  const length = segment.end - segment.start
  const under = speech.speechIn(segment.start, Math.max(segment.end, segment.start + 0.1))
  const kind = phantomKind(segment.text)
  if (kind === 'credit') return false
  if (kind === 'farewell' && under < length / 2) return false
  return under >= Math.min(MIN_SPEECH_UNDER, length / 4)
}

/** Ouve uma janela (até 30 s a 16 kHz) que começa em `start` segundos e devolve os trechos, com tempos dentro dela. */
export type HearWindow = (samples: Float32Array, start: number) => Promise<readonly WindowChunk[]>

export interface WindowsOptions {
  hear: HearWindow
  /** Onde há fala: precisa já conhecer cada bloco quando ele chega aqui. */
  speech: SpeechGuide
  /** Até onde o som já foi ouvido, em segundos. */
  onAdvance?: (seconds: number) => void
}

/**
 * As amostras ainda necessárias, em ordem: entram em blocos (como o leitor as entrega) e saem do começo. Assim, o
 * áudio inteiro nunca fica na memória, só o que vai até o fim da janela atual.
 */
export class SampleQueue {
  private parts: Float32Array[] = []
  /** Posição, no áudio inteiro, da primeira amostra guardada. */
  private first = 0
  /** Quantas amostras entraram ao todo. */
  end = 0

  push(block: Float32Array): void {
    if (block.length === 0) return
    this.parts.push(block)
    this.end += block.length
  }

  /** Copia o trecho [from, from + length), cortado no que existe. */
  read(from: number, length: number): Float32Array {
    const start = Math.max(from, this.first)
    const out = new Float32Array(Math.max(0, Math.min(this.end, from + length) - start))
    let position = this.first
    for (const part of this.parts) {
      const partEnd = position + part.length
      const copyFrom = Math.max(start, position)
      const copyTo = Math.min(start + out.length, partEnd)
      if (copyTo > copyFrom) out.set(part.subarray(copyFrom - position, copyTo - position), copyFrom - start)
      position = partEnd
      if (position >= start + out.length) break
    }
    return out
  }

  /** Esquece o que vem antes de `index`. */
  drop(index: number): void {
    while (this.parts.length > 0) {
      const [part] = this.parts
      if (!part || this.first + part.length > index) break
      this.parts.shift()
      this.first += part.length
    }
    const [part] = this.parts
    if (part && index > this.first) {
      this.parts[0] = part.subarray(index - this.first)
      this.first = index
    }
  }
}

/**
 * Percorre o som em janelas de 30 s: pula o que não é fala, ouve, guarda o que a janela confirma (e tem fala debaixo)
 * e começa a seguinte onde `settleWindow` manda. Os blocos (16 kHz, uma voz) entram conforme chegam e saem da memória
 * quando ficam para trás.
 */
export async function transcribeWindows(blocks: AsyncIterable<Float32Array>, { hear, speech, onAdvance = () => {} }: WindowsOptions): Promise<Segment[]> {
  const window = WINDOW_SECONDS * WHISPER_RATE
  const queue = new SampleQueue()
  let cursor = 0
  let segments: Segment[] = []
  const step = async (last: boolean) => {
    const samples = queue.read(cursor, window)
    const start = cursor / WHISPER_RATE
    const voice = speech.nextSpeech(start, start + samples.length / WHISPER_RATE)
    if (voice === null) {
      cursor += samples.length
    } else if (voice - start >= LEAD_SECONDS) {
      cursor = Math.round(voice * WHISPER_RATE)
    } else {
      const settled = settleWindow(await hear(samples, start), { start, length: samples.length / WHISPER_RATE, last })
      const heard = settled.segments.filter((segment) => heardSpeech(segment, speech)).map((segment) => ({ ...segment, text: collapseRepeats(segment.text) }))
      segments = appendSegments(segments, heard)
      cursor = Math.max(cursor + 1, Math.round(settled.next * WHISPER_RATE))
    }
    queue.drop(cursor)
    onAdvance(cursor / WHISPER_RATE)
  }
  for await (const block of blocks) {
    queue.push(block)
    while (queue.end - cursor >= window) await step(false)
  }
  // O que sobrou é menos que uma janela: cada uma, daqui em diante, vai até o fim do som.
  while (cursor < queue.end) await step(true)
  return segments
}
