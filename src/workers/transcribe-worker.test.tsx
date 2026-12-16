import { beforeAll, describe, expect, it } from 'vitest'
import dialogoUrl from '../../tests/fixtures/audio/dialogo.wav?url'
import curtaUrl from '../../tests/fixtures/audio/fala-curta.wav?url'
import inglesUrl from '../../tests/fixtures/audio/fala-ingles.wav?url'
import longaUrl from '../../tests/fixtures/audio/fala-longa.wav?url'
import nomesUrl from '../../tests/fixtures/audio/nomes.wav?url'
import { speakerCount, transcriptText } from '../core/audio/transcript-files'
import { SPEAKER_EMBEDDING, SPEAKER_SEGMENTATION, packsFor } from '../core/audio/speech-models'
import { packBytes } from '../core/models'
import { runTranscribe } from './transcribe-client'
import { MODEL_CACHE, bytesToDownload } from './models/model-store'
import type { TranscribeInput } from './transcribe/transcribe'

// O Transcrever áudio no Worker real, no Chromium, com os modelos de verdade (servidos de public/modelos, como no
// site). As gravações são a voz do Windows (scripts/generate-speech-fixtures.ps1): confere palavras-chave, não o
// texto exato, que muda com a voz e com a versão do modelo. Música e barulho são montados aqui.

const SLOW = { timeout: 300_000 }
const RATE = 16_000
const NORMAL = { precision: 'normal', speakers: false } as const

const plain = (text: string) =>
  text
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')

/** As amostras de um WAV de teste (16 bits, uma voz, 16 kHz). */
async function samplesOf(url: string): Promise<Float32Array> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  const view = new DataView(bytes.buffer)
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4))
    const size = view.getUint32(at + 4, true)
    if (id === 'data') return Float32Array.from({ length: size / 2 }, (_, index) => view.getInt16(at + 8 + index * 2, true) / 32768)
    at += 8 + size + (size % 2)
  }
  throw new Error('WAV sem dados')
}

function wavFile(samples: Float32Array, name: string): File {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, value: string) => [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((value, index) => view.setInt16(44 + index * 2, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true))
  return new File([view.buffer], name, { type: 'audio/wav' })
}

/** Uma música sem voz: acordes de três notas com harmônicos, um por 0,4 s, e um bumbo com chiado a cada 0,8 s. */
function music(seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE))
  const roots = [220, 247, 262, 294, 330, 294, 262, 247]
  let noise = 12345
  const random = () => {
    noise = (Math.imul(noise, 1103515245) + 12345) >>> 0
    return noise / 2147483648 - 1
  }
  for (let index = 0; index < out.length; index += 1) {
    const time = index / RATE
    const step = Math.floor(time / 0.4)
    const root = roots[step % roots.length] ?? 220
    const inNote = time - step * 0.4
    let value = 0
    for (const ratio of [1, 1.25, 1.5]) for (const harmonic of [1, 2, 3]) value += Math.sin(2 * Math.PI * root * ratio * harmonic * time) / harmonic
    value *= 0.06 * Math.exp(-inNote * 3)
    const beat = time % 0.8
    value += 0.3 * Math.exp(-beat * 25) * (Math.sin(2 * Math.PI * 60 * beat) + 0.3 * random())
    out[index] = value
  }
  return out
}

const joined = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const fixture = async (url: string, name: string) => wavFile(await samplesOf(url), name)

const transcribe = (file: File, options: Partial<Omit<TranscribeInput, 'file'>> = {}, onProgress?: (value: number) => void) =>
  runTranscribe('transcribe', { file, language: 'pt', words: '', ...NORMAL, ...options }, onProgress ? { onProgress } : {})

