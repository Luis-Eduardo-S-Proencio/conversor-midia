import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef } from '@cantoo/pdf-lib'
import { describe, expect, it } from 'vitest'
import { compress } from './pdf/compress'

// Comprimir PDF, no Chromium: a transparência e o perfil de cor das imagens continuam os do original.

const name = (text: string) => PDFName.of(text)
const context = { progress: () => {}, step: () => {} }
const SIDE = 400

/** Granulado: comprime mal sem perdas, como uma foto. */
function noise(channels: number): Uint8Array {
  let seed = 7
  return Uint8Array.from({ length: SIDE * SIDE * channels }, () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff
    return (seed >> 16) & 0xff
  })
}

async function jpeg(): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(SIDE, SIDE)
  const pixels = new ImageData(SIDE, SIDE)
  noise(4).forEach((value, index) => (pixels.data[index] = index % 4 === 3 ? 255 : value))
  canvas.getContext('2d')?.putImageData(pixels, 0, 0)
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 })).arrayBuffer())
}

interface Extra {
  mask?: { matte?: boolean }
  /** Espaço de cor com perfil, de quantos componentes. */
  profile?: number
}

async function makePdf({ mask, profile }: Extra): Promise<Blob> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([400, 400])
  const bytes = await jpeg()
  const base = { Type: 'XObject', Subtype: 'Image', Width: SIDE, Height: SIDE, BitsPerComponent: 8 }
  const dict = doc.context.obj({ ...base, ColorSpace: 'DeviceRGB', Filter: 'DCTDecode', Length: bytes.length })
  if (mask) {
    const alpha = doc.context.flateStream(noise(1), { ...base, ColorSpace: 'DeviceGray', ...(mask.matte && { Matte: [0, 0, 0] }) })
    dict.set(name('SMask'), doc.context.register(alpha))
  }
  if (profile) dict.set(name('ColorSpace'), doc.context.obj([name('ICCBased'), doc.context.register(doc.context.flateStream(new Uint8Array(500), { N: profile }))]))
  page.node.setXObject(name('Foto'), doc.context.register(PDFRawStream.of(dict, bytes)))
  return new Blob([(await doc.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
}

/** A foto do resultado e a máscara dela. */
async function squeeze(extra: Extra) {
  const { blob, images } = await compress({ file: await makePdf(extra), level: 'strong' }, context)
  const doc = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()))
  const photo = doc.getPage(0).node.Resources()?.lookup(name('XObject'), PDFDict).lookup(name('Foto')) as PDFRawStream
  const mask = photo.dict.get(name('SMask'))
  return { images, photo: photo.dict, mask: mask instanceof PDFRef ? (doc.context.lookup(mask) as PDFRawStream).dict : undefined }
}

const side = (dict: PDFDict) => dict.lookup(name('Width'), PDFNumber).asNumber()

describe('Comprimir PDF: imagens', () => {
  it('a máscara da transparência continua em tons de cinza, e a foto diminui', async () => {
    const { images, photo, mask } = await squeeze({ mask: {} })
    expect(images).toBe(1)
    expect(photo.lookup(name('ColorSpace'))).toBe(name('DeviceRGB'))
    expect(mask?.lookup(name('ColorSpace'))).toBe(name('DeviceGray'))
  })

  it('com a cor de fundo misturada (Matte), foto e máscara ficam do mesmo tamanho', async () => {
    const { photo, mask } = await squeeze({ mask: { matte: true } })
    expect(mask && side(mask)).toBe(side(photo))
    expect(mask?.lookup(name('ColorSpace'))).toBe(name('DeviceGray'))
  })

  it('o perfil de cor da foto continua nela', async () => {
    const { images, photo } = await squeeze({ profile: 3 })
    expect(images).toBe(1)
    const space = photo.lookup(name('ColorSpace'))
    expect(space instanceof PDFArray && space.lookup(0)).toBe(name('ICCBased'))
  })
})
