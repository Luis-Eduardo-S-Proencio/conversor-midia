import { Input, ALL_FORMATS, BlobSource } from 'mediabunny'
import { describe, expect, it } from 'vitest'
import { NEUTRAL_PROJECT, planAudio } from '../../core/audio/edit'
import { runMedia } from '../media-tools-client'

// Converter no Worker real, no Chromium: o que o arquivo que sai guarda do que entrou.

const RATE = 48_000
const SLOW = { timeout: 60_000 }
const WAV = { target: 'wav', bitrate: 0 } as const

const text = (view: DataView, at: number, value: string) => [...value].forEach((char, index) => view.setUint8(at + index, char.charCodeAt(0)))

/** WAV de 16 bits, um tom por canal (0: mudo). `declared`: os segundos que o cabeçalho anuncia, se não forem os de verdade. */
function makeWav(tones: readonly number[], seconds: number, declared = seconds): Blob {
  const channels = tones.length
  const frames = Math.round(seconds * RATE)
  const bytes = Math.round(declared * RATE) * channels * 2
  const view = new DataView(new ArrayBuffer(44 + frames * channels * 2))
  text(view, 0, 'RIFF')
  view.setUint32(4, 36 + bytes, true)
  text(view, 8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * channels * 2, true)
  view.setUint16(32, channels * 2, true)
  view.setUint16(34, 16, true)
  text(view, 36, 'data')
  view.setUint32(40, bytes, true)
  for (let frame = 0; frame < frames; frame += 1) {
    for (const [channel, tone] of tones.entries()) view.setInt16(44 + (frame * channels + channel) * 2, tone === 0 ? 0 : Math.round(6000 * Math.sin((2 * Math.PI * tone * frame) / RATE)), true)
  }
  return new Blob([view.buffer], { type: 'audio/wav' })
}

/** Força de um tom no primeiro canal de um WAV gravado pelo app. */
async function strength(blob: Blob, frequency: number): Promise<number> {
  const view = new DataView(await blob.arrayBuffer())
  const channels = view.getUint16(22, true)
  let at = 12
  while (view.getUint32(at, false) !== 0x64617461) at += 8 + view.getUint32(at + 4, true)
  let sine = 0
  let cosine = 0
  for (let frame = 0; frame < RATE; frame += 1) {
    const value = view.getInt16(at + 8 + frame * channels * 2, true)
    sine += (2 * value * Math.sin((2 * Math.PI * frequency * frame) / RATE)) / RATE
    cosine += (2 * value * Math.cos((2 * Math.PI * frequency * frame) / RATE)) / RATE
  }
  return Math.hypot(sine, cosine) / 6000
}

const tagsOf = async (blob: Blob) => {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  return input.getMetadataTags()
}

/** Um MP3 com etiquetas de verdade: as do ID3v2 (texto e capa) na frente do som convertido pelo app. */
async function taggedMp3(): Promise<File> {
  const { blob } = await runMedia('convertAudio', { file: makeWav([440, 440], 2), output: { target: 'mp3', bitrate: 128_000 } })
  const frame = (id: string, body: number[]) => [...id].map((char) => char.charCodeAt(0)).concat([0, 0, body.length >> 8, body.length & 255, 0, 0], body)
  const latin = (value: string) => [0, ...[...value].map((char) => char.charCodeAt(0))]
  const cover = [0, ...[...'image/png'].map((char) => char.charCodeAt(0)), 0, 3, 0, 137, 80, 78, 71, 1, 2, 3, 4]
  const frames = [...frame('TIT2', latin('Canção')), ...frame('TPE1', latin('João')), ...frame('TALB', latin('Disco')), ...frame('APIC', cover)]
  const head = [73, 68, 51, 3, 0, 0, 0, 0, frames.length >> 7, frames.length & 127]
  return new File([new Uint8Array([...head, ...frames]), blob], 'musica.mp3')
}

describe('som de filme (5.1)', SLOW, () => {
  it('o centro e os traseiros continuam no arquivo estéreo', async () => {
    const { blob } = await runMedia('convertAudio', { file: makeWav([500, 700, 900, 0, 1100, 1300], 1), output: WAV })
    expect(await strength(blob, 500)).toBeCloseTo(1, 1)
    expect(await strength(blob, 900)).toBeCloseTo(Math.SQRT1_2, 1)
    expect(await strength(blob, 1100)).toBeCloseTo(Math.SQRT1_2, 1)
  })
})

