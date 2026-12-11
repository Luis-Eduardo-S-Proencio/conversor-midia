import { unzlibSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildTiff, lzwEncode, type TiffRecipe } from '../../../test/tiff-builder'
import { encodeTiff } from '../encode/tiff'
import { UserError } from '../../user-error'
import { UnsupportedTiffError, countTiffPages, decodeTiff, lzwDecode, packBitsDecode, type Inflate } from './tiff'

const inflate: Inflate = (bytes, size) => unzlibSync(bytes, { out: new Uint8Array(size) })
const decode = (bytes: Uint8Array, maxPixels = 1_000_000) => decodeTiff(bytes, { inflate, maxPixels })

/** Cada pixel e canal com um valor próprio: trocar linha, coluna ou canal aparece. */
const pattern = (x: number, y: number, channel: number) => (x * 7 + y * 31 + channel * 83) % 256

const pixelOf = ({ data, width }: { data: Uint8ClampedArray; width: number }, x: number, y: number) => Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4))

const base: TiffRecipe = { width: 37, height: 23, sample: pattern }

function expectPattern(recipe: TiffRecipe) {
  const image = decode(buildTiff(recipe))
  expect([image.width, image.height]).toEqual([recipe.width, recipe.height])
  for (let y = 0; y < recipe.height; y += 1) {
    for (let x = 0; x < recipe.width; x += 1) {
      const expected = [0, 1, 2].map((channel) => pattern(x, y, channel))
      const got = pixelOf(image, x, y)
      if (got[0] !== expected[0] || got[1] !== expected[1] || got[2] !== expected[2] || got[3] !== 255) throw new Error(`${x},${y}: ${got.join()} em vez de ${expected.join()}`)
    }
  }
}

