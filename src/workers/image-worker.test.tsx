import { unzipSync } from 'fflate'
import { afterAll, describe, expect, it } from 'vitest'
import { DEFAULT_FRAMING, FREE_FRAME_COLOR, planCollage, type CollagePhoto, type CollagePlan } from '../core/image/collage'
import { detectImageType } from '../core/image/signature'
import { readIco, readPdf, readTiff } from '../test/format-readers'
import { withExifOrientation } from '../test/image-bytes'
import { encodeAnimatedGifForTest } from '../test/gif-builder'
import { buildTiff } from '../test/tiff-builder'
import type { ImproveSettings } from '../core/image/improve'
import { createImageWorkerClient } from './image-client'
import type { CollageJob, DetailJob, ImageJob } from './image-protocol'
import heicUrl from '../../tests/fixtures/images/quadrantes.heic?url'
import tiffUrl from '../../tests/fixtures/images/quadrantes.tif?url'

// Worker real, no Chromium: confere bytes, dimensões e pixels do resultado, não só "gerou algo".
const client = createImageWorkerClient()
afterAll(() => client.dispose())

type Draw = (context: OffscreenCanvasRenderingContext2D, width: number, height: number) => void

async function makeImage(width: number, height: number, draw: Draw, type = 'image/png', quality?: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  draw(context, width, height)
  return canvas.convertToBlob({ type, quality })
}

/** Vermelho, verde e azul em três quadrantes; o quarto (inferior direito) transparente. */
const quadrants: Draw = (context, width, height) => {
  const [w, h] = [width / 2, height / 2]
  context.fillStyle = '#ff0000'
  context.fillRect(0, 0, w, h)
  context.fillStyle = '#00ff00'
  context.fillRect(w, 0, w, h)
  context.fillStyle = '#0000ff'
  context.fillRect(0, h, w, h)
}

async function inspect(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const pixel = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data)
  return { width: canvas.width, height: canvas.height, pixel }
}

async function formatOf(blob: Blob) {
  return detectImageType(new Uint8Array(await blob.arrayBuffer()))
}

/** Cor aproximada: JPEG altera levemente os valores. */
function expectColor(actual: number[], expected: [number, number, number]) {
  expected.forEach((channel, index) => expect(Math.abs((actual[index] ?? -1) - channel)).toBeLessThanOrEqual(12))
}

describe('Worker de imagens (Chromium real)', () => {
  it('PNG → JPG: gera JPEG de verdade, mantém dimensões e cores e pinta a transparência de branco', async () => {
    const png = await makeImage(64, 64, quadrants)
    const result = await client.run({ kind: 'convert', file: png, target: 'jpeg', quality: 0.92, background: '#ffffff' })

    expect(result.blob.type).toBe('image/jpeg')
    expect(await formatOf(result.blob)).toEqual({ kind: 'supported', format: 'jpeg' })
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([64, 64])
    expectColor(output.pixel(16, 16), [255, 0, 0])
    expectColor(output.pixel(48, 16), [0, 255, 0])
    expectColor(output.pixel(16, 48), [0, 0, 255])
    expectColor(output.pixel(48, 48), [255, 255, 255])
  })

  it('usa o fundo escolhido onde a imagem era transparente', async () => {
    const png = await makeImage(64, 64, quadrants)
    const result = await client.run({ kind: 'convert', file: png, target: 'jpeg', quality: 0.92, background: '#000000' })
    expectColor((await inspect(result.blob)).pixel(48, 48), [0, 0, 0])
  })

  it('JPG → PNG gera PNG com as mesmas dimensões', async () => {
    const jpeg = await makeImage(40, 30, quadrants, 'image/jpeg', 0.9)
    const png = await client.run({ kind: 'convert', file: jpeg, target: 'png', quality: 0.85, background: '#ffffff' })
    expect(await formatOf(png.blob)).toEqual({ kind: 'supported', format: 'png' })
    expect([png.width, png.height]).toEqual([40, 30])
  })

  it('PNG → WEBP gera WEBP e preserva a transparência', async () => {
    const png = await makeImage(40, 30, quadrants)
    const webp = await client.run({ kind: 'convert', file: png, target: 'webp', quality: 0.85, background: '#ffffff' })
    expect(await formatOf(webp.blob)).toEqual({ kind: 'supported', format: 'webp' })
    expect((await inspect(webp.blob)).pixel(30, 25)[3]).toBeLessThan(10)
  })

  it('qualidade menor gera arquivo menor', async () => {
    const noise = await makeImage(256, 256, (context, width, height) => {
      const image = context.createImageData(width, height)
      for (let index = 0; index < image.data.length; index += 1) image.data[index] = (index * 7919) % 256
      context.putImageData(image, 0, 0)
    })
    const low = await client.run({ kind: 'convert', file: noise, target: 'jpeg', quality: 0.3, background: '#ffffff' })
    const high = await client.run({ kind: 'convert', file: noise, target: 'jpeg', quality: 0.9, background: '#ffffff' })
    expect(low.blob.size).toBeLessThan(high.blob.size)
  })

  it('aplica a orientação EXIF: foto girada sai com largura e altura trocadas', async () => {
    const halves: Draw = (context, width, height) => {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, width / 2, height)
      context.fillStyle = '#0000ff'
      context.fillRect(width / 2, 0, width / 2, height)
    }
    const jpeg = await makeImage(64, 32, halves, 'image/jpeg', 0.95)
    const rotated = new Blob([withExifOrientation(new Uint8Array(await jpeg.arrayBuffer()), 6)], { type: 'image/jpeg' })

    const result = await client.run({ kind: 'convert', file: rotated, target: 'png', quality: 0.85, background: '#ffffff' })
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([32, 64])
    expectColor(output.pixel(16, 12), [255, 0, 0]) // a metade esquerda foi para cima
    expectColor(output.pixel(16, 52), [0, 0, 255])
  })

  it('arquivo corrompido falha com o código decode-failed', async () => {
    const broken = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])])
    await expect(client.run({ kind: 'convert', file: broken, target: 'jpeg', quality: 0.85, background: '#ffffff' })).rejects.toMatchObject({
      code: 'decode-failed',
    })
  })

  it('prévia e miniatura respeitam o tamanho máximo e mantêm a proporção', async () => {
    const png = await makeImage(400, 200, quadrants)
    const result = await client.run({ kind: 'preview', file: png, previewSize: 100, thumbnailSize: 48 })

    expect([result.width, result.height]).toEqual([400, 200])
    const preview = await inspect(result.preview)
    expect([preview.width, preview.height]).toEqual([100, 50])
    const thumbnail = await inspect(result.thumbnail)
    expect([thumbnail.width, thumbnail.height]).toEqual([48, 24])
  })

  it('sonda: o Chromium gera WEBP pelo canvas', async () => {
    await expect(client.run({ kind: 'probe' })).resolves.toEqual({ kind: 'probe', webpEncoding: true })
  })

  it('ZIP: guarda os arquivos com os nomes pedidos, sem alterar o conteúdo', async () => {
    const first = await makeImage(10, 10, quadrants)
    const second = await makeImage(20, 20, quadrants, 'image/jpeg', 0.9)
    const result = await client.run({
      kind: 'zip',
      entries: [
        { name: 'praia.png', blob: first },
        { name: 'café da manhã.jpg', blob: second },
      ],
    })

    expect(result.blob.type).toBe('application/zip')
    const files = unzipSync(new Uint8Array(await result.blob.arrayBuffer()))
    expect(Object.keys(files)).toEqual(['praia.png', 'café da manhã.jpg'])
    expect(files['praia.png']).toEqual(new Uint8Array(await first.arrayBuffer()))
    expect(files['café da manhã.jpg']).toEqual(new Uint8Array(await second.arrayBuffer()))
  })
})

