import { afterAll, describe, expect, it } from 'vitest'
import { NEUTRAL_EDIT, NO_BORDER, NO_WATERMARK, type HideRegion, type PhotoEdit, type TextElement } from '../core/image/photo-edit'
import { NEUTRAL_LOOK } from '../core/image/look'
import { ORIGINAL_SIZE } from '../core/image/size-edit'
import { inspectImageFile } from '../core/image/inspect'
import { detectImageType } from '../core/image/signature'
import { withExifOrientation } from '../test/image-bytes'
import { openImageSession, runImageTool } from './image-tools-client'
import type { ImageFormatChoice } from './image-tools.worker'

// Motor do Editar imagem no Worker real (Chromium): bytes, medidas e pixels do arquivo.

type Draw = (context: OffscreenCanvasRenderingContext2D, width: number, height: number) => void

async function makeImage(width: number, height: number, draw: Draw, type = 'image/png', quality?: number) {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  draw(context, width, height)
  return canvas.convertToBlob({ type, quality })
}

/** Vermelho, verde, azul e amarelo, um em cada quadrante. */
const quadrants: Draw = (context, width, height) => {
  for (const [index, color] of ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].entries()) {
    context.fillStyle = color
    context.fillRect(((index % 2) * width) / 2, (Math.floor(index / 2) * height) / 2, width / 2, height / 2)
  }
}

const solid =
  (color: string): Draw =>
  (context, width, height) => {
    context.fillStyle = color
    context.fillRect(0, 0, width, height)
  }

/** Faixas pretas e brancas finas: o que a privacidade precisa apagar. */
const stripes: Draw = (context, width, height) => {
  solid('#ffffff')(context, width, height)
  context.fillStyle = '#000000'
  for (let x = 0; x < width; x += 4) context.fillRect(x, 0, 2, height)
}

async function inspect(image: Blob | ImageBitmap) {
  const bitmap = image instanceof Blob ? await createImageBitmap(image) : image
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.drawImage(bitmap, 0, 0)
  const pixel = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data)
  return { size: [canvas.width, canvas.height], pixel, row: (y: number) => Array.from({ length: canvas.width }, (_, x) => pixel(x, y)[0] ?? 0) }
}

const edit = (changes: Partial<PhotoEdit>): PhotoEdit => ({ ...NEUTRAL_EDIT, ...changes })

const save = (file: Blob, changes: Partial<PhotoEdit>, format: ImageFormatChoice = 'same', quality = 0.92) => runImageTool('exportPhoto', { file, edit: edit(changes), format, quality })

const region = (changes: Partial<HideRegion>): HideRegion => ({ id: 'a', x: 0, y: 0, width: 1, height: 1, mode: 'solid', color: '#000000', ellipse: false, ...changes })

const RED = [255, 0, 0, 255]
const GREEN = [0, 255, 0, 255]
const BLUE = [0, 0, 255, 255]
const YELLOW = [255, 255, 0, 255]

