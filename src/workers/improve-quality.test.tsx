import { afterAll, describe, expect, it } from 'vitest'
import type { ImageKind } from '../core/image/analysis'
import { createImageWorkerClient } from './image-client'
import { upscaleSession } from './upscale-client'

// O Melhorar imagem melhora mesmo? Cada caso parte de uma imagem perfeita, estraga uma cópia (pequena, comprimida, com
// ruído, pixelada), melhora a cópia nos Workers de verdade e confere se ela ficou mais perto da perfeita do que estava.
// Com os modelos (o padrão no computador) e por cálculo (o único jeito no celular).

const SLOW = { timeout: 240_000 }
/** Medidas da cópia estragada; a perfeita é 4 vezes maior. */
const [WIDTH, HEIGHT, SCALE] = [160, 120, 4]

type Context = OffscreenCanvasRenderingContext2D
type Paint = (context: Context) => void

function canvasOf(width: number, height: number): Context {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('sem canvas')
  return context
}

/** Desenhada nas medidas da perfeita (640 × 480). */
function perfect(paint: Paint): Context {
  const context = canvasOf(WIDTH * SCALE, HEIGHT * SCALE)
  paint(context)
  return context
}

/** Cores chapadas, contorno escuro e traços finos, como o personagem do pedido. */
const illustration: Paint = (context) => {
  context.fillStyle = '#f5f5f5'
  context.fillRect(0, 0, 640, 480)
  context.lineWidth = 7
  context.strokeStyle = '#141414'
  const shape = (color: string, draw: () => void) => {
    context.beginPath()
    draw()
    context.fillStyle = color
    context.fill()
    context.stroke()
  }
  shape('#ffd926', () => context.ellipse(320, 260, 170, 150, 0, 0, 7))
  shape('#ffd926', () => {
    context.moveTo(200, 160)
    context.lineTo(120, 20)
    context.lineTo(270, 120)
  })
  shape('#e8392a', () => context.arc(210, 300, 34, 0, 7))
  shape('#e8392a', () => context.arc(430, 300, 34, 0, 7))
  shape('#141414', () => context.arc(260, 230, 18, 0, 7))
  shape('#141414', () => context.arc(380, 230, 18, 0, 7))
  context.beginPath()
  context.arc(320, 290, 40, 0.3, 2.8)
  context.stroke()
}

const text: Paint = (context) => {
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, 640, 480)
  context.fillStyle = '#181818'
  context.font = '44px Arial, sans-serif'
  for (let line = 0; line < 6; line += 1) context.fillText(`Total ${line}: R$ 1.284,90 em maio`, 24, 60 + line * 56)
  context.strokeStyle = '#1b3a57'
  context.lineWidth = 4
  for (let line = 0; line < 4; line += 1) {
    context.beginPath()
    context.moveTo(24, 370 + line * 28)
    context.lineTo(610, 370 + line * 28)
    context.stroke()
  }
}

/** Luz que muda aos poucos, objetos com sombra e fios finos: o que uma foto tem e um desenho não. */
const scene: Paint = (context) => {
  const light = context.createLinearGradient(0, 0, 640, 480)
  light.addColorStop(0, '#6f8fae')
  light.addColorStop(1, '#c9a27c')
  context.fillStyle = light
  context.fillRect(0, 0, 640, 480)
  for (const [x, y, radius, color] of [[200, 250, 130, '#8a4b36'], [450, 300, 100, '#3f6b4c'], [420, 110, 60, '#d8c9a8']] as const) {
    const ball = context.createRadialGradient(x - radius / 3, y - radius / 3, radius / 8, x, y, radius)
    ball.addColorStop(0, '#f2e6d8')
    ball.addColorStop(0.35, color)
    ball.addColorStop(1, '#2a211d')
    context.fillStyle = ball
    context.beginPath()
    context.arc(x, y, radius, 0, 7)
    context.fill()
  }
  context.lineWidth = 3
  for (let strand = 0; strand < 26; strand += 1) {
    context.strokeStyle = strand % 2 ? 'rgb(60 42 30 / 0.7)' : 'rgb(190 150 110 / 0.6)'
    context.beginPath()
    context.moveTo(strand * 25, 480)
    context.quadraticCurveTo(strand * 25 + 40, 430, strand * 25 + 15 + (strand % 5) * 9, 370)
    context.stroke()
  }
}