describe('Redimensionar (Chromium real)', () => {
  it('desenha nas medidas pedidas antes de codificar, com as cores no lugar e a transparência mantida', async () => {
    const png = await makeImage(64, 64, quadrants)
    const result = await client.run({
      kind: 'convert',
      file: png,
      target: 'png',
      quality: 0.92,
      background: '#ffffff',
      resize: { width: 32, height: 32 },
    })

    expect([result.width, result.height]).toEqual([32, 32])
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([32, 32])
    expectColor(output.pixel(8, 8), [255, 0, 0])
    expectColor(output.pixel(24, 8), [0, 255, 0])
    expectColor(output.pixel(8, 24), [0, 0, 255])
    expect(output.pixel(24, 24)[3]).toBe(0)
  })

  it('foto com orientação EXIF: as medidas pedidas valem para a imagem em pé', async () => {
    const halves: Draw = (context, width, height) => {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, width / 2, height)
      context.fillStyle = '#0000ff'
      context.fillRect(width / 2, 0, width / 2, height)
    }
    const jpeg = await makeImage(64, 32, halves, 'image/jpeg', 0.95)
    const rotated = new Blob([withExifOrientation(new Uint8Array(await jpeg.arrayBuffer()), 6)], { type: 'image/jpeg' })

    const result = await client.run({
      kind: 'convert',
      file: rotated,
      target: 'png',
      quality: 0.92,
      background: '#ffffff',
      resize: { width: 16, height: 32 },
    })
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([16, 32])
    expectColor(output.pixel(8, 6), [255, 0, 0]) // a metade esquerda foi para cima
    expectColor(output.pixel(8, 26), [0, 0, 255])
  })

  it('redução forte sem listras falsas (moiré): listras de 1 px viram cinza uniforme', async () => {
    const stripes = await makeImage(800, 40, (context, width, height) => {
      context.fillStyle = '#000000'
      context.fillRect(0, 0, width, height)
      context.fillStyle = '#ffffff'
      for (let x = 1; x < width; x += 2) context.fillRect(x, 0, 1, height)
    })
    const result = await client.run({
      kind: 'convert',
      file: stripes,
      target: 'png',
      quality: 0.92,
      background: '#ffffff',
      resize: { width: 103, height: 5 },
    })

    const output = await inspect(result.blob)
    const row = Array.from({ length: output.width }, (_, x) => output.pixel(x, 2)[0] ?? -1)
    expect(Math.min(...row)).toBeGreaterThanOrEqual(115)
    expect(Math.max(...row)).toBeLessThanOrEqual(140)
  })

  it('medidas exatas podem ampliar e deformar', async () => {
    const png = await makeImage(32, 32, quadrants)
    const result = await client.run({
      kind: 'convert',
      file: png,
      target: 'jpeg',
      quality: 0.92,
      background: '#ffffff',
      resize: { width: 64, height: 48 },
    })
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([64, 48])
    expectColor(output.pixel(16, 12), [255, 0, 0])
    expectColor(output.pixel(48, 36), [255, 255, 255]) // o quadrante transparente, no fundo escolhido
  })
})