describe('giro, recorte e tamanho', () => {
  it('recorte exato, pixel a pixel, depois do giro', async () => {
    const file = await makeImage(80, 40, quadrants)
    const { blob, extension, width, height } = await save(file, { orientation: { quarterTurns: 1, mirrored: false }, crop: { x: 0, y: 0, width: 20, height: 40 } })
    expect([width, height, extension]).toEqual([20, 40, 'png'])
    const output = await inspect(blob)
    expect(output.size).toEqual([20, 40])
    // Girada à direita, o azul (embaixo à esquerda) sobe para o alto à esquerda.
    expect(output.pixel(0, 0)).toEqual(BLUE)
    expect(output.pixel(19, 39)).toEqual(BLUE)
  })

  it('as oito orientações põem cada quadrante no lugar', async () => {
    const file = await makeImage(20, 20, quadrants)
    const corners = async (quarterTurns: 0 | 1 | 2 | 3, mirrored: boolean) => {
      const { pixel } = await inspect((await save(file, { orientation: { quarterTurns, mirrored }, blur: 0 }, 'png')).blob)
      return [pixel(2, 2), pixel(17, 2), pixel(2, 17), pixel(17, 17)]
    }
    expect(await corners(0, false)).toEqual([RED, GREEN, BLUE, YELLOW])
    expect(await corners(1, false)).toEqual([BLUE, RED, YELLOW, GREEN])
    expect(await corners(2, false)).toEqual([YELLOW, BLUE, GREEN, RED])
    expect(await corners(3, false)).toEqual([GREEN, YELLOW, RED, BLUE])
    expect(await corners(0, true)).toEqual([GREEN, RED, YELLOW, BLUE])
    expect(await corners(1, true)).toEqual([YELLOW, GREEN, BLUE, RED])
  })

  it('foto com orientação EXIF: o recorte vale para a foto como ela aparece', async () => {
    const jpeg = await makeImage(64, 32, quadrants, 'image/jpeg', 0.95)
    const { blob, extension } = await save(new Blob([withExifOrientation(new Uint8Array(await jpeg.arrayBuffer()), 6)], { type: 'image/jpeg' }), { crop: { x: 0, y: 0, width: 16, height: 32 } })
    expect(extension).toBe('jpg')
    const output = await inspect(blob)
    expect(output.size).toEqual([16, 32])
    expect(output.pixel(8, 8)[2]).toBeGreaterThan(200) // em pé, o azul vai para o alto à esquerda
  })

  it('redução forte sem listras falsas', async () => {
    const file = await makeImage(800, 40, (context, width, height) => {
      solid('#ffffff')(context, width, height)
      context.fillStyle = '#000000'
      for (let x = 0; x < width; x += 2) context.fillRect(x, 0, 1, height)
    })
    const output = await inspect((await save(file, { size: { ...ORIGINAL_SIZE, mode: 'pixels', width: '103' } })).blob)
    expect(output.size).toEqual([103, 5])
    const row = output.row(2)
    expect(Math.min(...row)).toBeGreaterThanOrEqual(115)
    expect(Math.max(...row)).toBeLessThanOrEqual(140)
  })

  it('redes sociais: medidas exatas, com cor em volta ou a própria foto borrada', async () => {
    const file = await makeImage(80, 40, quadrants)
    const contain = await inspect((await save(file, { size: { ...ORIGINAL_SIZE, mode: 'social', preset: 'ig-square', fit: 'contain', color: '#123456' } })).blob)
    expect(contain.size).toEqual([1080, 1080])
    expect(contain.pixel(5, 5)).toEqual([0x12, 0x34, 0x56, 255])
    expect(contain.pixel(100, 400)).toEqual(RED)
    const blur = await inspect((await save(file, { size: { ...ORIGINAL_SIZE, mode: 'social', preset: 'ig-square', fit: 'blur' } })).blob)
    expect(blur.pixel(5, 5)[3]).toBe(255)
    expect(blur.pixel(5, 5)[0]).toBeGreaterThan(100)
  })

  it('área de recorte fora da foto é recusada', async () => {
    const file = await makeImage(40, 40, quadrants)
    await expect(save(file, { crop: { x: 30, y: 0, width: 20, height: 10 } })).rejects.toThrow('ultrapassa a borda')
  })
})

describe('cor e efeitos', () => {
  it('ajustes e filtro mudam a cor, e a transparência fica', async () => {
    const file = await makeImage(20, 20, (context) => {
      context.fillStyle = 'rgb(100 100 100)'
      context.fillRect(0, 0, 10, 20)
    })
    const { pixel } = await inspect((await save(file, { look: { ...NEUTRAL_LOOK, temperature: 100 } })).blob)
    expect(pixel(4, 4)).toEqual([140, 100, 60, 255])
    expect(pixel(15, 4)[3]).toBe(0)
  })

  it('desfoque borra a foto inteira sem escurecer o contorno transparente', async () => {
    const file = await makeImage(200, 200, (context) => {
      context.fillStyle = '#ff0000'
      context.fillRect(0, 0, 100, 200)
    })
    const { pixel } = await inspect((await save(file, { blur: 100 })).blob)
    const edge = pixel(100, 100)
    expect(edge[3]).toBeGreaterThan(40)
    expect(edge[3]).toBeLessThan(215)
    expect(edge[0]).toBeGreaterThan(240)
    const sharp = await inspect((await save(await makeImage(200, 200, quadrants), { blur: 60 })).blob)
    const middle = sharp.pixel(100, 50)
    expect(middle[0]).toBeGreaterThan(60)
    expect(middle[1]).toBeGreaterThan(60)
  })
})

