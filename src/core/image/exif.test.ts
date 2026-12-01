import { describe, expect, it } from 'vitest'
import { orientationOf, readMetadata, stripMetadata } from './exif'

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0))
const u16 = (value: number) => [value >> 8, value & 255]
const u32 = (value: number) => [value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255]
const segment = (marker: number, data: number[]) => [0xff, marker, ...u16(data.length + 2), ...data]

/** EXIF (Motorola) com orientação, modelo e GPS em São Paulo. */
function exif(): number[] {
  const model = [...ascii('Celular X'), 0]
  const ifd = 8
  const gps = ifd + 2 + 3 * 12 + 4
  const modelAt = gps + 2 + 4 * 12 + 4
  const latAt = modelAt + model.length
  const rational = (...values: number[]) => values.flatMap((value) => [...u32(value), ...u32(1)])
  return [
    ...ascii('MM'), 0, 42, ...u32(ifd),
    ...u16(3),
    ...u16(0x0110), ...u16(2), ...u32(model.length), ...u32(modelAt),
    ...u16(0x0112), ...u16(3), ...u32(1), ...u16(6), 0, 0,
    ...u16(0x8825), ...u16(4), ...u32(1), ...u32(gps),
    ...u32(0),
    ...u16(4),
    ...u16(1), ...u16(2), ...u32(2), ...ascii('S'), 0, 0, 0,
    ...u16(2), ...u16(5), ...u32(3), ...u32(latAt),
    ...u16(3), ...u16(2), ...u32(2), ...ascii('W'), 0, 0, 0,
    ...u16(4), ...u16(5), ...u32(3), ...u32(latAt + 24),
    ...u32(0),
    ...model, ...rational(23, 33, 0), ...rational(46, 38, 0),
  ]
}

const SCAN = [0xff, 0xda, 0, 4, 1, 1, 0x11, 0xff, 0x00, 0x22, 0xff, 0xd0, 0x33]
const jpeg = (...extra: number[][]) => new Uint8Array([0xff, 0xd8, ...segment(0xe0, ascii('JFIF\0abcdefghi')), ...extra.flat(), ...segment(0xdb, [1, 2, 3]), ...SCAN, 0xff, 0xd9])
const EXIF = segment(0xe1, [...ascii('Exif\0\0'), ...exif()])
const has = (bytes: Uint8Array, text: string) => new TextDecoder('latin1').decode(bytes).includes(text)

describe('metadados da foto', () => {
  it('JPG: modelo, orientação e lugar', () => {
    const read = readMetadata(jpeg(EXIF, segment(0xfe, ascii('segredo'))), 'jpeg')
    expect(read.entries).toContainEqual({ label: 'Modelo da câmera', value: 'Celular X' })
    expect(orientationOf(read)).toBe(6)
    expect(read.position?.latitude).toBeCloseTo(-23.55)
    expect(read.position?.longitude).toBeCloseTo(-46.633, 2)
    expect(read.blocks).toEqual(['Comentário'])
  })

  it('TIFF: o EXIF é o próprio arquivo, com o lugar e os outros blocos', () => {
    const read = readMetadata(new Uint8Array(exif()), 'tiff')
    expect(read.entries).toContainEqual({ label: 'Modelo da câmera', value: 'Celular X' })
    expect(read.position?.latitude).toBeCloseTo(-23.55)
    const withXmp = new Uint8Array([...ascii('II'), 42, 0, 8, 0, 0, 0, 1, 0, 0xbc, 0x02, 1, 0, 4, 0, 0, 0, 1, 2, 3, 4, 0, 0, 0, 0])
    expect(readMetadata(withXmp, 'tiff').blocks).toEqual(['XMP (dados de edição)'])
    expect(readMetadata(new Uint8Array(ascii('II')), 'tiff').blocks).toContain('EXIF danificado')
    // Tirar os dados de um TIFF só regravando a imagem.
    expect(stripMetadata(new Uint8Array(exif()), 'tiff', 1)).toBeNull()
  })

  it('JPG limpo: fica a imagem e, para não aparecer deitada, só a orientação', () => {
    const icc = segment(0xe2, ascii('ICC_PROFILE\0perfil'))
    const clean = stripMetadata(jpeg(EXIF, icc, segment(0xfe, ascii('segredo')), segment(0xed, ascii('Photoshop'))), 'jpeg', 6)
    if (!clean) throw new Error('sem resultado')
    const read = readMetadata(clean, 'jpeg')
    expect(read.entries).toEqual([{ label: 'Orientação', value: 'Girada 90° à direita' }])
    expect(read.position).toBeNull()
    for (const text of ['Celular', 'segredo', 'Photoshop']) expect(has(clean, text), text).toBe(false)
    expect(has(clean, 'ICC_PROFILE')).toBe(true)
    expect([...clean.slice(-SCAN.length - 2)]).toEqual([...SCAN, 0xff, 0xd9])
  })

  it('o que vem depois do fim da imagem (foto extra do celular, com GPS próprio) também sai', () => {
    const clean = stripMetadata(new Uint8Array([...jpeg(EXIF), ...jpeg(EXIF), ...ascii('MotionPhoto_Data')]), 'jpeg', 1)
    if (!clean) throw new Error('sem resultado')
    expect(has(clean, 'Celular')).toBe(false)
    expect(has(clean, 'MotionPhoto')).toBe(false)
    expect(clean.length).toBe(jpeg().length)
  })

  it('JPG progressivo: as várias varreduras ficam', () => {
    const progressive = new Uint8Array([0xff, 0xd8, ...EXIF, ...segment(0xdb, [1]), ...SCAN, ...segment(0xc4, [9, 9]), ...SCAN, 0xff, 0xd9, 7, 7, 7])
    const clean = stripMetadata(progressive, 'jpeg', 1)
    expect([...(clean ?? [])]).toEqual([0xff, 0xd8, ...segment(0xdb, [1]), ...SCAN, ...segment(0xc4, [9, 9]), ...SCAN, 0xff, 0xd9])
  })

  it('PNG: textos, datas e EXIF saem; os blocos da imagem ficam', () => {
    const chunk = (type: string, data: number[]) => [...u32(data.length), ...ascii(type), ...data, 0, 0, 0, 0]
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunk('IHDR', [1]), ...chunk('tEXt', ascii('Author\0Fulano')), ...chunk('eXIf', exif()), ...chunk('IDAT', [2]), ...chunk('IEND', [])])
    expect(readMetadata(png, 'png').entries).toContainEqual({ label: 'Author', value: 'Fulano' })
    const clean = stripMetadata(png, 'png', 1)
    if (!clean) throw new Error('sem resultado')
    expect(readMetadata(clean, 'png').entries).toEqual([])
    for (const type of ['IHDR', 'IDAT', 'IEND']) expect(has(clean, type)).toBe(true)
  })

  it('arquivo cortado ou com EXIF estragado não trava', () => {
    const whole = jpeg(EXIF)
    for (let size = 0; size < whole.length; size += 1) {
      expect(() => readMetadata(whole.subarray(0, size), 'jpeg')).not.toThrow()
      expect(() => stripMetadata(whole.subarray(0, size), 'jpeg', 1)).not.toThrow()
    }
    expect(stripMetadata(whole, 'heic', 1)).toBeNull()
  })
})
