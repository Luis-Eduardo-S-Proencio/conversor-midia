import { describe, expect, it } from 'vitest'
import { render } from 'vitest-browser-react'
import { NEUTRAL_EDIT, NO_BORDER, NO_WATERMARK, framePlan, type BorderEdit, type PhotoEdit, type PhotoElement, type WatermarkEdit } from '../../../core/image/photo-edit'
import { moveElementTo, newLine, newShape } from '../../../core/image/photo-elements'
import { runImageTool } from '../../../workers/image-tools-client'
import { ElementLayer } from './ElementLayer'

async function pngOf(width: number, height: number, color: string): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  context.fillStyle = color
  context.fillRect(0, 0, width, height)
  return canvas.convertToBlob({ type: 'image/png' })
}

async function pixelsOf(...layers: CanvasImageSource[]): Promise<Uint8ClampedArray> {
  const first = layers[0] as ImageBitmap
  const canvas = new OffscreenCanvas(first.width, first.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas indisponível')
  for (const layer of layers) context.drawImage(layer, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height).data
}

const exported = async (file: Blob, edit: PhotoEdit) => createImageBitmap((await runImageTool('exportPhoto', { file, edit, format: 'png', quality: 0.92 })).blob)

describe('ElementLayer', () => {
  it('a foto da prévia com a camada por cima é igual ao arquivo baixado', async () => {
    const photo = await pngOf(400, 200, '#203040')
    const logoFile = new File([await pngOf(40, 10, '#00ff00')], 'logo.png', { type: 'image/png' })
    // Moldura em círculo: a camada precisa cortar e deslocar como o arquivo.
    const border: BorderEdit = { ...NO_BORDER, shape: 'circle', width: 4, color: '#ffffff' }
    const base: PhotoEdit = { ...NEUTRAL_EDIT, border }
    const plan = framePlan({ width: 400, height: 200 }, base)
    const shape = moveElementTo(plan, { ...newShape(plan, 'a', 'rect', '#ff0000'), filled: true, rotation: 20, opacity: 0.7 }, { x: 150, y: 90 })
    const elements: PhotoElement[] = [shape, newLine(plan, 'b', 'arrow', '#0000ff')]
    const watermark: WatermarkEdit = { ...NO_WATERMARK, on: true, mark: 'image', image: logoFile, opacity: 80, scale: 40, keepRatio: false, stretch: 150, rotation: 25, x: 30, y: 70 }

    const logo = await createImageBitmap(logoFile)
    const screen = await render(
      <div style={{ position: 'relative', width: plan.output.width, height: plan.output.height }}>
        <ElementLayer plan={plan} size={plan.output} elements={elements} watermark={watermark} art={{ logo: { image: logo, width: logo.width, height: logo.height }, proportion: logo.height / logo.width, fonts: 0 }} />
      </div>,
    )
    const layer = screen.container.querySelector('canvas')
    if (!layer) throw new Error('sem camada')
    // Na densidade 1 do navegador dos testes, a camada tem os pixels do arquivo.
    expect([layer.width, layer.height]).toEqual([plan.output.width, plan.output.height])

    const [picture, full] = await Promise.all([exported(photo, base), exported(photo, { ...base, elements, watermark })])
    const preview = await pixelsOf(picture, layer)
    const file = await pixelsOf(full)
    const before = await pixelsOf(picture)
    let changed = 0
    let different = 0
    for (let index = 0; index < file.length; index += 4) {
      const gap = Math.max(...[0, 1, 2, 3].map((channel) => Math.abs((file[index + channel] ?? 0) - (preview[index + channel] ?? 0))))
      if (gap > 16) different += 1
      if ([0, 1, 2].some((channel) => file[index + channel] !== before[index + channel])) changed += 1
    }
    const total = file.length / 4
    // Os elementos e a marca mudaram uma boa parte da foto...
    expect(changed / total).toBeGreaterThan(0.05)
    // ...e a prévia só difere em bordas suavizadas, se tanto.
    expect(different / total).toBeLessThan(0.002)
    logo.close()
    picture.close()
    full.close()
  })
})