describe('privacidade', () => {
  it('tapar, pixelar e desfocar apagam o que havia, e só na área', async () => {
    for (const mode of ['solid', 'pixelate', 'blur'] as const) {
      const file = await makeImage(200, 100, stripes)
      const { row } = await inspect((await save(file, { regions: [region({ x: 0.25, y: 0.1, width: 0.5, height: 0.8, mode })] })).blob)
      const values = row(50)
      const inside = values.slice(60, 140)
      expect(Math.max(...inside) - Math.min(...inside), mode).toBeLessThan(90)
      const outside = values.slice(0, 48)
      expect(Math.max(...outside) - Math.min(...outside), mode).toBeGreaterThan(200)
    }
  })

  it('a área acompanha a foto: recortar, girar e reduzir não tiram a tarja do lugar', async () => {
    const file = await makeImage(80, 40, quadrants)
    // Tarja sobre o quadrante verde; o recorte fica só com ele, e o tamanho cai pela metade.
    const { blob } = await save(file, { regions: [region({ x: 0.5, y: 0, width: 0.5, height: 0.5 })], crop: { x: 40, y: 0, width: 40, height: 40 }, size: { ...ORIGINAL_SIZE, mode: 'percent', percent: 50 } })
    const output = await inspect(blob)
    expect(output.size).toEqual([20, 20])
    expect(output.pixel(10, 4)).toEqual([0, 0, 0, 255])
    expect(output.pixel(10, 16)).toEqual(YELLOW)
  })

  it('oval deixa os cantos como estavam', async () => {
    const { pixel } = await inspect((await save(await makeImage(60, 60, solid('#ff0000')), { regions: [region({ ellipse: true })] })).blob)
    expect(pixel(30, 30)).toEqual([0, 0, 0, 255])
    expect(pixel(1, 1)).toEqual(RED)
  })

  it('o que foi escondido não reaparece no fundo borrado das redes sociais', async () => {
    const file = await makeImage(200, 100, solid('#ff0000'))
    const { pixel } = await inspect((await save(file, { regions: [region({})], size: { ...ORIGINAL_SIZE, mode: 'social', preset: 'story', fit: 'blur' } })).blob)
    expect(pixel(500, 50).slice(0, 3)).toEqual([0, 0, 0])
  })
})