describe('TIFF: todos os pixels no lugar', () => {
  const compressions = { 'sem compressão': 1, LZW: 5, Deflate: 8, 'Deflate antigo': 32946, PackBits: 32773 }
  for (const [name, compression] of Object.entries(compressions)) {
    for (const big of [false, true]) {
      it(`${name}, ${big ? 'big-endian' : 'little-endian'}, em faixas de 5 linhas`, () => expectPattern({ ...base, compression, big, rowsPerStrip: 5 }))
    }
    it(`${name}, em blocos que passam da borda`, () => expectPattern({ ...base, compression, tile: { width: 16, height: 16 } }))
    it(`${name}, com um plano por canal`, () => expectPattern({ ...base, compression, planar: 2, rowsPerStrip: 4 }))
  }

  for (const compression of [5, 8]) {
    it(`com preditor (${compression})`, () => expectPattern({ ...base, compression, predictor: 2 }))
    it(`com preditor e planos separados (${compression})`, () => expectPattern({ ...base, compression, predictor: 2, planar: 2 }))
  }

  it('16 bits por canal, nas duas ordens, com e sem preditor: vale o byte alto', () => {
    const sample = (x: number, y: number, channel: number) => pattern(x, y, channel) * 256 + 200
    for (const big of [false, true]) {
      for (const predictor of [1, 2] as const) {
        const image = decode(buildTiff({ ...base, bits: 16, sample, big, predictor, compression: 5 }))
        expect(pixelOf(image, 30, 20)).toEqual([pattern(30, 20, 0), pattern(30, 20, 1), pattern(30, 20, 2), 255])
        expect(pixelOf(image, 0, 0)).toEqual([pattern(0, 0, 0), pattern(0, 0, 1), pattern(0, 0, 2), 255])
      }
    }
  })

  it('tons de cinza; "branco é zero" inverte', () => {
    expect(pixelOf(decode(buildTiff({ ...base, channels: 1 })), 3, 4)).toEqual([...Array<number>(3).fill(pattern(3, 4, 0)), 255])
    expect(pixelOf(decode(buildTiff({ ...base, channels: 1, photometric: 0 })), 3, 4)).toEqual([...Array<number>(3).fill(255 - pattern(3, 4, 0)), 255])
  })

  it('preto e branco de 1 bit, com a linha que não fecha o byte', () => {
    const image = decode(buildTiff({ ...base, channels: 1, bits: 1, photometric: 0, compression: 32773, sample: (x, y) => (x + y) % 2 }))
    expect(pixelOf(image, 0, 0)).toEqual([255, 255, 255, 255])
    expect(pixelOf(image, 36, 1)).toEqual([0, 0, 0, 255])
    expect(pixelOf(image, 36, 22)).toEqual([255, 255, 255, 255])
  })

  it('paleta de 4 e de 8 bits, em cores de 16 bits ou de 8', () => {
    for (const bits of [4, 8] as const) {
      for (const scale of [257, 1]) {
        const size = 1 << bits
        const colorMap = [0, 1, 2].flatMap((channel) => Array.from({ length: size }, (_, index) => ((index * 13 + channel * 60) % 256) * scale))
        const image = decode(buildTiff({ ...base, channels: 1, bits, photometric: 3, colorMap, sample: (x, y) => (x + y) % 16 }))
        expect(pixelOf(image, 4, 5), `${bits} bits`).toEqual([(9 * 13) % 256, (9 * 13 + 60) % 256, (9 * 13 + 120) % 256, 255])
      }
    }
  })

  it('transparência: solta, já multiplicada e canal a mais que não é transparência', () => {
    const sample = (_x: number, _y: number, channel: number) => (channel === 3 ? 128 : 64)
    const recipe: TiffRecipe = { ...base, channels: 4, sample }
    expect(pixelOf(decode(buildTiff({ ...recipe, extraSamples: [2] })), 1, 1)).toEqual([64, 64, 64, 128])
    expect(pixelOf(decode(buildTiff({ ...recipe, extraSamples: [1] })), 1, 1)).toEqual([128, 128, 128, 128])
    expect(pixelOf(decode(buildTiff({ ...recipe, extraSamples: [0] })), 1, 1)).toEqual([64, 64, 64, 255])
    expect(pixelOf(decode(buildTiff({ ...recipe, extraSamples: [2], planar: 2 })), 1, 1)).toEqual([64, 64, 64, 128])
  })

  it('a orientação gravada é aplicada', () => {
    // Onde o pixel (0, 0) gravado aparece, e as medidas, em cada orientação.
    const corners: Record<number, [number, number]> = { 1: [0, 0], 2: [36, 0], 3: [36, 22], 4: [0, 22], 5: [0, 0], 6: [22, 0], 7: [22, 36], 8: [0, 36] }
    const sample = (x: number, y: number) => (x === 0 && y === 0 ? 255 : x === 1 && y === 0 ? 100 : 0)
    // Para onde foi o vizinho da direita.
    const neighbors: Record<number, [number, number]> = { 1: [1, 0], 2: [35, 0], 3: [35, 22], 4: [1, 22], 5: [0, 1], 6: [22, 1], 7: [22, 35], 8: [0, 35] }
    for (let orientation = 1; orientation <= 8; orientation += 1) {
      const image = decode(buildTiff({ ...base, sample, orientation }))
      expect([image.width, image.height], `${orientation}`).toEqual(orientation < 5 ? [37, 23] : [23, 37])
      expect(pixelOf(image, ...(corners[orientation] as [number, number]))[0], `${orientation}`).toBe(255)
      expect(pixelOf(image, ...(neighbors[orientation] as [number, number]))[0], `${orientation}`).toBe(100)
    }
  })

  it('lê o TIFF que o próprio site grava, com e sem transparência', () => {
    for (const alpha of [255, 90]) {
      const rgba = new Uint8ClampedArray(37 * 23 * 4)
      for (let at = 0; at < rgba.length; at += 1) rgba[at] = at % 4 === 3 ? alpha : (at * 11) % 256
      const parts = [...encodeTiff({ width: 37, height: 23, readRows: (y, rows) => rgba.slice(y * 37 * 4, (y + rows) * 37 * 4) })]
      const file = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
      let at = 0
      for (const part of parts) {
        file.set(part, at)
        at += part.length
      }
      expect(decode(file).data).toEqual(rgba)
    }
  })
})

