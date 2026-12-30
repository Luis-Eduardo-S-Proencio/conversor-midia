import { describe, expect, it } from 'vitest'
import { withExifOrientation } from '../test/image-bytes'
import { decodeSmaller } from './decode-image'

/** Metade esquerda vermelha, metade direita azul. */
async function halves(width: number, height: number, type = 'image/jpeg'): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = '#ff0000'
  context.fillRect(0, 0, width / 2, height)
  context.fillStyle = '#0000ff'
  context.fillRect(width / 2, 0, width / 2, height)
  return canvas.convertToBlob({ type, quality: 0.95 })
}

function pixel(bitmap: ImageBitmap, x: number, y: number): number[] {
  const context = new OffscreenCanvas(1, 1).getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.drawImage(bitmap, -x, -y)
  return Array.from(context.getImageData(0, 0, 1, 1).data)
}

/** Medidas da foto aberta menor, ou `null` quando ela tem de ser aberta inteira. */
async function sizeAt(file: Blob, scale: number): Promise<number[] | null> {
  const opened = await decodeSmaller(file, scale)
  if (!opened) return null
  const sizes = [opened.bitmap.width, opened.bitmap.height, opened.width, opened.height]
  opened.bitmap.close()
  return sizes
}

describe('decodeSmaller (Chromium real)', () => {
  it('abre o JPG em 1/8, 1/4 ou metade, nunca menor do que o pedido, e diz as medidas da foto inteira', async () => {
    const photo = await halves(1600, 800)
    expect(await sizeAt(photo, 0.1)).toEqual([200, 100, 1600, 800])
    expect(await sizeAt(photo, 0.2)).toEqual([400, 200, 1600, 800])
    expect(await sizeAt(photo, 0.3)).toEqual([800, 400, 1600, 800])
    expect(await sizeAt(photo, 0.5)).toEqual([800, 400, 1600, 800])
  })

  it('pedido acima da metade: a foto tem de ser aberta inteira', async () => {
    expect(await sizeAt(await halves(1600, 800), 0.51)).toBeNull()
  })

  it('foto girada pelo EXIF abre já em pé', async () => {
    const bytes = withExifOrientation(new Uint8Array(await (await halves(1600, 800)).arrayBuffer()), 6)
    const opened = await decodeSmaller(new Blob([bytes], { type: 'image/jpeg' }), 0.2)
    if (!opened) throw new Error('não abriu menor')
    expect([opened.bitmap.width, opened.bitmap.height, opened.width, opened.height]).toEqual([200, 400, 800, 1600])
    expect(pixel(opened.bitmap, 100, 50)[0]).toBeGreaterThan(240) // a metade esquerda foi para cima
    expect(pixel(opened.bitmap, 100, 350)[2]).toBeGreaterThan(240)
    opened.bitmap.close()
  })

  it('só o JPG guarda a imagem de um jeito que abre menor; PNG e WEBP ficam com o caminho comum', async () => {
    expect(await sizeAt(await halves(800, 400, 'image/png'), 0.1)).toBeNull()
    expect(await sizeAt(await halves(800, 400, 'image/webp'), 0.1)).toBeNull()
  })

  it('JPG cortado no meio não abre pela metade: quem dá o erro é o caminho comum', async () => {
    const noise = new OffscreenCanvas(1600, 800)
    const context = noise.getContext('2d')
    if (!context) throw new Error('canvas indisponível')
    const image = context.createImageData(1600, 800)
    for (let index = 0; index < image.data.length; index += 1) image.data[index] = (index * 7919) % 256
    context.putImageData(image, 0, 0)
    const whole = await noise.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
    expect(await sizeAt(whole, 0.1)).not.toBeNull()
    expect(await sizeAt(whole.slice(0, whole.size / 2), 0.1)).toBeNull()
  })
})