describe('Formatos que o navegador não lê (Chromium real)', () => {
  const fetched = async (url: string) => (await fetch(url)).blob()
  const convertTo = (file: Blob, target: 'png' | 'jpeg' = 'png') => client.run({ kind: 'convert', file, target, quality: 0.9, background: '#ffffff' })

  it('TIFF gravado por outro programa: cores, transparência e as duas páginas', async () => {
    const file = await fetched(tiffUrl)
    const preview = await client.run({ kind: 'preview', file, previewSize: 100, thumbnailSize: 48, inspect: true })
    expect(preview).toMatchObject({ width: 64, height: 64, hasAlpha: true, pages: 2 })
    const output = await inspect((await convertTo(file)).blob)
    expect([output.width, output.height]).toEqual([64, 64])
    expect(output.pixel(16, 16)).toEqual([255, 0, 0, 255])
    expect(output.pixel(48, 16)).toEqual([0, 255, 0, 255])
    expect(output.pixel(16, 48)).toEqual([0, 0, 255, 255])
    expect(output.pixel(48, 48)[3]).toBe(0)
  })

  it('TIFF com Deflate: descomprimido no Worker, sem perder nenhum pixel', async () => {
    const sample = (x: number, y: number, channel: number) => (x * 7 + y * 31 + channel * 83) % 256
    const output = await inspect((await convertTo(new Blob([buildTiff({ width: 90, height: 70, sample, compression: 8, predictor: 2, rowsPerStrip: 16 })]))).blob)
    for (const [x, y] of [[0, 0], [89, 69], [33, 17]] as const) expect(output.pixel(x, y)).toEqual([sample(x, y, 0), sample(x, y, 1), sample(x, y, 2), 255])
  })

  it('TIFF que o leitor não lê tem explicação própria; estragado, a de sempre', async () => {
    const cmyk = new Blob([buildTiff({ width: 8, height: 8, channels: 4, photometric: 5, sample: () => 9 })])
    await expect(convertTo(cmyk)).rejects.toMatchObject({ code: 'tiff-unsupported' })
    const whole = buildTiff({ width: 80, height: 80, sample: () => 9 })
    await expect(convertTo(new Blob([whole.slice(0, 900)]))).rejects.toMatchObject({ code: 'decode-failed' })
  })

  it('HEIC: decodificado direto, sem virar outro arquivo no caminho', async () => {
    const file = await fetched(heicUrl)
    expect(await client.run({ kind: 'preview', file, previewSize: 100, thumbnailSize: 48, inspect: true })).toMatchObject({ width: 64, height: 64, hasAlpha: false })
    const output = await inspect((await convertTo(file)).blob)
    expect([output.width, output.height]).toEqual([64, 64])
  })

  it('GIF animado é reconhecido: só o primeiro quadro vale, e a tela avisa', async () => {
    const still = new Blob([encodeAnimatedGifForTest(1)])
    const moving = new Blob([encodeAnimatedGifForTest(3)])
    const preview = (file: Blob) => client.run({ kind: 'preview', file, previewSize: 100, thumbnailSize: 48, inspect: true })
    expect((await preview(still)).animated).toBe(false)
    expect((await preview(moving)).animated).toBe(true)
  })

  it('sem pedir, a prévia não gasta tempo conferindo transparência', async () => {
    const preview = await client.run({ kind: 'preview', file: await makeImage(64, 64, quadrants), previewSize: 100, thumbnailSize: 48 })
    expect(preview.hasAlpha).toBeUndefined()
  })
})