describe('TIFF: páginas e recusas', () => {
  it('conta as páginas, sem as miniaturas, e usa a primeira', () => {
    expect(countTiffPages(buildTiff({ ...base, pages: 3 }))).toBe(3)
    const withThumbnail = buildTiff({ ...base, pages: 3, thumbnails: [0] })
    expect(countTiffPages(withThumbnail)).toBe(2)
    expect(decode(withThumbnail).width).toBe(37)
  })

  it('o que não lê é recusado com a explicação, nunca mostrado errado', () => {
    const refused: Record<string, TiffRecipe> = {
      CMYK: { ...base, channels: 4, photometric: 5 },
      'JPEG dentro do TIFF': { ...base, compression: 7 },
      'fax (CCITT)': { ...base, channels: 1, bits: 1, compression: 4 },
      'bits ao contrário': { ...base, extra: [[266, 3, 2]] },
      'ponto flutuante': { ...base, extra: [[339, 3, 3]] },
    }
    for (const [name, recipe] of Object.entries(refused)) expect(() => decode(buildTiff(recipe)), name).toThrow(UnsupportedTiffError)
  })

  it('foto RAW não abre a miniatura dela como se fosse a foto', () => {
    expect(() => decode(buildTiff({ ...base, extra: [[50706, 4, 1]] }))).toThrow(/RAW/)
    expect(() => decode(buildTiff({ ...base, thumbnails: [0] }))).toThrow(/RAW/)
    const canon = buildTiff(base)
    canon.set([0x43, 0x52], 8)
    expect(() => decode(canon)).toThrow(/RAW/)
  })

  it('medidas enormes são recusadas antes de reservar memória', () => {
    const bytes = buildTiff(base)
    const huge = buildTiff({ ...base, extra: [] })
    expect(() => decode(bytes, 10)).toThrow('mais pixels do que um navegador consegue abrir')
    // Largura trocada por 4 bilhões no próprio campo.
    const view = new DataView(huge.buffer)
    const directory = view.getUint32(4, true)
    for (let index = 0; index < view.getUint16(directory, true); index += 1) {
      const entry = directory + 2 + index * 12
      if (view.getUint16(entry, true) === 256) view.setUint32(entry + 8, 0xffffffff, true)
    }
    expect(() => decode(huge)).toThrow('mais pixels do que um navegador consegue abrir')
  })

  it('arquivo cortado ou estragado dá erro, sem travar', () => {
    for (const compression of [1, 5, 8, 32773]) {
      const bytes = buildTiff({ ...base, compression, rowsPerStrip: 4 })
      for (const share of [0.02, 0.2, 0.5, 0.8, 0.95]) {
        const cut = bytes.slice(0, Math.floor(bytes.length * share))
        expect(() => decode(cut), `${compression} em ${share}`).toThrow(UserError)
      }
      for (let seed = 1; seed < 40; seed += 1) {
        const noisy = bytes.slice()
        for (let at = seed; at < noisy.length; at += 37) noisy[at] = (at * 91 + seed) & 255
        try {
          decode(noisy)
        } catch (error) {
          expect(error).toBeInstanceOf(UserError)
        }
      }
    }
  })

  it('diretórios que apontam em círculo não prendem a leitura', () => {
    const bytes = buildTiff({ ...base, pages: 2 })
    const view = new DataView(bytes.buffer)
    const first = view.getUint32(4, true)
    const second = view.getUint32(first + 2 + view.getUint16(first, true) * 12, true)
    view.setUint32(second + 2 + view.getUint16(second, true) * 12, first, true)
    expect(countTiffPages(bytes)).toBe(2)
  })
})

describe('descompressão', () => {
  it('LZW: troca de largura, tabela cheia e sequência que ainda não existe', () => {
    let state = 7
    const random = Uint8Array.from({ length: 60_000 }, () => {
      state = (state * 16807) % 2147483647
      return state % 5
    })
    expect(lzwDecode(lzwEncode(random), random.length)).toEqual(random)
    const repeated = new Uint8Array(5000).fill(9)
    expect(lzwDecode(lzwEncode(repeated), repeated.length)).toEqual(repeated)
  })

  it('LZW antigo é recusado; dados que acabam antes da hora também', () => {
    expect(() => lzwDecode(Uint8Array.from([0, 1, 2, 3]), 10)).toThrow(UnsupportedTiffError)
    const bytes = lzwEncode(Uint8Array.from({ length: 1000 }, (_, at) => at % 251))
    expect(() => lzwDecode(bytes.subarray(0, 100), 1000)).toThrow(UserError)
  })

  it('PackBits: repetição, trecho literal e o código que não faz nada', () => {
    expect([...packBitsDecode(Uint8Array.from([0xfe, 0xaa, 0x02, 0x80, 0x00, 0x2a, 128, 0xfd, 0xaa]), 10)]).toEqual([0xaa, 0xaa, 0xaa, 0x80, 0x00, 0x2a, 0xaa, 0xaa, 0xaa, 0xaa])
  })
})
