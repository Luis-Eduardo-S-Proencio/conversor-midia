import { expect, it } from 'vitest'
import { runPdf } from './pdf-client'

async function solidPng(color: string): Promise<Blob> {
  const canvas = new OffscreenCanvas(40, 30)
  const draw = canvas.getContext('2d')
  if (!draw) throw new Error('sem canvas')
  draw.fillStyle = color
  draw.fillRect(0, 0, 40, 30)
  return canvas.convertToBlob({ type: 'image/png' })
}

it('o Worker de verdade conta as etapas, na ordem, e o progresso nunca volta', async () => {
  const steps: string[] = []
  const values: number[] = []
  const files = await Promise.all([solidPng('#ff0000'), solidPng('#00ff00'), solidPng('#0000ff')])
  const blob = await runPdf(
    'imagesToPdf',
    { files, size: 'image', orientation: 'auto', margin: 0, fit: 'contain', perPage: 1, gap: 0, numbers: false },
    { onStep: (text) => steps.push(text), onProgress: (value) => values.push(value) },
  )
  expect(blob.type).toBe('application/pdf')
  expect(steps).toEqual(['Preparando as imagens', 'Montando as páginas', 'Gravando o PDF'])
  // O fim do trabalho sempre chega, mesmo logo depois do aviso anterior.
  expect(values.at(-1)).toBe(1)
  expect(values).toEqual(values.toSorted((a, b) => a - b))
})