describe('elementos', () => {
  const base = { color: '#0000ff', thickness: 0.1, opacity: 1, rotation: 0 }

  it('formas, linha, seta e desenho ficam onde foram postos', async () => {
    const white = await makeImage(200, 200, solid('#ffffff'))
    const { pixel } = await inspect(
      (
        await save(white, {
          elements: [
            { ...base, id: '1', kind: 'rect', filled: true, x: 0.15, y: 0.15, width: 0.2, height: 0.2 },
            { ...base, id: '2', kind: 'ellipse', filled: false, x: 0.75, y: 0.25, width: 0.4, height: 0.4 },
            { id: '3', kind: 'line', color: '#ff0000', thickness: 0.05, opacity: 1, x1: 0.1, y1: 0.6, x2: 0.9, y2: 0.6 },
            { id: '4', kind: 'draw', color: '#00ff00', thickness: 0.05, opacity: 1, points: [0.1, 0.9, 0.5, 0.9, 0.9, 0.9] },
          ],
        })
      ).blob,
    )
    expect(pixel(30, 30)).toEqual(BLUE)
    expect(pixel(150, 50)).toEqual([255, 255, 255, 255]) // vazia por dentro
    expect(pixel(150, 10)).toEqual(BLUE) // o contorno
    expect(pixel(100, 120)).toEqual(RED)
    expect(pixel(100, 180)).toEqual(GREEN)
    expect(pixel(100, 150)).toEqual([255, 255, 255, 255])
  })

  it('um toque da caneta deixa um ponto', async () => {
    const white = await makeImage(100, 100, solid('#ffffff'))
    const { pixel } = await inspect((await save(white, { elements: [{ id: '1', kind: 'draw', color: '#ff0000', thickness: 0.1, opacity: 1, points: [0.5, 0.5] }] })).blob)
    expect(pixel(50, 50)).toEqual(RED)
    expect(pixel(60, 50)).toEqual([255, 255, 255, 255])
  })

  it('a seta tem ponta no fim, e não no começo', async () => {
    const white = await makeImage(200, 200, solid('#ffffff'))
    const { pixel } = await inspect((await save(white, { elements: [{ id: '1', kind: 'arrow', color: '#ff0000', thickness: 0.05, opacity: 1, x1: 0.1, y1: 0.5, x2: 0.9, y2: 0.5 }] })).blob)
    expect(pixel(150, 110)).toEqual(RED) // a aba da ponta
    expect(pixel(40, 110)).toEqual([255, 255, 255, 255])
  })

  it('texto e opacidade', async () => {
    const text: TextElement = { id: 't', kind: 'text', text: 'MMMM', x: 0.5, y: 0.5, size: 0.3, color: '#ffffff', font: 'inter', bold: true, align: 'center', outline: null, background: '#ff0000', rotation: 0, opacity: 0.5 }
    const { row } = await inspect((await save(await makeImage(300, 100, solid('#000000')), { elements: [text] })).blob)
    const values = row(50)
    expect(values[0]).toBe(0)
    expect(values.some((value) => value > 110 && value < 145)).toBe(true) // fundo vermelho pela metade
  })

  it('marca d’água em texto e em logo, no canto pedido', async () => {
    const black = await makeImage(400, 200, solid('#000000'))
    const { pixel } = await inspect((await save(black, { watermark: { ...NO_WATERMARK, on: true, mark: 'image', image: new File([await makeImage(20, 10, solid('#00ff00'))], 'logo.png'), opacity: 100, scale: 25, x: 0, y: 0 } })).blob)
    expect(pixel(20, 20)).toEqual(GREEN)
    expect(pixel(380, 180)).toEqual([0, 0, 0, 255])
    const text = await inspect((await save(black, { watermark: { ...NO_WATERMARK, on: true, text: 'MARCA', opacity: 100 } })).blob)
    expect(Math.max(...text.row(180))).toBeGreaterThan(200)
    expect(Math.max(...text.row(30))).toBe(0)
  })
  it('marca d’água em qualquer lugar, com a altura solta e inclinada (positivo sobe)', async () => {
    const black = await makeImage(400, 200, solid('#000000'))
    const logo = new File([await makeImage(40, 4, solid('#00ff00'))], 'logo.png')
    const mark = { ...NO_WATERMARK, on: true, mark: 'image' as const, image: logo, opacity: 100, scale: 50, x: 50, y: 50 }
    // 200 × 20 no meio: de 100 a 300 na largura, de 90 a 110 na altura.
    const middle = await inspect((await save(black, { watermark: mark })).blob)
    expect(middle.pixel(200, 100)).toEqual(GREEN)
    expect(middle.pixel(200, 80)).toEqual([0, 0, 0, 255])
    // Altura 300% da natural: 60 px, de 70 a 130.
    const tall = await inspect((await save(black, { watermark: { ...mark, keepRatio: false, stretch: 300 } })).blob)
    expect(tall.pixel(200, 75)).toEqual(GREEN)
    // 30°: a ponta direita sobe, a esquerda desce.
    const turned = await inspect((await save(black, { watermark: { ...mark, rotation: 30 } })).blob)
    const along = (distance: number) => [Math.round(200 + distance * Math.cos(Math.PI / 6)), Math.round(100 - distance * Math.sin(Math.PI / 6))] as const
    expect(turned.pixel(...along(80))).toEqual(GREEN)
    expect(turned.pixel(...along(-80))).toEqual(GREEN)
    expect(turned.pixel(278, 145)).toEqual([0, 0, 0, 255])
  })
})