/** A cópia pequena, com ruído (desvio) se pedido. */
function small(source: Context, noise = 0): Context {
  let current = source
  for (const width of [WIDTH * 2, WIDTH]) {
    const next = canvasOf(width, (width * HEIGHT) / WIDTH)
    next.drawImage(current.canvas, 0, 0, next.canvas.width, next.canvas.height)
    current = next
  }
  if (noise === 0) return current
  const pixels = current.getImageData(0, 0, WIDTH, HEIGHT)
  let state = 20_261_229
  const uniform = () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
  for (let at = 0; at < pixels.data.length; at += 1) {
    if (at % 4 < 3) pixels.data[at] = (pixels.data[at] ?? 0) + noise * Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
  }
  current.putImageData(pixels, 0, 0)
  return current
}

function resized(source: CanvasImageSource, width: number, height: number, smooth = true): Context {
  const context = canvasOf(width, height)
  context.imageSmoothingEnabled = smooth
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return context
}

const fileOf = async (context: Context, quality?: number) =>
  new File([await context.canvas.convertToBlob(quality ? { type: 'image/jpeg', quality } : { type: 'image/png' })], 'caso', { type: quality ? 'image/jpeg' : 'image/png' })

const pixelsOf = (context: Context) => context.getImageData(0, 0, context.canvas.width, context.canvas.height).data

/** Diferença média (RMS) entre duas imagens das mesmas medidas, de 0 a 255. */
function difference(a: Context, b: Context): number {
  const [one, other] = [pixelsOf(a), pixelsOf(b)]
  let sum = 0
  for (let at = 0; at < one.length; at += 1) if (at % 4 < 3) sum += ((one[at] ?? 0) - (other[at] ?? 0)) ** 2
  return Math.sqrt(sum / (one.length * 0.75))
}

/** Quanto os vizinhos diferem, em média: cresce com a nitidez dos contornos (e com o grão). */
function sharpness(context: Context): number {
  const data = pixelsOf(context)
  let sum = 0
  for (let at = 1; at + 4 < data.length; at += 4) sum += ((data[at + 4] ?? 0) - (data[at] ?? 0)) ** 2
  return Math.sqrt(sum / (data.length / 4))
}

const session = upscaleSession()
const client = createImageWorkerClient()
afterAll(() => {
  session.dispose()
  client.dispose()
})

interface Improved {
  picture: Context
  kind?: ImageKind
  stretch?: number
}

async function byModel(file: File, factor: number): Promise<Improved> {
  const { image, kind, stretch } = await session.call('upscale', { file, factor, autoFactor: false, texture: 'auto', tone: false, device: 'cpu' })
  return { picture: resized(image, image.width, image.height), kind, stretch }
}

async function byMath(file: File, factor: number): Promise<Improved> {
  const { blob } = await client.run({ kind: 'convert', file, target: 'png', quality: 0.95, background: '#ffffff', improve: { auto: true, factor, tone: false } })
  const image = await createImageBitmap(blob)
  return { picture: resized(image, image.width, image.height) }
}

const report = (name: string, before: number, after: number) => console.info(`${name}: diferença da imagem perfeita ${before.toFixed(2)} antes, ${after.toFixed(2)} depois`)