describe('etiquetas da música', SLOW, () => {
  it.each(['mp3', 'm4a', 'ogg', 'wav'] as const)('título, artista, álbum e capa vão para o %s', async (target) => {
    const { blob } = await runMedia('convertAudio', { file: await taggedMp3(), output: { target, bitrate: 128_000 } })
    const tags = await tagsOf(blob)
    expect(tags).toMatchObject({ title: 'Canção', artist: 'João', album: 'Disco' })
    if (target !== 'wav') expect(tags.images?.[0]).toMatchObject({ mimeType: 'image/png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]) })
  })

  it('no Editar áudio: um arquivo de um som só guarda as etiquetas; vários sons juntos, não', async () => {
    const file = await taggedMp3()
    const edit = async (ids: string[]) => {
      const [track] = planAudio(NEUTRAL_PROJECT, ids.map((id) => ({ id, duration: 2, levels: null }))).tracks
      if (!track) throw new Error('sem plano')
      const [result] = await runMedia('renderAudio', { track, sources: Object.fromEntries(ids.map((id) => [id, { file }])), split: NEUTRAL_PROJECT.split, output: { target: 'mp3', bitrate: 128_000 } })
      if (!result) throw new Error('sem resultado')
      return tagsOf(result.blob)
    }
    expect(await edit(['a'])).toMatchObject({ title: 'Canção', artist: 'João' })
    expect((await edit(['a', 'b'])).title).toBeUndefined()
  })
})

describe('arquivo incompleto ou danificado', SLOW, () => {
  const inspect = (file: Blob) => runMedia('inspectAudio', { file })

  it('WAV que anuncia mais do que tem', async () => {
    const info = await inspect(makeWav([440], 2, 6))
    expect(info.duration).toBeCloseTo(2, 1)
    expect(info.declaredDuration).toBeCloseTo(6, 1)
  })

  it('MP3 e M4A cortados no meio, e MP3 com um pedaço estragado', async () => {
    for (const target of ['mp3', 'm4a'] as const) {
      const { blob } = await runMedia('convertAudio', { file: makeWav([440, 440], 10), output: { target, bitrate: 128_000 } })
      const info = await inspect(blob.slice(0, Math.floor(blob.size * 0.5)))
      expect(info.declaredDuration, target).toBeCloseTo(10, 0)
      expect(info.duration, target).toBeGreaterThan(3)
      expect(info.duration, target).toBeLessThan(6)
      if (target === 'm4a') continue
      const bytes = new Uint8Array(await blob.arrayBuffer())
      bytes.fill(0x55, bytes.length * 0.4, bytes.length * 0.6)
      const damaged = await inspect(new Blob([bytes]))
      expect(damaged.declaredDuration).toBeCloseTo(10, 0)
      expect(damaged.duration).toBeLessThan(9)
    }
  })

  it('arquivos inteiros não são acusados', async () => {
    const wav = makeWav([440], 2)
    // Gravado ao vivo: o cabeçalho não sabe o tamanho (tudo em 1, ou zero).
    const live = new DataView(await wav.arrayBuffer())
    live.setUint32(40, 0xffffffff, true)
    const files = [wav, new Blob([live.buffer])]
    for (const target of ['mp3', 'm4a', 'ogg'] as const) files.push((await runMedia('convertAudio', { file: wav, output: { target, bitrate: 96_000 } })).blob)
    files.push(await taggedMp3())
    for (const file of files) expect((await inspect(file)).declaredDuration).toBeUndefined()
  })

  it('M4A com um pedaço estragado: a mensagem diz o que houve', async () => {
    const { blob } = await runMedia('convertAudio', { file: makeWav([440, 440], 10), output: { target: 'm4a', bitrate: 128_000 } })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    for (let at = Math.floor(bytes.length * 0.5); at < bytes.length * 0.7; at += 1) bytes[at] = (at * 73) & 255
    await expect(runMedia('convertAudio', { file: new Blob([bytes]), output: WAV })).rejects.toThrow('Uma parte deste arquivo está danificada, e não é possível ler o áudio dela. Use outra cópia do áudio.')
  })
})