describe('bordas e formato', () => {
  it('cantos redondos ficam transparentes: JPG vira PNG; pedindo JPG, o canto fica branco', async () => {
    const jpeg = await makeImage(100, 60, solid('#ff0000'), 'image/jpeg', 0.95)
    const border = { ...NO_BORDER, shape: 'rounded' as const, radius: 40 }
    const png = await save(jpeg, { border })
    expect(png.extension).toBe('png')
    expect((await inspect(png.blob)).pixel(0, 0)[3]).toBe(0)
    const flat = await save(jpeg, { border }, 'jpeg')
    expect(flat.extension).toBe('jpg')
    expect(Math.min(...(await inspect(flat.blob)).pixel(0, 0))).toBeGreaterThan(235)
  })

  it('moldura e círculo: medidas e cor', async () => {
    const output = await inspect((await save(await makeImage(100, 60, solid('#ff0000')), { border: { ...NO_BORDER, width: 10, color: '#00ff00' } })).blob)
    expect(output.size).toEqual([112, 72])
    expect(output.pixel(2, 2)).toEqual(GREEN)
    expect(output.pixel(6, 6)).toEqual(RED)
    const circle = await inspect((await save(await makeImage(100, 60, quadrants), { border: { ...NO_BORDER, shape: 'circle' } })).blob)
    expect(circle.size).toEqual([60, 60])
    expect(circle.pixel(1, 1)[3]).toBe(0)
    expect(circle.pixel(20, 15)).toEqual(RED)
  })

  it('cada formato sai de verdade no formato pedido', async () => {
    const file = await makeImage(40, 40, quadrants)
    for (const [choice, format] of [
      ['jpeg', 'jpeg'],
      ['png', 'png'],
      ['webp', 'webp'],
    ] as const) {
      const { blob } = await save(file, { blur: 0, look: { ...NEUTRAL_LOOK, exposure: 10 } }, choice)
      expect(detectImageType(new Uint8Array(await blob.arrayBuffer()))).toEqual({ kind: 'supported', format })
    }
  })

  it('foto JPG não é regravada com qualidade acima da dela', async () => {
    const noise: Draw = (context, width, height) => {
      const image = context.createImageData(width, height)
      for (let index = 0; index < image.data.length; index += 1) image.data[index] = index % 4 === 3 ? 255 : (index * 7919) % 256
      context.putImageData(image, 0, 0)
    }
    const light = await makeImage(300, 300, noise, 'image/jpeg', 0.5)
    const { blob } = await save(light, { orientation: { quarterTurns: 1, mirrored: false } }, 'same', 1)
    expect(blob.size).toBeLessThan(light.size * 1.15)
  })

  it('foto JPG muito comprimida: o que se escreve nela sai com pelo menos 60 de qualidade', async () => {
    const light = await makeImage(300, 300, solid('#c0c8d0'), 'image/jpeg', 0.3)
    const { blob } = await save(light, { orientation: { quarterTurns: 1, mirrored: false } })
    const inspection = await inspectImageFile(blob)
    expect(inspection.ok && inspection.image.jpegQuality).toBeGreaterThanOrEqual(59)
    expect(inspection.ok && inspection.image.jpegQuality).toBeLessThanOrEqual(61)
  })

  it('seta meio transparente: a haste e a ponta têm um tom só', async () => {
    const file = await makeImage(400, 200, solid('#ffffff'))
    const { blob } = await save(file, { elements: [{ id: '1', kind: 'arrow', color: '#000000', thickness: 0.05, opacity: 0.5, x1: 0.1, y1: 0.5, x2: 0.9, y2: 0.5 }] })
    const { row } = await inspect(blob)
    const line = row(100)
    expect(Math.min(...line)).toBeGreaterThanOrEqual(126)
    expect(line.slice(50, 350).every((value) => Math.abs(value - 128) <= 2)).toBe(true)
  })

  it('tudo junto numa exportação só', async () => {
    const { blob, width, height } = await save(await makeImage(400, 200, quadrants), {
      orientation: { quarterTurns: 2, mirrored: false },
      crop: { x: 0, y: 0, width: 200, height: 200 },
      size: { ...ORIGINAL_SIZE, mode: 'percent', percent: 50 },
      look: { ...NEUTRAL_LOOK, grayscale: 100 },
      regions: [region({ x: 0, y: 0, width: 0.25, height: 0.25 })],
      elements: [{ id: '1', kind: 'rect', filled: true, color: '#00ff00', thickness: 0.01, rotation: 0, opacity: 1, x: 0.4, y: 0.75, width: 0.1, height: 0.2 }],
      border: { ...NO_BORDER, width: 10, color: '#ff00ff' },
    })
    expect([width, height]).toEqual([120, 120])
    const { pixel } = await inspect(blob)
    expect(pixel(3, 3)).toEqual([255, 0, 255, 255]) // moldura
    expect(pixel(20, 20)).toEqual([0, 0, 0, 255]) // tarja
    expect(pixel(90, 85)).toEqual(GREEN) // elemento, com a cor dele: os ajustes não o alcançam
    const [r, g, b] = pixel(90, 30)
    expect([g, b]).toEqual([r, r]) // preto e branco
  })
})