describe('Transcrever áudio (Worker real)', () => {
  beforeAll(async () => {
    await caches.delete(MODEL_CACHE)
  })

  it('baixa só os modelos da escolha e o motor, uma vez, para o cache próprio, com progresso', SLOW, async () => {
    expect((await bytesToDownload(packsFor(NORMAL))).bytes).toBeGreaterThan(90_000_000)
    const progress: number[] = []
    await runTranscribe('prepareModel', NORMAL, { onProgress: (value) => progress.push(value) })
    expect(progress.length).toBeGreaterThan(0)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(await bytesToDownload(packsFor(NORMAL))).toEqual({ bytes: 0, stored: true })
    // Separar quem fala depois: faltam só os dois modelos de voz.
    expect((await bytesToDownload(packsFor({ ...NORMAL, speakers: true }))).bytes).toBe(packBytes(SPEAKER_SEGMENTATION) + packBytes(SPEAKER_EMBEDDING))
  })

  it('transcreve uma gravação curta em português, com os tempos de cada frase', SLOW, async () => {
    const progress: number[] = []
    const { segments, duration, language } = await transcribe(await fixture(curtaUrl, 'fala-curta.wav'), {}, (value) => progress.push(value))
    const text = plain(transcriptText(segments))
    for (const word of ['bom dia', 'gravacao', 'teste', 'gato', 'sofa', 'sala']) expect(text).toContain(word)
    expect(language).toBe('pt')
    expect(duration).toBeGreaterThan(5)
    expect(segments[0]?.start).toBeLessThan(1)
    expect(segments.at(-1)?.end).toBeLessThanOrEqual(duration + 0.01)
    for (const [index, segment] of segments.entries()) {
      expect(segment.end).toBeGreaterThan(segment.start)
      expect(segment.speaker).toBeUndefined()
      if (index > 0) expect(segment.start).toBeGreaterThanOrEqual(segments[index - 1]?.end ?? 0)
    }
    expect(progress.at(-1)).toBeGreaterThan(0.9)
  })

  it('emenda as janelas de 30 s sem perder nem repetir a frase cortada pela borda', SLOW, async () => {
    const { segments, duration } = await transcribe(await fixture(longaUrl, 'fala-longa.wav'))
    expect(duration).toBeGreaterThan(35)
    const text = plain(transcriptText(segments))
    for (const word of ['primeira parte', 'sao paulo', 'calor', 'chover', 'nuvens', 'previsao para', 'ultima parte', 'proxima semana']) expect(text).toContain(word)
    // A frase da emenda (perto dos 30 s) aparece uma vez só.
    expect(text.split('previsao').length).toBe(2)
    expect(segments.some((segment) => segment.start > 30)).toBe(true)
  })

  it('"Detectar automaticamente" descobre o idioma pela fala', SLOW, async () => {
    const english = await transcribe(await fixture(inglesUrl, 'fala-ingles.wav'), { language: 'auto' })
    expect(english.language).toBe('en')
    const text = plain(transcriptText(english.segments))
    for (const word of ['good morning', 'weather', 'park']) expect(text).toContain(word)
    expect((await transcribe(await fixture(curtaUrl, 'fala-curta.wav'), { language: 'auto' })).language).toBe('pt')
  })

  it('a lista de nomes e palavras difíceis ajuda a escrevê-los e não aparece no texto', SLOW, async () => {
    const words = 'Kwiatkowski, Guarapuava, Wenceslau Pereira'
    const file = await fixture(nomesUrl, 'nomes.wav')
    const without = plain(transcriptText((await transcribe(file)).segments))
    const names = plain(transcriptText((await transcribe(file, { words })).segments))
    expect(without).not.toContain('kwiatkowski')
    for (const word of ['kwiatkowski', 'guarapuava', 'reuniao', 'quinta-feira']) expect(names).toContain(word)
    const other = plain(transcriptText((await transcribe(await fixture(curtaUrl, 'fala-curta.wav'), { words })).segments))
    expect(other).toContain('gato')
    for (const word of ['kwiatkowski', 'guarapuava', 'wenceslau']) expect(other).not.toContain(word)
  })

  it('música e barulho sem fala: nada é inventado', SLOW, async () => {
    const noise = Float32Array.from({ length: 5 * RATE }, (_, index) => 0.05 * Math.sin(index * 12.9898) * Math.sin(index * 78.233))
    await expect(transcribe(wavFile(joined(music(20), noise), 'musica.wav'))).rejects.toThrow('Nenhuma fala foi encontrada')
  })

  it('fala seguida de música: só a fala vira texto', SLOW, async () => {
    const speech = await samplesOf(curtaUrl)
    const { segments } = await transcribe(wavFile(joined(speech, music(25)), 'fala-e-musica.wav'))
    const text = plain(transcriptText(segments))
    for (const word of ['bom dia', 'gato', 'sala']) expect(text).toContain(word)
    expect(segments.at(-1)?.end).toBeLessThan(speech.length / RATE + 1)
  })

  it('separa quem fala num diálogo de duas pessoas', SLOW, async () => {
    const choice = { ...NORMAL, speakers: true }
    await runTranscribe('prepareModel', choice)
    expect((await bytesToDownload(packsFor(choice))).bytes).toBe(0)
    const { segments } = await transcribe(await fixture(dialogoUrl, 'dialogo.wav'), choice)
    expect(speakerCount(segments)).toBe(2)
    const who = (word: string) => new Set(segments.filter((segment) => plain(segment.text).includes(word)).map((segment) => segment.speaker))
    const bakery = who('padaria')
    const football = who('futebol')
    expect(bakery.size).toBe(1)
    expect(football.size).toBe(1)
    expect([...bakery][0]).not.toBe([...football][0])
    // Quem fala primeiro é a "Pessoa 1".
    expect(segments[0]?.speaker).toBe(1)
    expect(transcriptText(segments)).toMatch(/^Pessoa 1: /)
  })

  it('Alta precisão: baixa o modelo maior e transcreve com ele', SLOW, async () => {
    const choice = { precision: 'high', speakers: false } as const
    const missing = (await bytesToDownload(packsFor(choice))).bytes
    expect(missing).toBeGreaterThan(250_000_000)
    await runTranscribe('prepareModel', choice)
    const text = plain(transcriptText((await transcribe(await fixture(curtaUrl, 'fala-curta.wav'), choice)).segments))
    for (const word of ['bom dia', 'gravacao', 'teste', 'gato', 'sofa', 'sala']) expect(text).toContain(word)
  })

  it('arquivo que não é som: mensagem para a pessoa', SLOW, async () => {
    const fake = new File([new TextEncoder().encode('isto não é um áudio')], 'falso.mp3', { type: 'audio/mpeg' })
    await expect(transcribe(fake)).rejects.toThrow('Não foi possível ler o arquivo')
  })
})