describe('Melhorar (Chromium real)', () => {
  const NONE: ImproveSettings = { denoise: 0, factor: 1, crisp: 0, sharpen: 0, radius: 2 }
  const improveTo = (file: Blob, improve: ImproveSettings, target: 'png' | 'jpeg' = 'png') => client.run({ kind: 'convert', file, target, quality: 0.92, background: '#ffffff', improve })

  /** Cinza com grão, e um quadrado escuro no meio. */
  const grainy: Draw = (context, width, height) => {
    const image = context.createImageData(width, height)
    let state = 99
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const [x, y] = [pixel % width, Math.floor(pixel / width)]
      state = (state * 16807) % 2147483647
      const dark = x > width * 0.35 && x < width * 0.65 && y > height * 0.35 && y < height * 0.65
      const value = (dark ? 60 : 170) + ((state / 2147483647) * 2 - 1) * 18
      image.data.set([value, value, value, 255], pixel * 4)
    }
    context.putImageData(image, 0, 0)
  }

  async function grainOf(blob: Blob) {
    const output = await inspect(blob)
    const values = Array.from({ length: 400 }, (_, index) => output.pixel(8 + (index % 20), 8 + Math.floor(index / 20))[0] ?? 0)
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length)
  }

  it('reduzir ruído: menos grão, com o quadrado no lugar', async () => {
    const file = await makeImage(160, 160, grainy)
    const result = await improveTo(file, { ...NONE, denoise: 0.7 })
    expect(await grainOf(result.blob)).toBeLessThan((await grainOf(file)) * 0.35)
    const output = await inspect(result.blob)
    expect(output.pixel(80, 80)[0]).toBeLessThan(80)
    expect(output.pixel(48, 80)[0]).toBeGreaterThan(150)
  })

  it('ampliar 3 vezes: medidas, cores e transparência certas', async () => {
    const result = await improveTo(await makeImage(64, 64, quadrants), { ...NONE, factor: 3, crisp: 0.4 })
    expect([result.width, result.height]).toEqual([192, 192])
    const output = await inspect(result.blob)
    expectColor(output.pixel(48, 48), [255, 0, 0])
    expectColor(output.pixel(144, 48), [0, 255, 0])
    expect(output.pixel(150, 150)[3]).toBe(0)
  })

  it('JPG: o fundo entra onde era transparente, mesmo depois de melhorar', async () => {
    const output = await inspect((await improveTo(await makeImage(64, 64, quadrants), { ...NONE, sharpen: 1 }, 'jpeg')).blob)
    expectColor(output.pixel(48, 48), [255, 255, 255])
    expectColor(output.pixel(16, 16), [255, 0, 0])
  })

  it('foto alta, processada em faixas: igual, sem emenda entre elas', async () => {
    // Três faixas de 512 linhas: a imagem de cima repete a de baixo, e o resultado tem de repetir também.
    const tall = await makeImage(40, 1400, (context) => {
      const tile = context.createImageData(40, 700)
      let state = 5
      for (let at = 0; at < tile.data.length; at += 1) {
        state = (state * 16807) % 2147483647
        tile.data[at] = at % 4 === 3 ? 255 : 90 + (state % 80)
      }
      context.putImageData(tile, 0, 0)
      context.putImageData(tile, 0, 700)
    })
    const output = await inspect((await improveTo(tall, { ...NONE, denoise: 0.5, sharpen: 1.5, radius: 6 })).blob)
    for (let y = 60; y < 640; y += 1) {
      for (const x of [3, 20, 36]) {
        const [top, bottom] = [output.pixel(x, y), output.pixel(x, y + 700)]
        for (let channel = 0; channel < 3; channel += 1) {
          const gap = Math.abs((top[channel] ?? 0) - (bottom[channel] ?? 0))
          if (gap > 1) throw new Error(`linha ${y}: ${top.join()} e ${bottom.join()}`)
        }
      }
    }
  })

  it('acima do que um navegador desenha (16384 × 16384) é recusado, com o motivo', async () => {
    const large = await makeImage(4100, 4100, (context) => context.fillRect(0, 0, 10, 10), 'image/jpeg', 0.5)
    await expect(improveTo(large, { ...NONE, factor: 4 })).rejects.toMatchObject({ code: 'too-large-output' })
  })

  describe('detalhe em tamanho real', () => {
    const detail = (job: Omit<DetailJob, 'kind'>) => client.run({ kind: 'detail', ...job })
    const pixels = (bitmap: ImageBitmap) => {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('canvas indisponível')
      context.drawImage(bitmap, 0, 0)
      return context.getImageData(0, 0, bitmap.width, bitmap.height).data
    }

    for (const [name, settings] of [
      ['nitidez e ruído', { ...NONE, denoise: 0.5, sharpen: 1.2, radius: 5 }],
      ['ampliação de 1,5', { ...NONE, factor: 1.5, crisp: 0.4, sharpen: 0.5 }],
      ['ampliação de 3', { ...NONE, factor: 3, crisp: 0.4 }],
    ] as const) {
      it(`${name}: o pedaço é igual ao mesmo lugar do arquivo`, async () => {
        // Medidas pares: 1,5 vez uma medida ímpar arredonda, e a imagem inteira fica meio pixel deslocada do pedaço.
        const file = await makeImage(160, 140, grainy)
        const whole = await createImageBitmap((await improveTo(file, settings)).blob)
        const piece = await detail({ photo: name, file, view: { x: 0.45, y: 0.4, width: 70, height: 50 }, recipe: { improve: settings } })
        expect([piece.width, piece.height]).toEqual([whole.width, whole.height])
        expect([piece.after.width, piece.before.height]).toEqual([70, 50])
        const same = await createImageBitmap(whole, piece.area.x, piece.area.y, 70, 50)
        const [a, b] = [pixels(piece.after), pixels(same)]
        let worst = 0
        for (let at = 0; at < a.length; at += 1) worst = Math.max(worst, Math.abs((a[at] ?? 0) - (b[at] ?? 0)))
        expect(worst).toBeLessThanOrEqual(2)
      })
    }

    it('antes é a foto como está, na mesma parte', async () => {
      const file = await makeImage(160, 160, grainy)
      const piece = await detail({ photo: 'antes', file, view: { x: 0, y: 1, width: 40, height: 30 }, recipe: { improve: { ...NONE, sharpen: 1 } } })
      expect(piece.area).toEqual({ x: 0, y: 130, width: 40, height: 30 })
      const original = await inspect(file)
      const before = pixels(piece.before)
      expect(Array.from(before.subarray(0, 4))).toEqual(original.pixel(0, 130))
      expect(Array.from(before.subarray((29 * 40 + 39) * 4))).toEqual(original.pixel(39, 159))
    })

    it('comprimir: o tamanho é o do arquivo que sai, e o detalhe vem dele', async () => {
      const file = await makeImage(200, 160, grainy)
      const encode = { target: 'jpeg', quality: 0.3, background: '#ffffff' } as const
      const piece = await detail({ photo: 'comprimir', file, view: { x: 0.5, y: 0.5, width: 80, height: 60 }, recipe: { encode } })
      const real = await client.run({ kind: 'convert', file, ...encode })
      expect(piece.size).toBe(real.blob.size)
      const result = await inspect(real.blob)
      const after = pixels(piece.after)
      expect(Array.from(after.subarray(0, 4))).toEqual(result.pixel(piece.area.x, piece.area.y))
      // Outra qualidade na mesma foto: outro tamanho.
      const better = await detail({ photo: 'comprimir', file, view: { x: 0.5, y: 0.5, width: 80, height: 60 }, recipe: { encode: { ...encode, quality: 0.9 } } })
      expect(better.size).toBeGreaterThan(piece.size ?? 0)
    })

    it('reduzida: as duas partes mostram o mesmo lugar, do mesmo tamanho', async () => {
      const file = await makeImage(400, 400, quadrants)
      const piece = await detail({ photo: 'reduzida', file, view: { x: 0, y: 0, width: 60, height: 60 }, recipe: { encode: { target: 'png', quality: 1, background: '#ffffff', resize: { width: 100, height: 100 } } } })
      expect([piece.width, piece.height, piece.before.width, piece.after.width]).toEqual([100, 100, 60, 60])
      for (const bitmap of [piece.before, piece.after]) {
        const data = pixels(bitmap)
        expect(Array.from(data.subarray((20 * 60 + 20) * 4, (20 * 60 + 20) * 4 + 3))).toEqual([255, 0, 0])
        expect(Array.from(data.subarray((20 * 60 + 56) * 4, (20 * 60 + 56) * 4 + 3))).toEqual([0, 255, 0])
      }
    })

    it('trocar de foto mostra a nova', async () => {
      const view = { x: 0.5, y: 0.5, width: 10, height: 10 }
      const recipe = { improve: { ...NONE, sharpen: 0.5 } }
      const red = await makeImage(40, 40, (context) => { context.fillStyle = '#ff0000'; context.fillRect(0, 0, 40, 40) })
      const blue = await makeImage(40, 40, (context) => { context.fillStyle = '#0000ff'; context.fillRect(0, 0, 40, 40) })
      expect(Array.from(pixels((await detail({ photo: 'r', file: red, view, recipe })).after).subarray(0, 3))).toEqual([255, 0, 0])
      expect(Array.from(pixels((await detail({ photo: 'b', file: blue, view, recipe })).after).subarray(0, 3))).toEqual([0, 0, 255])
    })
  })
})