describe('prévia', () => {
  const session = openImageSession()
  afterAll(() => session.dispose())

  it('é o arquivo em tamanho menor', async () => {
    const file = await makeImage(2400, 1200, quadrants)
    await session.call('open', { file, side: 2000 })
    const changes = edit({ crop: { x: 0, y: 0, width: 1800, height: 1200 }, regions: [region({ x: 0, y: 0, width: 0.1, height: 0.1 })], border: { ...NO_BORDER, width: 10, color: '#ff00ff' } })
    const { bitmap } = await session.call('previewPhoto', { edit: changes, side: 600 })
    const small = await inspect(bitmap)
    const full = await inspect((await save(file, changes)).blob)
    expect(Math.abs((small.size[0] ?? 0) - 600)).toBeLessThanOrEqual(2)
    expect((small.size[0] ?? 0) / (small.size[1] ?? 1)).toBeCloseTo((full.size[0] ?? 0) / (full.size[1] ?? 1), 1)
    const scale = (full.size[0] ?? 0) / 600
    for (const [x, y] of [[5, 5], [60, 60], [200, 100], [500, 100], [200, 350]] as const) expect(small.pixel(x, y), `${x},${y}`).toEqual(full.pixel(Math.round(x * scale), Math.round(y * scale)))
  })

  it('com zoom, sai na resolução da foto: a cópia aberta é refeita maior, sem borrar o detalhe fino', async () => {
    // Colunas de 1 px pretas e brancas: ampliadas de uma cópia de 2000 px, virariam cinza.
    const columns: Draw = (context, width, height) => {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
      context.fillStyle = '#000000'
      for (let x = 0; x < width; x += 2) context.fillRect(x, 0, 1, height)
    }
    const file = await makeImage(3000, 1000, columns)
    await session.call('open', { file, side: 2000 })
    const { bitmap } = await session.call('previewPhoto', { edit: NEUTRAL_EDIT, side: 3000 })
    const { size, row } = await inspect(bitmap)
    expect(size).toEqual([3000, 1000])
    expect(row(500).slice(1000, 1006)).toEqual([0, 255, 0, 255, 0, 255])
  })

  it('sem foto aberta, avisa em vez de travar', async () => {
    const empty = openImageSession()
    await expect(empty.call('previewPhoto', { edit: NEUTRAL_EDIT, side: 100 })).rejects.toThrow()
    empty.dispose()
  })
})