describe('com os modelos', () => {
  it('ilustração pequena em JPG: contornos firmes, cores chapadas no lugar e nenhum halo no fundo', SLOW, async () => {
    const truth = perfect(illustration)
    const file = await fileOf(small(truth), 0.75)
    const before = resized(await createImageBitmap(file), 640, 480)
    const { picture, kind, stretch } = await byModel(file, 4)
    expect([kind, stretch]).toEqual(['drawing', 1])
    const [was, is] = [difference(before, truth), difference(picture, truth)]
    report('Ilustração', was, is)
    expect(is).toBeLessThan(was * 0.8)
    // O fundo e as cores chapadas, na cor do original; encostado no contorno, sem faixa clara.
    for (const [x, y, color] of [[30, 440, [245, 245, 245]], [320, 180, [255, 217, 38]], [210, 300, [232, 57, 42]], [320, 92, [245, 245, 245]]] as const) {
      const actual = picture.getImageData(x, y, 1, 1).data
      color.forEach((value, channel) => expect(Math.abs((actual[channel] ?? 0) - value), `${x}, ${y}: ${actual.join()}`).toBeLessThanOrEqual(8))
    }
  })

  it('texto e linhas finas: letras mais firmes, e as linhas continuam no lugar', SLOW, async () => {
    const truth = perfect(text)
    const file = await fileOf(small(truth), 0.85)
    const before = resized(await createImageBitmap(file), 640, 480)
    const { picture, kind } = await byModel(file, 4)
    expect(kind).toBe('drawing')
    const [was, is] = [difference(before, truth), difference(picture, truth)]
    report('Texto', was, is)
    expect(is).toBeLessThan(was * 0.85)
    const dark = (y: number) => picture.getImageData(300, y, 1, 1).data[1] ?? 255
    for (let line = 0; line < 4; line += 1) {
      expect(dark(370 + line * 28), `linha ${line}`).toBeLessThan(140)
      expect(dark(384 + line * 28), `vão ${line}`).toBeGreaterThan(235)
    }
  })

  it('foto de baixa qualidade: contornos mais próximos dos de verdade, sem se afastar da original', SLOW, async () => {
    const truth = perfect(scene)
    const file = await fileOf(small(truth), 0.4)
    const before = resized(await createImageBitmap(file), 640, 480)
    const { picture, kind } = await byModel(file, 4)
    expect(kind).toBe('photo')
    const [was, is] = [difference(before, truth), difference(picture, truth)]
    report('Foto', was, is)
    expect(is).toBeLessThanOrEqual(was * 1.03)
    expect(Math.abs(sharpness(picture) - sharpness(truth))).toBeLessThan(Math.abs(sharpness(before) - sharpness(truth)))
  })

  it('foto com ruído, no mesmo tamanho: o grão sai, e a foto fica mais perto da limpa', SLOW, async () => {
    const clean = small(perfect(scene))
    const noisy = small(perfect(scene), 14)
    const { picture, kind } = await byModel(await fileOf(noisy), 1)
    expect(kind).toBe('photo')
    const [was, is] = [difference(noisy, clean), difference(picture, clean)]
    report('Ruído', was, is)
    expect(is).toBeLessThan(was * 0.6)
  })

  it('imagem pequena esticada em quadradinhos: reconhecida e refeita, do mesmo tamanho', SLOW, async () => {
    for (const [name, paint] of [['Pixelada, desenho', illustration], ['Pixelada, foto', scene]] as const) {
      const truth = perfect(paint)
      const blocky = resized(small(truth).canvas, 640, 480, false)
      const { picture, stretch } = await byModel(await fileOf(blocky), 1)
      expect(stretch, name).toBe(4)
      expect([picture.canvas.width, picture.canvas.height]).toEqual([640, 480])
      const [was, is] = [difference(blocky, truth), difference(picture, truth)]
      report(name, was, is)
      expect(is, name).toBeLessThan(was * 0.85)
    }
  })
})

describe('por cálculo, no automático', () => {
  it('ilustração, texto e foto ampliadas: mais firmes que o navegador ampliando, e não mais longe da perfeita', SLOW, async () => {
    for (const [name, paint] of [['Ilustração por cálculo', illustration], ['Texto por cálculo', text], ['Foto por cálculo', scene]] as const) {
      const truth = perfect(paint)
      const file = await fileOf(small(truth), 0.8)
      const before = resized(await createImageBitmap(file), 640, 480)
      const { picture } = await byMath(file, 4)
      const [was, is] = [difference(before, truth), difference(picture, truth)]
      report(name, was, is)
      expect(is, name).toBeLessThanOrEqual(was * 1.02)
      expect(sharpness(picture), name).toBeGreaterThan(sharpness(before) * 1.1)
    }
  })

  it('foto com ruído: o grão diminui, e a foto fica mais perto da limpa', SLOW, async () => {
    const clean = small(perfect(scene))
    const noisy = small(perfect(scene), 14)
    const { picture } = await byMath(await fileOf(noisy), 1)
    const [was, is] = [difference(noisy, clean), difference(picture, clean)]
    report('Ruído por cálculo', was, is)
    expect(is).toBeLessThan(was * 0.75)
  })
})