describe('Formatos escritos pelo app (Chromium real)', () => {
  const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())
  const convertQuadrants = async (target: 'png' | 'bmp' | 'tiff' | 'ico' | 'pdf', background = '#ffffff') =>
    client.run({ kind: 'convert', file: await makeImage(64, 64, quadrants), target, quality: 0.92, background })

  it('PNG → BMP: o navegador lê; a transparência vira o fundo escolhido', async () => {
    const result = await convertQuadrants('bmp', '#000000')
    expect(result.blob.type).toBe('image/bmp')
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([64, 64])
    expect(output.pixel(16, 16)).toEqual([255, 0, 0, 255])
    expect(output.pixel(48, 48)).toEqual([0, 0, 0, 255])
  })

  it('PNG → TIFF: RGBA com os pixels exatos; JPG → TIFF: RGB', async () => {
    const tiff = readTiff(await bytesOf((await convertQuadrants('tiff')).blob))
    const pixel = (x: number, y: number) => Array.from(tiff.pixels.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4))
    expect([tiff.width, tiff.height, tiff.samplesPerPixel]).toEqual([64, 64, 4])
    expect(pixel(16, 16)).toEqual([255, 0, 0, 255])
    expect(pixel(48, 48)[3]).toBe(0)

    const jpeg = await makeImage(40, 30, quadrants, 'image/jpeg', 0.9)
    const opaque = await client.run({ kind: 'convert', file: jpeg, target: 'tiff', quality: 0.85, background: '#ffffff' })
    expect(opaque.blob.type).toBe('image/tiff')
    expect(readTiff(await bytesOf(opaque.blob)).samplesPerPixel).toBe(3)
  })

  it('PNG → ICO: tamanhos de 16, 32 e 48 em PNG, legíveis pelo navegador', async () => {
    const result = await convertQuadrants('ico')
    expect(result.blob.type).toBe('image/x-icon')
    const entries = readIco(await bytesOf(result.blob))
    expect(entries.map(({ width, height }) => [width, height])).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ])
    for (const entry of entries) expect(detectImageType(entry.data)).toEqual({ kind: 'supported', format: 'png' })
    const largest = await inspect(new Blob([entries[2]?.data.slice() ?? new Uint8Array()]))
    expectColor(largest.pixel(12, 12), [255, 0, 0])
    expect(largest.pixel(36, 36)[3]).toBe(0)
    await expect(createImageBitmap(result.blob)).resolves.toBeDefined() // o próprio .ico também abre
  })

  it('ICO de imagem retangular: centralizada, com margens transparentes', async () => {
    const wide = await makeImage(64, 32, (context, width, height) => {
      context.fillStyle = '#0000ff'
      context.fillRect(0, 0, width, height)
    })
    const result = await client.run({ kind: 'convert', file: wide, target: 'ico', quality: 0.85, background: '#ffffff' })
    const [, , icon48] = readIco(await bytesOf(result.blob))
    const output = await inspect(new Blob([icon48?.data.slice() ?? new Uint8Array()]))
    expect(output.pixel(24, 4)[3]).toBe(0) // margem de cima
    expectColor(output.pixel(24, 24), [0, 0, 255])
  })

  /** Tipo de cor gravado no IHDR do PNG: 2 (RGB), 3 (paleta), 6 (RGBA). */
  const pngColorType = async (blob: Blob) => (await bytesOf(blob))[25]

  it('PNG próprio: poucas cores viram paleta, com cada pixel e a transparência exatos', async () => {
    const result = await convertQuadrants('png')
    expect(result.blob.type).toBe('image/png')
    expect(await pngColorType(result.blob)).toBe(3)
    const output = await inspect(result.blob)
    expect(output.pixel(16, 16)).toEqual([255, 0, 0, 255])
    expect(output.pixel(48, 16)).toEqual([0, 255, 0, 255])
    expect(output.pixel(16, 48)).toEqual([0, 0, 255, 255])
    expect(output.pixel(48, 48)).toEqual([0, 0, 0, 0])
  })

  it('PNG próprio: foto opaca sai em RGB, bem menor que o PNG do navegador, com os pixels exatos', async () => {
    let seed = 3
    const photo = new OffscreenCanvas(200, 150)
    const context = photo.getContext('2d') as OffscreenCanvasRenderingContext2D
    const data = context.createImageData(200, 150)
    for (let index = 0; index < data.data.length; index += 4) {
      seed = (seed * 16807) % 2147483647
      const x = (index / 4) % 200
      data.data.set([x, 255 - x, seed % 64, 255], index)
    }
    context.putImageData(data, 0, 0)
    const browserPng = await photo.convertToBlob({ type: 'image/png' })
    const result = await client.run({ kind: 'convert', file: browserPng, target: 'png', quality: 0.92, background: '#ffffff' })
    expect(await pngColorType(result.blob)).toBe(2)
    expect(result.blob.size).toBeLessThan(browserPng.size * 0.85)
    const output = await inspect(result.blob)
    for (const [x, y] of [
      [0, 0],
      [123, 45],
      [199, 149],
    ] as const) {
      expect(output.pixel(x, y)).toEqual(Array.from(data.data.subarray((y * 200 + x) * 4, (y * 200 + x) * 4 + 4)))
    }
  })

  it('PNG próprio dentro do ICO: sempre RGBA (o que o Windows garante ler)', async () => {
    const entries = readIco(await bytesOf((await convertQuadrants('ico')).blob))
    for (const entry of entries) expect(entry.data[25]).toBe(6)
  })

  it('PNG → PDF: página do tamanho da imagem, com o JPEG legível dentro e o fundo aplicado', async () => {
    const result = await convertQuadrants('pdf')
    expect(result.blob.type).toBe('application/pdf')
    const pdf = readPdf(await bytesOf(result.blob))
    expect(pdf.image).toMatchObject({ width: 64, height: 64, filter: 'DCTDecode' })
    expect(pdf.mediaBox).toEqual([0, 0, 48, 48])

    const embedded = await inspect(new Blob([pdf.image.bytes.slice()]))
    expectColor(embedded.pixel(16, 16), [255, 0, 0])
    expectColor(embedded.pixel(48, 48), [255, 255, 255])
  })
})

describe('Colagem no Worker (Chromium real)', () => {
  const solid =
    (color: string): Draw =>
    (context, width, height) => {
      context.fillStyle = color
      context.fillRect(0, 0, width, height)
    }

  const collagePhoto = (width: number, height: number, placement = { x: 0.5, y: 0.5, width: 0.4, rotation: 0 }): CollagePhoto => ({
    width,
    height,
    framing: DEFAULT_FRAMING,
    placement,
  })

  function jobFor(plan: CollagePlan, files: Blob[], sizes: { width: number; height: number }[] = []): CollageJob {
    return {
      kind: 'collage',
      width: plan.width,
      height: plan.height,
      background: plan.background,
      quality: 0.9,
      shadow: plan.shadow,
      pieces: plan.pieces.map((piece) => ({
        file: files[piece.index] ?? new Blob(),
        box: piece.box,
        radius: piece.radius,
        border: piece.border,
        borderColor: FREE_FRAME_COLOR,
        source: piece.source,
        photo: sizes[piece.index],
      })),
    }
  }

  /** O maior lado das imagens que o Worker abre nas tarefas, do pedido à resposta. */
  async function largestOpened(jobs: ImageJob[]): Promise<number> {
    const channel = new BroadcastChannel('imagens-abertas')
    const sides: number[] = []
    channel.onmessage = (event: MessageEvent<number>) => sides.push(event.data)
    // O Worker de verdade, com a abertura de imagens anotada. Os pedidos que chegam antes de ele carregar esperam.
    const script = `
      const channel = new BroadcastChannel('imagens-abertas')
      const open = self.createImageBitmap
      self.createImageBitmap = async (...input) => {
        const bitmap = await open(...input)
        channel.postMessage(Math.max(bitmap.width, bitmap.height))
        return bitmap
      }
      const early = []
      const keep = (event) => early.push(event.data)
      self.addEventListener('message', keep)
      await import('${new URL('./image.worker.ts', import.meta.url).href}')
      self.removeEventListener('message', keep)
      for (const data of early) self.dispatchEvent(new MessageEvent('message', { data }))`
    const watched = createImageWorkerClient(() => new Worker(URL.createObjectURL(new Blob([script], { type: 'text/javascript' })), { type: 'module' }))
    try {
      for (const job of jobs) await watched.run(job)
      await expect.poll(() => sides.length).toBeGreaterThan(0)
      return Math.max(...sides)
    } finally {
      watched.dispose()
      channel.close()
    }
  }

  it('grade: cada foto no seu espaço, a borda na cor escolhida e um JPG com as medidas do plano', async () => {
    const red = await makeImage(300, 300, solid('#ff0000'))
    const blue = await makeImage(400, 200, solid('#0000ff'))
    const plan = planCollage(
      {
        mode: 'grid',
        ratio: '16:9',
        layoutId: '2-lado',
        photos: [collagePhoto(300, 300), collagePhoto(400, 200)],
        style: { spacing: 50, radius: 0, color: '#00ff00', shadow: false },
      },
      1080,
    )
    const result = await client.run(jobFor(plan, [red, blue]))

    expect(result.blob.type).toBe('image/jpeg')
    expect(await formatOf(result.blob)).toEqual({ kind: 'supported', format: 'jpeg' })
    const output = await inspect(result.blob)
    expect([output.width, output.height]).toEqual([1080, 608])
    const [left, right] = plan.pieces
    if (!left || !right) throw new Error('plano incompleto')
    expectColor(output.pixel(Math.round(left.box.cx), Math.round(left.box.cy)), [255, 0, 0])
    expectColor(output.pixel(Math.round(right.box.cx), Math.round(right.box.cy)), [0, 0, 255])
    expectColor(output.pixel(4, 4), [0, 255, 0]) // borda de fora
    expectColor(output.pixel(540, 304), [0, 255, 0]) // borda entre as fotos
  })

  it('grade: só a parte enquadrada da foto aparece no espaço', async () => {
    // Metade esquerda vermelha, direita azul; enquadrada à direita num espaço quadrado, só o azul aparece.
    const halves = await makeImage(400, 200, (context) => {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, 200, 200)
      context.fillStyle = '#0000ff'
      context.fillRect(200, 0, 200, 200)
    })
    const photos = [{ ...collagePhoto(400, 200), framing: { focusX: 1, focusY: 0.5, zoom: 1 } }, collagePhoto(400, 200)]
    const plan = planCollage(
      { mode: 'grid', ratio: '16:9', layoutId: '2-lado', photos, style: { spacing: 0, radius: 0, color: '#ffffff', shadow: false } },
      1080,
    )
    const output = await inspect((await client.run(jobFor(plan, [halves, halves]))).blob)
    // O espaço da esquerda (540 × 608, quase quadrado) mostra a metade azul inteira.
    expectColor(output.pixel(40, 300), [0, 0, 255])
    expectColor(output.pixel(500, 300), [0, 0, 255])
  })

  it('livre: moldura branca em volta da foto, a de cima cobre a de baixo, e o fundo fica com a cor escolhida', async () => {
    const red = await makeImage(400, 400, solid('#ff0000'))
    const blue = await makeImage(400, 400, solid('#0000ff'))
    const plan = planCollage(
      {
        mode: 'free',
        ratio: '1:1',
        photos: [collagePhoto(400, 400, { x: 0.4, y: 0.5, width: 0.4, rotation: 0 }), collagePhoto(400, 400, { x: 0.6, y: 0.5, width: 0.4, rotation: 0 })],
        style: { spacing: 100, radius: 0, color: '#000000', shadow: false },
      },
      1080,
    )
    const output = await inspect((await client.run(jobFor(plan, [red, blue]))).blob)
    expect([output.width, output.height]).toEqual([1080, 1080])
    expectColor(output.pixel(540, 540), [0, 0, 255]) // onde as duas se cruzam, a de cima (azul)
    expectColor(output.pixel(260, 540), [255, 0, 0]) // só a de baixo
    const border = plan.pieces[0]?.border ?? 0
    expect(border).toBeGreaterThan(20)
    expectColor(output.pixel(Math.round(0.4 * 1080 - 0.2 * 1080 - border / 2), 540), [255, 255, 255]) // moldura
    expectColor(output.pixel(20, 20), [0, 0, 0]) // fundo
  })

  it('livre: foto girada fica girada no arquivo', async () => {
    // Faixa vermelha horizontal sobre fundo azul; girada 90°, a faixa fica em pé.
    const stripe = await makeImage(400, 400, (context) => {
      context.fillStyle = '#0000ff'
      context.fillRect(0, 0, 400, 400)
      context.fillStyle = '#ff0000'
      context.fillRect(0, 160, 400, 80)
    })
    const plan = planCollage(
      {
        mode: 'free',
        ratio: '1:1',
        photos: [collagePhoto(400, 400, { x: 0.5, y: 0.5, width: 0.8, rotation: 90 }), collagePhoto(10, 10, { x: 0.02, y: 0.02, width: 0.01, rotation: 0 })],
        style: { spacing: 0, radius: 0, color: '#ffffff', shadow: false },
      },
      1080,
    )
    const output = await inspect((await client.run(jobFor(plan, [stripe, stripe]))).blob)
    expectColor(output.pixel(540, 300), [255, 0, 0]) // acima do centro, na faixa em pé
    expectColor(output.pixel(300, 540), [0, 0, 255]) // à esquerda do centro, fora da faixa
  })

  /** Quatro quadrantes de cores diferentes, em JPG com as medidas de uma foto. */
  const largePhoto = () =>
    makeImage(
      3200,
      2400,
      (context, width, height) => {
        quadrants(context, width, height)
        context.fillStyle = '#ffffff'
        context.fillRect(width / 2, height / 2, width / 2, height / 2)
      },
      'image/jpeg',
      0.95,
    )
  const gridOf = (framing: CollagePhoto['framing'], size = { width: 3200, height: 2400 }) =>
    planCollage(
      {
        mode: 'grid',
        ratio: '1:1',
        layoutId: '2-lado',
        photos: [{ ...collagePhoto(size.width, size.height), framing }, collagePhoto(size.width, size.height)],
        style: { spacing: 0, radius: 0, color: '#ffffff', shadow: false },
      },
      300,
    )
  const LARGE = { width: 3200, height: 2400 }

  it('foto grande: abre só no tamanho de que o espaço precisa, na prévia e no arquivo', async () => {
    const photo = await largePhoto()
    expect(await largestOpened([{ kind: 'preview', file: photo, previewSize: 1024, thumbnailSize: 96, smaller: true }])).toBe(1600)
    expect(await largestOpened([jobFor(gridOf(DEFAULT_FRAMING), [photo, photo], [LARGE, LARGE])])).toBe(800)
  })

  it('foto grande muito ampliada: abre inteira, para não perder nitidez', async () => {
    const photo = await largePhoto()
    expect(await largestOpened([jobFor(gridOf({ focusX: 0.5, focusY: 0.5, zoom: 4 }), [photo, photo], [LARGE, LARGE])])).toBe(3200)
  })

  it('nas outras ferramentas, a prévia continua a abrir a foto inteira', async () => {
    expect(await largestOpened([{ kind: 'preview', file: await largePhoto(), previewSize: 1024, thumbnailSize: 96 }])).toBe(3200)
  })

  it('foto aberta menor: a prévia diz as medidas da foto inteira', async () => {
    const result = await client.run({ kind: 'preview', file: await largePhoto(), previewSize: 1024, thumbnailSize: 96, smaller: true })
    expect([result.width, result.height]).toEqual([3200, 2400])
    const preview = await inspect(result.preview)
    expect([preview.width, preview.height]).toEqual([1024, 768])
    expectColor(preview.pixel(200, 150), [255, 0, 0])
    expectColor(preview.pixel(800, 600), [255, 255, 255])
  })

  it('foto aberta menor: aparece a mesma parte que foi enquadrada', async () => {
    const photo = await largePhoto()
    // À direita e embaixo, ampliada 2 vezes: só o quadrante branco. Sem ampliar, no centro: os quatro.
    const plan = gridOf({ focusX: 1, focusY: 1, zoom: 2 })
    const output = await inspect((await client.run(jobFor(plan, [photo, photo], [LARGE, LARGE]))).blob)
    expectColor(output.pixel(20, 20), [255, 255, 255])
    expectColor(output.pixel(130, 280), [255, 255, 255])
    expectColor(output.pixel(180, 60), [255, 0, 0])
    expectColor(output.pixel(270, 60), [0, 255, 0])
    expectColor(output.pixel(180, 250), [0, 0, 255])
  })

  it.each([
    ['no centro', 0.5, [0, 255, 0]],
    ['no alto', 0, [255, 0, 0]],
    ['embaixo', 1, [0, 0, 255]],
  ] as const)('foto girada pelo EXIF e enquadrada %s: o arquivo mostra a mesma parte que a prévia', async (_, focusY, expected) => {
    // Deitada no arquivo; em pé, são três faixas: vermelha no alto, verde no meio e azul embaixo.
    const lying = await makeImage(900, 300, (context) => {
      for (const [index, color] of ['#ff0000', '#00ff00', '#0000ff'].entries()) {
        context.fillStyle = color
        context.fillRect(index * 300, 0, 300, 300)
      }
    }, 'image/jpeg', 0.95)
    const photo = new Blob([withExifOrientation(new Uint8Array(await lying.arrayBuffer()), 6)], { type: 'image/jpeg' })
    const size = { width: 300, height: 900 }
    const plan = planCollage(
      { mode: 'grid', ratio: '1:1', layoutId: '2-cima', photos: [{ ...collagePhoto(300, 900), framing: { focusX: 0.5, focusY, zoom: 1 } }, collagePhoto(300, 900)], style: { spacing: 0, radius: 0, color: '#ffffff', shadow: false } },
      600,
    )
    const output = await inspect((await client.run(jobFor(plan, [photo, photo], [size, size]))).blob)
    for (const y of [20, 150, 280]) expectColor(output.pixel(300, y), [...expected])
  })

  it('a parte que aparece começa num pixel inteiro da foto, sem uma sobra do pixel vizinho', async () => {
    // Quatro colunas de 1 px: a parte pedida começa no meio da segunda, que entra inteira.
    const columns = await makeImage(4, 4, (context) => {
      for (const [x, color] of ['#ff0000', '#00ff00', '#0000ff', '#ffffff'].entries()) {
        context.fillStyle = color
        context.fillRect(x, 0, 1, 4)
      }
    })
    const job = jobFor(gridOf(DEFAULT_FRAMING, { width: 4, height: 4 }), [columns, columns], [{ width: 4, height: 4 }])
    const [piece] = job.pieces
    if (!piece) throw new Error('plano incompleto')
    piece.source = { x: 1.5, y: 0, width: 2, height: 4 }
    const output = await inspect((await client.run(job)).blob)
    // Ampliar 75 vezes suaviza a emenda (até uns 30 de 255); começar no meio do pixel daria 100.
    const [left = [], right = []] = [output.pixel(30, 150), output.pixel(120, 150)]
    expect(Math.min(left[1] ?? 0, right[2] ?? 0)).toBeGreaterThan(215)
    expect(Math.max(left[2] ?? 255, right[1] ?? 255, right[0] ?? 255)).toBeLessThan(40)
  })

  it('arquivo com menos pixels do que as medidas do plano: o enquadramento é o mesmo', async () => {
    const small = await makeImage(320, 240, quadrants, 'image/png')
    const plan = gridOf({ focusX: 1, focusY: 0, zoom: 2 })
    const output = await inspect((await client.run(jobFor(plan, [small, small], [LARGE, LARGE]))).blob)
    expectColor(output.pixel(20, 20), [0, 255, 0])
    expectColor(output.pixel(130, 280), [0, 255, 0])
  })

  it('uma foto ilegível faz a colagem falhar com erro de leitura, sem resposta pendente', async () => {
    const red = await makeImage(100, 100, solid('#ff0000'))
    const plan = planCollage(
      { mode: 'grid', ratio: '1:1', photos: [collagePhoto(100, 100), collagePhoto(100, 100)], style: { spacing: 0, radius: 0, color: '#ffffff', shadow: false } },
      1080,
    )
    await expect(client.run(jobFor(plan, [red, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })]))).rejects.toMatchObject({ code: 'decode-failed' })
  })
})
